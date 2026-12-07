'use server'

import { createClient } from '@/lib/supabase/server'
import { createClient as createAdmin } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { parseDocKey } from './utils'
import { logActivity } from '@/lib/activity'
import { DeleteObjectCommand } from '@aws-sdk/client-s3'
import { getR2Client, R2_BUCKET, r2IsConfigured } from '@/lib/r2/client'

async function deleteFromR2(storageKey: string | null) {
  if (!storageKey || !r2IsConfigured()) return
  try {
    await getR2Client().send(new DeleteObjectCommand({
      Bucket: R2_BUCKET(),
      Key:    storageKey,
    }))
  } catch (e) {
    console.error('[R2] Error al eliminar objeto:', storageKey, e)
  }
}

function getAdminClient() {
  return createAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

async function getUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  return { supabase, user }
}

export async function checkDocumentDuplicate(data: {
  workspace_id: string
  project_id:   string
  doc_type:     string
  specialty_code: string
  doc_view:     string
  identificador: string
  file_type:    string
}): Promise<{
  exists: boolean
  doc?: { id: string; version_number: number; file_name: string | null; display_name: string | null; doc_key: string | null; emission_date: string | null; author: string | null; uploader: { full_name: string | null; initials: string | null } | null }
  crossFormat?: boolean
  crossFormatDoc?: { id: string; doc_key: string | null; file_name: string | null; display_name: string | null; file_type: string | null; version_number: number | null; emission_date: string | null; author: string | null; uploader: { full_name: string | null; initials: string | null } | null }
}> {
  await getUser()
  const admin = getAdminClient()

  const { data: troncalRow } = await admin
    .from('mic_nomenclatures')
    .select('code')
    .eq('workspace_id', data.workspace_id)
    .eq('segment', 'TRONCAL')
    .limit(1)
    .maybeSingle()

  const troncal = troncalRow?.code
  if (!troncal) return { exists: false }

  let structureTypeCode: string | null = null
  const { data: projectRow } = await admin
    .from('projects')
    .select('structure_type_id')
    .eq('id', data.project_id)
    .maybeSingle()

  if (projectRow?.structure_type_id) {
    const { data: stRow } = await admin
      .from('structure_types')
      .select('code')
      .eq('id', projectRow.structure_type_id)
      .maybeSingle()
    structureTypeCode = stRow?.code ?? null
  }

  const docKey = structureTypeCode
    ? `${troncal}-${structureTypeCode}-${data.identificador}-${data.doc_type}-${data.specialty_code}-${data.doc_view}`
    : `${troncal}-${data.identificador}-${data.doc_type}-${data.specialty_code}-${data.doc_view}`

  const { data: existing } = await admin
    .from('documents')
    .select('id, version_number, file_name, display_name, doc_key, name, status, file_type, emission_date, author, uploader:profiles!documents_uploaded_by_fkey(full_name, initials)')
    .eq('workspace_id', data.workspace_id)
    .eq('doc_key', docKey)
    .eq('file_type', data.file_type)
    .eq('is_current', true)
    .maybeSingle()

  if (existing) return { exists: true, doc: existing as any }

  // Si no encontramos mismo formato, buscamos distinto formato con mismo doc_key
  const { data: crossDoc } = await admin
    .from('documents')
    .select('id, version_number, file_name, display_name, doc_key, file_type, emission_date, author, uploader:profiles!documents_uploaded_by_fkey(full_name, initials)')
    .eq('workspace_id', data.workspace_id)
    .eq('doc_key', docKey)
    .neq('file_type', data.file_type)
    .eq('is_current', true)
    .maybeSingle()

  if (crossDoc) return { exists: false, crossFormat: true, crossFormatDoc: crossDoc as any }

  return { exists: false }
}

