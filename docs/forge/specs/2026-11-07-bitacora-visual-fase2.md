---
date: 2026-11-07
project: builtek
feature: bitacora-visual-fase2
tags: [forge, spec, bitacora, photos, planos, pin, split-view]
---

# Bitácora Visual Fase 2 — Pineado de fotos en planos PDF + split-view modal

**Proyecto:** Builtek
**Fecha:** 2026-11-07
**Branch:** forge/20261107-bitacora-visual-fase2
**Solicitado por:** usuario via Forge

## Objetivo

Permitir que un usuario pince una foto de la bitácora sobre un punto específico de un plano PDF del proyecto, y luego visualice el plano y la foto juntos en un split-view modal — para relacionar evidencia fotográfica con ubicaciones exactas en los planos de construcción.

## Features

1. Campo `pin_data JSONB` en la tabla `photos` que almacena `{ document_id, page, x, y, label? }`.
2. Botón "Pinear en plano" en el panel derecho del `PhotoDetailModal`.
3. `PinPickerModal`: modal de dos pasos — selección de plano PDF del proyecto → overlay transparent sobre iframe para capturar clic y fijar pin en coordenadas x%, y%.
4. Server action `updatePhotoPin` que guarda o borra el pin con patrón RLS check + admin client.
5. Server action `getPlanosForProject` que retorna documentos con `doc_type = 'PLA'` e `is_current = true` del proyecto.
6. `PhotoCard` muestra ícono `MapPin` en la esquina inferior-izquierda cuando `photo.pin_data !== null`.
7. `PhotoDetailModal` muestra estado del pin activo (nombre del plano, coordenadas) con botones "Ver en plano" y "Quitar pin".
8. `PlanSplitViewModal`: pantalla completa — izquierda el plano PDF en iframe (60%), derecha la foto (40%), marcador SVG posicionado `absolute` en coordenadas `x%, y%` sobre el contenedor del iframe.

## Criterios de aceptación

- [ ] `ALTER TABLE photos ADD COLUMN pin_data JSONB DEFAULT NULL` corre sin errores; el índice parcial en `pin_data->>'document_id'` se crea correctamente.
- [ ] El tipo `Photo` en `src/types/index.ts` incluye `pin_data: PinData | null` y la interfaz `PinData` está definida.
- [ ] Un usuario puede abrir `PhotoDetailModal`, hacer clic en "Pinear en plano", ver la lista de planos PLA del proyecto de la foto, seleccionar uno, y hacer clic en el overlay del PDF para fijar el pin.
- [ ] Si la foto no tiene `project_id`, el botón "Pinear en plano" aparece deshabilitado con tooltip informativo.
- [ ] Si el proyecto no tiene documentos `doc_type = 'PLA'` con `is_current = true`, el picker muestra estado vacío descriptivo.
- [ ] El pin guardado persiste al cerrar y reabrir `PhotoDetailModal`.
- [ ] `PhotoCard` muestra ícono `MapPin` sin necesitar hover cuando `photo.pin_data !== null`.
- [ ] "Quitar pin" llama a `updatePhotoPin` con `null`, limpia el estado local del modal de forma optimista, y el ícono desaparece del `PhotoCard` tras el revalidate.
- [ ] `PlanSplitViewModal` muestra el plano en iframe a la izquierda y la foto a la derecha.
- [ ] El marcador SVG del pin aparece en la posición correcta sobre el plano (coordenadas `left: x%, top: y%` con transform de centrado).
- [ ] `PlanSplitViewModal` se cierra con la tecla Escape.
- [ ] No se instala ninguna librería nueva de renderizado de PDF.
- [ ] `getPlanosForProject` usa supabase client con RLS (nunca admin client).
- [ ] `updatePhotoPin` verifica acceso vía RLS antes de mutar con admin client, igual que `updatePhotoMeta`.
- [ ] Los z-index escalonados no producen solapamiento: `PhotoDetailModal` z-50, `PinPickerModal` z-[60], `PlanSplitViewModal` z-[70].

