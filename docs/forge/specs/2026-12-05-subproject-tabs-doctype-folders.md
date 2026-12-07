# Subproject Tabs + DocType Folders — Spec de Forge

**Proyecto:** Builtek
**Fecha:** 2026-12-05
**Branch:** forge/20261205-subproject-tabs-doctype-folders
**Solicitado por:** usuario via Forge

## Objetivo

Reemplazar el grid de cards de subproyectos en `/documents` por tabs horizontales scrollables y agregar una navegación jerárquica por tipo de documento dentro de cada proyecto/subproyecto, reduciendo el consumo de espacio vertical y haciendo explícita la estructura documental.

## Features

1. Tabs horizontales scrollables de subproyectos que reemplazan el grid de cards, con tab "General" siempre como primer ítem, tab activo resaltado en azul, y scroll horizontal automático cuando hay muchos subproyectos.
2. Banner azul de estructura activa que aparece debajo de los tabs cuando el tab seleccionado no es "General", mostrando nombre del subproyecto, conteo de documentos activos, y botón para volver al General.
3. Carpetas virtuales por tipo de documento generadas dinámicamente a partir de los valores distintos de `doc_type` presentes en los documentos del proyecto/subproyecto activo, usando `TIPO_DOC_DEFAULT` de `utils.ts` para resolver el nombre legible del code.
4. Dentro de la carpeta tipo "Plano" (code `PLA`), dos subcarpetas fijas: "PDFs" (docs con `file_type = 'pdf'` o `file_type` null/desconocido) y "DWGs" (docs con `file_type = 'dwg'` o `'dxf'`).

## Criterios de aceptación

- [ ] Cuando un proyecto raíz tiene subproyectos, el área de subproyectos muestra una fila de chips/tabs horizontal en lugar del grid de cards; el grid de cards desaparece.
- [ ] El tab "General" siempre es el primero. Al seleccionarlo, los documentos mostrados son los del proyecto raíz solamente (filtrando por `project_id` del raíz).
- [ ] Al seleccionar un tab de subproyecto, los documentos se filtran por el `project_id` de ese subproyecto.
- [ ] La fila de tabs tiene `overflow-x: auto` y no hace wrap; en pantallas pequeñas es scrollable horizontalmente sin que aparezca scrollbar de página.
- [ ] El tab activo tiene fondo `#00C2FF` (azul del design system) con texto blanco; los tabs inactivos son chips neutros con hover suave.
- [ ] Cuando el tab activo es un subproyecto (no "General"), aparece un banner azul debajo de los tabs con: nombre del subproyecto, conteo de documentos activos, y botón "Volver al General".
- [ ] En la vista de documentos, antes de mostrar los documentos filtrados, se renderiza una capa de carpetas virtuales por tipo de documento con los tipos presentes en el conjunto filtrado actual.
- [ ] Al hacer clic en una carpeta de tipo de documento, se aplica el filtro `filterDocType` a ese code (ej. `'PLA'`); la vista muestra los documentos de ese tipo y actualiza el breadcrumb.
- [ ] Al hacer clic en la carpeta tipo "Plano" (`PLA`), se muestran dos subcarpetas: "PDFs" y "DWGs", antes de los documentos.
- [ ] Al hacer clic en "PDFs", se muestran solo los documentos con `file_type = 'pdf'` o `file_type` null/desconocido dentro del tipo `PLA`.
- [ ] Al hacer clic en "DWGs", se muestran solo los documentos con `file_type = 'dwg'` o `file_type = 'dxf'` dentro del tipo `PLA`.
- [ ] Si un `doc_type` no existe en `TIPO_DOC_DEFAULT`, la carpeta usa el code tal cual como label de nombre.
- [ ] Si no hay documentos de un tipo dado, la carpeta de ese tipo no se renderiza.
- [ ] Existe un mecanismo de "subir un nivel" (botón o breadcrumb clicable) para salir de la carpeta virtual de tipo y volver a la vista de todas las carpetas de tipo.
- [ ] Cuando el proyecto raíz no tiene subproyectos, la fila de tabs no se renderiza.
- [ ] El formulario de creación de subproyecto sigue existiendo; se mueve a debajo de los tabs de subproyectos.

## Fuera de alcance

- Renombrar, reordenar o eliminar carpetas virtuales de tipo de documento.
- Persistir el tab activo o la carpeta activa en la URL.
- Crear subcarpetas PDFs/DWGs para tipos de documento distintos de `PLA`.
- Modificar la lógica de carpetas manuales (`DocFolder`, drag-and-drop).
- Modificar `GridDocCard` o `GridFolderCard`.
- Cambiar los filtros existentes `filterStatus`, `filterSpecialty`.
- Cambiar el tab switcher "Documentos / Métricas / Brief".

## Archivos a crear o modificar

| Archivo | Accion | Descripcion |
|---------|--------|-------------|
| `src/app/(dashboard)/documents/DocumentsPanel.tsx` | Modificar | Reemplazar bloque cards subproyectos por `<SubprojectTabs>`. Agregar estado `activeSubId`. Agregar `<SubprojectBanner>` condicional. Agregar estados `filterDocTypeFolder` y `filterPlanoFormat`. Renderizar `<DocTypeFolders>`. |
| `src/app/(dashboard)/documents/SubprojectTabs.tsx` | Crear | Fila scrollable de chips. Tab "General" = onSelect(null). Chips subproyectos = onSelect(sub.id). |
| `src/app/(dashboard)/documents/SubprojectBanner.tsx` | Crear | Banner azul con nombre, conteo de docs y botón "Volver al General". |
| `src/app/(dashboard)/documents/DocTypeFolders.tsx` | Crear | Carpetas virtuales por doc_type. Subcarpetas PDFs/DWGs dentro de PLA. Breadcrumb para subir un nivel. |

## Notas de implementación

- Tipo `Project` importado de `@/types`
- `TIPO_DOC_DEFAULT` importado de `./utils` para resolver nombres legibles
- Tipo `Doc` definido localmente en `DocumentsPanel.tsx`; pasarlo como prop array a los nuevos componentes
- Colores: azul activo `#00C2FF`, banner bg `bg-blue-50 border border-blue-200`, texto oscuro `#1A2744`
- Todos los componentes nuevos son `'use client'`
- No agregar dependencias nuevas

## Decisiones tomadas

- Tab "General" filtra solo el proyecto raíz, no el pool combinado raíz+subproyectos
- Los tabs son filtrado in-place, no navegación a otro proyecto activo (el prop `onSelectSub` existente sigue funcionando)
- Estado de tabs en `ProjectDetailView`, no en el padre
- `file_type` null o desconocido va a "PDFs" dentro de Plano (conservador, evita documentos huérfanos)
- Tipos de doc no en catálogo se muestran con el code como label (transparencia sobre los datos reales)
