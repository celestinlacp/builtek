# Kota Bulk Upload MVP — Spec de Forge

**Proyecto:** Builtek
**Fecha:** 2026-12-06
**Branch:** forge/20261206-kota-bulk-upload
**Solicitado por:** usuario via Forge

## Objetivo

Permitir que el owner del workspace suba decenas de planos (PDF, DWG, DXF) a un proyecto en una sola operación desde `/ai-agent`, con clasificación automática por IA y una tabla de revisión pre-upload que previene duplicados y errores de metadata.

## Features

1. Drop zone en `/ai-agent` que acepta múltiples archivos PDF/DWG/DXF y archivos `.zip`, descomprimiendo el ZIP en el browser con JSZip sin enviarlo al servidor.
2. API `POST /api/kota/classify-batch` que recibe solo los nombres de archivo y retorna clasificaciones propuestas por Gemini Flash: `doc_type`, `specialty_code`, `doc_key` sugerida, `revision`.
3. Detección de duplicados por `doc_key` consultando Supabase: cada archivo se clasifica como `new`, `duplicate` o `new_version`.
4. Tabla interactiva pre-flight que muestra el resultado de clasificación con filas editables inline; los duplicados muestran opciones Omitir / Versionar / Reemplazar; el botón de confirmar solo se habilita cuando no hay conflictos sin resolver.
5. Upload paralelo a R2 en batches de 5 con `Promise.allSettled`, mostrando progreso por archivo y total; errores individuales no detienen el lote; cada upload exitoso registra el documento en la tabla `documents` via API route.

## Criterios de aceptación

- [ ] Arrastrar 10 PDFs a la drop zone muestra todos en la tabla pre-flight en menos de 3 segundos (clasificación incluida).
- [ ] Arrastrar un `.zip` con 5 archivos extrae y muestra los 5 en la tabla, nunca el ZIP en sí.
- [ ] Archivos con extensión distinta a `.pdf`, `.dwg`, `.dxf` son rechazados con mensaje visible antes de llamar a la API.
- [ ] Cada fila de la tabla es editable: `doc_type`, `specialty_code`, `doc_key` pueden corregirse inline antes de subir.
- [ ] Un archivo con `doc_key` que ya existe en el proyecto muestra estado `duplicate` y fuerza elegir Omitir / Versionar / Reemplazar.
- [ ] El botón "Confirmar y subir" permanece deshabilitado si existe al menos una fila en estado `duplicate` sin acción elegida.
- [ ] El progreso muestra barra individual por archivo y progreso total (N/Total subidos).
- [ ] Errores en archivos individuales muestran el error en la fila correspondiente sin cancelar el resto.
- [ ] Al terminar, los documentos subidos aparecen en la tabla `documents` de Supabase con `is_current: true` y los metadatos de clasificación correctos.
- [ ] La feature solo es accesible a usuarios con `role = 'owner'`.

## Fuera de alcance

- UI conversacional estilo Claude (Kota V3).
- Inferencia de clasificación desde la estructura de carpetas del ZIP.
- Notificaciones WhatsApp/email al terminar la carga.
- Paquete tipo / templates de nomenclatura.
- Validación de nomenclatura con corrección automática.
- Extracción de metrados (Kota extraction) durante el bulk upload.
- Soporte para formatos distintos a PDF, DWG, DXF.

## Archivos a crear o modificar

| Archivo | Acción | Descripción |
|---------|--------|-------------|
| `src/app/(dashboard)/ai-agent/KotaBulkPanel.tsx` | Crear | Drop zone + tabla pre-flight + progreso de upload |
| `src/app/(dashboard)/ai-agent/PreflightTable.tsx` | Crear | Tabla interactiva con filas editables y resolución de duplicados |
| `src/app/api/kota/classify-batch/route.ts` | Crear | API: recibe filenames[], llama Gemini Flash, retorna clasificaciones |
| `src/app/api/kota/register-document/route.ts` | Crear | API: registra documento ya subido a R2 en tabla documents |
| `src/app/(dashboard)/ai-agent/AiAgentPanel.tsx` | Modificar | Agregar tab 'bulk' y renderizar KotaBulkPanel |

## Esquema de la API classify-batch

### Request
```json
{
  "project_id": "uuid",
  "workspace_id": "uuid",
  "filenames": ["ET-01_R1 PLANO GENERAL.pdf", "ET-02_R1 NOTAS.dwg"]
}
```

### Response (HTTP 200)
```json
{
  "classifications": [
    {
      "filename": "ET-01_R1 PLANO GENERAL.pdf",
      "doc_type": "PLA",
      "specialty_code": "EEST",
      "doc_key": "ET-01",
      "revision": "R1",
      "confidence": "high"
    }
  ]
}
```

## Notas de implementación críticas

### saveDocument es Server Action — no llamar desde cliente
Crear `POST /api/kota/register-document` que ejecute la inserción en `documents`. Recibe: `project_id`, `workspace_id`, `specialty_code`, `file_name`, `storage_key`, `file_type`, `file_size`, `doc_type`, `doc_key`, `revision`.

### Flujo de upload por archivo
1. `POST /api/documents/presign` → obtener `uploadUrl` y `storageKey`
2. `fetch(uploadUrl, { method: 'PUT', body: file })` → subir a R2
3. `POST /api/kota/register-document` → registrar en Supabase

### JSZip y @google/generative-ai ya instalados
- `jszip: ^3.10.2` — `import JSZip from 'jszip'`
- `@google/generative-ai: ^0.24.1` — modelo `gemini-2.5-flash`, env `GEMINI_API_KEY`

### Prompt para classify-batch
```
Eres un clasificador de documentos técnicos de construcción AEC.
Analiza estos nombres de archivo y para cada uno propone:
- doc_type: PLA | CUA | MCA | ESPTEC | OFI (null si no puedes determinar)
- specialty_code: EEST | AARQ | HIDR | ILU | GECT | GEOM (null si no puedes determinar)
- doc_key: clave sin número de versión (null si no puedes inferir)
- revision: revisión detectada en el nombre (null si no hay)
- confidence: high | medium | low
Responde solo JSON válido: { "classifications": [...] }
Nombres de archivo:
[lista]
```

### Validación por extensión (no MIME)
Solo `.pdf`, `.dwg`, `.dxf`. Validar por `filename.toLowerCase().endsWith(ext)`.

### Upload paralelo
`Promise.allSettled` en chunks de 5. Marcar `status: 'error'` en filas fallidas sin detener el lote.

### Integración en AiAgentPanel
- Ampliar tipo `activeTab` a incluir `'bulk'`
- Agregar tab "Carga masiva" con ícono `Upload`
- Pasar `projectId`, `workspaceId`, `projects` a `KotaBulkPanel`