## Fuera de alcance

- Pineado en archivos DWG (Fase 3).
- Múltiples pins por foto.
- Anotaciones sobre el plano (Fase 3).
- Navegación de páginas dentro del PDF en el picker (page se guarda como 1 siempre).
- Creación de planos desde este módulo.
- Zoom sincronizado entre plano y foto en split-view.
- Aviso de "versión archivada" si el plano pineado fue reemplazado.

## Archivos a crear o modificar

| Archivo | Acción | Descripción del cambio |
|---------|--------|------------------------|
| `src/types/index.ts` | Modificar | Agregar interfaz `PinData` y campo `pin_data: PinData \| null` a `Photo` |
| `src/app/(dashboard)/bitacora/actions.ts` | Modificar | Agregar `updatePhotoPin` y `getPlanosForProject` |
| `src/app/(dashboard)/bitacora/components/PhotoCard.tsx` | Modificar | Mostrar ícono `MapPin` cuando `photo.pin_data !== null` |
| `src/app/(dashboard)/bitacora/components/PhotoDetailModal.tsx` | Modificar | Sección de pin, estados locales, sub-modales |
| `src/app/(dashboard)/bitacora/components/PinPickerModal.tsx` | Crear | Modal dos pasos: lista planos PLA → overlay + clic → guardar pin |
| `src/app/(dashboard)/bitacora/components/PlanSplitViewModal.tsx` | Crear | Split-view full-screen: iframe plano + foto + marcador SVG |

## Schema SQL

```sql
-- Fase 2: agregar columna pin_data a photos
ALTER TABLE photos
  ADD COLUMN IF NOT EXISTS pin_data JSONB DEFAULT NULL;

-- Índice parcial para consultas "fotos pineadas en un documento específico"
CREATE INDEX IF NOT EXISTS photos_pin_data_document_id
  ON photos ((pin_data->>'document_id'))
  WHERE pin_data IS NOT NULL;
```

Estructura del JSONB `pin_data`:
```json
{
  "document_id": "uuid-del-documento",
  "page": 1,
  "x": 42.5,
  "y": 67.3,
  "label": "Columna C-12"
}
```

Campos:
- `document_id` — UUID referencia a `documents.id`. Sin FK declarada en DB para evitar cascade al borrar documentos.
- `page` — entero base 1. Siempre 1 en Fase 2.
- `x`, `y` — flotantes 0.0–100.0, porcentaje relativo al contenedor visual del iframe.
- `label` — string opcional.

## Tickets

### T01 — Schema SQL + tipo PinData en TypeScript

**Archivo:** `src/types/index.ts`

Agregar la interfaz `PinData` antes de `Photo`:

```typescript
export interface PinData {
  document_id: string
  page: number
  x: number
  y: number
  label?: string
}
```

Agregar campo a la interfaz `Photo`:

```typescript
pin_data: PinData | null
```

Migración SQL a ejecutar en Supabase SQL Editor:
```sql
ALTER TABLE photos ADD COLUMN IF NOT EXISTS pin_data JSONB DEFAULT NULL;
CREATE INDEX IF NOT EXISTS photos_pin_data_document_id ON photos ((pin_data->>'document_id')) WHERE pin_data IS NOT NULL;
```

**Criterio:** TypeScript compila sin errores. El campo `pin_data` existe en todos los componentes que usan `Photo`.

---

### T02 — Server actions: `updatePhotoPin` y `getPlanosForProject`

**Archivo:** `src/app/(dashboard)/bitacora/actions.ts`

**`updatePhotoPin(photoId: string, pinData: PinData | null)`**

Patrón idéntico a `updatePhotoMeta`:
1. `const { supabase } = await getUser()` — verifica autenticación.
2. Query RLS: `supabase.from('photos').select('id').eq('id', photoId).single()` — verifica acceso.
3. Si no encontrada: `return { error: 'Foto no encontrada' }`.
4. `admin.from('photos').update({ pin_data: pinData }).eq('id', photoId)`.
5. `revalidatePath('/bitacora')`.
6. Retorna `{ success: true }` o `{ error: string }`.

