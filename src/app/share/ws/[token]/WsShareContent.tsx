'use client'

import { useState } from 'react'
import {
  Download, Eye, File, FileText, Layers, Image as ImageIcon,
  FileSpreadsheet, ChevronRight, ArrowDownToLine, X, FolderOpen,
} from 'lucide-react'

// ── Types ──────────────────────────────────────────────────────────────────────

export type WsDoc = {
  id: string
  name: string | null
  file_name: string | null
  display_name: string | null
  doc_key: string | null
  file_type: string | null
  status: string | null
  version_number: number | null
  project_id: string
  author: string | null
  created_at: string | null
  specialty_code: string | null
  specialty_name: string | null
}

export type WsProject = {
  id: string
  name: string
  builtek_id: string | null
  frente: string | null
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function fileTypeIcon(ft: string | null) {
  switch (ft) {
    case 'pdf':  return { Icon: FileText,       color: 'text-red-400',    bg: 'bg-red-50'    }
    case 'dwg':
    case 'dxf':  return { Icon: Layers,          color: 'text-blue-400',   bg: 'bg-blue-50'   }
    case 'png':
    case 'jpg':  return { Icon: ImageIcon,       color: 'text-purple-400', bg: 'bg-purple-50' }
    case 'xlsx':
    case 'xls':
    case 'csv':  return { Icon: FileSpreadsheet, color: 'text-green-500',  bg: 'bg-green-50'  }
    default:     return { Icon: File,            color: 'text-slate-400',  bg: 'bg-slate-50'  }
  }
}

async function triggerDownloads(token: string, ids: string[]) {
  for (const id of ids) {
    const a = document.createElement('a')
    a.href = `/api/share/ws/${token}/file?id=${id}&dl=1`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    await new Promise(r => setTimeout(r, 350))
  }
}

// ── DocViewer ──────────────────────────────────────────────────────────────────

function DocViewer({ doc, token, onClose }: { doc: WsDoc; token: string; onClose: () => void }) {
  const primary     = doc.display_name || doc.name || doc.file_name || doc.doc_key || 'Sin nombre'
  const viewUrl     = `/api/share/ws/${token}/file?id=${doc.id}`
  const dlUrl       = `/api/share/ws/${token}/file?id=${doc.id}&dl=1`
  const isImage     = ['png', 'jpg', 'img'].includes(doc.file_type ?? '')
  const isPdf       = doc.file_type === 'pdf'
  const previewable = isPdf || isImage

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0F1625]">
      <div className="flex items-center gap-4 px-5 py-3 border-b border-white/10 flex-shrink-0">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-white truncate">{primary}</p>
          {doc.file_name && doc.file_name !== primary && (
            <p className="text-[11px] text-white/40 truncate">{doc.file_name}</p>
          )}
        </div>
        <a href={dlUrl}
          className="flex items-center gap-1.5 text-xs font-bold text-[#1A2744] bg-[#00C2FF] hover:bg-[#00D4FF] px-3.5 py-1.5 rounded-lg transition-colors">
          <Download className="w-3.5 h-3.5" /> Descargar
        </a>
        <button onClick={onClose}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>
      {previewable ? (
        isImage ? (
          <div className="flex-1 overflow-auto flex items-center justify-center p-8">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viewUrl} alt={primary} className="max-w-full max-h-full object-contain rounded-xl shadow-2xl" />
          </div>
        ) : (
          <iframe src={viewUrl} className="flex-1 w-full border-0" title={primary} />
        )
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-6 p-8">
          <div className="w-24 h-24 bg-white/5 rounded-3xl flex items-center justify-center">
            <File className="w-12 h-12 text-white/15" />
          </div>
          <p className="text-white/80 font-semibold">{primary}</p>
          <a href={dlUrl}
            className="flex items-center gap-2 text-sm font-bold text-[#1A2744] bg-[#00C2FF] hover:bg-[#00D4FF] px-6 py-3 rounded-xl transition-colors">
            <Download className="w-4 h-4" /> Descargar archivo
          </a>
        </div>
      )}
    </div>
  )
}

