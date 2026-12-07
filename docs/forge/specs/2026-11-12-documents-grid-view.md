# Vista Grid de Documentos — Spec de Forge

**Proyecto:** Builtek
**Fecha:** 2026-11-12
**Branch:** forge/20261112-documents-grid-view
**Solicitado por:** usuario via Forge

## Objetivo

Reemplazar la vista por defecto del módulo `/documents` por una vista grid/tarjetas estilo Google Drive con thumbnails de PDFs renderizados client-side via PDF.js, manteniendo los tres modos de vista existentes como opciones secundarias.

## Features

1. Nuevo valor `'grid'` en el tipo y estado `sortMode` de `ProjectDetailView`, sumándose a los tres modos existentes (`discipline`, `folder`, `recent`).
2. El valor inicial de `sortMode` cambia de `'discipline'` a `'grid'`.
3. Cuarto botón en el toggle de vistas con ícono `LayoutGrid` (de lucide-react) que activa `sortMode === 'grid'`.
4. Layout grid: `grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3` — cards de ~160px de ancho.
5. Cada card tiene: área de thumbnail cuadrada (~120px de alto) con contenido centrado, overlay de acciones al hover, y footer con nombre truncado en dos líneas + tipo + tamaño.
6. PDFs con `storage_key`: thumbnail de la primera página renderizado via `pdfjs-dist` en un `<canvas>` offscreen, convertido a `<img>`. Solo se inicia el render cuando la card entra al viewport (`IntersectionObserver`).
7. Todos los demás tipos de archivo (DWG, DXF, XLSX, DOCX, etc.): muestra el componente `FileTypeIcon` existente centrado en el área de thumbnail.
8. Carpetas: card con ícono `Folder` azul (lucide-react, 48px) y nombre debajo. Se renderizan antes que los documentos en el grid.
9. Drag & drop: las cards del grid son `draggable` con los mismos handlers `onDragStart`/`onDragEnd`/`onDrop` que usa la vista lista. Las carpetas existentes actúan como drop targets.
10. Selección múltiple: checkbox en la esquina superior izquierda de cada card, siempre visible. Los botones ZIP y "Mover" se activan igual que en la vista lista.
11. Nueva API route `GET /api/documents/presign-read/[id]` que devuelve `{ url: string }` JSON (sin redirect) con URL presignada de R2 de 5 minutos, para que PDF.js pueda hacer range requests.

## Criterios de aceptacion

- [ ] Al navegar a `/documents` y seleccionar un proyecto, la vista inicial es grid sin acción del usuario.
- [ ] El toggle muestra 4 botones activos y funcionales: disciplina, carpetas, recientes, grid.
- [ ] En grid view, una pantalla `xl` muestra 6 columnas de cards.
- [ ] Un PDF con `storage_key` muestra el thumbnail de su primera página después de entrar al viewport (sin error de consola).
- [ ] Un PDF fuera del viewport inicial NO dispara ninguna petición de red hasta hacer scroll hasta él (verificable en DevTools Network).
- [ ] Un documento DWG muestra el `FileTypeIcon` con badge correspondiente, sin errores.
- [ ] Las carpetas del proyecto aparecen como cards antes que los documentos, con ícono de carpeta azul.
- [ ] Hacer click en una card de documento abre el `DocumentSlideOver` con los datos del documento.
- [ ] Arrastrar una card sobre una carpeta resalta la carpeta; soltar mueve el documento.
- [ ] Seleccionar 2+ documentos con checkbox hace aparecer los botones ZIP y "Mover".
- [ ] Los modos `discipline`, `folder` y `recent` siguen funcionando sin regresión visual ni funcional.
- [ ] `npm run build` completa sin errores TypeScript ni warnings de webpack por PDF.js worker.

## Fuera de alcance

- Thumbnails para imágenes (jpg, png, webp) — mostrar `FileTypeIcon`.
- Thumbnails para DWG — no renderizar DWG, mostrar `FileTypeIcon`.
- Persistencia del modo de vista en localStorage o base de datos.
- Vista grid en `ProjectsView` (pantalla raíz de selección de proyectos).
- Vista grid dentro del modo `folder` (`sortMode === 'folder'`).
- Paginación o virtualización del grid.

