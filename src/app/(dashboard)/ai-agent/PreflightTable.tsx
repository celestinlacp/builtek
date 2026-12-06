'use client'
import { useState } from 'react'
import { CheckCircle2, Loader2, Pencil, Check, X, AlertTriangle } from 'lucide-react'

// ── Types ────────────────────────────────────────────────────────────────────

export type FileClassification = {
  id: string
  file: File
  filename: string
  doc_type: string | null
  specialty_code: string | null
  doc_key: string | null
  revision: string | null
  confidence: 'high' | 'medium' | 'low'
  status: 'new' | 'duplicate' | 'new_version' | 'uploading' | 'done' | 'error' | 'skipped'
  duplicateAction?: 'skip' | 'version' | 'replace'
  errorMsg?: string
  uploadProgress?: number
}

type Props = {
  items: FileClassification[]
  onChange: (items: FileClassification[]) => void
  uploading: boolean
}

// ── Editable cell ────────────────────────────────────────────────────────────

function EditableCell({
  value,
  onSave,
  disabled,
}: {
  value: string | null
  onSave: (val: string | null) => void
  disabled: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [localVal, setLocalVal] = useState(value ?? '')

  const commit = () => {
    setEditing(false)
    onSave(localVal.trim() || null)
  }

  if (disabled) {
    return (
      <span className="text-xs text-slate-500 font-mono">
        {value ?? <span className="text-slate-300 italic">—</span>}
      </span>
    )
  }

  if (editing) {
    return (
      <span className="flex items-center gap-1">
        <input
          autoFocus
          value={localVal}
          onChange={e => setLocalVal(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); commit() }
            if (e.key === 'Escape') { setEditing(false); setLocalVal(value ?? '') }
          }}
          onBlur={commit}
          className="w-24 text-xs border border-[#00C2FF] rounded px-1.5 py-0.5 font-mono focus:outline-none focus:ring-1 focus:ring-[#00C2FF]/30"
        />
        <button
          onMouseDown={e => { e.preventDefault(); commit() }}
          className="text-green-500 hover:text-green-700"
        >
          <Check className="w-3 h-3" />
        </button>
        <button
          onMouseDown={e => { e.preventDefault(); setEditing(false); setLocalVal(value ?? '') }}
          className="text-slate-400 hover:text-red-500"
        >
          <X className="w-3 h-3" />
        </button>
      </span>
    )
  }

  return (
    <button
      onClick={() => { setEditing(true); setLocalVal(value ?? '') }}
      className="group flex items-center gap-1 text-xs font-mono text-slate-700 hover:text-[#1A2744] transition-colors"
    >
      {value ?? <span className="text-slate-300 italic">—</span>}
      <Pencil className="w-2.5 h-2.5 text-slate-300 group-hover:text-[#00C2FF] transition-colors" />
    </button>
  )
}

// ── Missing doc key inline input ─────────────────────────────────────────────

function MissingDocKeyInput({ onSave }: { onSave: (val: string | null) => void }) {
  const [val, setVal] = useState('')

  const commit = () => {
    if (val.trim()) onSave(val.trim())
  }

  return (
    <input
      value={val}
      onChange={e => setVal(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); commit() }
      }}
      onBlur={commit}
      placeholder="Requerida *"
      className="w-28 text-xs border border-red-400 rounded px-1.5 py-0.5 font-mono focus:outline-none focus:ring-1 focus:ring-red-300 placeholder:text-red-400"
    />
  )
}

// ── Status badge ─────────────────────────────────────────────────────────────

