# Documents: Auto-carpetas de especialidad + Drill-down en grid + Fecha de versión — Spec de Forge

**Proyecto:** Builtek
**Fecha:** 2026-11-12
**Branch:** forge/20261112-documents-auto-folders-grid-drilldown
**Solicitado por:** usuario via Forge

## Objetivo

Mejorar la vista `/documents` con tres mejoras al grid view: auto-creación silenciosa de carpetas de especialidad al cargar un proyecto, navegación drill-down dentro de carpetas sin abandonar el grid, y fecha de versión visible en cada card de documento.

## Features

1. Al seleccionar un proyecto en `/documents`, verificar si existen carpetas de especialidad; si no, crearlas automáticamente con nombre completo y mover cada documento (con `folder_id === null`) a su carpeta correspondiente.
2. Hacer clic en una `GridFolderCard` en modo grid abre un drill-down inline mostrando el contenido de esa carpeta en el mismo grid, con breadcrumb y botón Atrás, sin cambiar `sortMode`.
3. Las `GridDocCard` muestran la fecha de versión en formato corto (`14 Oct. '26`) debajo del bloque tipo/tamaño.

## Criterios de aceptación

### Feature 1 — Auto-carpetas de especialidad

- [ ] Un `useEffect` con dependencia `[project.id]` en `ProjectDetailView` dispara la auto-creación al montar o cambiar de proyecto.
- [ ] Se protege con un `useRef<string>` (`lastAutoCreatedProject`) para no ejecutarse dos veces en StrictMode.
- [ ] Llama a un nuevo Server Action `ensureSpecialtyFolders(projectId, workspaceId)` que: (a) consulta docs del proyecto con specialty join, (b) obtiene carpetas existentes, (c) crea carpetas faltantes, (d) mueve docs sin `folder_id` a su carpeta.
- [ ] Resolución de nombre completo: primero `d.specialty.name` del join; si no, constante `SPECIALTY_NAME_MAP`; si tampoco, usa el code como nombre.
- [ ] `SPECIALTY_NAME_MAP` contiene: AARQ→Arquitectura, EEST→Estructuras, ESTR→Estructuras, HIDR→Hidráulica, INST→Instalaciones, ELEC→Eléctrico, MECA→Mecánico, VIAL→Vialidades, TOPO→Topografía, GEOT→Geotecnia, GEOM→Geométrico, AMBI→Ambiental, SEGU→Seguridad, CIVI→Civil.
- [ ] Solo carpetas raíz del proyecto activo (no subproyectos).
- [ ] No se crea duplicado si ya existe carpeta con mismo `specialty_code` para ese `project_id`.
- [ ] Solo se mueven docs con `folder_id === null`; docs ya en carpeta no se tocan.
- [ ] Docs sin specialty quedan sin mover.
- [ ] State local `folders` se actualiza optimisticamente; tras movimientos se llama `router.refresh()`.
- [ ] Proceso silencioso, no bloquea UI.

### Feature 2 — Drill-down en grid

- [ ] Nuevo estado `const [gridDrillFolder, setGridDrillFolder] = useState<DocFolder | null>(null)` en `ProjectDetailView`.
- [ ] El `onClick` de `GridFolderCard` en bloque `sortMode === 'grid'` llama `setGridDrillFolder(folder)` en lugar de `setSortMode('folder')`.
- [ ] Cuando `sortMode === 'grid'` y `gridDrillFolder !== null`: muestra breadcrumb `Documentos › <folder.name>` + botón `← Atrás` que ejecuta `setGridDrillFolder(null)`, y solo muestra docs con `doc.folder_id === gridDrillFolder.id` (sin carpetas).
- [ ] Cuando `sortMode === 'grid'` y `gridDrillFolder === null`: comportamiento normal (carpetas + docs sin folder_id).
- [ ] Los botones del toggle limpian `gridDrillFolder` antes de cambiar el modo.
- [ ] `useEffect([project.id])` resetea `gridDrillFolder` a `null` al cambiar de proyecto.
- [ ] Docs en drill-down mantienen: checkbox, clic para SlideOver, drag & drop.

### Feature 3 — Fecha de versión en cards

- [ ] `GridDocCard` acepta nueva prop opcional `versionDate?: string | null`.
- [ ] Si presente, se muestra en el footer debajo del bloque tipo/tamaño.
- [ ] Formato: `14 Oct. '26` — día sin cero inicial, mes 3 letras español con punto, año con apóstrofo. Ejemplos: `3 Mar. '26`, `28 Nov. '25`.
- [ ] Helper `formatVersionDate(dateStr: string): string` en `GridDocCard.tsx`.
- [ ] Texto con estilo `text-[9px] text-slate-400`.
- [ ] En `DocumentsPanel.tsx` se pasa `versionDate={doc.emission_date ?? doc.created_at}` al `GridDocCard`.

## Fuera de alcance

- Modificar `sortMode === 'folder'` (lista de carpetas) — sin cambios.
- Drill-down anidado.
- Mostrar conteo de documentos en `GridFolderCard`.
- Auto-creación para subproyectos.
- Carpeta "Sin especialidad".
- Auto-creación en modos `discipline`, `recent` o `folder`.
- Cambios de schema de base de datos.

## Archivos a modificar

| Archivo | Accion | Descripcion |
|---------|--------|-------------|
| `src/app/(dashboard)/documents/actions.ts` | Modificar | Agregar `SPECIALTY_NAME_MAP` y Server Action `ensureSpecialtyFolders` |
| `src/app/(dashboard)/documents/DocumentsPanel.tsx` | Modificar | Estado `gridDrillFolder`, `useEffect` auto-carpetas, lógica drill-down, prop `versionDate` a GridDocCard |
| `src/app/(dashboard)/documents/GridDocCard.tsx` | Modificar | Prop `versionDate`, helper `formatVersionDate`, render fecha en footer |

## Decisiones técnicas

- **Nombre de carpeta desde datos ya cargados:** `doc.specialty.name` del join existente en el `Doc` del estado; `SPECIALTY_NAME_MAP` como fallback; code raw si ninguno aplica.
- **`ensureSpecialtyFolders` como Server Action:** reutiliza `createDocumentFolder` y `moveDocumentToFolder` ya existentes con su lógica de Supabase y `revalidatePath`.
- **No existe `updated_at` en `documents`:** usar `emission_date` (fecha AEC) con fallback a `created_at`.
- **Drill-down como estado separado:** `gridDrillFolder` no toca `sortMode` — más conservador, evita romper el toggle existente.

## Orden de implementación recomendado

1. Feature 3 (fecha en cards) — más pequeña, sin dependencias
2. Feature 2 (drill-down en grid) — solo `DocumentsPanel.tsx`, sin backend
3. Feature 1 (auto-carpetas) — Server Action + `useEffect` + optimistic update