export async function saveDocument(data: {
  project_id:     string
  workspace_id:   string
  specialty_id:   string | null
  specialty_code: string | null
  identificador:  string | null
  file_name:      string
  display_name:  string | null
  emission_date: string | null
  author:        string
  company_id:    string | null
  notes:         string | null
  storage_key:   string
  file_type:     string
  file_size:     number
  doc_view:      string | null
  doc_element:   string | null
  doc_type:      string | null
  mic_version:   'V0' | 'V1' | null
}) {
  const { user } = await getUser()
  const admin = getAdminClient()

  // Detectar número de versión desde filename (solo como hint, no determina doc_key)
  const parsed = parseDocKey(data.file_name)

  const autoDocView: string | null = data.doc_view || null

  let previousVersionId: string | null = null
  let newVersionNumber = 1
  let constructedDocKey: string | null = null

  if (data.doc_type && data.specialty_code && data.doc_view && data.identificador) {
    // Construir doc_key SIEMPRE desde selecciones del formulario — el filename nunca overrides esto
    const { data: troncalRow } = await admin
      .from('mic_nomenclatures')
      .select('code')
      .eq('workspace_id', data.workspace_id)
      .eq('segment', 'TRONCAL')
      .limit(1)
      .maybeSingle()

    const troncal = troncalRow?.code

    // Obtener el código del tipo de estructura del proyecto (si tiene structure_type_id)
    let structureTypeCode: string | null = null
    const { data: projectRow } = await admin
      .from('projects')
      .select('structure_type_id')
      .eq('id', data.project_id)
      .maybeSingle()

    if (projectRow?.structure_type_id) {
      const { data: stRow } = await admin
        .from('structure_types')
        .select('code')
        .eq('id', projectRow.structure_type_id)
        .maybeSingle()
      structureTypeCode = stRow?.code ?? null
    }

    if (troncal) {
      constructedDocKey = structureTypeCode
        ? `${troncal}-${structureTypeCode}-${data.identificador}-${data.doc_type}-${data.specialty_code}-${data.doc_view}`
        : `${troncal}-${data.identificador}-${data.doc_type}-${data.specialty_code}-${data.doc_view}`

      // Buscar versión existente del mismo plano y mismo tipo de archivo
      const { data: existing } = await admin
        .from('documents')
        .select('id, version_number')
        .eq('workspace_id', data.workspace_id)
        .eq('doc_key', constructedDocKey)
        .eq('file_type', data.file_type)
        .eq('is_current', true)
        .maybeSingle()

      if (existing) {
        previousVersionId = existing.id
        newVersionNumber  = (existing.version_number ?? 0) + 1
        await admin.from('documents').update({
          is_current: false,
          doc_status: 'archived',
        }).eq('id', existing.id)
      } else if (parsed) {
        // Usar el número de versión del filename como hint (ej. 0001 → 1)
        newVersionNumber = parsed.version_number
      }
    }
  } else if (parsed) {
    // Fallback: usar doc_key del filename solo cuando el formulario está incompleto
    const { data: existing } = await admin
      .from('documents')
      .select('id, version_number')
      .eq('workspace_id', data.workspace_id)
      .eq('doc_key', parsed.doc_key)
      .eq('file_type', data.file_type)   // FIX: filtrar por file_type
      .eq('is_current', true)
      .maybeSingle()

    if (existing) {
      previousVersionId = existing.id
      newVersionNumber  = (existing.version_number ?? 0) + 1
      await admin.from('documents').update({
        is_current: false,
        doc_status: 'archived',
      }).eq('id', existing.id)
    } else {
      newVersionNumber = parsed.version_number  // FIX: solo cuando no hay existente
    }
  }

  // Generar ref_code con formato {EXT}-P{PROJ_NUM}-{SEQ}
  const fileExt = data.file_name.split('.').pop() || 'file'
  const { data: refCode } = await admin.rpc('generate_doc_ref', {
    p_project_id: data.project_id,
    p_file_ext:   fileExt,
  })

  // Nombre automático: si se construyó doc_key desde dropdowns y no hay display_name, usar el ID Builtek
  const builtekId = constructedDocKey
    ? `${constructedDocKey}-${String(newVersionNumber).padStart(4, '0')}`
    : null

  // Insertar nueva versión
  const { data: inserted, error } = await admin.from('documents').insert({
    project_id:       data.project_id,
    workspace_id:     data.workspace_id,
    specialty_id:     data.specialty_id,
    specialty_code:   data.specialty_code || null,
    name:             data.display_name || builtekId || data.file_name,
    file_name:        data.file_name,
    display_name:     data.display_name || builtekId || null,
    emission_date:    data.emission_date,
    author:           data.author,
    company_id:       data.company_id,
    notes:            data.notes,
    storage_key:      data.storage_key,
    file_url:         data.storage_key,
    file_type:        data.file_type,
    file_size:        data.file_size,
    version:          newVersionNumber,
    doc_key:          constructedDocKey ?? parsed?.doc_key ?? null,
    version_number:   constructedDocKey ? newVersionNumber : (parsed?.version_number ?? null),
    is_current:       true,
    status:           'draft',
    doc_status:       'active',
    uploaded_by:      user.id,
    embedding_status: 'pending',
    ref_code:         refCode as string ?? null,
    doc_view:         autoDocView,
    doc_element:      data.doc_element || null,
    doc_type:         data.doc_type || null,
    mic_version:      data.mic_version || 'V0',
  }).select('id').single()

  if (error) return { error: error.message }

  // Enlazar versión anterior con la nueva (superseded_by)
  if (previousVersionId && inserted?.id) {
    await admin.from('documents').update({
      superseded_by: inserted.id,
    }).eq('id', previousVersionId)
  }

  if (inserted?.id) {
    logActivity({ workspace_id: data.workspace_id, user_id: user.id, action: 'document_upload', entity_type: 'document', entity_id: inserted.id, entity_name: data.file_name, metadata: { project_id: data.project_id, version: newVersionNumber } })
  }

  revalidatePath('/documents')
  return {
    success:          true,
    archivedPrevious: !!previousVersionId,
    versionNumber:    newVersionNumber,
  }
}

// Elimina la versión actual y restaura la anterior como is_current = true (solo owner)
export async function deleteDocumentVersion(docId: string) {
  await getUser()
  const admin = getAdminClient()

  // Obtener doc actual
  const { data: doc } = await admin
    .from('documents')
    .select('storage_key, doc_key, workspace_id, version_number, is_current')
    .eq('id', docId)
    .single()

  if (!doc) return { error: 'Documento no encontrado' }
  if (!doc.is_current) return { error: 'Solo se puede eliminar la versión actual' }

  // Borrar de R2
  await deleteFromR2(doc.storage_key)

  // Borrar el registro
  const { error } = await admin.from('documents').delete().eq('id', docId)
  if (error) return { error: error.message }

  // Si tiene doc_key, restaurar la versión anterior como is_current
  if (doc.doc_key) {
    const { data: prev } = await admin
      .from('documents')
      .select('id')
      .eq('workspace_id', doc.workspace_id)
      .eq('doc_key', doc.doc_key)
      .eq('is_current', false)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (prev) {
      await admin.from('documents').update({
        is_current: true,
        doc_status: 'active',
      }).eq('id', prev.id)
    }
  }

  revalidatePath('/documents')
  revalidatePath('/admin')
  return { success: true }
}

