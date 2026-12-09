'use client'
import { useState, useCallback, useRef } from 'react'
import { Upload, Loader2, CheckCircle2, AlertTriangle, X, ChevronDown } from 'lucide-react'
import JSZip from 'jszip'
import { createClient } from '@/lib/supabase/client'
import PreflightTable, { type FileClassification } from './PreflightTable'

type Project = { id: string; name: string; builtek_id: string | null }

type PanelState = 'idle' | 'classifying' | 'preflight' | 'uploading' | 'done'

type Props = {
  workspaceId: string
  projects: Project[]
  initialProjectId?: string
  onClose?: () => void
  userRole?: string
}

export default function KotaBulkPanel({ workspaceId, projects, initialProjectId, onClose, userRole }: Props) {
  const [panelState, setPanelState] = useState<PanelState>('idle')
  const [selectedProjectId, setSelectedProjectId] = useState(initialProjectId ?? '')
  const [items, setItems] = useState<FileClassification[]>([])
  const [error, setError] = useState<string | null>(null)
  const [classifyError, setClassifyError] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [uploadedCount, setUploadedCount] = useState(0)
  const [errorCount, setErrorCount] = useState(0)
  const [emissionDate, setEmissionDate] = useState('')
  const [author, setAuthor] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ── Helper to update a single item ──────────────────────────────────────────

  const updateItem = useCallback((id: string, patch: Partial<FileClassification>) => {
    setItems(prev => prev.map(item => item.id === id ? { ...item, ...patch } : item))
  }, [])

  // ── Upload one file ──────────────────────────────────────────────────────────

  const uploadOne = useCallback(async (item: FileClassification) => {
    updateItem(item.id, { status: 'uploading', uploadProgress: 0 })

    try {
      // 1. Presign
      const presignRes = await fetch('/api/documents/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: item.filename,
          contentType: item.file.type || 'application/octet-stream',
          workspaceId,
          projectId: selectedProjectId,
          specialtyCode: item.specialty_code ?? 'GEN',
          fileName: item.filename,
          fileSize: item.file.size,
        })
      })

      if (!presignRes.ok) {
        const presignData = await presignRes.json()
        throw new Error(presignData.error ?? 'Error obteniendo URL de subida')
      }

      const { uploadUrl, storageKey } = await presignRes.json()

      updateItem(item.id, { uploadProgress: 30 })

      // 2. Upload to R2
      const uploadRes = await fetch(uploadUrl, {
        method: 'PUT',
        body: item.file,
        headers: { 'Content-Type': item.file.type || 'application/octet-stream' }
      })

      if (!uploadRes.ok) {
        throw new Error(`Error subiendo a R2: ${uploadRes.status}`)
      }

      updateItem(item.id, { uploadProgress: 70 })

      // 3. Register in DB
      const ext = item.filename.split('.').pop()?.toLowerCase() ?? 'pdf'
      let action: 'new' | 'new_version' | 'replace' = 'new'
      if (item.status === 'duplicate' || item.status === 'new_version') {
        if (item.duplicateAction === 'replace') action = 'replace'
        else action = 'new_version'
      }

      const registerRes = await fetch('/api/kota/register-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: selectedProjectId,
          workspace_id: workspaceId,
          specialty_code: item.specialty_code,
          file_name: item.filename,
          display_name: item.filename.replace(/\.[^/.]+$/, ''),
          storage_key: storageKey,
          file_type: ext,
          file_size: item.file.size,
          doc_type: item.doc_type,
          doc_key: item.doc_key,
          revision: item.revision,
          emission_date: emissionDate || null,
          author: author || null,
          action,
        })
      })

      if (!registerRes.ok) {
        const regData = await registerRes.json()
        throw new Error(regData.error ?? 'Error registrando documento')
      }

      updateItem(item.id, { status: 'done', uploadProgress: 100 })
      setUploadedCount(prev => prev + 1)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error desconocido'
      updateItem(item.id, { status: 'error', errorMsg: msg })
      setErrorCount(prev => prev + 1)
    }
  }, [workspaceId, selectedProjectId, updateItem])

  // ── Handle upload all ────────────────────────────────────────────────────────

  const handleUpload = useCallback(async () => {
    setPanelState('uploading')
    setUploadedCount(0)
    setErrorCount(0)

    const toUpload = items.filter(item =>
      item.status !== 'skipped' && item.duplicateAction !== 'skip'
    )

    // Safety net: skip items without doc_key (should not happen if canConfirm was respected)
    for (const item of toUpload) {
      if (!item.doc_key) {
        console.warn('[KotaBulkPanel] Skipping item without doc_key:', item.filename)
        updateItem(item.id, { status: 'skipped' })
      }
    }

    // Upload in chunks of 5
    for (let i = 0; i < toUpload.length; i += 5) {
      const chunk = toUpload.slice(i, i + 5)
      await Promise.allSettled(chunk.map(item => uploadOne(item)))
    }

    setPanelState('done')
  }, [items, uploadOne])

  // ── Handle files dropped/selected ───────────────────────────────────────────

  const handleFiles = useCallback(async (files: FileList | File[]) => {
    if (!selectedProjectId) {
      setError('Selecciona un proyecto antes de subir archivos')
      return
    }

    setPanelState('classifying')
    setError(null)

    // Extract files (handle ZIPs)
    const allFiles: File[] = []
    const invalidFiles: string[] = []

    for (const file of Array.from(files)) {
      if (file.name.toLowerCase().endsWith('.zip')) {
        try {
          const zip = await JSZip.loadAsync(file)
          for (const [path, entry] of Object.entries(zip.files)) {
            if (entry.dir) continue
            const ext = path.split('.').pop()?.toLowerCase()
            if (!['pdf', 'dwg', 'dxf'].includes(ext ?? '')) continue
            const blob = await entry.async('blob')
            const name = path.split('/').pop() ?? path
            allFiles.push(new File([blob], name, { type: blob.type }))
          }
        } catch {
          invalidFiles.push(file.name)
        }
      } else {
        const ext = file.name.split('.').pop()?.toLowerCase()
        if (['pdf', 'dwg', 'dxf'].includes(ext ?? '')) {
          allFiles.push(file)
        } else {
          invalidFiles.push(file.name)
        }
      }
    }

    if (allFiles.length === 0) {
      setError(
        invalidFiles.length > 0
          ? `Archivos rechazados (solo PDF, DWG, DXF): ${invalidFiles.join(', ')}`
          : 'No se encontraron archivos PDF, DWG o DXF válidos.'
      )
      setPanelState('idle')
      return
    }

    // Engineer role: limit to 1 file at a time
    if (userRole === 'engineer' && allFiles.length > 1) {
      setError('Como Engineer solo puedes subir un archivo a la vez.')
      setPanelState('idle')
      return
    }

    // Classify with Kota
    let classifications: Array<{
      filename: string
      doc_type: string | null
      specialty_code: string | null
      doc_key: string | null
      revision: string | null
      confidence: 'high' | 'medium' | 'low'
    }> = []

    try {
      const response = await fetch('/api/kota/classify-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: selectedProjectId,
          workspace_id: workspaceId,
          filenames: allFiles.map(f => f.name)
        })
      })

      const data = await response.json()

      if (data.error || !response.ok) {
        setClassifyError(data.message ?? 'No se pudo conectar con Kota. Verifica la API key de Gemini.')
        classifications = data.classifications ?? []
      } else {
        classifications = data.classifications ?? []
      }
    } catch {
      // If classification fails, proceed with empty classifications (low confidence)
      setClassifyError('No se pudo conectar con Kota. Verifica la API key de Gemini.')
      classifications = allFiles.map(f => ({
        filename: f.name,
        doc_type: null,
        specialty_code: null,
        doc_key: null,
        revision: null,
        confidence: 'low' as const,
      }))
    }

    // Detect duplicates against Supabase
    const supabase = createClient()
    const docKeys = classifications.map(c => c.doc_key).filter(Boolean) as string[]

    let existingPairs = new Set<string>()

    if (docKeys.length > 0) {
      const { data: existing } = await supabase
        .from('documents')
        .select('doc_key, file_type')
        .eq('project_id', selectedProjectId)
        .eq('is_current', true)
        .in('doc_key', docKeys)

      existingPairs = new Set(
        existing?.map((d: { doc_key: string; file_type: string | null }) => `${d.doc_key}|${d.file_type ?? ''}`) ?? []
      )
    }

    // Build items for PreflightTable
    const newItems: FileClassification[] = allFiles.map((file, i) => {
      const cls = classifications[i] ?? {
        doc_type: null, specialty_code: null, doc_key: null, revision: null, confidence: 'low' as const,
      }
      const fileExt = file.name.split('.').pop()?.toLowerCase() ?? ''
      const isDuplicate = cls.doc_key ? existingPairs.has(`${cls.doc_key}|${fileExt}`) : false
      return {
        id: crypto.randomUUID(),
        file,
        filename: file.name,
        doc_type: cls.doc_type ?? null,
        specialty_code: cls.specialty_code ?? null,
        doc_key: cls.doc_key ?? null,
        revision: cls.revision ?? null,
        confidence: cls.confidence ?? 'low',
        status: isDuplicate ? 'duplicate' : 'new',
      }
    })

    setItems(newItems)
    setPanelState('preflight')
  }, [selectedProjectId, workspaceId])

  // ── Drop zone events ─────────────────────────────────────────────────────────

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const onDragLeave = useCallback(() => {
    setIsDragging(false)
  }, [])

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    if (e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files)
    }
  }, [handleFiles])

  // ── Computed ─────────────────────────────────────────────────────────────────

  const hasUnresolvedDuplicates = items.some(
    item => item.status === 'duplicate' && !item.duplicateAction
  )

  const uploadableCount = items.filter(
    item => item.status !== 'skipped' && item.duplicateAction !== 'skip'
  ).length

  const duplicateCount = items.filter(i => i.status === 'duplicate').length

  const unclassified = items.filter(
    item => !item.doc_key && item.status !== 'skipped' && item.duplicateAction !== 'skip'
  ).length

  const canConfirm = unclassified === 0
    && !items.some(i => i.status === 'duplicate' && !i.duplicateAction)
    && emissionDate.trim() !== ''
    && author.trim() !== ''

  const reset = () => {
    setItems([])
    setError(null)
    setClassifyError(null)
    setUploadedCount(0)
    setErrorCount(0)
    setEmissionDate('')
    setAuthor('')
    setPanelState('idle')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">

      {/* ── Project selector ── */}
      <div className="bg-white border border-slate-100 rounded-2xl p-5">
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
          Proyecto destino
        </label>
        <div className="relative">
          <select
            value={selectedProjectId}
            onChange={e => setSelectedProjectId(e.target.value)}
            disabled={panelState !== 'idle'}
            className="w-full appearance-none border border-slate-200 rounded-xl px-4 py-2.5 pr-9 text-sm text-[#1A2744] bg-white focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/30 focus:border-[#00C2FF] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <option value="">— Seleccionar proyecto —</option>
            {projects.map(p => (
              <option key={p.id} value={p.id}>
                {p.builtek_id ? `[${p.builtek_id}] ` : ''}{p.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        </div>
      </div>

      {/* ── Idle: Drop zone ── */}
      {panelState === 'idle' && (
        <div
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`relative border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all ${
            isDragging
              ? 'border-[#00C2FF] bg-[#00C2FF]/5'
              : 'border-slate-200 hover:border-[#00C2FF]/50 hover:bg-slate-50/60'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.dwg,.dxf,.zip"
            className="hidden"
            onChange={e => e.target.files && handleFiles(e.target.files)}
          />
          <Upload className={`w-10 h-10 mx-auto mb-3 transition-colors ${isDragging ? 'text-[#00C2FF]' : 'text-slate-300'}`} />
          <p className="text-sm font-semibold text-slate-600 mb-1">
            Arrastra planos aquí o haz clic para seleccionar
          </p>
          <p className="text-xs text-slate-400">
            {userRole === 'engineer'
              ? 'Arrastra un archivo PDF, DWG o DXF (máx. 1 archivo)'
              : 'PDF, DWG, DXF — también puedes subir un archivo .zip con múltiples planos'}
          </p>
          {error && (
            <div className="mt-4 flex items-center justify-center gap-2 text-sm text-red-600">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}
        </div>
      )}

      {/* ── Classifying spinner ── */}
      {panelState === 'classifying' && (
        <div className="bg-white border border-slate-100 rounded-2xl p-12 text-center">
          <div className="relative w-14 h-14 mx-auto mb-4">
            <div className="absolute inset-0 rounded-full border-4 border-[#00C2FF]/20" />
            <div className="absolute inset-0 rounded-full border-4 border-[#00C2FF] border-t-transparent animate-spin" />
          </div>
          <p className="text-sm font-semibold text-[#1A2744]">Kota está clasificando los archivos...</p>
          <p className="text-xs text-slate-400 mt-1">Analizando nombres y detectando duplicados</p>
        </div>
      )}

      {/* ── Preflight ── */}
      {panelState === 'preflight' && (
        <div className="space-y-4">
          {/* Classify error banner */}
          {classifyError && (
            <div className="mb-4 flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
              <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-amber-800">Kota no pudo clasificar automáticamente</p>
                <p className="text-xs text-amber-700 mt-0.5">{classifyError}</p>
                <p className="text-xs text-amber-600 mt-1">Puedes clasificar cada archivo manualmente usando los campos editables.</p>
              </div>
            </div>
          )}

          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-[#1A2744]">
                {items.length} archivo{items.length !== 1 ? 's' : ''} listos
                {duplicateCount > 0 && (
                  <span className="ml-2 text-amber-600">· {duplicateCount} duplicado{duplicateCount !== 1 ? 's' : ''} detectado{duplicateCount !== 1 ? 's' : ''}</span>
                )}
              </p>
              {hasUnresolvedDuplicates && (
                <p className="text-xs text-amber-600 mt-0.5 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  Resuelve los duplicados antes de continuar
                </p>
              )}
            </div>
            <button
              onClick={() => { reset(); onClose?.() }}
              className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              Cancelar
            </button>
          </div>

          <PreflightTable items={items} onChange={setItems} uploading={false} />

          {/* Metadatos del lote */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Metadatos del lote — obligatorios
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Fecha de versión <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={emissionDate}
                  onChange={e => setEmissionDate(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm text-[#1A2744] focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/30 focus:border-[#00C2FF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Autor <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={e => setAuthor(e.target.value)}
                  placeholder="Nombre del autor del documento"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm text-[#1A2744] placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/30 focus:border-[#00C2FF]"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              Se aplicarán a los {uploadableCount} archivo{uploadableCount !== 1 ? 's' : ''} de este lote.
            </p>
          </div>

          {/* Footer CTA */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => { reset(); onClose?.() }}
              className="text-sm text-slate-500 hover:text-slate-700 transition-colors"
            >
              Cancelar
            </button>
            <div className="flex flex-col items-end gap-1">
              {unclassified > 0 && (
                <p className="text-xs text-orange-600 font-medium">
                  {unclassified} archivo{unclassified !== 1 ? 's' : ''} sin clave Builtek — completa o descarta antes de subir
                </p>
              )}
              {(!emissionDate || !author) && unclassified === 0 && !hasUnresolvedDuplicates && (
                <p className="text-xs text-orange-600 font-medium">
                  Completa fecha de versión y autor antes de subir
                </p>
              )}
              <button
                onClick={handleUpload}
                disabled={!canConfirm || uploadableCount === 0}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#1A2744] to-[#243660] text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-[#1A2744]/20"
              >
                <Upload className="w-4 h-4" />
                Confirmar y subir ({uploadableCount} archivo{uploadableCount !== 1 ? 's' : ''})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Uploading ── */}
      {panelState === 'uploading' && (
        <div className="space-y-4">
          {/* Global progress */}
          <div className="bg-white border border-slate-100 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#00C2FF]" />
                <span className="text-sm font-semibold text-[#1A2744]">
                  Subiendo archivos...
                </span>
              </div>
              <span className="text-xs text-slate-500">
                {uploadedCount + errorCount} / {items.filter(i => i.status !== 'skipped' && i.duplicateAction !== 'skip').length}
              </span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#00C2FF] rounded-full transition-all duration-500"
                style={{
                  width: `${
                    items.filter(i => i.status !== 'skipped' && i.duplicateAction !== 'skip').length > 0
                      ? Math.round(
                          ((uploadedCount + errorCount) /
                            items.filter(i => i.status !== 'skipped' && i.duplicateAction !== 'skip').length) * 100
                        )
                      : 0
                  }%`
                }}
              />
            </div>
          </div>

          <PreflightTable items={items} onChange={setItems} uploading={true} />
        </div>
      )}

      {/* ── Done ── */}
      {panelState === 'done' && (
        <div className="bg-white border border-slate-100 rounded-2xl p-10 text-center">
          <div className="w-16 h-16 bg-green-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-8 h-8 text-green-600" />
          </div>
          <h3 className="text-base font-bold text-[#1A2744] mb-1">
            {uploadedCount} archivo{uploadedCount !== 1 ? 's' : ''} subido{uploadedCount !== 1 ? 's' : ''} correctamente
            {errorCount > 0 && (
              <span className="text-red-500"> · {errorCount} error{errorCount !== 1 ? 'es' : ''}</span>
            )}
          </h3>
          <p className="text-sm text-slate-400 mb-6">
            Los documentos ya están disponibles en la sección de Documentos del proyecto.
          </p>
          <div className="flex items-center justify-center gap-3">
            {onClose && (
              <button
                onClick={onClose}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50 transition-colors"
              >
                Cerrar
              </button>
            )}
            <button
              onClick={reset}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1A2744] text-white text-sm font-semibold hover:bg-[#243660] transition-colors"
            >
              <Upload className="w-4 h-4" />
              Subir otro lote
            </button>
          </div>
          {errorCount > 0 && (
            <div className="mt-6">
              <p className="text-xs text-slate-400 mb-3">Archivos con error:</p>
              <PreflightTable
                items={items.filter(i => i.status === 'error')}
                onChange={() => {}}
                uploading={false}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
