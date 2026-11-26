# Kota RAG Capa 3 — pgvector + Vectorización al Aprobar

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Al aprobar una extracción Kota, serializar cada elemento en texto, generar embeddings con Gemini text-embedding-004 y guardarlos en `document_chunks` para habilitar búsqueda semántica por proyecto.

**Architecture:** Se crea la tabla `document_chunks` con columna `vector(768)` via pgvector. Una función `vectorizeExtraction()` carga la extracción aprobada, genera un chunk de texto por elemento y por nota de material, llama a Gemini text-embedding-004 en batch, y hace upsert en `document_chunks`. El PATCH handler de `/api/ai-agent` llama a esta función cuando `status === 'approved'` y devuelve el conteo de chunks creados en la respuesta.

**Tech Stack:** Supabase pgvector, `@google/generative-ai` (text-embedding-004, 768 dims), Next.js App Router server-side, `GEMINI_API_KEY` env var.

**Spec:** `AI/plan-cota.md` — Capa 3, Schema `document_chunks`, Flujo end-to-end paso 3 (Vectorizar).

## Global Constraints

- Env var para Gemini: `GEMINI_API_KEY` (ya definida en `.env.local` y `.env.example`)
- SDK: `@google/generative-ai` (instalar si no existe; actualmente no está en package.json)
- Embedding model: `text-embedding-004`, dimensión `768`
- Admin client para DB: `createClient` de `@supabase/supabase-js` con `SUPABASE_SERVICE_ROLE_KEY`
- Nunca mezclar chunks de proyectos distintos — `project_id` en cada chunk y en RLS
- Solo vectorizar extracciones con `status === 'approved'`; re-aprobar sobreescribe chunks anteriores
- Stack: Next.js 15, TypeScript strict, no `any` donde evitable

## Review Focus

- **Re-aprobación**: si una extracción ya aprobada se re-aprueba con corrección, los chunks anteriores deben eliminarse antes de insertar los nuevos. `vectorizeExtraction` debe hacer DELETE por `extraction_id` antes del INSERT.
- **Extracción sin elementos**: si `especialidades` está vacía, no llamar Gemini. Devolver `{ chunksCreated: 0 }` sin error.
- **Fallo de Gemini API**: si Gemini falla (quota, red), la extracción ya quedó `approved` en BD. El error debe loggearse pero no revertir el status. La vectorización es asíncrona-secundaria.
- **notas_materiales nulas o vacías**: la extracción puede no tener `notas_materiales`. Tratar como array vacío.
- **RLS en document_chunks**: el SELECT para RAG futuro solo debe retornar chunks del workspace del usuario. Verificar con la policy antes de continuar a Capa 5.

---

## File Map

| Acción | Archivo | Responsabilidad |
|--------|---------|-----------------|
| Crear | `supabase/migrations/055_document_chunks.sql` | Schema pgvector + RLS |
| Crear | `src/lib/ai/gemini.ts` | Cliente Gemini + `embedTexts()` |
| Crear | `src/lib/ai/vectorize.ts` | `vectorizeExtraction()` |
| Modificar | `src/app/api/ai-agent/route.ts` | PATCH llama vectorize al aprobar |
| Modificar | `src/app/(dashboard)/ai-agent/AiAgentPanel.tsx` | Badge + conteo post-aprobación |

---

## Task 1: Migración SQL — `document_chunks` con pgvector

**Files:**
- Create: `supabase/migrations/055_document_chunks.sql`

**Interfaces:**
- Produces: tabla `document_chunks(id, workspace_id, project_id, extraction_id, chunk_index, content, metadata, embedding vector(768))`

- [ ] **Step 1: Crear la migración**

```sql
-- 055_document_chunks.sql
-- Habilitar extensión pgvector (Supabase ya la tiene disponible)
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS document_chunks (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  UUID        NOT NULL REFERENCES workspaces(id)   ON DELETE CASCADE,
  project_id    UUID        NOT NULL REFERENCES projects(id)      ON DELETE CASCADE,
  extraction_id UUID        REFERENCES extractions(id)            ON DELETE CASCADE,

  chunk_index   INT         NOT NULL,
  content       TEXT        NOT NULL,
  metadata      JSONB       NOT NULL DEFAULT '{}',
  -- {
  --   tipo, cantidad, unidad, especificacion, especialidad,
  --   doc_key, source_type ('element' | 'material_note'),
  --   tipo_medicion
  -- }
  embedding     vector(768),

  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índice vectorial coseno para búsqueda semántica
CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
  ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

CREATE INDEX IF NOT EXISTS document_chunks_project_idx
  ON document_chunks (project_id);

CREATE INDEX IF NOT EXISTS document_chunks_extraction_idx
  ON document_chunks (extraction_id);

ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace members can read chunks"
  ON document_chunks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members
      WHERE workspace_members.workspace_id = document_chunks.workspace_id
        AND workspace_members.user_id = auth.uid()
    )
  );

CREATE POLICY "service role can manage chunks"
  ON document_chunks FOR ALL
  USING (true)
  WITH CHECK (true);
```

