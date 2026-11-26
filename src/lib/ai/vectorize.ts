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
  for (const esp of ((extraction.especialidades as unknown[]) ?? [])) {
    const espTyped = esp as { nombre: string; elementos: Record<string, unknown>[] }
    for (const el of (espTyped.elementos ?? [])) {
      const cantidad  = el.cantidad != null ? `${el.cantidad} ${el.unidad ?? ''}`.trim() : `? ${el.unidad ?? ''}`.trim()
      const partes = [
        String(el.tipo ?? ''),
        cantidad,
        el.especificacion ? String(el.especificacion) : null,
        `Plano: ${docKey}`,
        `Especialidad: ${espTyped.nombre}`,
      ].filter(Boolean)

      chunks.push({
        content:  partes.join(' | '),
        metadata: {
          tipo:           el.tipo           ?? null,
          cantidad:       el.cantidad       ?? null,
          unidad:         el.unidad         ?? null,
          especificacion: el.especificacion ?? null,
          tipo_medicion:  el.tipo_medicion  ?? null,
          especialidad:   espTyped.nombre,
          doc_key:        docKey,
          source_type:    'element',
        },
      })
    }
  }

  // Chunks de notas de materiales
  for (const nota of ((extraction.notas_materiales as string[]) ?? [])) {
    if (!nota?.trim()) continue
    chunks.push({
      content:  `Material: ${nota} | Plano: ${docKey}`,
      metadata: { source_type: 'material_note', doc_key: docKey, nota },
    })
  }

  return chunks
}

/**
 * Vectoriza una extracción aprobada:
 * 1. Carga la extracción de BD
 * 2. Serializa cada elemento y nota de material como texto
 * 3. Genera embeddings con Gemini text-embedding-004
 * 4. Elimina chunks anteriores de esta extracción (soporte re-aprobación)
 * 5. Inserta los nuevos chunks con su embedding en document_chunks
 */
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

  const data   = ((ext.corrected_extraction ?? ext.raw_extraction) as Record<string, unknown>)
  const hints  = (ext.doc_hints as Record<string, unknown>) ?? {}
  const docKey = String(hints.doc_key ?? hints.file_name ?? 'sin-ref')
  const chunks = buildChunks(data, docKey)

  if (chunks.length === 0) return { chunksCreated: 0 }

  // Generar embeddings en batch
  const vectors = await embedTexts(chunks.map(c => c.content))

  // Eliminar chunks anteriores (soporte re-aprobación sin duplicar)
  await admin.from('document_chunks').delete().eq('extraction_id', extractionId)

  // Insertar nuevos chunks con embedding
  const rows = chunks.map((chunk, i) => ({
    workspace_id:  workspaceId,
    project_id:    ext.project_id as string,
    extraction_id: extractionId,
    chunk_index:   i,
    content:       chunk.content,
    metadata:      chunk.metadata,
    // Supabase pgvector acepta el vector como array de números directo
    embedding:     vectors[i],
  }))

  const { error } = await admin.from('document_chunks').insert(rows)
  if (error) throw new Error(`vectorize insert error: ${error.message}`)

  return { chunksCreated: chunks.length }
}