export async function deleteArchivedVersion(docId: string) {
  await getUser()
  const admin = getAdminClient()
  const { data: doc } = await admin
    .from('documents')
    .select('storage_key, is_current')
    .eq('id', docId)
    .single()
  if (!doc) return { error: 'Documento no encontrado' }
  if (doc.is_current) return { error: 'Usa la otra acción para eliminar la versión actual' }
  await deleteFromR2(doc.storage_key)
  const { error } = await admin.from('documents').delete().eq('id', docId)
  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

export async function getDocumentVersions(docKey: string, workspaceId: string) {
  const { supabase } = await getUser()
  const { data, error } = await supabase
    .from('documents')
    .select('id, file_name, version_number, status, doc_status, is_current, emission_date, uploaded_by, created_at, uploader:profiles!documents_uploaded_by_fkey(full_name, initials)')
    .eq('workspace_id', workspaceId)
    .eq('doc_key', docKey)
    .order('version_number', { ascending: false })

  if (error) return { error: error.message }
  return { data }
}

export async function updateDocumentStatus(docId: string, status: string) {
  await getUser()
  const admin = getAdminClient()
  const { error } = await admin.from('documents').update({ status }).eq('id', docId)
  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

// Soft delete: solicita borrado en lugar de eliminar directamente
export async function requestDeleteDocument(docId: string, reason?: string) {
  const { user } = await getUser()
  const admin = getAdminClient()

  // Marcar doc como pending_delete
  await admin.from('documents').update({ doc_status: 'pending_delete' }).eq('id', docId)

  // Crear solicitud de borrado para que admin apruebe
  const { error } = await admin.from('delete_requests').insert({
    document_id:  docId,
    requested_by: user.id,
    reason:       reason || null,
    status:       'pending',
  })

  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

export async function deleteDocument(docId: string) {
  await getUser()
  const admin = getAdminClient()
  const { data: doc } = await admin.from('documents').select('storage_key').eq('id', docId).single()
  const { error } = await admin.from('documents').delete().eq('id', docId)
  if (error) return { error: error.message }
  await deleteFromR2(doc?.storage_key ?? null)
  revalidatePath('/documents')
  return { success: true }
}

export async function approveDeleteRequest(requestId: string, docId: string) {
  const { user } = await getUser()
  const admin = getAdminClient()

  // Obtener storage_key antes de marcar como deleted
  const { data: doc } = await admin.from('documents').select('storage_key').eq('id', docId).single()

  await admin.from('delete_requests').update({
    status:      'approved',
    reviewed_by: user.id,
    reviewed_at: new Date().toISOString(),
  }).eq('id', requestId)

  await admin.from('documents').update({ doc_status: 'deleted' }).eq('id', docId)

  // Eliminar el archivo físico de R2
  await deleteFromR2(doc?.storage_key ?? null)

  revalidatePath('/documents')
  return { success: true }
}

export async function rejectDeleteRequest(requestId: string, docId: string, note: string) {
  const { user } = await getUser()
  const admin = getAdminClient()

  await admin.from('delete_requests').update({
    status:      'rejected',
    reviewed_by: user.id,
    reviewed_at: new Date().toISOString(),
    review_note: note,
  }).eq('id', requestId)

  await admin.from('documents').update({ doc_status: 'active' }).eq('id', docId)

  revalidatePath('/documents')
  return { success: true }
}

// ── Flujo de aprobación ELAB → REV → APR ─────────────────────────────────────

export async function submitForReview(docId: string) {
  const { user } = await getUser()
  const admin = getAdminClient()
  const { error } = await admin.from('documents').update({
    status:               'review',
    review_requested_by:  user.id,
    review_requested_at:  new Date().toISOString(),
    rejection_note:       null,
  }).eq('id', docId)
  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

export async function approveDocument(docId: string) {
  const { user } = await getUser()
  const admin = getAdminClient()
  const { error } = await admin.from('documents').update({
    status:      'approved',
    approved_by: user.id,
    approved_at: new Date().toISOString(),
  }).eq('id', docId)
  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

export async function rejectDocument(docId: string, note: string) {
  const { user } = await getUser()
  const admin = getAdminClient()
  const { error } = await admin.from('documents').update({
    status:         'rejected',
    rejection_note: note || null,
    approved_by:    null,
    approved_at:    null,
  }).eq('id', docId)
  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

// ── Comentarios de control de cambios ─────────────────────────────────────────

export async function addDocumentComment(documentId: string, workspaceId: string, content: string) {
  const { user } = await getUser()
  const admin = getAdminClient()
  const trimmed = content.trim()

  const { error } = await admin.from('document_comments').insert({
    document_id:  documentId,
    workspace_id: workspaceId,
    user_id:      user.id,
    content:      trimmed,
  })
  if (error) return { error: error.message }

  // Notify workspace about the new comment
  const [docRes, authorRes] = await Promise.all([
    admin.from('documents').select('name, display_name, doc_key').eq('id', documentId).single(),
    admin.from('profiles').select('full_name').eq('id', user.id).single(),
  ])
  const docName    = docRes.data?.display_name || docRes.data?.doc_key || docRes.data?.name || 'un documento'
  const authorName = authorRes.data?.full_name ?? 'Alguien'
  const snippet    = trimmed.length > 120 ? trimmed.slice(0, 120) + '…' : trimmed

  await admin.from('workspace_messages').insert({
    workspace_id: workspaceId,
    sender_id:    null,
    type:         'system',
    content:      `📄 ${authorName} comentó en "${docName}": "${snippet}"`,
    metadata:     { action: 'comment', entity_type: 'document', entity_id: documentId, doc_name: docName },
  })

  return { success: true }
}

export async function deleteDocumentComment(commentId: string) {
  await getUser()
  const admin = getAdminClient()
  const { error } = await admin.from('document_comments').delete().eq('id', commentId)
  if (error) return { error: error.message }
  return { success: true }
}

// ── Portada de proyecto ───────────────────────────────────────────────────────

export async function updateProjectCover(projectId: string, storageKey: string) {
  await getUser()
  const admin = getAdminClient()
  const { error } = await admin.from('projects').update({ cover_image_url: storageKey }).eq('id', projectId)
  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

// ── Links compartidos por documento (24h) ────────────────────────────────────

export async function createDocumentShare(docId: string, workspaceId: string) {
  const { user } = await getUser()
  const admin = getAdminClient()

  const { data: doc } = await admin
    .from('documents')
    .select('doc_key')
    .eq('id', docId)
    .single()

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()

  const { data, error } = await admin
    .from('document_shares')
    .insert({
      document_id:  docId,
      doc_key:      doc?.doc_key ?? null,
      workspace_id: workspaceId,
      expires_at:   expiresAt,
      created_by:   user.id,
    })
    .select('token')
    .single()

  if (error) return { error: error.message }
  return { token: data.token }
}

// ── Renombrar documento ───────────────────────────────────────────────────────

export async function renameDocument(docId: string, displayName: string) {
  await getUser()
  const admin = getAdminClient()
  const trimmed = displayName.trim()
  if (!trimmed) return { error: 'El nombre no puede estar vacío' }

  const { error } = await admin
    .from('documents')
    .update({ display_name: trimmed, name: trimmed })
    .eq('id', docId)

  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

// ── Edición de metadatos de documento ────────────────────────────────────────

export async function updateDocumentMeta(docId: string, data: {
  doc_type:      string | null
  doc_view:      string | null
  doc_element:   string | null
  mic_version:   'V0' | 'V1' | null
  emission_date: string | null
  notes:         string | null
  author:        string | null
  sheet_count:   number
}) {
  await getUser()
  const admin = getAdminClient()

  const { error } = await admin
    .from('documents')
    .update({
      doc_type:      data.doc_type      || null,
      doc_view:      data.doc_view      || null,
      doc_element:   data.doc_element   || null,
      mic_version:   data.mic_version   || 'V0',
      emission_date: data.emission_date || null,
      notes:         data.notes         || null,
      author:        data.author        || null,
      sheet_count:   Math.max(1, Math.floor(data.sheet_count || 1)),
    })
    .eq('id', docId)

  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

// ── Edición rápida de proyecto (frente + tipo) ────────────────────────────────

export async function updateProjectClassification(projectId: string, data: {
  name:           string
  frente:         string | null
  project_type:   string | null
  chainage_start: number | null
  chainage_end:   number | null
}) {
  await getUser()
  const admin = getAdminClient()
  const { error } = await admin.from('projects').update({
    name:           data.name,
    frente:         data.frente || null,
    project_type:   data.project_type || null,
    chainage_start: data.chainage_start,
    chainage_end:   data.chainage_end,
  }).eq('id', projectId)
  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

// ── Subproyectos ──────────────────────────────────────────────────────────────

export async function createSubproject(data: {
  workspace_id:      string
  parent_project_id: string
  name:              string
  description:       string | null
  project_type?:     string | null
}) {
  await getUser()
  const admin = getAdminClient()

  // Auto-asignar builtek_id: padre.N (ej: 0020 → 0020.1, 0020.2...)
  const { data: parent } = await admin
    .from('projects')
    .select('builtek_id')
    .eq('id', data.parent_project_id)
    .single()

  let builtek_id: string | null = null
  if (parent?.builtek_id) {
    const { count } = await admin
      .from('projects')
      .select('id', { count: 'exact', head: true })
      .eq('parent_project_id', data.parent_project_id)
    builtek_id = `${parent.builtek_id}.${(count ?? 0) + 1}`
  }

  const { error } = await admin.from('projects').insert({
    workspace_id:      data.workspace_id,
    parent_project_id: data.parent_project_id,
    name:              data.name.trim(),
    description:       data.description,
    project_type:      data.project_type || null,
    status:            'active',
    builtek_id,
  })
  if (error) return { error: error.message }
  revalidatePath('/documents')
  return { success: true }
}

// ── Reemplazo manual de documento ─────────────────────────────────────────────

export async function replaceDocument(data: {
  old_doc_id:    string
  workspace_id:  string
  project_id:    string
  specialty_id:  string | null
  file_name:     string
  display_name:  string | null
  emission_date: string | null
  author:        string
  company_id:    string | null
  notes:         string | null
  storage_key:   string
  file_type:     string
  file_size:     number
}) {
  const { user } = await getUser()
  const admin = getAdminClient()

  const { data: oldDoc } = await admin
    .from('documents')
    .select('id, doc_key, version_number, folder_id')
    .eq('id', data.old_doc_id)
    .single()

  if (!oldDoc) return { error: 'Documento no encontrado' }

  // Para docs sin nomenclatura AEC generar clave man-{id_corto}
  let docKey = oldDoc.doc_key
  let newVersionNumber = (oldDoc.version_number ?? 1) + 1

  if (!docKey) {
    docKey = `man-${data.old_doc_id.slice(0, 8)}`
    newVersionNumber = 2
    await admin.from('documents').update({
      doc_key: docKey,
      version_number: 1,
    }).eq('id', data.old_doc_id)
  }

  // Archivar versión anterior
  await admin.from('documents').update({
    is_current: false,
    doc_status: 'archived',
  }).eq('id', data.old_doc_id)

  // Generar ref_code
  const fileExt2 = data.file_name.split('.').pop() || 'file'
  const { data: refCode2 } = await admin.rpc('generate_doc_ref', {
    p_project_id: data.project_id,
    p_file_ext:   fileExt2,
  })

  // Insertar nueva versión
  const { data: inserted, error } = await admin.from('documents').insert({
    project_id:       data.project_id,
    workspace_id:     data.workspace_id,
    specialty_id:     data.specialty_id,
    name:             data.display_name || data.file_name,
    file_name:        data.file_name,
    display_name:     data.display_name,
    emission_date:    data.emission_date,
    author:           data.author,
    company_id:       data.company_id,
    notes:            data.notes,
    storage_key:      data.storage_key,
    file_url:         data.storage_key,
    file_type:        data.file_type,
    file_size:        data.file_size,
    folder_id:        oldDoc.folder_id ?? null,
    version:          newVersionNumber,
    doc_key:          docKey,
    version_number:   newVersionNumber,
    is_current:       true,
    status:           'draft',
    doc_status:       'active',
    ref_code:         refCode2 as string ?? null,
    uploaded_by:      user.id,
    embedding_status: 'pending',
  }).select('id').single()

  if (error) return { error: error.message }

  if (inserted?.id) {
    await admin.from('documents').update({
      superseded_by: inserted.id,
    }).eq('id', data.old_doc_id)
  }

  revalidatePath('/documents')
  return { success: true }
}

// ── Specialty name fallback map — interno, no exportar desde 'use server' ─────

const SPECIALTY_NAME_MAP: Record<string, string> = {
  // Códigos largos (4 letras)
  AARQ: 'Arquitectura',
  EEST: 'Estructuras',
  ESTR: 'Estructuras',
  HIDR: 'Hidráulica',
  INST: 'Instalaciones',
  ELEC: 'Eléctrico',
  MECA: 'Mecánico',
  VIAL: 'Vialidades',
  TOPO: 'Topografía',
  GEOT: 'Geotecnia',
  GEOM: 'Geométrico',
  AMBI: 'Ambiental',
  SEGU: 'Seguridad',
  CIVI: 'Civil',
  // Códigos cortos (3 letras) — presentes en doc_key
  ARQ:  'Arquitectura',
  EST:  'Estructuras',
  HID:  'Hidráulica',
  INS:  'Instalaciones',
  ELE:  'Eléctrico',
  MEC:  'Mecánico',
  VIA:  'Vialidades',
  TOP:  'Topografía',
  GEO:  'Geotecnia',
  AMB:  'Ambiental',
  SEG:  'Seguridad',
  CIV:  'Civil',
}

/** Extrae el código de especialidad del doc_key (segmento índice 3: TMQ-0001-PLA-AARQ-...) */
function specCodeFromDocKey(docKey: string | null): string | null {
  if (!docKey) return null
  const parts = docKey.split('-')
  return parts[3] ?? null
}

// ── Document Folders ──────────────────────────────────────────────────────────

export async function createDocumentFolder(data: {
  project_id:     string
  specialty_code: string | null
  name:           string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')
  const { data: folder, error } = await supabase
    .from('document_folders')
    .insert({ ...data, created_by: user.id })
    .select()
    .single()
  if (error) throw error
  revalidatePath('/documents')
  return folder as { id: string; name: string; specialty_code: string; project_id: string }
}

export async function renameDocumentFolder(folderId: string, name: string) {
  const supabase = await createClient()
  await supabase.from('document_folders').update({ name }).eq('id', folderId)
  revalidatePath('/documents')
}

export async function deleteDocumentFolder(folderId: string) {
  const admin = getAdminClient()
  // Docs dentro de la carpeta quedan sin carpeta (raíz de la disciplina)
  await admin.from('documents').update({ folder_id: null }).eq('folder_id', folderId)
  await admin.from('document_folders').delete().eq('id', folderId)
  revalidatePath('/documents')
}

export async function moveDocumentToFolder(docId: string, folderId: string | null) {
  const admin = getAdminClient()
  const { error } = await admin.from('documents').update({ folder_id: folderId }).eq('id', docId)
  if (error) throw new Error(error.message)
  revalidatePath('/documents')
}

/**
 * Creates specialty folders for all specialties present in a project's documents,
 * and moves documents without a folder_id to their corresponding folder.
 * Silently skips duplicates; never moves docs already in a folder.
 */
export async function ensureSpecialtyFolders(
  projectId: string,
  workspaceId: string
): Promise<{ created: number; moved: number }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const admin = getAdminClient()

  // Verify that the authenticated user is a member of the requested workspace
  const { data: membership } = await admin
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .single()
  if (!membership) throw new Error('Acceso denegado')

  // 1. Load project docs — specialty_code text + specialty join (FK) + doc_key como fallbacks
  const [{ data: docs }, { data: nomenclatures }] = await Promise.all([
    admin
      .from('documents')
      .select('id, folder_id, specialty_code, doc_key, doc_type, specialty:specialties(code, name)')
      .eq('project_id', projectId)
      .eq('workspace_id', workspaceId)
      .eq('is_current', true)
      .neq('doc_status', 'deleted'),
    // Catálogo de especialidades del workspace (fuente de verdad)
    admin
      .from('mic_nomenclatures')
      .select('code, name')
      .eq('workspace_id', workspaceId)
      .eq('segment', 'ESPECIALIDAD')
      .eq('is_active', true),
  ])

  // Build name map from workspace catalog, fallback to hardcoded map
  const nameMap: Record<string, string> = { ...SPECIALTY_NAME_MAP }
  for (const n of (nomenclatures ?? [])) {
    if (n.code && n.name) nameMap[n.code] = n.name
  }

  console.log('[ensureSpecialtyFolders] docs found:', docs?.length ?? 0, 'projectId:', projectId)
  if (!docs?.length) return { created: 0, moved: 0 }

  // Helper: obtener código de especialidad del doc
  // Prioridad: specialty_code text → specialty join (FK) → doc_key con doc_type → doc_key parts[3]
  type RawDoc = {
    id: string
    folder_id: string | null
    specialty_code: string | null
    doc_key: string | null
    doc_type: string | null
    specialty: { code: string; name: string }[] | null
  }
  // Codes that identify document/drawing type — never a specialty/discipline
  const DOC_TYPE_CODES = new Set([
    'PLA','MEM','ESP','INF','PRO','OFI','MIN','ACT','PRE','PRG','CON','TAR', // TIPO_DOC
    'PLT','COR','ALZ','PER','DET','ISO','DIA','CUA','GEN',                   // TIPO_PLANO
  ])

  function specCodeSmart(docKey: string | null, docType: string | null): string | null {
    if (!docKey) return null
    const parts = docKey.split('-')
    // If doc_type is known, find it in key and return the next segment (skipping doc type codes)
    if (docType) {
      const idx = parts.lastIndexOf(docType)
      if (idx >= 0 && idx + 1 < parts.length) {
        const candidate = parts[idx + 1]
        if (!DOC_TYPE_CODES.has(candidate)) return candidate
      }
    }
    // Fallback: parse by position (TRONCAL-ID-NUM-TIPO_DOC-ESPECIALIDAD-TIPO_PLANO)
    const p3 = parts[3] ?? null
    const p4 = parts[4] ?? null
    if (p3 && nameMap[p3]) return p3           // p3 is a known specialty
    if (p4 && nameMap[p4]) return p4           // p4 is a known specialty
    // p3 is a doc type code (CUA, PLA, etc.) — the specialty must be p4
    if (p3 && DOC_TYPE_CODES.has(p3)) {
      if (p4 && !DOC_TYPE_CODES.has(p4)) return p4  // p4 is the specialty (e.g. AARQ, ILU)
      return null
    }
    // p3 is not a doc type — use it as specialty
    if (p3) return p3
    return null
  }
  function getCode(doc: RawDoc): string | null {
    const explicit = (doc.specialty_code ?? '').trim()
    // Skip explicit codes that are actually doc/drawing type codes, not specialties
    if (explicit && !DOC_TYPE_CODES.has(explicit)) return explicit
    const joinCode = Array.isArray(doc.specialty) ? doc.specialty[0]?.code : (doc.specialty as any)?.code
    if (joinCode && !DOC_TYPE_CODES.has(joinCode)) return joinCode
    return specCodeSmart(doc.doc_key, doc.doc_type)
  }
  function getFolderName(doc: RawDoc, code: string): string {
    const joinName = Array.isArray(doc.specialty) ? doc.specialty[0]?.name : (doc.specialty as any)?.name
    if (joinName) return joinName
    return nameMap[code] || code
  }

  // 2. Load existing folders for this project
  const { data: existingFolders } = await admin
    .from('document_folders')
    .select('id, specialty_code, name')
    .eq('project_id', projectId)

  const folderByCode: Record<string, string> = {}  // specialty_code → folder id

  // Cleanup: remove folders whose specialty_code is a doc/drawing type code (PLA, CUA, DET, etc.)
  // Move their documents back to unassigned so they get re-evaluated correctly
  const DOC_TYPE_CODES_CLEANUP = new Set([
    'PLA','MEM','ESP','INF','PRO','OFI','MIN','ACT','PRE','PRG','CON','TAR',
    'PLT','COR','ALZ','PER','DET','ISO','DIA','CUA','GEN',
  ])
  for (const f of (existingFolders ?? [])) {
    if (!f.specialty_code) continue
    if (!DOC_TYPE_CODES_CLEANUP.has(f.specialty_code)) continue
    // Move docs inside this bad folder back to unassigned
    await admin.from('documents').update({ folder_id: null }).eq('folder_id', f.id)
    // Delete the bad folder
    await admin.from('document_folders').delete().eq('id', f.id)
  }

  // Detect and merge duplicate folders with same specialty_code
  const foldersGroupedByCode: Record<string, { id: string; name: string; specialty_code: string }[]> = {}
  for (const f of (existingFolders ?? [])) {
    if (!f.specialty_code) continue
    if (DOC_TYPE_CODES_CLEANUP.has(f.specialty_code)) continue // already removed above
    if (!foldersGroupedByCode[f.specialty_code]) foldersGroupedByCode[f.specialty_code] = []
    foldersGroupedByCode[f.specialty_code].push(f)
  }
  for (const dupes of Object.values(foldersGroupedByCode)) {
    if (dupes.length <= 1) continue
    const [keep, ...extras] = dupes
    for (const extra of extras) {
      await admin.from('documents').update({ folder_id: keep.id }).eq('folder_id', extra.id)
      await admin.from('document_folders').delete().eq('id', extra.id)
    }
  }

  // Auto-fix folders whose name === specialty_code (created before catalog was connected)
  for (const f of (existingFolders ?? [])) {
    if (!f.specialty_code) continue
    folderByCode[f.specialty_code] = f.id
    const correctName = nameMap[f.specialty_code]
    if (correctName && f.name === f.specialty_code) {
      await admin.from('document_folders').update({ name: correctName }).eq('id', f.id)
    }
  }

  // 3. Determine which specialty codes need folders — only from docs WITHOUT a folder yet
  // This prevents creating empty folders for specialties already fully organized
  const neededCodes = new Map<string, string>()  // code → folder name

  for (const doc of (docs as RawDoc[])) {
    if (doc.folder_id !== null) continue  // already placed — no need to create a folder for it
    const code = getCode(doc)
    if (!code) continue
    if (!neededCodes.has(code)) {
      neededCodes.set(code, getFolderName(doc, code))
    }
  }

  // 4. Create missing folders
  let created = 0
  for (const [code, name] of neededCodes) {
    if (folderByCode[code]) continue  // already exists
    const { data: newFolder, error } = await admin
      .from('document_folders')
      .insert({ project_id: projectId, specialty_code: code, name, created_by: user.id })
      .select('id')
      .single()
    if (!error && newFolder) {
      folderByCode[code] = newFolder.id
      created++
    }
  }

  // 5. Move docs without folder_id to their specialty folder
  let moved = 0
  for (const doc of (docs as RawDoc[])) {
    if (doc.folder_id !== null) continue  // already in a folder
    const code = getCode(doc)
    if (!code) continue  // no specialty — leave unassigned
    const targetFolderId = folderByCode[code]
    if (!targetFolderId) continue
    const { error } = await admin
      .from('documents')
      .update({ folder_id: targetFolderId })
      .eq('id', doc.id)
    if (!error) moved++
  }

  console.log('[ensureSpecialtyFolders] created:', created, 'moved:', moved)
  if (created > 0 || moved > 0) {
    revalidatePath('/documents')
  }

  return { created, moved }
}

// ── Project Briefs ────────────────────────────────────────────────────────────

type BriefSection = { id: string; title: string; content: string; order: number }

export async function saveProjectBrief(projectId: string, workspaceId: string, sections: BriefSection[]) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')
  const admin = getAdminClient()
  const { error } = await admin.from('project_briefs').upsert({
    project_id:     projectId,
    workspace_id:   workspaceId,
    sections:       sections,
    last_edited_by: user.id,
    updated_at:     new Date().toISOString(),
  }, { onConflict: 'project_id' })
  if (error) throw new Error(error.message)
  revalidatePath('/documents')
}

export async function moveFolderToProject(folderId: string, targetProjectId: string, specialtyCode: string | null) {
  const admin = getAdminClient()
  const { error: fe } = await admin
    .from('document_folders')
    .update({ project_id: targetProjectId, specialty_code: specialtyCode })
    .eq('id', folderId)
  if (fe) throw new Error(fe.message)
  // Also update all docs inside the folder to the new project
  await admin.from('documents').update({ project_id: targetProjectId }).eq('folder_id', folderId)
  revalidatePath('/documents')
}

// ── Kota Dashboard ────────────────────────────────────────────────────────────

export type ProjectExtraction = {
  id: string
  document_id: string | null
  status: 'raw' | 'reviewed' | 'approved'
  created_at: string
  confidence: string | null
  titulo: string | null
  descripcion: string | null
  especialidades_count: number
  document_name: string
  doc_key: string | null
  file_type: string
}

export type AggregatedElement = {
  tipo: string
  unidad: string
  total: number
  count: number
  especialidad: string
  tipo_medicion?: string | null
}

export async function getProjectExtractions(
  projectId: string,
  workspaceId: string
): Promise<{ data?: ProjectExtraction[]; error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const admin = getAdminClient()

  const { data: docs } = await admin
    .from('documents')
    .select('id, name, display_name, doc_key, file_type')
    .eq('project_id', projectId)
    .eq('workspace_id', workspaceId)
    .eq('is_current', true)
    .neq('doc_status', 'deleted')

  if (!docs?.length) return { data: [] }

  const docMap = Object.fromEntries(docs.map(d => [d.id, d]))
  const docIds = docs.map(d => d.id)

  const { data: extractions, error } = await admin
    .from('extractions')
    .select('id, document_id, status, created_at, confidence, raw_extraction, corrected_extraction')
    .in('document_id', docIds)
    .order('created_at', { ascending: false })

  if (error) return { error: error.message }

  const result: ProjectExtraction[] = (extractions ?? []).map(e => {
    const doc    = e.document_id ? docMap[e.document_id] : null
    const raw    = e.raw_extraction as any
    const active = (e as any).corrected_extraction ?? raw
    return {
      id:                   e.id,
      document_id:          e.document_id,
      status:               e.status as 'raw' | 'reviewed' | 'approved',
      created_at:           e.created_at,
      confidence:           e.confidence ?? null,
      titulo:               active?.titulo ?? null,
      descripcion:          active?.descripcion ?? raw?.descripcion ?? null,
      especialidades_count: Array.isArray(active?.especialidades) ? active.especialidades.length : 0,
      document_name:        doc?.display_name || doc?.name || '',
      doc_key:              doc?.doc_key ?? null,
      file_type:            doc?.file_type ?? '',
    }
  })

  return { data: result }
}

export async function getProjectKotaSummary(
  projectId: string,
  workspaceId: string
): Promise<{ data?: AggregatedElement[]; error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const admin = getAdminClient()

  const { data: docs } = await admin
    .from('documents')
    .select('id')
    .eq('project_id', projectId)
    .eq('workspace_id', workspaceId)
    .eq('is_current', true)
    .neq('doc_status', 'deleted')

  if (!docs?.length) return { data: [] }

  const { data: extractions, error } = await admin
    .from('extractions')
    .select('document_id, raw_extraction, corrected_extraction, created_at')
    .in('document_id', docs.map(d => d.id))
    .order('created_at', { ascending: false })

  if (error) return { error: error.message }

  // Usar solo la extracción más reciente por documento para evitar doble conteo al reanalizar
  const latestPerDoc = new Map<string, (typeof extractions)[0]>()
  for (const ext of (extractions ?? [])) {
    if (ext.document_id && !latestPerDoc.has(ext.document_id)) {
      latestPerDoc.set(ext.document_id, ext)
    }
  }

  // Agregar cantidades por (especialidad, tipo, unidad)
  const agg: Record<string, AggregatedElement> = {}
  for (const ext of latestPerDoc.values()) {
    const data = ((ext as any).corrected_extraction ?? ext.raw_extraction) as any
    for (const esp of (data?.especialidades ?? [])) {
      for (const el of (esp.elementos ?? [])) {
        if (el.tipo && el.unidad) {
          const key = `${esp.nombre}||${el.tipo}||${el.unidad}`
          if (!agg[key]) agg[key] = { tipo: el.tipo, unidad: el.unidad, total: 0, count: 0, especialidad: esp.nombre, tipo_medicion: el.tipo_medicion ?? null }
          if (el.cantidad != null) agg[key].total += Number(el.cantidad)
          agg[key].count++
        }
      }
    }
  }

  return { data: Object.values(agg).sort((a, b) => b.total - a.total) }
}

export type ExtractionElement = {
  tipo: string
  unidad: string
  cantidad: number
  especialidad: string
  tipo_medicion?: string | null
  especificacion?: string | null
}

export async function getExtractionElements(
  extractionId: string
): Promise<{ data?: ExtractionElement[]; error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized' }

  const admin = getAdminClient()
  const { data: ext, error } = await admin
    .from('extractions')
    .select('raw_extraction, corrected_extraction')
    .eq('id', extractionId)
    .single()

  if (error || !ext) return { error: error?.message ?? 'Not found' }

  const active = ((ext as any).corrected_extraction ?? ext.raw_extraction) as any
  const result: ExtractionElement[] = []

  for (const esp of (active?.especialidades ?? [])) {
    for (const el of (esp.elementos ?? [])) {
      if (el.tipo && el.unidad && el.cantidad != null) {
        result.push({
          tipo: el.tipo,
          unidad: el.unidad,
          cantidad: Number(el.cantidad),
          especialidad: esp.nombre ?? '',
          tipo_medicion: el.tipo_medicion ?? null,
          especificacion: el.especificacion ?? null,
        })
      }
    }
  }

  return { data: result.sort((a, b) => b.cantidad - a.cantidad) }
}

export async function archiveDocument(docId: string) {
  const { user } = await getUser()
  const admin = getAdminClient()

  // Obtener workspace_id del documento
  const { data: doc } = await admin
    .from('documents')
    .select('workspace_id, is_current')
    .eq('id', docId)
    .single()

  if (!doc) return { error: 'Documento no encontrado' }
  if (!doc.is_current) return { error: 'El documento ya está archivado' }

  // Verificar que el usuario tiene rol owner o admin
  const { data: membership } = await admin
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', doc.workspace_id)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return { error: 'No tienes permiso para archivar documentos' }
  }

  await admin
    .from('documents')
    .update({ is_current: false, doc_status: 'archived' })
    .eq('id', docId)

  revalidatePath('/documents')
  return { success: true }
}
