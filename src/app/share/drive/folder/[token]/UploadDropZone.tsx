'use client'

// Drop zone para subida externa. Sin auth.
// Props: token, folderId, onUploaded(file: SharedFile)
// Flujo:
//   1. Usuario arrastra o selecciona archivo(s)
//   2. POST /api/drive/share/folder/[token]/upload → { uploadUrl, storageKey, fileType, fileId }
//   3. PUT uploadUrl con el archivo (fetch directo a R2)
//   4. POST /api/drive/share/folder/[token]/confirm → { id, name, file_type, file_size, created_at, folder_id }
//   5. Llama onUploaded(confirmedFile)
// UX: drag-over highlight, barra de progreso por archivo, estado de éxito/error

import { useRef, useState, useCallback, DragEvent, ChangeEvent } from 'react'
import { Upload, Loader2, CheckCircle, XCircle } from 'lucide-react'
import type { SharedFile } from './FolderShareContent'

type UploadStatus = 'idle' | 'uploading' | 'success' | 'error'

type FileUploadState = {
  name:     string
  progress: number
  status:   UploadStatus
  error?:   string
}

type Props = {
  token:      string
  folderId:   string
  onUploaded: (file: SharedFile) => void
}

export function UploadDropZone({ token, folderId, onUploaded }: Props) {
  const [dragOver, setDragOver]   = useState(false)
  const [uploads,  setUploads]    = useState<FileUploadState[]>([])
  const inputRef                  = useRef<HTMLInputElement>(null)

  function updateUpload(index: number, patch: Partial<FileUploadState>) {
    setUploads(prev => prev.map((u, i) => i === index ? { ...u, ...patch } : u))
  }

  async function processFile(file: File, index: number) {
    updateUpload(index, { status: 'uploading', progress: 0 })

    try {
      // 1. Request presigned URL
      const presignRes = await fetch(`/api/drive/share/folder/${token}/upload`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          fileName:    file.name,
          contentType: file.type || 'application/octet-stream',
          fileSize:    file.size,
        }),
      })

      if (!presignRes.ok) {
        const data = await presignRes.json().catch(() => ({}))
        throw new Error(data.error ?? `Error ${presignRes.status}`)
      }

      const { uploadUrl, storageKey, fileType, fileId } = await presignRes.json()

      updateUpload(index, { progress: 20 })

      // 2. PUT to R2
      const putRes = await fetch(uploadUrl, {
        method:  'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body:    file,
      })

      if (!putRes.ok) {
        throw new Error(`Error al subir a storage: ${putRes.status}`)
      }

      updateUpload(index, { progress: 80 })

      // 3. Confirm
      const confirmRes = await fetch(`/api/drive/share/folder/${token}/confirm`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          storageKey,
          fileName:  file.name,
          fileType,
          fileSize:  file.size,
          fileId,
          folderId,
        }),
      })

      if (!confirmRes.ok) {
        const data = await confirmRes.json().catch(() => ({}))
        throw new Error(data.error ?? `Error al confirmar: ${confirmRes.status}`)
      }

      const confirmed: SharedFile = await confirmRes.json()

      updateUpload(index, { progress: 100, status: 'success' })
      onUploaded(confirmed)

    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error desconocido'
      updateUpload(index, { status: 'error', error: message })
    }
  }

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const fileArray = Array.from(files) // capturar antes de que FileList se invalide
    if (fileArray.length === 0) return
    const newUploads: FileUploadState[] = fileArray.map(f => ({
      name: f.name, progress: 0, status: 'idle',
    }))
    setUploads(prev => {
      const offset = prev.length
      setTimeout(() => {
        fileArray.forEach((file, i) => processFile(file, offset + i))
      }, 0)
      return [...prev, ...newUploads]
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, folderId])

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragOver(false)
    handleFiles(e.dataTransfer.files)
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragOver(true)
  }

  function handleDragLeave() {
    setDragOver(false)
  }

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    handleFiles(e.target.files)
    // reset so same file can be re-selected if needed
    e.target.value = ''
  }

  return (
    <div className="mb-6">
      {/* Drop zone */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => inputRef.current?.click()}
        className={`
          flex flex-col items-center justify-center gap-2 cursor-pointer
          border-2 border-dashed rounded-xl px-6 py-8 transition-colors
          ${dragOver
            ? 'border-[#00C2FF] bg-[#00C2FF]/5'
            : 'border-slate-200 bg-slate-50 hover:border-[#00C2FF]/50 hover:bg-[#00C2FF]/5'
          }
        `}
      >
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
            dragOver ? 'bg-[#00C2FF]/20' : 'bg-slate-100'
          }`}
        >
          <Upload className={`w-5 h-5 transition-colors ${dragOver ? 'text-[#00C2FF]' : 'text-slate-400'}`} />
        </div>
        <p className="text-sm font-medium text-slate-700">
          {dragOver ? 'Suelta para subir' : 'Arrastra archivos aquí o haz clic para seleccionar'}
        </p>
        <p className="text-xs text-slate-400">Cualquier tipo de archivo</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleInputChange}
        />
      </div>

      {/* Upload progress list */}
      {uploads.length > 0 && (
        <div className="mt-3 space-y-2">
          {uploads.map((u, i) => (
            <div key={i} className="flex items-center gap-3 bg-white border border-slate-100 rounded-lg px-3 py-2">
              {u.status === 'uploading' && (
                <Loader2 className="w-4 h-4 text-[#00C2FF] animate-spin flex-shrink-0" />
              )}
              {u.status === 'success' && (
                <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0" />
              )}
              {u.status === 'error' && (
                <XCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
              )}
              {u.status === 'idle' && (
                <div className="w-4 h-4 rounded-full border-2 border-slate-200 flex-shrink-0" />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-slate-700 truncate">{u.name}</p>
                {u.status === 'uploading' && (
                  <div className="mt-1 h-1 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#00C2FF] rounded-full transition-all duration-300"
                      style={{ width: `${u.progress}%` }}
                    />
                  </div>
                )}
                {u.status === 'error' && (
                  <p className="text-[10px] text-red-400 mt-0.5">{u.error}</p>
                )}
                {u.status === 'success' && (
                  <p className="text-[10px] text-green-500 mt-0.5">Subido correctamente</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