**`getPlanosForProject(projectId: string, workspaceId: string)`**

Retorna: `Promise<Array<{ id: string; name: string; display_name: string | null; file_name: string | null }>>`.

1. `const { supabase } = await getUser()`.
2. `supabase.from('documents').select('id, name, display_name, file_name').eq('project_id', projectId).eq('workspace_id', workspaceId).eq('doc_type', 'PLA').eq('is_current', true).order('name')`.
3. Retorna `data ?? []`.
4. No usa admin client.

---

### T03 — `PinPickerModal`: selección de plano + overlay de clic

**Archivo:** `src/app/(dashboard)/bitacora/components/PinPickerModal.tsx`

Componente `'use client'`.

```typescript
interface Props {
  photo: Photo
  workspaceId: string
  onPinned: (pin: PinData, docName: string) => void
  onClose: () => void
}
```

**Estados internos:**
- `step: 1 | 2`
- `planos: Array<{id, name, display_name, file_name}>`
- `loading: boolean`
- `selectedPlano: {id: string, name: string} | null`
- `previewPin: {x: number, y: number} | null`
- `label: string`
- `saving: boolean`

**Paso 1 — selección de plano:**

Al montar: si `photo.project_id` es null, mostrar "Asigna la foto a un proyecto para usar esta función." con botón Cerrar.

Si hay `project_id`: llamar `getPlanosForProject` en `useEffect`. Lista de botones por plano con `display_name ?? name`. Al seleccionar: `setSelectedPlano` y `setStep(2)`.

Si lista vacía: "Este proyecto no tiene planos (PLA) cargados. Súbelos en la sección Documentos."

**Paso 2 — clic en PDF:**

```
div.relative.flex-1
  iframe src="/api/documents/view/[selectedPlano.id]" (w-full h-full)
  div.absolute.inset-0 (overlay transparent, cursor-crosshair, z-10, onClick=handleOverlayClick)
  si previewPin: SVG marcador preview (position absolute, pointer-events-none)
```

Handler del clic:
```typescript
function handleOverlayClick(e: React.MouseEvent<HTMLDivElement>) {
  const rect = e.currentTarget.getBoundingClientRect()
  const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10
  const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10
  setPreviewPin({ x, y })
}
```

Footer: input de label (opcional) + botón "Guardar pin" (activo si previewPin !== null) + botón "Volver".

Al guardar:
```typescript
const pin: PinData = { document_id: selectedPlano.id, page: 1, x: previewPin.x, y: previewPin.y, ...(label.trim() && { label: label.trim() }) }
await updatePhotoPin(photo.id, pin)
onPinned(pin, selectedPlano.name)
onClose()
```

**Layout del modal:**
- `fixed inset-0 z-[60] bg-black/80 flex items-center justify-center`
- Panel: `bg-white rounded-2xl w-[90vw] h-[85vh] flex flex-col`
- Header (h-12): título + botón X
- Body: `flex-1 min-h-0 overflow-hidden`
- Footer paso 2 (h-16): input label + botones

Cierre con Escape: `useEffect` con `keydown`.

---

### T04 — `PhotoDetailModal`: sección de pin

**Archivo:** `src/app/(dashboard)/bitacora/components/PhotoDetailModal.tsx`

**Importar:** `PinPickerModal`, `PlanSplitViewModal`, `updatePhotoPin`, `PinData` (desde `@/types`), `MapPin` de lucide-react, `createClient` de `@/lib/supabase/client`.

**Nuevos estados:**
```typescript
const [showPinPicker, setShowPinPicker] = useState(false)
const [showSplitView, setShowSplitView] = useState(false)
const [pinDocName, setPinDocName] = useState<string | null>(null)
const [currentPin, setCurrentPin] = useState<PinData | null>(photo.pin_data ?? null)
```