function StatusBadge({ item }: { item: FileClassification }) {
  if (item.status === 'uploading') {
    return (
      <span className="flex items-center gap-1 text-[11px] font-semibold text-[#007A9E] bg-[#00C2FF]/10 px-2 py-0.5 rounded-full">
        <Loader2 className="w-3 h-3 animate-spin" />
        Subiendo
      </span>
    )
  }
  if (item.status === 'done') {
    return (
      <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
        <CheckCircle2 className="w-3 h-3 text-green-500" />
        Listo
      </span>
    )
  }
  if (item.status === 'error') {
    return (
      <span className="text-[11px] font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
        Error
      </span>
    )
  }
  if (item.status === 'skipped') {
    return (
      <span className="text-[11px] font-semibold text-slate-400 bg-slate-50 px-2 py-0.5 rounded-full">
        Omitido
      </span>
    )
  }
  if (item.status === 'duplicate') {
    return (
      <span className="text-[11px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
        Duplicado
      </span>
    )
  }
  if (item.status === 'new_version') {
    return (
      <span className="text-[11px] font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">
        Nueva versión
      </span>
    )
  }
  // 'new'
  return (
    <span className="text-[11px] font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
      Nuevo
    </span>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function PreflightTable({ items, onChange, uploading }: Props) {
  const updateItem = (id: string, patch: Partial<FileClassification>) => {
    onChange(items.map(item => item.id === id ? { ...item, ...patch } : item))
  }

  const counts = {
    new: items.filter(i => i.status === 'new' || i.status === 'new_version').length,
    duplicate: items.filter(i => i.status === 'duplicate').length,
    error: items.filter(i => i.status === 'error').length,
    done: items.filter(i => i.status === 'done').length,
  }

  return (
    <div className="bg-white border border-slate-100 rounded-2xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60">
              <th className="text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-4 py-3 w-[30%]">Archivo</th>
              <th className="text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">Tipo</th>
              <th className="text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">Disciplina</th>
              <th className="text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">Clave</th>
              <th className="text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">Revisión</th>
              <th className="text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">Estado</th>
              <th className="text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {items.map(item => {
              const missingDocKey = !item.doc_key && item.status !== 'skipped' && item.duplicateAction !== 'skip'
              return (
              <tr
                key={item.id}
                className={`transition-colors ${
                  missingDocKey ? 'bg-orange-50 border-l-2 border-orange-400' :
                  item.status === 'done' ? 'bg-green-50/30' :
                  item.status === 'error' ? 'bg-red-50/30' :
                  item.status === 'skipped' ? 'opacity-50' :
                  'hover:bg-slate-50/50'
                }`}
              >
                {/* Archivo */}
                <td className="px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#1A2744] truncate max-w-[200px]" title={item.filename}>
                      {item.filename}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {(item.file.size / 1024).toFixed(0)} KB
                      {item.confidence && (
                        <span className={`ml-1.5 font-medium ${
                          item.confidence === 'high' ? 'text-green-500' :
                          item.confidence === 'medium' ? 'text-amber-500' :
                          'text-slate-400'
                        }`}>
                          · {item.confidence === 'high' ? 'Alta confianza' : item.confidence === 'medium' ? 'Media' : 'Baja'}
                        </span>
                      )}
                    </p>
                    {/* Progress bar when uploading */}
                    {item.status === 'uploading' && (
                      <div className="mt-1 h-1 bg-slate-100 rounded-full overflow-hidden w-full max-w-[200px]">
                        <div
                          className="h-full bg-[#00C2FF] rounded-full transition-all duration-300"
                          style={{ width: `${item.uploadProgress ?? 0}%` }}
                        />
                      </div>
                    )}
                    {/* Error message */}
                    {item.status === 'error' && item.errorMsg && (
                      <p className="text-[10px] text-red-500 mt-0.5 truncate max-w-[200px]" title={item.errorMsg}>
                        {item.errorMsg}
                      </p>
                    )}
                  </div>
                </td>

                {/* Tipo */}
                <td className="px-3 py-3">
                  <EditableCell
                    value={item.doc_type}
                    onSave={val => updateItem(item.id, { doc_type: val })}
                    disabled={uploading || item.status === 'done' || item.status === 'uploading'}
                  />
                </td>

                {/* Disciplina */}
                <td className="px-3 py-3">
                  <EditableCell
                    value={item.specialty_code}
                    onSave={val => updateItem(item.id, { specialty_code: val })}
                    disabled={uploading || item.status === 'done' || item.status === 'uploading'}
                  />
                </td>

                {/* Clave */}
                <td className="px-3 py-3">
                  {missingDocKey && !uploading ? (
                    <MissingDocKeyInput
                      onSave={val => updateItem(item.id, { doc_key: val })}
                    />
                  ) : (
                    <EditableCell
                      value={item.doc_key}
                      onSave={val => updateItem(item.id, { doc_key: val })}
                      disabled={uploading || item.status === 'done' || item.status === 'uploading'}
                    />
                  )}
                </td>

                {/* Revisión */}
                <td className="px-3 py-3">
                  <span className="text-xs font-mono text-slate-500">
                    {item.revision ?? <span className="text-slate-300">—</span>}
                  </span>
                </td>

                {/* Estado */}
                <td className="px-3 py-3">
                  <div className="flex flex-col gap-1">
                    <StatusBadge item={item} />
                    {missingDocKey && (
                      <span className="flex items-center gap-1 text-[10px] font-semibold text-orange-600 bg-orange-100 px-1.5 py-0.5 rounded-full w-fit">
                        <AlertTriangle className="w-2.5 h-2.5" />
                        Sin clave
                      </span>
                    )}
                  </div>
                </td>

                {/* Acción */}
                <td className="px-3 py-3">
                  {item.status === 'duplicate' && !uploading && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateItem(item.id, { duplicateAction: 'skip', status: 'skipped' })}
                        className={`text-[10px] font-semibold px-2 py-1 rounded-lg border transition-colors ${
                          item.duplicateAction === 'skip'
                            ? 'bg-slate-200 border-slate-400 text-slate-700'
                            : 'border-slate-200 text-slate-500 hover:border-slate-400 hover:text-slate-700'
                        }`}
                      >
                        Omitir
                      </button>
                      <button
                        onClick={() => updateItem(item.id, { duplicateAction: 'version', status: 'new_version' })}
                        className={`text-[10px] font-semibold px-2 py-1 rounded-lg border transition-colors ${
                          item.duplicateAction === 'version'
                            ? 'bg-blue-100 border-blue-400 text-blue-700'
                            : 'border-slate-200 text-slate-500 hover:border-blue-300 hover:text-blue-700'
                        }`}
                      >
                        Versionar
                      </button>
                      <button
                        onClick={() => updateItem(item.id, { duplicateAction: 'replace', status: 'new_version' })}
                        className={`text-[10px] font-semibold px-2 py-1 rounded-lg border transition-colors ${
                          item.duplicateAction === 'replace'
                            ? 'bg-amber-100 border-amber-400 text-amber-700'
                            : 'border-slate-200 text-slate-500 hover:border-amber-300 hover:text-amber-700'
                        }`}
                      >
                        Reemplazar
                      </button>
                    </div>
                  )}
                  {item.status === 'skipped' && !uploading && (
                    <button
                      onClick={() => updateItem(item.id, { status: 'duplicate', duplicateAction: undefined })}
                      className="text-[10px] text-slate-400 hover:text-slate-600 underline"
                    >
                      Revertir
                    </button>
                  )}
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Footer summary */}
      <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/40 flex items-center gap-4 text-[11px] text-slate-500">
        {counts.new > 0 && (
          <span className="text-green-600 font-semibold">{counts.new} nuevos</span>
        )}
        {counts.duplicate > 0 && (
          <span className="text-amber-600 font-semibold">{counts.duplicate} duplicados</span>
        )}
        {counts.done > 0 && (
          <span className="text-slate-500">{counts.done} subidos</span>
        )}
        {counts.error > 0 && (
          <span className="text-red-600 font-semibold">{counts.error} errores</span>
        )}
        <span className="ml-auto text-slate-400">{items.length} archivos total</span>
      </div>
    </div>
  )
}