## Archivos a crear o modificar

| Archivo | Accion | Descripcion del cambio |
|---------|--------|----------------------|
| `src/app/(dashboard)/documents/DocumentsPanel.tsx` | Modificar | 1) Agregar `'grid'` al tipo de `sortMode`. 2) Cambiar el valor inicial de `useState` de `'discipline'` a `'grid'`. 3) Importar `LayoutGrid` desde lucide-react. 4) Agregar 4to botón en el toggle. 5) Agregar bloque `sortMode === 'grid'` en el JSX. 6) Importar `GridDocCard`. |
| `src/app/(dashboard)/documents/GridDocCard.tsx` | Crear | Componente `'use client'`. Props: `doc: Doc`, `onOpen: () => void`, `onSelect: () => void`, `isSelected: boolean`, `draggable: boolean`, `onDragStart: () => void`, `onDragEnd: () => void`. Si `doc.file_type === 'pdf'` y existe `storage_key`, renderiza `<PdfThumbnail docId={doc.id} />`, si no, `<FileTypeIcon fileType={doc.file_type} size={56} />`. |
| `src/app/(dashboard)/documents/PdfThumbnail.tsx` | Crear | Componente `'use client'`. Props: `docId: string`. Estados: `idle | loading | done | error`. `IntersectionObserver` inicia el render al entrar al viewport. Fetch a `/api/documents/presign-read/${docId}`, obtiene `{ url }`, configura worker via CDN jsdelivr, renderiza página 1 en canvas offscreen, convierte a data URL, muestra como `<img>`. En `error` muestra `FileTypeIcon` de fallback. |
| `src/app/api/documents/presign-read/[id]/route.ts` | Crear | `GET`. Autentica usuario. Busca `storage_key` del documento. Genera URL presignada con `GetObjectCommand` (sin `ResponseContentDisposition`) + `getSignedUrl` con `expiresIn: 300`. Devuelve `NextResponse.json({ url })`. |

## Stack y constraints

- Framework: Next.js 15 (App Router), React 19, TypeScript 5
- Dependencia nueva: `pdfjs-dist` — instalar con `npm install pdfjs-dist` (versión `^4.x`)
- Worker de PDF.js via CDN de jsdelivr: `https://cdn.jsdelivr.net/npm/pdfjs-dist@X.Y.Z/build/pdf.worker.min.mjs` (X.Y.Z = versión instalada). No bundlear con webpack.
- La URL presignada de R2 con `GetObjectCommand` sin `ResponseContentDisposition` permite range requests por defecto.
- `FileTypeIcon` en `src/components/ui/FileTypeIcon.tsx` — usar con `size={56}`.
- El tipo `Doc` y `DocFolder` están definidos en `DocumentsPanel.tsx`.
- lucide-react — `LayoutGrid` disponible.

## Decisiones tomadas

- **4to modo, no reemplazar `'recent'`:** `'recent'` tiene valor para usuarios que buscan el último documento subido.
- **API devuelve JSON, no redirect:** La ruta existente `view/[id]` devuelve 302. PDF.js no sigue redirects en su fetch interno. `presign-read/[id]` devuelve `{ url }` directamente.
- **Worker via CDN:** Bundlear el worker requiere config webpack custom que no existe en el proyecto y causaría problemas.
- **Grid muestra todos los docs del proyecto en plano:** Carpetas primero, luego documentos vigentes sin agrupar por disciplina — igual que `'recent'` pero en grid.
- **Checkbox siempre visible** en las cards del grid para facilitar selección múltiple.

## Orden de implementacion recomendado

1. Crear `src/app/api/documents/presign-read/[id]/route.ts`
2. Crear `src/app/(dashboard)/documents/PdfThumbnail.tsx`
3. Crear `src/app/(dashboard)/documents/GridDocCard.tsx` (sin thumbnail primero)
4. Modificar `DocumentsPanel.tsx`: 4to modo, botón toggle, bloque grid, default a `'grid'`
5. Conectar `PdfThumbnail` dentro de `GridDocCard` para PDFs
6. Verificar drag & drop end-to-end