**useEffect para cargar nombre del plano al abrir (si ya tiene pin):**
```typescript
useEffect(() => {
  setCurrentPin(photo.pin_data ?? null)
  setPinDocName(null)
  if (!photo.pin_data?.document_id) return
  const supabase = createClient()
  supabase.from('documents').select('display_name, name').eq('id', photo.pin_data.document_id).single()
    .then(({ data }) => { if (data) setPinDocName(data.display_name ?? data.name) })
}, [photo.id, photo.pin_data?.document_id])
```

**Sección de pin en el panel lateral** (después del bloque de Tags):
```tsx
<div className="border-t border-gray-100 pt-3 mt-3">
  <p className="text-xs font-medium text-gray-500 mb-2">Ubicación en plano</p>
  {!currentPin ? (
    <button
      onClick={() => setShowPinPicker(true)}
      disabled={!photo.project_id}
      title={!photo.project_id ? 'Asigna la foto a un proyecto para pinear' : 'Pinear foto en un plano PDF'}
      className="flex items-center gap-2 text-sm text-indigo-600 hover:text-indigo-800 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors"
    >
      <MapPin className="w-4 h-4" />
      Pinear en plano
    </button>
  ) : (
    <div className="bg-indigo-50 rounded-lg p-2.5 space-y-1">
      <div className="flex items-start gap-2">
        <MapPin className="w-3.5 h-3.5 text-indigo-600 mt-0.5 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-xs font-medium text-indigo-900 truncate">{pinDocName ?? 'Cargando...'}</p>
          <p className="text-[10px] text-indigo-500">x: {currentPin.x.toFixed(1)}% · y: {currentPin.y.toFixed(1)}%</p>
          {currentPin.label && <p className="text-[10px] text-indigo-600 italic">"{currentPin.label}"</p>}
        </div>
      </div>
      <div className="flex gap-2 pt-1">
        <button onClick={() => setShowSplitView(true)} className="text-[11px] font-medium text-indigo-600 hover:underline">
          Ver en plano
        </button>
        <span className="text-gray-300">·</span>
        <button onClick={handleRemovePin} className="text-[11px] text-gray-400 hover:text-red-500">
          Quitar pin
        </button>
      </div>
    </div>
  )}
</div>
```

**`handleRemovePin`:**
```typescript
async function handleRemovePin() {
  setCurrentPin(null)
  setPinDocName(null)
  await updatePhotoPin(photo.id, null)
}
```

**Al final del JSX:**
```tsx
{showPinPicker && (
  <PinPickerModal
    photo={photo}
    workspaceId={workspaceId}
    onPinned={(pin, docName) => { setCurrentPin(pin); setPinDocName(docName); setShowPinPicker(false) }}
    onClose={() => setShowPinPicker(false)}
  />
)}
{showSplitView && currentPin && (
  <PlanSplitViewModal
    photo={photo}
    pin={currentPin}
    planDocName={pinDocName ?? ''}
    onClose={() => setShowSplitView(false)}
  />
)}
```

---

### T05 — `PlanSplitViewModal`: split-view plano + foto + marcador SVG

**Archivo:** `src/app/(dashboard)/bitacora/components/PlanSplitViewModal.tsx`

Componente `'use client'`.

```typescript
interface Props {
  photo: Photo
  pin: PinData
  planDocName: string
  onClose: () => void
}
```

**useEffect cierre con Escape:**
```typescript
useEffect(() => {
  const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
  window.addEventListener('keydown', handleKey)
  return () => window.removeEventListener('keydown', handleKey)
}, [onClose])
```

