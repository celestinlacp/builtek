import { createClient } from '@/lib/supabase/server'
import { createClient as createAdmin } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'
import { FileText } from 'lucide-react'
import DocumentsPanel from './DocumentsPanel'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { getR2Client, R2_BUCKET, r2IsConfigured } from '@/lib/r2/client'

function getAdminClient() {
  return createAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

export default async function DocumentsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: membership } = await supabase
    .from('workspace_members')
    .select('workspace_id, role')
    .eq('user_id', user.id)
    .single()

  if (!membership) redirect('/onboarding')
  const wsId    = membership.workspace_id
  const userRole = membership.role as string

  const [projectsRes, docsRes, deleteReqRes, companiesRes, membersRes, nomenclaturesRes, oficiosRes, mesasRes, foldersRes, briefsRes] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, status, workspace_id, description, start_date, end_date, frente, project_type, cover_image_url, parent_project_id, chainage_start, chainage_end, builtek_id, created_at, is_inah, cruce_vial, cauces_federales, kota_data')
      .eq('workspace_id', wsId)
      .eq('status', 'active')
      .order('name'),
    supabase
      .from('documents')
      .select('id, name, file_name, display_name, specialty_id, project_id, folder_id, storage_key, file_type, file_size, status, doc_status, version, version_number, doc_key, is_current, emission_date, author, company_id, notes, created_at, approved_by, approved_at, review_requested_by, review_requested_at, rejection_note, doc_view, doc_element, doc_type, mic_version, sheet_count, project:projects(name), specialty:specialties(name, code, category), uploader:profiles!documents_uploaded_by_fkey(full_name, initials)')
      .eq('workspace_id', wsId)
      .neq('doc_status', 'deleted')
      .order('version_number', { ascending: false })
      .order('created_at', { ascending: false }),
    getAdminClient()
      .from('delete_requests')
      .select('id, document_id, reason, requested_by, created_at, document:documents(id, name, file_name, display_name)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
    supabase
      .from('companies')
      .select('id, name, short_name, is_active')
      .eq('workspace_id', wsId)
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', wsId),
    supabase
      .from('mic_nomenclatures')
      .select('id, segment, code, name, sort_order')
      .eq('workspace_id', wsId)
      .eq('is_active', true)
      .order('segment')
      .order('sort_order'),
    supabase
      .from('oficios')
      .select('id, no_oficio, asunto, tipo, proyecto_id, especialidad')
      .eq('workspace_id', wsId)
      .order('created_at', { ascending: false }),
    supabase
      .from('mesas_tecnicas')
      .select('id, nombre, codigo, especialidad')
      .eq('workspace_id', wsId)
      .eq('is_active', true)
      .order('sort_order')
      .order('nombre'),
    supabase
      .from('document_folders')
      .select('id, project_id, specialty_code, name, created_at')
      .order('name'),
    supabase
      .from('project_briefs')
      .select('project_id, sections')
      .eq('workspace_id', wsId),
  ])

  const projects         = projectsRes.data       || []
  const documents        = docsRes.data           || []
  const deleteRequests   = deleteReqRes.data      || []
  const companies        = companiesRes.data      || []
  const micNomenclatures = nomenclaturesRes.data  || []
  const workspaceOficios  = (oficiosRes.data  || []) as { id: string; no_oficio: string | null; asunto: string; tipo: string; proyecto_id: string | null; especialidad: string | null }[]
  const mesasTecnicas     = (mesasRes.data    || []) as { id: string; nombre: string; codigo: string | null; especialidad: string | null }[]
  const docFolders        = (foldersRes.data  || []) as { id: string; project_id: string; specialty_code: string; name: string; created_at: string }[]
  const docBriefs         = (briefsRes.data   || []) as { project_id: string; sections: { id: string; title: string; content: string; order: number }[] }[]

  // Generar URLs presignadas para portadas de proyectos (evita round-trips individuales por tarjeta)
  const coverUrls: Record<string, string> = {}
  const pdfPresignedUrls: Record<string, string> = {}
  if (r2IsConfigured()) {
    const projectsWithCovers = projects.filter(p => p.cover_image_url)
    const pdfDocs = documents.filter((d: any) => d.file_type === 'pdf' && d.storage_key && d.is_current !== false && d.doc_status !== 'deleted')
    await Promise.all([
      ...projectsWithCovers.map(async (p) => {
        try {
          const cmd = new GetObjectCommand({ Bucket: R2_BUCKET(), Key: p.cover_image_url! })
          coverUrls[p.id] = await getSignedUrl(getR2Client(), cmd, { expiresIn: 3600 })
        } catch { /* silencioso */ }
      }),
      ...pdfDocs.map(async (d: any) => {
        try {
          const cmd = new GetObjectCommand({ Bucket: R2_BUCKET(), Key: d.storage_key })
          pdfPresignedUrls[d.id] = await getSignedUrl(getR2Client(), cmd, { expiresIn: 3600 })
        } catch { /* silencioso */ }
      }),
    ])
  }

  const rawMemberIds = (membersRes.data || []).map((m: any) => m.user_id)
  const profilesRes  = rawMemberIds.length > 0
    ? await supabase.from('profiles').select('id, full_name, initials').in('id', rawMemberIds)
    : { data: [] }
  const members = (profilesRes.data || []).map((p: any) => ({
    user_id:   p.id,
    full_name: p.full_name as string | null,
    initials:  p.initials  as string | null,
  }))

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-[#1A2744] flex items-center gap-2">
            <FileText className="w-6 h-6 text-[#00C2FF]" />
            Documentos de Proyecto
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">
            Documentos organizados por proyecto y disciplina · {documents.length} archivo{documents.length !== 1 ? 's' : ''} en Cloudflare R2
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-green-600 bg-green-50 border border-green-200 px-3 py-1.5 rounded-full font-medium">
          <div className="w-2 h-2 bg-green-500 rounded-full" />
          R2 conectado
        </div>
      </div>

      <DocumentsPanel
        documents={documents as any}
        projects={projects as any}
        workspaceId={wsId}
        userRole={userRole}
        deleteRequests={deleteRequests as any}
        currentUserId={user.id}
        companies={companies as any}
        members={members}
        micNomenclatures={micNomenclatures as any}
        workspaceOficios={workspaceOficios}
        mesasTecnicas={mesasTecnicas}
        docFolders={docFolders}
        docBriefs={docBriefs}
        coverUrls={coverUrls}
        pdfPresignedUrls={pdfPresignedUrls}
      />
    </div>
  )
}
