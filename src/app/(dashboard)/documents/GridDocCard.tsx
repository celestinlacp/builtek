'use client'

import { Folder, Eye, Pencil, RefreshCw } from 'lucide-react'
import { FileTypeIcon } from '@/components/ui/FileTypeIcon'
import PdfThumbnail from './PdfThumbnail'

// ── Tipos locales ────────────────────────────────────────────────────────────

type Doc = {
  id: string
  name: string
  file_name: string | null
  display_name: string | null
  storage_key: string | null
  file_type: string | null
  file_size: number | null
  [key: string]: unknown
}

type DocFolder = {
  id: string
  project_id: string
  specialty_code: string
  name: string
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatSize(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const MONTH_ABBR_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

/** Formats an ISO date string to short Spanish format: "14 Oct. '26" */
export function formatVersionDate(dateStr: string): string {
  // Parse as local date to avoid UTC offset shifting the day
  const parts = dateStr.substring(0, 10).split('-')
  if (parts.length !== 3) return ''
  const [year, month, day] = parts.map(Number)
  if (!year || !month || !day) return ''
  const monthAbbr = MONTH_ABBR_ES[month - 1] ?? ''
  const yearShort = String(year).slice(-2)
  return `${day} ${monthAbbr}. '${yearShort}`
}

// ── DwgIcon — ícono estilo AutoCAD para archivos DWG/DXF ─────────────────────

function DwgIcon({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="DWG">
      <rect width="56" height="56" rx="10" fill="#FFF1F2" />
      <text
        x="28" y="40"
        textAnchor="middle"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontWeight="900"
        fontSize="34"
        fill="#C4001E"
        letterSpacing="-1"
      >A</text>
    </svg>
  )
}

// ── GridDocCard ──────────────────────────────────────────────────────────────

type GridDocCardProps = {
  doc: Doc
  onOpen: () => void
  onSelect: () => void
  isSelected: boolean
  draggable: boolean
  onDragStart: () => void
  onDragEnd: () => void
  versionDate?: string | null
  presignedUrl?: string
  onReplace?: () => void
}

export function GridDocCard({
  doc,
  onOpen,
  onSelect,
  isSelected,
  draggable,
  onDragStart,
  onDragEnd,
  versionDate,
  presignedUrl,
  onReplace,
}: GridDocCardProps) {
  const label        = doc.display_name || doc.name
  const isPdf        = doc.file_type === 'pdf' && !!doc.storage_key
  const isDwg        = doc.file_type === 'dwg' || doc.file_type === 'dxf'
  const fileTypeStr  = doc.file_type ?? 'other'

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={`relative flex flex-col rounded-xl border transition-all cursor-grab active:cursor-grabbing group
        ${isSelected
          ? 'border-[#00C2FF] bg-[#00C2FF]/5 shadow-sm'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
        }`}
    >
      {/* Checkbox — siempre visible */}
      <div className="absolute top-2 left-2 z-10">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={onSelect}
          onClick={e => e.stopPropagation()}
          className="w-3.5 h-3.5 accent-[#1A2744] cursor-pointer"
        />
      </div>

      {/* Área de thumbnail */}
      <div
        className="relative h-[120px] w-full rounded-t-xl overflow-hidden flex items-center justify-center bg-slate-50"
        onClick={onOpen}
      >
        {isPdf ? (
          <PdfThumbnail docId={doc.id} presignedUrl={presignedUrl} />
        ) : isDwg ? (
          <DwgIcon size={56} />
        ) : (
          <FileTypeIcon fileType={fileTypeStr} size={56} />
        )}

        {/* Overlay de acciones al hover */}
        <div className="absolute inset-0 bg-[#1A2744]/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <button
            onClick={e => { e.stopPropagation(); onOpen() }}
            className="bg-white/20 hover:bg-white/30 text-white rounded-lg p-1.5 transition-colors"
            title="Ver documento"
          >
            <Eye className="w-4 h-4" />
          </button>
          {onReplace && (
            <button
              onClick={e => { e.stopPropagation(); onReplace() }}
              className="bg-white/20 hover:bg-white/30 text-white rounded-lg p-1.5 transition-colors"
              title="Reemplazar documento"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="px-2 py-2" onClick={onOpen}>
        <p
          className="text-[11px] font-semibold text-[#1A2744] leading-snug line-clamp-2 cursor-pointer"
          title={label}
        >
          {label}
        </p>
        <div className="flex items-center gap-1 mt-0.5">
          {doc.file_type && (
            <span className="text-[9px] font-bold uppercase text-slate-400">{doc.file_type}</span>
          )}
          {doc.file_size && doc.file_type && (
            <span className="text-[9px] text-slate-300">·</span>
          )}
          {doc.file_size && (
            <span className="text-[9px] text-slate-400">{formatSize(doc.file_size)}</span>
          )}
        </div>
        {versionDate && (
          <p className="text-[9px] text-slate-400 mt-0.5">{formatVersionDate(versionDate)}</p>
        )}
      </div>
    </div>
  )
}

// ── GridFolderCard ───────────────────────────────────────────────────────────

type GridFolderCardProps = {
  folder: DocFolder
  onClick: () => void
  isDragTarget: boolean
  onDragOver: (e: React.DragEvent) => void
  onDragLeave: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
  onRename: () => void
  latestDate?: string
  docCount?: number
}

export function GridFolderCard({
  folder,
  onClick,
  isDragTarget,
  onDragOver,
  onDragLeave,
  onDrop,
  onRename,
  latestDate,
  docCount,
}: GridFolderCardProps) {
  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`relative flex flex-col rounded-xl border transition-all cursor-pointer group
        ${isDragTarget
          ? 'border-[#00C2FF] bg-[#00C2FF]/10 ring-2 ring-[#00C2FF]/30'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
        }`}
    >
      {/* Conteo de docs — visible siempre, se oculta al hover para dar paso al lápiz */}
      {docCount !== undefined && docCount > 0 && (
        <span className="absolute top-2 right-2 z-10 group-hover:opacity-0 transition-opacity text-[9px] font-medium text-slate-400 bg-slate-100 rounded px-1.5 py-0.5 leading-none">
          {docCount} docs
        </span>
      )}

      {/* Botón renombrar — aparece al hover */}
      <button
        onClick={e => { e.stopPropagation(); onRename() }}
        className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity bg-white/80 hover:bg-white rounded-md p-1"
        title="Renombrar carpeta"
      >
        <Pencil className="w-3 h-3 text-slate-500" />
      </button>

      {/* Área de ícono */}
      <div className="h-[120px] flex items-center justify-center bg-slate-50 rounded-t-xl" onClick={onClick}>
        <Folder className="w-12 h-12 text-[#00C2FF]" />
      </div>

      {/* Footer */}
      <div className="px-2 py-2" onClick={onClick}>
        <p
          className="text-[11px] font-semibold text-[#1A2744] leading-snug line-clamp-2"
          title={folder.name}
        >
          {folder.name}
        </p>
        <div className="flex items-center justify-between mt-0.5">
          {folder.specialty_code && (
            <span className="text-[9px] font-mono text-slate-400 uppercase">{folder.specialty_code}</span>
          )}
          {latestDate && (
            <span className="text-[9px] text-slate-400">{formatVersionDate(latestDate)}</span>
          )}
        </div>
      </div>
    </div>
  )
}