**JSX:**
```tsx
<div className="fixed inset-0 z-[70] bg-black flex flex-col">
  {/* Header */}
  <div className="h-12 bg-[#1A2744] flex items-center px-4 gap-4 flex-shrink-0">
    <div className="flex items-center gap-2 min-w-0 flex-1">
      <MapPin className="w-4 h-4 text-indigo-400 flex-shrink-0" />
      <span className="text-white text-sm font-medium truncate">{planDocName}</span>
    </div>
    <div className="flex items-center gap-2 min-w-0 flex-1 justify-end">
      <span className="text-white/60 text-sm truncate">{photo.name ?? 'Sin nombre'}</span>
      <button onClick={onClose} className="text-white/60 hover:text-white ml-2">
        <X className="w-5 h-5" />
      </button>
    </div>
  </div>

  {/* Body */}
  <div className="flex flex-1 min-h-0">
    {/* Panel izquierdo: plano PDF con marcador */}
    <div className="relative flex-[3] bg-[#111827]">
      <iframe
        src={`/api/documents/view/${pin.document_id}`}
        className="w-full h-full border-0"
        title={planDocName}
      />
      {/* Overlay del marcador SVG — pointer-events-none no bloquea scroll del iframe */}
      <div className="absolute inset-0 pointer-events-none">
        <svg
          style={{
            position: 'absolute',
            left: `${pin.x}%`,
            top: `${pin.y}%`,
            transform: 'translate(-50%, -100%)',
            filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))',
          }}
          width="28"
          height="36"
          viewBox="0 0 28 36"
        >
          <ellipse cx="14" cy="34" rx="5" ry="2" fill="rgba(0,0,0,0.25)" />
          <path
            d="M14 2 C6.8 2 2 7.8 2 14 C2 23 14 34 14 34 C14 34 26 23 26 14 C26 7.8 21.2 2 14 2 Z"
            fill="#EF4444"
            stroke="white"
            strokeWidth="1.5"
          />
          <circle cx="14" cy="14" r="4" fill="white" />
        </svg>
      </div>
    </div>

    {/* Panel derecho: foto */}
    <div className="flex-[2] bg-black flex items-center justify-center border-l border-white/10">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/photos/thumb/${photo.id}`}
        alt={photo.name ?? 'Foto'}
        className="max-w-full max-h-full object-contain"
      />
    </div>
  </div>
</div>
```

---

### T06 — `PhotoCard`: indicador de pin permanente

**Archivo:** `src/app/(dashboard)/bitacora/components/PhotoCard.tsx`

Importar `MapPin` de `lucide-react`.

Agregar dentro del overlay de la card (fuera del div de hover), posicionado en esquina inferior-izquierda:

```tsx
{photo.pin_data && (
  <div className="absolute bottom-2 left-2 z-10 pointer-events-none">
    <div className="flex items-center gap-1 bg-indigo-600/80 backdrop-blur-sm rounded-full px-1.5 py-0.5">
      <MapPin className="w-3 h-3 text-white" />
    </div>
  </div>
)}
```

---

### T07 — Verificación no-regresión

**Sin cambios de código.** Verificar que:
- `page.tsx` incluye `pin_data` en la query de fotos (el `select('*')` lo incluye automáticamente).
- `BitacoraClient` pasa `workspaceId` a `PhotoDetailModal` correctamente.
- El tipo `Photo` actualizado no produce errores TypeScript en componentes existentes.
- Build limpio: `npx tsc --noEmit` sin errores en src/.

## Decisiones tomadas

**Nombre del plano no se guarda en `pin_data`:** Se resuelve con un fetch client-side del nombre al abrir `PhotoDetailModal`. Evita datos desincronizados si el documento se renombra.

**Overlay transparent sobre iframe para capturar clic:** El iframe de R2 presigned URL es cross-origin, no emite eventos al padre. El div overlay con `cursor: crosshair` captura el clic desde React y calcula coordenadas relativas al contenedor. Única solución viable sin librerías externas de PDF.

**`page` siempre 1 en Fase 2:** Campo incluido en schema para compatibilidad con Fase 3 (selector de página). En esta fase siempre se guarda `1`.

**Filtro `is_current = true` en planos:** Solo versiones vigentes para evitar confusión. Si el plano pineado es reemplazado, el split-view cargará el documento anterior por su ID directo.

**MapPin siempre visible en PhotoCard:** No requiere hover. Los usuarios necesitan ver de un vistazo qué fotos están geolocalizadas.