- [ ] **Step 2: Ejecutar en Supabase SQL Editor**

Ir a Supabase Dashboard → SQL Editor → pegar y ejecutar el contenido de `055_document_chunks.sql`.
Verificar: `SELECT * FROM document_chunks LIMIT 1;` retorna resultado vacío (sin error).

---

## Task 2: Gemini embeddings lib

**Files:**
- Create: `src/lib/ai/gemini.ts`

**Interfaces:**
- Produces: `embedTexts(texts: string[]): Promise<number[][]>` — devuelve array de vectores 768-dim, uno por texto.

- [ ] **Step 1: Instalar SDK**

```bash
npm install @google/generative-ai
```

Verificar: aparece en `package.json` dependencies.

- [ ] **Step 2: Crear `src/lib/ai/gemini.ts`**

```typescript
import { GoogleGenerativeAI } from '@google/generative-ai'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!)

const embeddingModel = genAI.getGenerativeModel({ model: 'text-embedding-004' })

/**
 * Genera embeddings de 768 dimensiones para un array de textos.
 * Llama Gemini text-embedding-004 con batchEmbedContents.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return []

  const result = await embeddingModel.batchEmbedContents({
    requests: texts.map(text => ({
      content: { parts: [{ text }], role: 'user' },
      taskType: 'RETRIEVAL_DOCUMENT' as const,
    })),
  })

  return result.embeddings.map(e => e.values)
}
```

- [ ] **Step 3: Verificar que tsc no reporta errores**

```bash
npx tsc --noEmit
```

Expected: 0 errores.

---

## Task 3: Función de vectorización

**Files:**
- Create: `src/lib/ai/vectorize.ts`

**Interfaces:**
- Consumes: `embedTexts` de `src/lib/ai/gemini.ts`
- Produces: `vectorizeExtraction(extractionId: string, workspaceId: string): Promise<{ chunksCreated: number }>`

- [ ] **Step 1: Crear `src/lib/ai/vectorize.ts`**

Lógica:

1. Cargar extracción completa de BD (admin client) — campos: `raw_extraction`, `corrected_extraction`, `doc_hints`, `project_id`, `workspace_id`
2. Usar `corrected_extraction ?? raw_extraction` como datos
3. Construir chunks:
   - Por cada elemento en `especialidades[].elementos[]`:
     ```
     content = "{tipo} | {cantidad ?? '?'} {unidad} | {especificacion ?? ''} | Plano: {doc_key} | {nombre_especialidad}"
     metadata = { tipo, cantidad, unidad, especificacion, especialidad, doc_key, source_type: 'element', tipo_medicion }
     ```
   - Por cada item en `notas_materiales[]`:
     ```
     content = "Material: {nota} | Plano: {doc_key}"
     metadata = { source_type: 'material_note', doc_key }
     ```
4. Si no hay chunks, retornar `{ chunksCreated: 0 }`
5. Llamar `embedTexts(chunks.map(c => c.content))`
6. DELETE FROM document_chunks WHERE extraction_id = extractionId
7. INSERT todos los chunks con su embedding correspondiente

```typescript
import { createClient } from '@supabase/supabase-js'
import { embedTexts } from './gemini'

function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

type ChunkData = {
  content:  string
  metadata: Record<string, unknown>
}

function buildChunks(extraction: Record<string, unknown>, docKey: string): ChunkData[] {
  const chunks: ChunkData[] = []

  // Chunks de elementos por especialidad
  for (const esp of (extraction.especialidades as any[] ?? [])) {
    for (const el of (esp.elementos as any[] ?? [])) {
      const content = [
        el.tipo,
        el.cantidad != null ? `${el.cantidad} ${el.unidad}` : `? ${el.unidad ?? ''}`,
        el.especificacion ?? '',
        `Plano: ${docKey}`,
        `Especialidad: ${esp.nombre}`,
      ].filter(Boolean).join(' | ')

      chunks.push({
        content,
        metadata: {
          tipo:          el.tipo,
          cantidad:      el.cantidad ?? null,
          unidad:        el.unidad   ?? null,
          especificacion:el.especificacion ?? null,
          tipo_medicion: el.tipo_medicion  ?? null,
          especialidad:  esp.nombre,
          doc_key:       docKey,
          source_type:   'element',
        },
      })
    }
  }

  // Chunks de notas de materiales
  for (const nota of (extraction.notas_materiales as string[] ?? [])) {
    if (!nota?.trim()) continue
    chunks.push({
      content:  `Material: ${nota} | Plano: ${docKey}`,
      metadata: { source_type: 'material_note', doc_key: docKey, nota },
    })
  }

  return chunks
}

export async function vectorizeExtraction(
  extractionId: string,
  workspaceId:  string,
): Promise<{ chunksCreated: number }> {
  const admin = getAdminClient()

  const { data: ext } = await admin
    .from('extractions')
    .select('project_id, workspace_id, raw_extraction, corrected_extraction, doc_hints')
    .eq('id', extractionId)
    .single()

  if (!ext) return { chunksCreated: 0 }

  const data   = (ext.corrected_extraction ?? ext.raw_extraction) as Record<string, unknown>
  const docKey = (ext.doc_hints as any)?.doc_key ?? (ext.doc_hints as any)?.file_name ?? 'sin-ref'
  const chunks = buildChunks(data, docKey)

  if (chunks.length === 0) return { chunksCreated: 0 }

  // Generar embeddings en batch
  const vectors = await embedTexts(chunks.map(c => c.content))

  // Eliminar chunks anteriores de esta extracción (re-aprobación)
  await admin.from('document_chunks').delete().eq('extraction_id', extractionId)

  // Insertar nuevos chunks
  const rows = chunks.map((chunk, i) => ({
    workspace_id:  workspaceId,
    project_id:    ext.project_id,
    extraction_id: extractionId,
    chunk_index:   i,
    content:       chunk.content,
    metadata:      chunk.metadata,
    embedding:     JSON.stringify(vectors[i]),  // Supabase espera el vector como string '[...]'
  }))

  const { error } = await admin.from('document_chunks').insert(rows)
  if (error) throw new Error(`vectorize insert error: ${error.message}`)

  return { chunksCreated: chunks.length }
}
```