// ── SpecialtySection ───────────────────────────────────────────────────────────

function SpecialtySection({ label, docs, token, onView }: {
  label: string
  docs: WsDoc[]
  token: string
  onView: (doc: WsDoc) => void
}) {
  const [open, setOpen] = useState(false)

  return (
    <div className="border-b border-slate-100 last:border-0">
      {/* Specialty row */}
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left group"
      >
        <ChevronRight className={`w-3.5 h-3.5 text-slate-400 flex-shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} />
        <span className="text-xs font-bold text-slate-500 uppercase tracking-widest flex-1">{label}</span>
        <span className="text-[11px] text-slate-400 font-medium bg-slate-100 px-2 py-0.5 rounded-full">
          {docs.length} doc{docs.length !== 1 ? 's' : ''}
        </span>
      </button>

      {/* Documents */}
      {open && (
        <div className="pb-2">
          {docs.map(doc => {
            const { Icon, color, bg } = fileTypeIcon(doc.file_type)
            const primary = doc.display_name || doc.name || doc.file_name || doc.doc_key || 'Sin nombre'
            const dlUrl   = `/api/share/ws/${token}/file?id=${doc.id}&dl=1`
            return (
              <div key={doc.id}
                className="flex items-center gap-3 mx-4 mb-1.5 px-3 py-2.5 rounded-xl bg-white border border-slate-100 hover:border-slate-200 hover:shadow-sm transition-all group">
                <div className={`w-8 h-8 ${bg} rounded-lg flex items-center justify-center flex-shrink-0`}>
                  <Icon className={`w-4 h-4 ${color}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[#1A2744] truncate leading-tight">{primary}</p>
                  {doc.doc_key && (
                    <p className="text-[10px] text-slate-400 font-mono truncate mt-0.5">{doc.doc_key}</p>
                  )}
                </div>
                {doc.file_type && (
                  <span className="hidden sm:block text-[10px] font-bold uppercase text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded font-mono flex-shrink-0">
                    {doc.file_type}
                  </span>
                )}
                <div className="flex items-center gap-1.5 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => onView(doc)}
                    className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#1A2744] px-2 py-1.5 rounded-lg hover:bg-slate-50 border border-slate-200 transition-colors">
                    <Eye className="w-3 h-3" /> Ver
                  </button>
                  <a href={dlUrl}
                    className="flex items-center gap-1 text-[11px] font-semibold text-white bg-[#1A2744] hover:bg-[#243660] px-2 py-1.5 rounded-lg transition-colors">
                    <Download className="w-3 h-3" />
                    <span className="hidden sm:block">Descargar</span>
                  </a>
                </div>
                {/* Botones siempre visibles en mobile */}
                <div className="flex items-center gap-1.5 flex-shrink-0 sm:hidden">
                  <a href={dlUrl}
                    className="flex items-center gap-1 text-[11px] font-semibold text-white bg-[#1A2744] px-2 py-1.5 rounded-lg">
                    <Download className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── ProjectSection ─────────────────────────────────────────────────────────────

function ProjectSection({ project, docs, token, onView }: {
  project: WsProject
  docs: WsDoc[]
  token: string
  onView: (doc: WsDoc) => void
}) {
  const [open, setOpen]       = useState(false)
  const [downloading, setDl]  = useState(false)

  // Agrupar por especialidad
  const bySpecialty: Record<string, { label: string; docs: WsDoc[] }> = {}
  for (const doc of docs) {
    const code  = doc.specialty_code || '__general'
    const label = doc.specialty_name
      ? `[${doc.specialty_code}] ${doc.specialty_name}`
      : doc.specialty_code || 'General'
    if (!bySpecialty[code]) bySpecialty[code] = { label, docs: [] }
    bySpecialty[code].docs.push(doc)
  }

  async function downloadAll(e: React.MouseEvent) {
    e.stopPropagation()
    if (downloading) return
    setDl(true)
    await triggerDownloads(token, docs.map(d => d.id))
    setDl(false)
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden shadow-sm">
      {/* Project header row */}
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-4 px-5 py-4 hover:bg-slate-50/80 transition-colors text-left"
      >
        <ChevronRight className={`w-4 h-4 text-slate-400 flex-shrink-0 transition-transform duration-200 ${open ? 'rotate-90' : ''}`} />

        <div className="flex-1 min-w-0 flex items-center gap-3">
          {project.builtek_id && (
            <span className="text-[10px] font-mono font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded flex-shrink-0">
              {project.builtek_id}
            </span>
          )}
          <span className="font-bold text-[#1A2744] text-sm truncate">{project.name}</span>
        </div>

        <span className="text-[11px] text-slate-400 font-medium flex-shrink-0">
          {docs.length} doc{docs.length !== 1 ? 's' : ''}
        </span>

        <button
          onClick={downloadAll}
          disabled={downloading}
          title={`Descargar todos los documentos de ${project.name}`}
          className="flex items-center gap-1.5 text-[11px] font-bold text-[#1A2744] bg-[#00C2FF]/10 hover:bg-[#00C2FF]/20 border border-[#00C2FF]/30 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50 flex-shrink-0"
        >
          <ArrowDownToLine className="w-3 h-3" />
          <span className="hidden sm:block">{downloading ? 'Descargando...' : 'Descargar'}</span>
        </button>
      </button>

      {/* Specialties accordion */}
      {open && (
        <div className="border-t border-slate-100">
          {Object.entries(bySpecialty).map(([code, { label, docs: specDocs }]) => (
            <SpecialtySection
              key={code}
              label={label}
              docs={specDocs}
              token={token}
              onView={onView}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Main ───────────────────────────────────────────────────────────────────────

export default function WsShareContent({ projects, documents, token }: {
  projects: WsProject[]
  documents: WsDoc[]
  token: string
}) {
  const [viewing,     setViewing]     = useState<WsDoc | null>(null)
  const [downloading, setDownloading] = useState(false)

  // Ordenar proyectos: por builtek_id numérico, luego alfabético
  const sorted = [...projects].sort((a, b) => {
    const na = parseFloat(a.builtek_id ?? '9999')
    const nb = parseFloat(b.builtek_id ?? '9999')
    if (na !== nb) return na - nb
    return a.name.localeCompare(b.name, 'es')
  })

  // Solo proyectos con docs
  const withDocs = sorted.filter(p => documents.some(d => d.project_id === p.id))

  async function downloadAll() {
    if (downloading) return
    setDownloading(true)
    await triggerDownloads(token, documents.map(d => d.id))
    setDownloading(false)
  }

  if (documents.length === 0) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-20 text-center">
        <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <FolderOpen className="w-8 h-8 text-slate-300" />
        </div>
        <p className="text-slate-400 font-medium">Sin documentos disponibles</p>
      </main>
    )
  }

  return (
    <>
      {viewing && <DocViewer doc={viewing} token={token} onClose={() => setViewing(null)} />}

      <main className="max-w-4xl mx-auto px-4 py-8">

        {/* Toolbar superior */}
        <div className="flex items-center justify-between mb-6">
          <p className="text-xs text-slate-400">
            {withDocs.length} proyecto{withDocs.length !== 1 ? 's' : ''} · haz clic para expandir
          </p>
          <button
            onClick={downloadAll}
            disabled={downloading}
            className="flex items-center gap-2 text-xs font-bold text-white bg-[#1A2744] hover:bg-[#243660] px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            {downloading ? 'Descargando...' : 'Descargar todo'}
          </button>
        </div>

        {/* Lista de proyectos en acordeón */}
        <div className="space-y-2">
          {withDocs.map(project => (
            <ProjectSection
              key={project.id}
              project={project}
              docs={documents.filter(d => d.project_id === project.id)}
              token={token}
              onView={setViewing}
            />
          ))}
        </div>

      </main>
    </>
  )
}
