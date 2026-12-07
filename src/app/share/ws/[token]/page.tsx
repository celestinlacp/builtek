import { createClient as createAdmin } from '@supabase/supabase-js'
import { notFound } from 'next/navigation'
import { Calendar, Globe, Infinity } from 'lucide-react'
import type { Metadata } from 'next'
import WsShareContent from './WsShareContent'
import type { WsDoc, WsProject } from './WsShareContent'

export const dynamic = 'force-dynamic'

const DOC_KEY_SPECIALTY_NAMES: Record<string, string> = {
  GEOM: 'Geométrico', GECT: 'Geotecnia', GEOF: 'Geofísica',
  EEST: 'Estructuras', AARQ: 'Arquitectura', TOPO: 'Topografía',
  HIDR: 'Hidráulica', SEHI: 'Seguridad e Higiene',
  CARR: 'Carreteras', PROC: 'Proceso Constructivo',
  GECTGEOF: 'Geotécnia y Geofísica', NA: 'General',
}

export async function generateMetadata(
  { params }: { params: Promise<{ token: string }> }
): Promise<Metadata> {
  const { token } = await params
  const admin = createAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
  const { data: share } = await admin
    .from('workspace_shares')
    .select('workspace_id')
    .eq('token', token)
    .single()

  if (!share) return { title: 'Documentos compartidos — Builtek' }

  const { data: ws } = await admin
    .from('workspaces')
    .select('name')
    .eq('id', share.workspace_id)
    .single()

  const title = ws?.name ? `${ws.name} — Documentos · Builtek` : 'Documentos compartidos — Builtek'
  return {
    title,
    description: 'Accede y descarga los documentos actualizados de todos los proyectos.',
    openGraph: { title, siteName: 'Builtek', url: `https://builtek.app/share/ws/${token}`, images: [{ url: 'https://builtek.app/api/og', width: 256, height: 256 }] },
    twitter: { card: 'summary', title, images: ['https://builtek.app/api/og'] },
  }
}

