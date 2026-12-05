'use client'
import { Folder, ChevronRight, ArrowLeft } from 'lucide-react'
import { TIPO_DOC_DEFAULT } from './utils'

type DocMin = {
  id: string
  doc_type: string | null
  file_type: string | null
}

type Props = {
  docs: DocMin[]
  activeDocType: string | null
  activePlanoFormat: 'pdf' | 'dwg' | null
  onSelectType: (code: string) => void
  onSelectPlanoFormat: (fmt: 'pdf' | 'dwg') => void
  onBack: () => void
}

function getLabelForCode(code: string): string {
  const entry = TIPO_DOC_DEFAULT.find(t => t.code === code)
  return entry ? entry.name : code
}

export default function DocTypeFolders({
  docs,
  activeDocType,
  activePlanoFormat,
  onSelectType,
  onSelectPlanoFormat,
  onBack,
}: Props) {
  // If a format filter is active, don't render anything — docs show directly
  if (activePlanoFormat !== null) return null

  // If a non-PLA type is selected, don't render anything — docs show directly
  if (activeDocType !== null && activeDocType !== 'PLA') return null

  // If PLA is selected but no format: show PDFs / DWGs subcarpetas
  if (activeDocType === 'PLA') {
    const plaDocs = docs.filter(d => d.doc_type === 'PLA')
    const pdfCount = plaDocs.filter(d => {
      const ft = (d.file_type || '').toLowerCase()
      return ft !== 'dwg' && ft !== 'dxf'
    }).length
    const dwgCount = plaDocs.filter(d => {
      const ft = (d.file_type || '').toLowerCase()
      return ft === 'dwg' || ft === 'dxf'
    }).length

    return (
      <div className="mb-4">
        {/* Breadcrumb */}
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-blue-600 mb-3 font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          Tipos de documento
        </button>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {pdfCount > 0 && (
            <button
              onClick={() => onSelectPlanoFormat('pdf')}
              className="flex items-center gap-3 p-3 bg-white border border-slate-100 rounded-xl hover:border-blue-200 hover:shadow-sm transition-all text-left group"
            >
              <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center flex-shrink-0 group-hover:bg-amber-100">
                <Folder className="w-5 h-5 text-amber-500" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#1A2744] truncate">PDFs</p>
                <p className="text-xs text-slate-400">{pdfCount} archivo{pdfCount !== 1 ? 's' : ''}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-blue-400 flex-shrink-0" />
            </button>
          )}
          {dwgCount > 0 && (
            <button
              onClick={() => onSelectPlanoFormat('dwg')}
              className="flex items-center gap-3 p-3 bg-white border border-slate-100 rounded-xl hover:border-blue-200 hover:shadow-sm transition-all text-left group"
            >
              <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center flex-shrink-0 group-hover:bg-amber-100">
                <Folder className="w-5 h-5 text-amber-500" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#1A2744] truncate">DWGs</p>
                <p className="text-xs text-slate-400">{dwgCount} archivo{dwgCount !== 1 ? 's' : ''}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-blue-400 flex-shrink-0" />
            </button>
          )}
        </div>
      </div>
    )
  }

  // Default: show folders for each distinct doc_type present in docs
  // Collect counts per type
  const typeCounts: Record<string, number> = {}
  docs.forEach(d => {
    const code = d.doc_type || '__none__'
    if (d.doc_type) {
      typeCounts[code] = (typeCounts[code] ?? 0) + 1
    }
  })

  // Sort alphabetically by label
  const types = Object.keys(typeCounts)
    .filter(code => typeCounts[code] > 0)
    .sort((a, b) => getLabelForCode(a).localeCompare(getLabelForCode(b), 'es'))

  if (types.length === 0) return null

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 mb-4">
      {types.map(code => {
        const count = typeCounts[code]
        const label = getLabelForCode(code)
        return (
          <button
            key={code}
            onClick={() => onSelectType(code)}
            className="flex items-center gap-3 p-3 bg-white border border-slate-100 rounded-xl hover:border-blue-200 hover:shadow-sm transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center flex-shrink-0 group-hover:bg-amber-100">
              <Folder className="w-5 h-5 text-amber-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[#1A2744] truncate">{label}</p>
              <p className="text-xs text-slate-400">{count} archivo{count !== 1 ? 's' : ''}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-blue-400 flex-shrink-0" />
          </button>
        )
      })}
    </div>
  )
}