- [ ] **Step 2: Verificar tipos con tsc**

```bash
npx tsc --noEmit
```

Expected: 0 errores.

---

## Task 4: Trigger vectorización en PATCH al aprobar

**Files:**
- Modify: `src/app/api/ai-agent/route.ts` — PATCH handler (líneas ~507-543)

**Interfaces:**
- Consumes: `vectorizeExtraction` de `src/lib/ai/vectorize.ts`
- Produces: respuesta PATCH incluye `chunks_created: number`

- [ ] **Step 1: Agregar import**

Al inicio de `route.ts`, junto a los otros imports:

```typescript
import { vectorizeExtraction } from '@/lib/ai/vectorize'
```

- [ ] **Step 2: Modificar el return del PATCH handler**

Reemplazar el return final del PATCH handler (actualmente `return NextResponse.json({ ok: true, extraction: updated })`) con:

```typescript
  let chunksCreated = 0
  if (status === 'approved' && updated) {
    try {
      const result = await vectorizeExtraction(updated.id, membership.workspace_id)
      chunksCreated = result.chunksCreated
    } catch (err) {
      console.error('[KOTA] vectorizeExtraction error:', err)
      // No revertir — extracción ya quedó approved
    }
  }

  return NextResponse.json({ ok: true, extraction: updated, chunks_created: chunksCreated })
```

- [ ] **Step 3: Verificar build**

```bash
npx tsc --noEmit
```

Expected: 0 errores.

---

## Task 5: UI — feedback post-aprobación en AiAgentPanel

**Files:**
- Modify: `src/app/(dashboard)/ai-agent/AiAgentPanel.tsx`

**Interfaces:**
- Consumes: campo `chunks_created` de respuesta PATCH

- [ ] **Step 1: Capturar `chunks_created` en `approveExtraction`**

Localizar la función `approveExtraction` (~línea 341). Cambiar para leer la respuesta:

```typescript
const approveExtraction = async (id: string) => {
  setSaving(true)
  const res = await fetch('/api/ai-agent', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, status: 'approved' }),
  })
  const data = await res.json()
  setSaving(false)
  if (data.chunks_created > 0) {
    alert(`Extracción aprobada e indexada en Kota. ${data.chunks_created} elementos vectorizados.`)
  }
  refreshHistory()
}
```

También aplicar en `saveCorrection` cuando `status === 'approved'` (~línea 370).

- [ ] **Step 2: Verificar build**

```bash
npm run build
```

Expected: build exitoso, 0 errores TypeScript.

---

## Task 6: Configurar GEMINI_API_KEY en Railway

- [ ] **Step 1: Obtener API key de Google AI Studio**

Ir a `aistudio.google.com` → API keys → crear key para el proyecto Builtek.

- [ ] **Step 2: Agregar variable en Railway**

Railway dashboard → proyecto Builtek → Variables → agregar:
```
GEMINI_API_KEY=<tu-key>
```

- [ ] **Step 3: Deploy**

```bash
railway up --detach
```

---

## Task 7: Verificación end-to-end

- [ ] Abrir `/ai-agent` en producción como owner
- [ ] Seleccionar proyecto + documento con extracción existente en status `raw` o `reviewed`
- [ ] Aprobar la extracción
- [ ] Verificar: alert muestra "N elementos vectorizados" (N > 0)
- [ ] Verificar en Supabase SQL Editor:
  ```sql
  SELECT chunk_index, content, metadata->>'tipo' as tipo
  FROM document_chunks
  WHERE project_id = '<tu-project-id>'
  ORDER BY chunk_index;
  ```
  Expected: filas con contenido serializado y `embedding` no nulo.
- [ ] Re-aprobar la misma extracción: verificar que el conteo de rows en `document_chunks` no duplica (DELETE + INSERT).