export default async function WorkspaceSharePage(
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params
  const admin = createAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  // 1. Validar token
  const { data: share } = await admin
    .from('workspace_shares')
    .select('workspace_id, expires_at')
    .eq('token', token)
    .single()

  if (!share) return notFound()

  const expired = new Date(share.expires_at) < new Date()

  if (expired) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-10 text-center max-w-sm w-full">
          <div className="w-14 h-14 bg-amber-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Calendar className="w-7 h-7 text-amber-500" />
          </div>
          <h1 className="text-lg font-bold text-[#1A2744] mb-2">Este link expiró</h1>
          <p className="text-sm text-slate-400">Solicita un nuevo link al responsable del proyecto.</p>
          <p className="text-[11px] text-slate-300 mt-6 font-medium">Builtek · Gestión de proyectos AEC</p>
        </div>
      </main>
    )
  }

  // 2. Workspace
  const { data: workspace } = await admin
    .from('workspaces')
    .select('name')
    .eq('id', share.workspace_id)
    .single()

  if (!workspace) return notFound()

  // 3. Proyectos raíz activos
  const { data: rawProjects } = await admin
    .from('projects')
    .select('id, name, builtek_id, frente')
    .eq('workspace_id', share.workspace_id)
    .is('parent_project_id', null)
    .eq('status', 'active')
    .order('builtek_id', { ascending: true })

  const projects: WsProject[] = rawProjects ?? []

  // 4. Todos los proyectos (raíz + subproyectos) para buscar docs
  const { data: allProjectsRaw } = await admin
    .from('projects')
    .select('id, parent_project_id')
    .eq('workspace_id', share.workspace_id)

  const allProjects = allProjectsRaw ?? []
  const allProjectIds = allProjects.map(p => p.id)

  // Mapear subproyecto → raíz
  const rootById: Record<string, string> = {}
  for (const p of projects) rootById[p.id] = p.id
  for (const p of allProjects) {
    if (p.parent_project_id && rootById[p.parent_project_id]) {
      rootById[p.id] = rootById[p.parent_project_id]
    }
  }

  // 5. Documentos vigentes
  const { data: rawDocs } = await admin
    .from('documents')
    .select('id, name, file_name, display_name, doc_key, file_type, status, version_number, project_id, author, created_at, specialty:specialties(code, name)')
    .in('project_id', allProjectIds.length > 0 ? allProjectIds : ['__none__'])
    .or('is_current.is.null,is_current.eq.true')
    .order('created_at', { ascending: false })

  // Especialidades
  const { data: allSpecialties } = await admin.from('specialties').select('code, name')
  const specialtyNameByCode: Record<string, string> = {}
  for (const s of (allSpecialties ?? [])) {
    if (s.code && s.name) specialtyNameByCode[s.code] = s.name
  }

  const docs: WsDoc[] = (rawDocs ?? []).map((d: any) => {
    const joinCode = (d.specialty as any)?.code ?? null
    const joinName = (d.specialty as any)?.name ?? null
    const keyCode  = d.doc_key?.split('-')[3] ?? null
    const rootId   = rootById[d.project_id] ?? d.project_id
    return {
      id:             d.id,
      name:           d.name,
      file_name:      d.file_name,
      display_name:   d.display_name,
      doc_key:        d.doc_key,
      file_type:      d.file_type,
      status:         d.status,
      version_number: d.version_number,
      project_id:     rootId,
      author:         d.author,
      created_at:     d.created_at,
      specialty_code: joinCode ?? keyCode ?? null,
      specialty_name: joinName ?? specialtyNameByCode[keyCode ?? ''] ?? DOC_KEY_SPECIALTY_NAMES[keyCode ?? ''] ?? keyCode ?? null,
    }
  })

  const daysUntilExpiry = (new Date(share.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  const isPermanent = daysUntilExpiry > 1000
  const expiresFormatted = new Date(share.expires_at).toLocaleString('es-MX', {
    day: 'numeric', month: 'short', year: 'numeric',
  })

  return (
    <div className="min-h-screen bg-slate-50">

      {/* Navbar */}
      <header className="bg-[#1A2744] text-white sticky top-0 z-30 shadow-lg">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center justify-center w-7 h-7 rounded-[6px] flex-shrink-0" style={{ background: '#00C2FF' }}>
              <span className="text-[13px] font-black leading-none" style={{ letterSpacing: '-0.5px' }}>
                <span style={{ color: '#1A2744' }}>B</span>
                <span style={{ color: '#1A2744' }}>T</span>
              </span>
            </div>
            <span className="font-bold text-sm tracking-tight text-white">Builtek</span>
            <span className="hidden sm:block text-white/30 text-xs">·</span>
            <span className="hidden sm:block text-white/60 text-xs truncate max-w-[200px]">{workspace.name}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/50 flex-shrink-0">
            {isPermanent ? (
              <span className="font-semibold text-green-400 flex items-center gap-1">
                <Infinity className="w-3 h-3" /> Acceso permanente
              </span>
            ) : (
              <>
                <Calendar className="w-3 h-3" />
                <span className="hidden sm:block">Expira</span>
                <span className="font-semibold text-white/80">{expiresFormatted}</span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <div className="bg-gradient-to-br from-[#1A2744] via-[#243660] to-[#00C2FF]/30" style={{ minHeight: 160 }}>
        <div className="max-w-6xl mx-auto px-4 py-8 flex flex-col justify-end" style={{ minHeight: 160 }}>
          <div className="flex items-center gap-2 mb-2">
            <Globe className="w-4 h-4 text-[#00C2FF]" />
            <span className="text-xs font-semibold text-white/60 uppercase tracking-widest">Control Documental</span>
          </div>
          <h1 className="text-2xl font-black text-white leading-snug">{workspace.name}</h1>
          <p className="text-sm text-white/60 mt-1">Documentos vigentes de todos los proyectos</p>
        </div>
      </div>

      {/* Stats bar */}
      <div className="bg-white border-b border-slate-100 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-6 text-xs text-slate-500 flex-wrap">
          <span>
            <strong className="text-[#1A2744] font-bold text-sm">{docs.length}</strong>{' '}
            documento{docs.length !== 1 ? 's' : ''}
          </span>
          <span className="text-slate-200">|</span>
          <span>
            <strong className="text-[#1A2744] font-bold text-sm">{projects.length}</strong>{' '}
            proyecto{projects.length !== 1 ? 's' : ''}
          </span>
          <span className="text-slate-200">|</span>
          <span>Solo lectura y descarga</span>
        </div>
      </div>

      <WsShareContent projects={projects} documents={docs} token={token} />

      <footer className="border-t border-slate-100 bg-white mt-10">
        <div className="max-w-6xl mx-auto px-4 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
          <span><strong className="text-slate-600 font-semibold">Builtek</strong> · Gestión de proyectos AEC</span>
          <span>{isPermanent ? 'Acceso permanente' : `Link válido hasta ${expiresFormatted}`}</span>
        </div>
      </footer>
    </div>
  )
}
