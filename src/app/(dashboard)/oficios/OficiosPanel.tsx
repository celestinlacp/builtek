'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  Plus, X, Pencil, Trash2, Eye, Upload, Loader2,
  FileText, Filter, ChevronDown, ChevronUp, Check, ArrowDownToLine,
  ArrowUpFromLine, Search, Sparkles, Download, Link, GitBranch,
  Paperclip, ExternalLink, Tag, LayoutList, Calendar, CalendarDays,
  ChevronRight, CheckCircle2, Mic
} from 'lucide-react'
import { createOficio, updateOficio, deleteOficio, deleteOficios, updateOficioStatus, responderOficio, addOficioAntecedente, removeOficioAntecedente, addOficioAnexo, removeOficioAnexo, createTaskFromOficio } from './actions'
import TrazabilidadView from './TrazabilidadView'

// ── Tipos ─────────────────────────────────────────────────────────────────────

type Oficio = {
  id: string
  tipo: 'entrada' | 'salida'
  tipo_documento: 'oficio' | 'tarjeta' | null
  no_oficio: string | null
  asunto: string
  fecha_documento: string | null
  fecha_recepcion: string | null
  proyecto_id: string | null
  proyecto2_id: string | null
  especialidad: string | null
  tema: string | null
  estado: 'pendiente' | 'en_atencion' | 'respondido' | 'archivado' | 'vigente'
  responde_a_id: string | null
  remitente: string | null
  destinatario: string | null
  assignee_id: string | null
  assignee2_id: string | null
  task_id: string | null
  storage_key: string | null
  file_name: string | null
  file_type: string | null
  file_size: number | null
  notas: string | null
  link_entrega?: string | null
  mesa_id: string | null
  copia_a: string | null
  para_conocimiento: string | null
  created_at: string
  created_by: string | null
  proyecto?: { id: string; name: string } | null
  proyecto2?: { id: string; name: string } | null
  assignee?: { id: string; full_name: string; initials: string | null } | null
  assignee2?: { id: string; full_name: string; initials: string | null } | null
}

type MesaTecnica = { id: string; nombre: string; codigo: string | null; especialidad: string | null }

type Antecedente = {
  id: string
  oficio_id: string
  ref_texto: string
  antecedente_oficio_id: string | null
}

type Anexo = {
  id: string
  oficio_id: string
  tipo: 'link' | 'archivo'
  nombre: string
  url: string | null
  storage_key: string | null
  file_name: string | null
  file_size: number | null
}

// ── Parser de filename ─────────────────────────────────────────────────────────

const ESPECIALIDAD_CODE_MAP: Record<string, string> = {
  ARQ: 'Arquitectura', EST: 'Estructuras', HID: 'Hidráulica',
  SAN: 'Sanitaria',   ELE: 'Eléctrica',   MEC: 'Mecánica',
  TOP: 'Topografía',  CIV: 'Civil',        INS: 'Instalaciones',
  GEN: 'General',
}

function parseDatePart(s: string): string | null {
  if (/^\d{8}$/.test(s)) return `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}`
  if (/^\d{7}$/.test(s)) return `${s.slice(0,4)}-${s.slice(4,5).padStart(2,'0')}-${s.slice(5,7)}`
  return null
}

function parseOficioFilename(fileName: string): {
  fecha_documento?: string; especialidad?: string; no_oficio?: string; asunto?: string
} {
  const name  = fileName.replace(/\.[^/.]+$/, '')
  const parts = name.split('-')
  if (parts.length < 2) return {}

  // 1. Date: first segment (YYYYMMDD or YYYYMDDD)
  const fecha_documento = parseDatePart(parts[0]) ?? undefined

  // 2. Skip "OF" separator if present (e.g. 20260315-OF-ARQ-1040-...)
  const ofSepIdx = parts.findIndex((p, i) => i > 0 && p.trim().toUpperCase() === 'OF')
  const startIdx = ofSepIdx !== -1 ? ofSepIdx + 1 : 1

  // 3. Asunto: first segment that contains a space
  let asuntoIdx = -1
  for (let i = startIdx; i < parts.length; i++) {
    if (parts[i].includes(' ')) { asuntoIdx = i; break }
  }
  const asunto = asuntoIdx !== -1 ? parts.slice(asuntoIdx).join('-').trim() : undefined

  const noOficioParts = parts.slice(startIdx, asuntoIdx !== -1 ? asuntoIdx : undefined)

  // 4. no_oficio — three strategies in priority order
  let no_oficio: string | undefined = noOficioParts.join('-') || undefined

  // A: SEDENA format  →  LFMQ-F12-1040
  const sedenaMatch = name.match(/\b(LFMQ-F\d+-\d+)\b/i)
  if (sedenaMatch) no_oficio = sedenaMatch[1].toUpperCase()

  // B: Slash-separated institutional  →  ATTRAPI/1.4.746/2026
  if (!sedenaMatch) {
    const slashMatch = name.match(/\b([A-Z]{3,10}\/[\w.\-\/]+\d{4})\b/i)
    if (slashMatch) no_oficio = slashMatch[1]
  }

  // C: Generic CODE-CODE-NUM-NUM  →  AIFA-MC-26-629 (already covered by noOficioParts join)

  // 5. Specialty — scan oficio parts first, then full name as fallback
  let especialidad: string | undefined
  for (const part of noOficioParts) {
    const code = ESPECIALIDAD_CODE_MAP[part.trim().toUpperCase()]
    if (code) { especialidad = code; break }
  }
  if (!especialidad) {
    const m = name.match(/\b(ARQ|EST|HID|SAN|ELE|MEC|TOP|CIV|INS|GEN)\b/i)
    if (m) especialidad = ESPECIALIDAD_CODE_MAP[m[1].toUpperCase()]
  }

  return { fecha_documento, especialidad, no_oficio, asunto }
}

type Project = { id: string; name: string }

type Member = {
  user_id: string
  role: string
  user?: { id: string; full_name: string; initials: string | null } | null
}

// ── Config ────────────────────────────────────────────────────────────────────

const ESTADO_CONFIG = {
  pendiente:   { label: 'Pendiente',   color: 'bg-amber-100 text-amber-700',   dot: 'bg-amber-400' },
  en_atencion: { label: 'En atención', color: 'bg-blue-100 text-blue-700',     dot: 'bg-blue-500' },
  respondido:  { label: 'Respondido',  color: 'bg-green-100 text-green-700',   dot: 'bg-green-500' },
  vigente:     { label: 'Vigente',     color: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  archivado:   { label: 'Archivado',   color: 'bg-slate-100 text-slate-500',   dot: 'bg-slate-400' },
}

const FILE_TYPE_COLORS: Record<string, string> = {
  pdf:   'bg-red-50 text-red-500 border-red-100',
  docx:  'bg-indigo-50 text-indigo-500 border-indigo-100',
  doc:   'bg-indigo-50 text-indigo-500 border-indigo-100',
  xlsx:  'bg-green-50 text-green-600 border-green-100',
  other: 'bg-slate-50 text-slate-400 border-slate-100',
}

// Especialidades se inyectan desde mic_nomenclatures (ver page.tsx)

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatSize(bytes: number | null) {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getInitials(name: string | null | undefined, fallback?: string | null): string {
  if (fallback) return fallback
  if (!name) return '?'
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 4)
}

// ── EstadoBadge ───────────────────────────────────────────────────────────────

function EstadoBadge({ estado, small }: { estado: string; small?: boolean }) {
  const cfg = ESTADO_CONFIG[estado as keyof typeof ESTADO_CONFIG] || ESTADO_CONFIG.pendiente
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium rounded-full ${small ? 'text-[10px] px-2 py-0.5' : 'text-xs px-2.5 py-1'} ${cfg.color}`}>
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${cfg.dot}`} />
      {cfg.label}
    </span>
  )
}

// ── FileChip ──────────────────────────────────────────────────────────────────

function FileChip({ fileType, fileName }: { fileType: string | null; fileName: string | null }) {
  if (!fileName) return null
  const type = fileType || 'other'
  const color = FILE_TYPE_COLORS[type] || FILE_TYPE_COLORS.other
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${color}`}>
      {type}
    </span>
  )
}

// ── AssigneeBadge ─────────────────────────────────────────────────────────────

function AssigneeBadge({ assignee }: { assignee: Oficio['assignee'] }) {
  if (!assignee) return <span className="text-slate-300 text-xs">—</span>
  const initials = getInitials(assignee.full_name, assignee.initials)
  return (
    <div className="flex items-center gap-1.5" title={`${assignee.full_name} · Tarea asignada`}>
      <div className="relative flex-shrink-0">
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-[#1A2744] text-white text-[10px] font-bold">
          {initials}
        </span>
        <CheckCircle2 className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 text-green-500 bg-white rounded-full" />
      </div>
      <span className="text-xs text-slate-600 hidden lg:block truncate max-w-[70px]">{assignee.full_name.split(' ')[0]}</span>
    </div>
  )
}

// ── Subida de archivo ─────────────────────────────────────────────────────────

async function uploadFile(file: File, workspaceId: string, tipo: string): Promise<{
  storageKey: string; fileType: string; error?: string
} | null> {
  const presignRes = await fetch('/api/oficios/presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workspaceId,
      tipo,
      fileName:    file.name,
      contentType: file.type || 'application/octet-stream',
      fileSize:    file.size,
    }),
  })
  const presignData = await presignRes.json()
  if (!presignRes.ok) return null

  const ok = await new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', presignData.uploadUrl)
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
    xhr.onload  = () => resolve(xhr.status >= 200 && xhr.status < 300)
    xhr.onerror = () => resolve(false)
    xhr.send(file)
  })

  if (!ok) return null
  return { storageKey: presignData.storageKey, fileType: presignData.fileType }
}

// ── SortHeader ────────────────────────────────────────────────────────────────

function SortHeader({ label, col, sortBy, sortDir, onSort }: {
  label: string
  col: string
  sortBy: string
  sortDir: 'asc' | 'desc'
  onSort: (col: any) => void
}) {
  const active = sortBy === col
  return (
    <button
      onClick={() => onSort(col)}
      className={`flex items-center gap-1 uppercase tracking-wide transition-colors ${active ? 'text-[#1A2744]' : 'text-slate-400 hover:text-slate-600'}`}
    >
      {label}
      <span className="flex flex-col gap-px">
        <ChevronUp   className={`w-2.5 h-2.5 ${active && sortDir === 'asc'  ? 'text-[#00C2FF]' : 'text-slate-300'}`} />
        <ChevronDown className={`w-2.5 h-2.5 ${active && sortDir === 'desc' ? 'text-[#00C2FF]' : 'text-slate-300'}`} />
      </span>
    </button>
  )
}

// ── OficioModal ───────────────────────────────────────────────────────────────

function OficioModal({
  oficio, tipo, projects, members, especialidades, mesas, workspaceId, allOficios,
  initialAntecedentes, initialAnexos, onClose,
}: {
  oficio?: Oficio | null
  tipo: 'entrada' | 'salida'
  projects: Project[]
  members: Member[]
  especialidades: { code: string; name: string }[]
  mesas: MesaTecnica[]
  workspaceId: string
  allOficios: Oficio[]
  initialAntecedentes: Antecedente[]
  initialAnexos: Anexo[]
  onClose: (saved?: boolean) => void
}) {
  const isEdit = !!oficio

  // Campos controlados
  const [asunto,         setAsunto]         = useState(oficio?.asunto || '')
  const [noOficio,       setNoOficio]       = useState(oficio?.no_oficio || '')
  const [tema,           setTema]           = useState(oficio?.tema || '')
  const [fechaDoc,       setFechaDoc]       = useState(oficio?.fecha_documento?.slice(0,10) || '')
  const [fechaRecep,     setFechaRecep]     = useState(oficio?.fecha_recepcion?.slice(0,10) || '')
  const [remitente,      setRemitente]      = useState(oficio?.remitente || '')
  const [destinatario,   setDestinatario]   = useState(oficio?.destinatario || '')
  const [proyectoId,     setProyectoId]     = useState(oficio?.proyecto_id || '')
  const [proyecto2Id,    setProyecto2Id]    = useState(oficio?.proyecto2_id || '')
  const [especialidad,   setEspecialidad]   = useState(oficio?.especialidad || '')
  const [assigneeId,     setAssigneeId]     = useState(oficio?.assignee_id || '')
  const [assignee2Id,    setAssignee2Id]    = useState(oficio?.assignee2_id || '')
  const [notas,          setNotas]          = useState(oficio?.notas || '')
  const [mesaId,         setMesaId]         = useState(oficio?.mesa_id || '')
  const [copiaA,         setCopiaA]         = useState(oficio?.copia_a || '')
  const [tipoDoc,        setTipoDoc]        = useState<'oficio' | 'tarjeta'>(oficio?.tipo_documento === 'tarjeta' ? 'tarjeta' : 'oficio')
  const [paraConocimiento, setParaConocimiento] = useState(oficio?.para_conocimiento || '')
  const [linkEntrega,    setLinkEntrega]    = useState(oficio?.link_entrega || '')

  // Auto-tarea (nueva) / Crear tarea desde oficio existente
  const [autoTask,       setAutoTask]       = useState(false)
  const [taskName,       setTaskName]       = useState('')
  const [showCreateTask, setShowCreateTask] = useState(false)
  const [createTaskLoading, setCreateTaskLoading] = useState(false)
  const [taskPriority,     setTaskPriority]     = useState('medium')
  const [taskDueDate,      setTaskDueDate]      = useState('')
  const [taskDescription,  setTaskDescription]  = useState('')

  // Voice input — activeField tracks WHICH field is recording, not just whether one is
  const [activeField,     setActiveField]     = useState<string | null>(null)
  const [processingField, setProcessingField] = useState<string | null>(null)
  const recognitionRef = useRef<any>(null)

  function toggleVoice(fieldId: string, setter: (v: string) => void, currentValue: string) {
    if (activeField === fieldId) {
      recognitionRef.current?.stop()
      return
    }
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) return
    const recognition = new SpeechRecognition()
    recognition.lang = 'es-MX'
    recognition.interimResults = false
    recognition.onstart     = () => { setActiveField(fieldId); setProcessingField(null) }
    recognition.onspeechend = () => { setActiveField(null); setProcessingField(fieldId) }
    recognition.onend       = () => { setActiveField(null); setProcessingField(null) }
    recognition.onerror     = () => { setActiveField(null); setProcessingField(null) }
    recognition.onresult    = (e: any) => {
      setProcessingField(null)
      const transcript = e.results[0][0].transcript
      setter(currentValue ? currentValue + ' ' + transcript : transcript)
    }
    recognitionRef.current = recognition
    recognition.start()
  }

  function micIcon(fieldId: string, size = 16) {
    if (processingField === fieldId) return <Loader2 size={size} className="animate-spin text-[#00C2FF]" />
    if (activeField === fieldId) return (
      <span className="flex items-end gap-[2px]" style={{ height: size }}>
        {[0, 130, 260].map((delay, i) => (
          <span key={i} className="bg-[#00C2FF] rounded-[1px] block origin-bottom"
            style={{ width: 3, height: size, animation: `voiceBar 0.45s ease-in-out ${delay}ms infinite alternate` }} />
        ))}
      </span>
    )
    return <Mic size={size} />
  }

  function micBtnCls(fieldId: string) {
    return `absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md transition-colors ${
      activeField === fieldId     ? 'bg-[#00C2FF]/10 text-[#00C2FF]' :
      processingField === fieldId ? 'text-[#00C2FF]' :
      'text-slate-400 hover:text-[#00C2FF] hover:bg-[#00C2FF]/5'
    }`
  }

  // Antecedentes
  const [antecedentes,    setAntecedentes]    = useState<Antecedente[]>(initialAntecedentes)
  const [anteInput,       setAnteInput]       = useState('')
  const [anteSaving,      setAnteSaving]      = useState(false)
  const [anteSearch,      setAnteSearch]      = useState<Oficio[]>([])
  const [showAnteSearch,  setShowAnteSearch]  = useState(false)

  // Anexos
  const [anexos,          setAnexos]          = useState<Anexo[]>(initialAnexos)
  const [showAnexoForm,   setShowAnexoForm]   = useState(false)
  const [anexoTipo,       setAnexoTipo]       = useState<'link' | 'archivo'>('link')
  const [anexoNombre,     setAnexoNombre]     = useState('')
  const [anexoUrl,        setAnexoUrl]        = useState('')
  const [anexoFile,       setAnexoFile]       = useState<File | null>(null)
  const [anexoSaving,     setAnexoSaving]     = useState(false)

  // Advertencia de no_oficio duplicado
  const duplicateWarning = useMemo(() => {
    if (!noOficio.trim() || !allOficios.length) return null
    const match = allOficios.find(o =>
      o.no_oficio?.toLowerCase() === noOficio.trim().toLowerCase() &&
      o.id !== oficio?.id
    )
    return match || null
  }, [noOficio, allOficios, oficio?.id])

  const [file,       setFile]       = useState<File | null>(null)
  const [loading,    setLoading]    = useState(false)
  const [uploading,  setUploading]  = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [extractMsg, setExtractMsg] = useState<string | null>(null)
  const [error,      setError]      = useState<string | null>(null)

  // PDF preview
  const [pdfZoom,     setPdfZoom]     = useState(1)
  const [localPdfUrl, setLocalPdfUrl] = useState<string | null>(null)

  useEffect(() => {
    if (file && file.type === 'application/pdf') {
      const url = URL.createObjectURL(file)
      setLocalPdfUrl(url)
      return () => URL.revokeObjectURL(url)
    }
    setLocalPdfUrl(null)
  }, [file])

  const existingPdfUrl = isEdit && oficio?.storage_key &&
    (oficio.file_type === 'application/pdf' || oficio.file_name?.toLowerCase().endsWith('.pdf'))
    ? `/api/oficios/view/${oficio.id}` : null
  const pdfPreviewUrl = localPdfUrl || existingPdfUrl

  // Al seleccionar un archivo: parsear filename + intentar AI
  async function handleFileSelect(selected: File) {
    setFile(selected)
    setExtractMsg(null)

    // 1. Parse filename inmediato
    const parsed = parseOficioFilename(selected.name)
    if (parsed.asunto       && !asunto)       setAsunto(parsed.asunto)
    if (parsed.no_oficio    && !noOficio)     setNoOficio(parsed.no_oficio)
    if (parsed.fecha_documento && !fechaDoc)  setFechaDoc(parsed.fecha_documento)
    if (parsed.especialidad && !especialidad) setEspecialidad(parsed.especialidad)

    // 2. Si es PDF, intentar extracción AI
    if (selected.type === 'application/pdf') {
      setExtracting(true)
      setExtractMsg('Analizando documento con IA...')
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload  = () => resolve((reader.result as string).split(',')[1])
          reader.onerror = reject
          reader.readAsDataURL(selected)
        })

        const res = await fetch('/api/oficios/extract', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ pdfBase64: base64, fileName: selected.name }),
        })

        if (res.ok) {
          const ext = await res.json()
          if (ext.asunto)          setAsunto(ext.asunto)
          if (ext.no_oficio)       setNoOficio(ext.no_oficio)
          if (ext.fecha_documento) setFechaDoc(ext.fecha_documento)
          if (ext.especialidad)    setEspecialidad(ext.especialidad)
          if (ext.remitente && tipo === 'entrada') setRemitente(ext.remitente)
          if (ext.tipo_documento === 'tarjeta') setTipoDoc('tarjeta')
          if (ext.copia_a)           setCopiaA(ext.copia_a)
          if (ext.para_conocimiento) setParaConocimiento(ext.para_conocimiento)
          if (ext.link_entrega && tipo === 'salida') setLinkEntrega(ext.link_entrega)
          // Pre-cargar antecedentes extraídos por IA como refs de texto
          if (ext.antecedentes_texto?.length) {
            const aiAntes: Antecedente[] = ext.antecedentes_texto.map((ref: string) => {
              // Intentar match contra oficios existentes
              const matched = allOficios.find(o =>
                o.no_oficio && ref.toLowerCase().includes(o.no_oficio.toLowerCase())
              )
              return {
                id:                    `tmp-${Math.random().toString(36).slice(2)}`,
                oficio_id:             oficio?.id || '',
                ref_texto:             ref,
                antecedente_oficio_id: matched?.id || null,
              }
            })
            setAntecedentes(prev => {
              const existing = prev.map(a => a.ref_texto.toLowerCase())
              return [...prev, ...aiAntes.filter(a => !existing.includes(a.ref_texto.toLowerCase()))]
            })
          }
          const linkMsg = (ext.link_entrega && tipo === 'salida') ? ' · link Builtek detectado' : ''
          setExtractMsg(ext.source === 'ai' ? `✓ Datos extraídos con IA${linkMsg}` : '✓ Datos extraídos del nombre del archivo')
        }
      } catch {
        setExtractMsg('Extracción manual — verifica los campos')
      } finally {
        setExtracting(false)
      }
    }
  }

  // ── Helper: guarda los cambios del oficio en edición ──────────────────────
  async function saveOficioEdits(): Promise<{ error?: string } | null> {
    if (!asunto.trim()) return { error: 'El asunto es requerido' }

    let storageKey = oficio?.storage_key || null
    let fileType   = oficio?.file_type   || null
    let fileSize   = oficio?.file_size   || null
    let fileName   = oficio?.file_name   || null

    if (file) {
      setUploading(true)
      const uploaded = await uploadFile(file, workspaceId, tipo)
      setUploading(false)
      if (!uploaded) return { error: 'Error al subir el archivo' }
      storageKey = uploaded.storageKey
      fileType   = uploaded.fileType
      fileSize   = file.size
      fileName   = file.name
    }

    return await updateOficio(oficio!.id, {
      tipo_documento:    tipoDoc,
      asunto:            asunto.trim(),
      no_oficio:         noOficio           || null,
      tema:              tema.trim()        || null,
      fecha_documento:   fechaDoc           || null,
      fecha_recepcion:   fechaRecep         || null,
      proyecto_id:       proyectoId         || null,
      proyecto2_id:      proyecto2Id        || null,
      especialidad:      especialidad       || null,
      remitente:         remitente          || null,
      destinatario:      destinatario       || null,
      assignee_id:       assigneeId         || null,
      assignee2_id:      assignee2Id        || null,
      notas:             notas              || null,
      link_entrega:      linkEntrega        || null,
      mesa_id:           mesaId             || null,
      copia_a:           copiaA             || null,
      para_conocimiento: paraConocimiento   || null,
      storage_key:       storageKey,
      file_name:         fileName,
      file_type:         fileType,
      file_size:         fileSize,
    })
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!asunto.trim()) { setError('El asunto es requerido'); return }
    setLoading(true); setError(null)

    try {
      let result
      if (isEdit) {
        result = await saveOficioEdits()
      } else {
        // Subir archivo nuevo si aplica
        let storageKey = null as string | null
        let fileType   = null as string | null
        let fileSize   = null as number | null
        let fileName   = null as string | null
        if (file) {
          setUploading(true)
          const uploaded = await uploadFile(file, workspaceId, tipo)
          setUploading(false)
          if (!uploaded) { setError('Error al subir el archivo'); return }
          storageKey = uploaded.storageKey
          fileType   = uploaded.fileType
          fileSize   = file.size
          fileName   = file.name
        }
        const payload = {
          tipo, tipo_documento: tipoDoc,
          asunto: asunto.trim(), no_oficio: noOficio || null,
          tema: tema.trim() || null,
          fecha_documento: fechaDoc || null, fecha_recepcion: fechaRecep || null,
          proyecto_id: proyectoId || null, proyecto2_id: proyecto2Id || null,
          especialidad: especialidad || null,
          remitente: remitente || null, destinatario: destinatario || null,
          assignee_id: assigneeId || null, assignee2_id: assignee2Id || null,
          notas: notas || null, link_entrega: linkEntrega || null, mesa_id: mesaId || null,
          copia_a: copiaA || null, para_conocimiento: paraConocimiento || null,
          storage_key: storageKey, file_name: fileName, file_type: fileType, file_size: fileSize,
        }
        // Pasar antecedentes y todos los anexos (links y archivos pre-subidos) al crear
        const newAntecedentes = antecedentes
          .filter(a => a.id.startsWith('tmp-'))
          .map(a => ({ ref_texto: a.ref_texto, antecedente_oficio_id: a.antecedente_oficio_id }))
        const newAnexos = anexos
          .filter(a => a.id.startsWith('tmp-'))
          .map(a => a.tipo === 'link'
            ? { tipo: 'link' as const, nombre: a.nombre, url: a.url }
            : { tipo: 'archivo' as const, nombre: a.nombre, storage_key: a.storage_key, file_name: a.file_name, file_size: a.file_size }
          )
        result = await createOficio({
          ...payload,
          antecedentes: newAntecedentes,
          anexos: newAnexos,
          auto_task: autoTask && proyectoId && assigneeId && taskName.trim()
            ? { name: taskName.trim(), priority: taskPriority, due_date: taskDueDate || null, description: taskDescription.trim() || null }
            : null,
        } as any)
      }

      if (result?.error) { setError(result.error); return }
      onClose(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error inesperado al guardar')
    } finally {
      setLoading(false)
      setUploading(false)
    }
  }

  // ── Antecedentes helpers ────────────────────────────────────────────────────

  function handleAnteSearch(q: string) {
    setAnteInput(q)
    if (q.length < 2) { setAnteSearch([]); setShowAnteSearch(false); return }
    const results = allOficios.filter(o =>
      o.id !== oficio?.id &&
      (o.no_oficio?.toLowerCase().includes(q.toLowerCase()) ||
       o.asunto.toLowerCase().includes(q.toLowerCase()))
    ).slice(0, 6)
    setAnteSearch(results)
    setShowAnteSearch(results.length > 0)
  }

  async function handleAddAnte(refTexto: string, linkedId?: string | null) {
    if (!refTexto.trim()) return
    const already = antecedentes.some(a => a.ref_texto.toLowerCase() === refTexto.trim().toLowerCase())
    if (already) { setAnteInput(''); setShowAnteSearch(false); return }

    if (isEdit && oficio) {
      setAnteSaving(true)
      const res = await addOficioAntecedente(oficio.id, refTexto.trim(), linkedId)
      if (res.success) {
        setAntecedentes(prev => [...prev, { id: res.id!, oficio_id: oficio.id, ref_texto: refTexto.trim(), antecedente_oficio_id: linkedId || null }])
      }
      setAnteSaving(false)
    } else {
      setAntecedentes(prev => [...prev, { id: `tmp-${Math.random().toString(36).slice(2)}`, oficio_id: '', ref_texto: refTexto.trim(), antecedente_oficio_id: linkedId || null }])
    }
    setAnteInput(''); setShowAnteSearch(false)
  }

  async function handleRemoveAnte(ant: Antecedente) {
    if (isEdit && !ant.id.startsWith('tmp-')) {
      await removeOficioAntecedente(ant.id)
    }
    setAntecedentes(prev => prev.filter(a => a.id !== ant.id))
  }

  // ── Anexos helpers ──────────────────────────────────────────────────────────

  async function handleAddAnexoLink() {
    if (!anexoNombre.trim() || !anexoUrl.trim()) return
    setAnexoSaving(true)
    if (isEdit && oficio) {
      const res = await addOficioAnexo(oficio.id, workspaceId, 'link', anexoNombre.trim(), { url: anexoUrl.trim() })
      if (res.success) {
        setAnexos(prev => [...prev, { id: res.id!, oficio_id: oficio.id, tipo: 'link', nombre: anexoNombre.trim(), url: anexoUrl.trim(), storage_key: null, file_name: null, file_size: null }])
      }
    } else {
      setAnexos(prev => [...prev, { id: `tmp-${Math.random().toString(36).slice(2)}`, oficio_id: '', tipo: 'link', nombre: anexoNombre.trim(), url: anexoUrl.trim(), storage_key: null, file_name: null, file_size: null }])
    }
    setAnexoNombre(''); setAnexoUrl(''); setShowAnexoForm(false); setAnexoSaving(false)
  }

  async function handleAddAnexoFile(f: File) {
    setAnexoSaving(true)
    try {
      const presignRes = await fetch('/api/oficios/presign', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, tipo: 'anexo', fileName: f.name, contentType: f.type, fileSize: f.size }),
      })
      if (!presignRes.ok) { setAnexoSaving(false); return }
      const { uploadUrl, storageKey: sk } = await presignRes.json()
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('PUT', uploadUrl)
        xhr.setRequestHeader('Content-Type', f.type)
        xhr.onload = () => xhr.status < 300 ? resolve() : reject()
        xhr.onerror = reject
        xhr.send(f)
      })
      if (isEdit && oficio) {
        const res = await addOficioAnexo(oficio.id, workspaceId, 'archivo', anexoNombre.trim() || f.name, { storage_key: sk, file_name: f.name, file_size: f.size })
        if (res.success) {
          setAnexos(prev => [...prev, { id: res.id!, oficio_id: oficio.id, tipo: 'archivo', nombre: anexoNombre.trim() || f.name, url: null, storage_key: sk, file_name: f.name, file_size: f.size }])
        }
      } else {
        setAnexos(prev => [...prev, { id: `tmp-${Math.random().toString(36).slice(2)}`, oficio_id: '', tipo: 'archivo', nombre: anexoNombre.trim() || f.name, url: null, storage_key: sk, file_name: f.name, file_size: f.size }])
      }
    } catch { /* silenciar */ }
    setAnexoNombre(''); setAnexoFile(null); setShowAnexoForm(false); setAnexoSaving(false)
  }

  async function handleRemoveAnexo(a: Anexo) {
    if (isEdit && !a.id.startsWith('tmp-')) {
      await removeOficioAnexo(a.id)
    }
    setAnexos(prev => prev.filter(x => x.id !== a.id))
  }

  const inputCls = 'w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/50 focus:border-[#00C2FF]'
  const labelCls = 'block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => onClose()} />
      <div className={`relative bg-white rounded-2xl shadow-2xl w-full max-h-[90vh] flex flex-col ${pdfPreviewUrl ? 'max-w-[92vw]' : 'max-w-lg'}`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <h2 className="text-base font-bold text-[#1A2744]">
            {isEdit ? 'Editar oficio' : `Nuevo oficio de ${tipo}`}
          </h2>
          <button onClick={() => onClose()} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className={`${pdfPreviewUrl ? 'flex flex-1 min-h-0' : 'overflow-y-auto'}`}>

        {pdfPreviewUrl && (
          <div className="w-[65%] flex flex-col border-r border-slate-100 min-h-0 flex-shrink-0">
            <div className="flex items-center justify-center gap-2 px-4 py-2 bg-slate-50 border-b border-slate-100 flex-shrink-0">
              <button type="button"
                onClick={() => setPdfZoom(z => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
                className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-200 text-slate-600 font-bold text-base leading-none">−</button>
              <span className="text-xs font-semibold text-slate-500 w-10 text-center">{Math.round(pdfZoom * 100)}%</span>
              <button type="button"
                onClick={() => setPdfZoom(z => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
                className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-200 text-slate-600 font-bold text-base leading-none">+</button>
              <button type="button" onClick={() => setPdfZoom(1)}
                className="ml-2 text-[10px] text-slate-400 hover:text-slate-600 uppercase tracking-wide">Reset</button>
            </div>
            <div className="flex-1 overflow-auto bg-slate-200">
              <iframe
                key={`${pdfPreviewUrl}-${pdfZoom}`}
                src={`${pdfPreviewUrl}#zoom=${Math.round(pdfZoom * 100)}`}
                className="block border-0 w-full"
                style={{ minHeight: 'calc(90vh - 112px)' }}
              />
            </div>
          </div>
        )}

        <div className={pdfPreviewUrl ? 'flex-1 overflow-y-auto min-w-0' : ''}>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">

          {/* Tipo de documento */}
          <div>
            <label className={labelCls}>Tipo de documento</label>
            <div className="flex gap-2">
              {(['oficio', 'tarjeta'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTipoDoc(t)}
                  className={`flex-1 py-2 rounded-lg text-sm font-semibold border transition-colors ${tipoDoc === t ? 'bg-[#1A2744] text-white border-[#1A2744]' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                >
                  {t === 'oficio' ? 'Oficio' : 'Tarjeta informativa'}
                </button>
              ))}
            </div>
          </div>

          {/* Archivo adjunto — va primero para auto-rellenar campos */}
          <div>
            <label className={labelCls}>
              Archivo {tipo === 'entrada' ? '(PDF o anexo)' : '(PDF o Word)'}
            </label>
            {oficio?.file_name && !file && (
              <div className="flex items-center gap-2 mb-2 text-xs text-slate-500">
                <FileChip fileType={oficio.file_type} fileName={oficio.file_name} />
                <span className="truncate">{oficio.file_name}</span>
                <span className="text-slate-300">{formatSize(oficio.file_size)}</span>
              </div>
            )}
            <label className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer transition-colors text-sm text-slate-500">
              <Upload className="w-4 h-4 flex-shrink-0" />
              <span className="truncate flex-1">{file ? file.name : 'Seleccionar archivo...'}</span>
              {extracting && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00C2FF] flex-shrink-0" />}
              <input type="file" accept=".pdf,.doc,.docx,.xlsx,.xls,.png,.jpg,.jpeg,.zip" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) handleFileSelect(f) }} />
            </label>
            {extractMsg && (
              <p className={`flex items-center gap-1.5 text-xs mt-1.5 ${extractMsg.startsWith('✓') ? 'text-green-600' : 'text-slate-400'}`}>
                {extractMsg.startsWith('✓') && <Sparkles className="w-3 h-3" />}
                {extractMsg}
              </p>
            )}
          </div>

          {/* No. oficio */}
          <div>
            <label className={labelCls}>No. oficio</label>
            <input value={noOficio} onChange={e => setNoOficio(e.target.value)}
              placeholder="Ej: ARQ-1040-AIFA" className={inputCls} />
            {duplicateWarning && (
              <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                <Tag className="w-3 h-3" />
                Ya existe un oficio con este número: "{duplicateWarning.asunto.slice(0,50)}". Si es un tema diferente, agrega el campo Tema abajo.
              </p>
            )}
          </div>

          {/* Tema */}
          <div>
            <label className={labelCls}>Tema <span className="normal-case font-normal text-slate-400">(opcional — diferencia docs de la misma especialidad)</span></label>
            <div className="relative">
              <input value={tema} onChange={e => setTema(e.target.value)}
                placeholder="Ej: Geometría horizontal, Señalética vial, Proyecto ejecutivo" className={`${inputCls} pr-10`} />
              <button type="button" onClick={() => toggleVoice('tema', setTema, tema)} title="Dictar por voz" className={micBtnCls('tema')}>
                {micIcon('tema')}
              </button>
            </div>
          </div>

          {/* Asunto */}
          <div>
            <label className={labelCls}>Asunto *</label>
            <div className="relative">
              <input value={asunto} onChange={e => setAsunto(e.target.value)} required
                placeholder="Descripción del asunto..." className={`${inputCls} pr-10`} />
              <button type="button" onClick={() => toggleVoice('asunto', setAsunto, asunto)} title="Dictar por voz" className={micBtnCls('asunto')}>
                {micIcon('asunto')}
              </button>
            </div>
          </div>

          {/* Fechas */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Fecha del documento</label>
              <input type="date" value={fechaDoc} onChange={e => setFechaDoc(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Fecha de recepción</label>
              <input type="date" value={fechaRecep} onChange={e => setFechaRecep(e.target.value)} className={inputCls} />
            </div>
          </div>

          {/* Remitente / Destinatario */}
          <div>
            <label className={labelCls}>{tipo === 'entrada' ? 'Remitente' : 'Destinatario'}</label>
            {tipo === 'entrada'
              ? <input value={remitente} onChange={e => setRemitente(e.target.value)}
                  placeholder="Empresa o dependencia que lo envía" className={inputCls} />
              : <input value={destinatario} onChange={e => setDestinatario(e.target.value)}
                  placeholder="A quién va dirigido" className={inputCls} />
            }
          </div>

          {/* Proyecto + Especialidad */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Proyecto</label>
              <select value={proyectoId} onChange={e => setProyectoId(e.target.value)} className={inputCls}>
                <option value="">— Sin proyecto —</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Especialidad</label>
              <select value={especialidad} onChange={e => setEspecialidad(e.target.value)} className={inputCls}>
                <option value="">— Sin especialidad —</option>
                {especialidades.map(e => <option key={e.code} value={e.code}>[{e.code}] {e.name}</option>)}
              </select>
            </div>
          </div>

          {/* Segundo proyecto */}
          <div>
            <label className={labelCls}>Proyecto 2 <span className="font-normal text-slate-400">(opcional)</span></label>
            <select value={proyecto2Id} onChange={e => setProyecto2Id(e.target.value)} className={inputCls}>
              <option value="">— Sin proyecto secundario —</option>
              {projects.filter(p => p.id !== proyectoId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>

          {/* Asignados (solo entrada) */}
          {tipo === 'entrada' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Asignar a</label>
                <select value={assigneeId} onChange={e => setAssigneeId(e.target.value)} className={inputCls}>
                  <option value="">— Sin asignar —</option>
                  {members.map(m => (
                    <option key={m.user_id} value={m.user_id}>
                      {getInitials(m.user?.full_name, m.user?.initials)} — {m.user?.full_name || m.user_id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Asignar a (2) <span className="font-normal text-slate-400">(opcional)</span></label>
                <select value={assignee2Id} onChange={e => setAssignee2Id(e.target.value)} className={inputCls}>
                  <option value="">— Sin asignar —</option>
                  {members.filter(m => m.user_id !== assigneeId).map(m => (
                    <option key={m.user_id} value={m.user_id}>
                      {getInitials(m.user?.full_name, m.user?.initials)} — {m.user?.full_name || m.user_id}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Auto-tarea (nueva con asignado) */}
          {!isEdit && assigneeId && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <div
                  onClick={() => {
                    const next = !autoTask
                    setAutoTask(next)
                    if (next && !taskName) setTaskName(asunto)
                  }}
                  className={`relative w-9 h-5 rounded-full transition-colors flex-shrink-0 ${autoTask ? 'bg-[#00C2FF]' : 'bg-slate-300'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${autoTask ? 'translate-x-4' : ''}`} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-700">Generar tarea automáticamente</p>
                  <p className="text-xs text-slate-400">Crea una tarea en el proyecto y la vincula a este oficio</p>
                </div>
              </label>

              {autoTask && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className={labelCls}>Nombre de la tarea</label>
                    <div className="relative">
                      <input
                        value={taskName}
                        onChange={e => setTaskName(e.target.value)}
                        placeholder="Nombre de la tarea..."
                        className={`${inputCls} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => toggleVoice('taskName', setTaskName, taskName)}
                        title="Dictar por voz"
                        className={micBtnCls('taskName')}
                      >
                        {micIcon('taskName')}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Prioridad</label>
                      <select value={taskPriority} onChange={e => setTaskPriority(e.target.value)} className={inputCls}>
                        <option value="low">Baja</option>
                        <option value="medium">Media</option>
                        <option value="high">Alta</option>
                        <option value="urgent">Urgente</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Fecha límite <span className="font-normal text-slate-400">(opcional)</span></label>
                      <input type="date" value={taskDueDate} onChange={e => setTaskDueDate(e.target.value)} className={inputCls} />
                    </div>
                  </div>
                  <div>
                    <label className={labelCls}>Descripción <span className="font-normal text-slate-400">(opcional)</span></label>
                    <textarea rows={2} value={taskDescription} onChange={e => setTaskDescription(e.target.value)}
                      placeholder="Detalles o instrucciones para el responsable..."
                      className={`${inputCls} resize-none`} />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tarea ya vinculada */}
          {isEdit && oficio?.task_id && (
            <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 flex items-center gap-3">
              <span className="text-emerald-600 text-lg">✓</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-emerald-700">Tarea vinculada a este oficio</p>
                <p className="text-[11px] text-emerald-500 truncate">ID: {oficio.task_id}</p>
              </div>
              <a
                href={`/tasks?task=${oficio.task_id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-800 whitespace-nowrap underline underline-offset-2"
              >
                Ver tarea →
              </a>
            </div>
          )}

          {/* Crear tarea desde oficio existente */}
          {isEdit && !oficio?.task_id && assigneeId && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <div
                  onClick={() => {
                    const next = !showCreateTask
                    setShowCreateTask(next)
                    if (next && !taskName) setTaskName(asunto)
                  }}
                  className={`relative w-9 h-5 rounded-full transition-colors flex-shrink-0 ${showCreateTask ? 'bg-[#00C2FF]' : 'bg-slate-300'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${showCreateTask ? 'translate-x-4' : ''}`} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-700">Crear tarea y asignar</p>
                  <p className="text-xs text-slate-400">Genera una tarea vinculada a este oficio para los asignados</p>
                </div>
              </label>
              {showCreateTask && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className={labelCls}>Nombre de la tarea</label>
                    <div className="relative">
                      <input
                        value={taskName}
                        onChange={e => setTaskName(e.target.value)}
                        placeholder="Nombre de la tarea..."
                        className={`${inputCls} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => toggleVoice('taskName', setTaskName, taskName)}
                        title="Dictar por voz"
                        className={micBtnCls('taskName')}
                      >
                        {micIcon('taskName')}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Prioridad</label>
                      <select value={taskPriority} onChange={e => setTaskPriority(e.target.value)} className={inputCls}>
                        <option value="low">Baja</option>
                        <option value="medium">Media</option>
                        <option value="high">Alta</option>
                        <option value="urgent">Urgente</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Fecha límite <span className="font-normal text-slate-400">(opcional)</span></label>
                      <input type="date" value={taskDueDate} onChange={e => setTaskDueDate(e.target.value)} className={inputCls} />
                    </div>
                  </div>
                  <div>
                    <label className={labelCls}>Descripción <span className="font-normal text-slate-400">(opcional)</span></label>
                    <textarea rows={2} value={taskDescription} onChange={e => setTaskDescription(e.target.value)}
                      placeholder="Detalles o instrucciones para el responsable..."
                      className={`${inputCls} resize-none`} />
                  </div>
                  {!proyectoId && (
                    <p className="text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-lg">Selecciona un Proyecto arriba para poder crear la tarea.</p>
                  )}
                  <button
                    type="button"
                    disabled={createTaskLoading || !taskName.trim() || !proyectoId}
                    onClick={async () => {
                      setCreateTaskLoading(true)
                      // 1. Guardar todos los cambios del oficio (incluyendo el nuevo asignado)
                      const saveRes = await saveOficioEdits()
                      if (saveRes?.error) { setError(saveRes.error); setCreateTaskLoading(false); return }
                      // 2. Crear la tarea (el DB ya tiene los datos frescos)
                      const res = await createTaskFromOficio(oficio!.id, {
                        proyecto_id:  proyectoId,
                        name:         taskName.trim(),
                        priority:     taskPriority,
                        due_date:     taskDueDate || null,
                        description:  taskDescription.trim() || null,
                        assignee_id:  assigneeId  || null,
                        assignee2_id: assignee2Id || null,
                      })
                      setCreateTaskLoading(false)
                      if (res?.error) { setError(res.error); return }
                      onClose(true)
                    }}
                    className="w-full py-2 rounded-lg bg-[#00C2FF] text-white text-sm font-semibold hover:bg-[#00a8e0] disabled:opacity-50 transition-colors"
                  >
                    {createTaskLoading ? 'Creando...' : 'Crear tarea'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Mesa Técnica */}
          {mesas.length > 0 && (
            <div>
              <label className={labelCls}>Mesa técnica destinataria</label>
              <select value={mesaId} onChange={e => setMesaId(e.target.value)} className={inputCls}>
                <option value="">— Sin mesa —</option>
                {mesas.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.codigo ? `[${m.codigo}] ` : ''}{m.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Copia a / Para conocimiento */}
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className={labelCls}>Con copia a <span className="font-normal text-slate-400">(opcional)</span></label>
              <input value={copiaA} onChange={e => setCopiaA(e.target.value)}
                placeholder="Nombre o cargo de quienes reciben copia"
                className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Para efectos y conocimiento de <span className="font-normal text-slate-400">(opcional)</span></label>
              <input value={paraConocimiento} onChange={e => setParaConocimiento(e.target.value)}
                placeholder="Nombre o cargo"
                className={inputCls} />
            </div>
          </div>

          {/* Notas */}
          <div>
            <label className={labelCls}>Notas internas</label>
            <textarea value={notas} onChange={e => setNotas(e.target.value)} rows={2}
              placeholder="Observaciones..." className={`${inputCls} resize-none`} />
          </div>

          {/* ── Antecedentes ─────────────────────────────────────────────── */}
          <div>
            <label className={labelCls}>Antecedentes <span className="normal-case font-normal text-slate-400">(docs previos relacionados)</span></label>
            {antecedentes.length > 0 && (
              <div className="mb-2 space-y-1">
                {antecedentes.map(a => {
                  const linked = allOficios.find(o => o.id === a.antecedente_oficio_id)
                  return (
                    <div key={a.id} className="flex items-start gap-2 bg-slate-50 rounded-lg px-3 py-2 text-xs">
                      <GitBranch className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <span className="text-slate-600">{a.ref_texto}</span>
                        {linked && (
                          <span className="ml-1 text-[#00C2FF] font-medium">→ {linked.no_oficio || linked.asunto.slice(0,30)}</span>
                        )}
                      </div>
                      <button type="button" onClick={() => handleRemoveAnte(a)} className="text-slate-300 hover:text-red-400 flex-shrink-0">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
            <div className="relative">
              <input
                value={anteInput}
                onChange={e => handleAnteSearch(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddAnte(anteInput) } }}
                placeholder="Buscar No. oficio o escribir referencia libre... (Enter para agregar)"
                className={inputCls}
              />
              {showAnteSearch && (
                <div className="absolute top-full left-0 right-0 z-20 bg-white border border-slate-200 rounded-lg shadow-lg mt-1 max-h-40 overflow-y-auto">
                  {anteSearch.map(o => (
                    <button key={o.id} type="button"
                      onClick={() => handleAddAnte(o.no_oficio || o.asunto, o.id)}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 border-b border-slate-50 last:border-b-0">
                      <span className="font-mono text-[#00C2FF] mr-2">{o.no_oficio || '—'}</span>
                      <span className="text-slate-600">{o.asunto.slice(0, 50)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {anteSaving && <p className="text-xs text-slate-400 mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Guardando...</p>}
          </div>

          {/* ── Anexos ───────────────────────────────────────────────────── */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className={labelCls}>Anexos <span className="normal-case font-normal text-slate-400">(links o archivos adjuntos)</span></label>
              <button type="button" onClick={() => setShowAnexoForm(v => !v)}
                className="text-xs text-[#00C2FF] font-semibold hover:underline flex items-center gap-1">
                <Plus className="w-3 h-3" /> Agregar
              </button>
            </div>

            {anexos.length > 0 && (
              <div className="mb-2 space-y-1">
                {anexos.map(a => (
                  <div key={a.id} className="flex items-center gap-2 bg-slate-50 rounded-lg px-3 py-2 text-xs">
                    <Paperclip className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span className="flex-1 text-slate-600 truncate">{a.nombre}</span>
                    {a.tipo === 'link' && a.url && (
                      <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-[#00C2FF] hover:text-blue-600">
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {a.tipo === 'archivo' && (
                      <a href={`/api/oficios/anexos/${a.id}`} target="_blank" rel="noopener noreferrer" className="text-[#00C2FF] hover:text-blue-600">
                        <Eye className="w-3 h-3" />
                      </a>
                    )}
                    <button type="button" onClick={() => handleRemoveAnexo(a)} className="text-slate-300 hover:text-red-400">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {showAnexoForm && (
              <div className="border border-slate-200 rounded-lg p-3 space-y-2 bg-slate-50">
                <div className="flex gap-2">
                  <button type="button" onClick={() => setAnexoTipo('link')}
                    className={`flex-1 py-1.5 rounded text-xs font-semibold ${anexoTipo === 'link' ? 'bg-[#1A2744] text-white' : 'bg-white border border-slate-200 text-slate-500'}`}>
                    Link URL
                  </button>
                  <button type="button" onClick={() => setAnexoTipo('archivo')}
                    className={`flex-1 py-1.5 rounded text-xs font-semibold ${anexoTipo === 'archivo' ? 'bg-[#1A2744] text-white' : 'bg-white border border-slate-200 text-slate-500'}`}>
                    Archivo
                  </button>
                </div>
                <input value={anexoNombre} onChange={e => setAnexoNombre(e.target.value)}
                  placeholder="Nombre / descripción del anexo" className={inputCls} />
                {anexoTipo === 'link' ? (
                  <div className="flex gap-2">
                    <input value={anexoUrl} onChange={e => setAnexoUrl(e.target.value)}
                      placeholder="https://..." className={`${inputCls} flex-1`} />
                    <button type="button" onClick={handleAddAnexoLink} disabled={anexoSaving || !anexoNombre.trim() || !anexoUrl.trim()}
                      className="px-3 py-2 bg-[#1A2744] text-white text-xs rounded-lg disabled:opacity-50">
                      {anexoSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : 'OK'}
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-slate-300 bg-white cursor-pointer text-xs text-slate-500">
                    <Upload className="w-3.5 h-3.5" />
                    {anexoFile ? anexoFile.name : 'Seleccionar archivo...'}
                    {anexoSaving && <Loader2 className="w-3 h-3 animate-spin text-[#00C2FF]" />}
                    <input type="file" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) { setAnexoFile(f); handleAddAnexoFile(f) } }} />
                  </label>
                )}
              </div>
            )}
          </div>

          {error && <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-600">{error}</div>}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={() => onClose()}
              className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">
              Cancelar
            </button>
            <button type="submit" disabled={loading || uploading || extracting}
              className="flex-1 py-2.5 rounded-lg bg-[#1A2744] text-white text-sm font-bold hover:bg-[#243660] disabled:opacity-60 flex items-center justify-center gap-2">
              {(loading || uploading) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {uploading ? 'Subiendo...' : loading ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Crear oficio'}
            </button>
          </div>
        </form>
        </div>
        </div>
      </div>
    </div>
  )
}

// ── BulkUploadModal ───────────────────────────────────────────────────────────

type BulkItem = {
  id:          string
  file:        File
  status:      'extracting' | 'done' | 'error'
  noOficio:    string
  asunto:      string
  fechaDoc:    string
  extractMsg:  string
}

function BulkUploadModal({ workspaceId, onClose }: {
  workspaceId: string
  onClose: (saved?: boolean) => void
}) {
  const today = new Date().toISOString().slice(0, 10)
  const [fechaRecepcion, setFechaRecepcion] = useState(today)
  const [items,          setItems]          = useState<BulkItem[]>([])
  const [saving,         setSaving]         = useState(false)
  const [savedCount,     setSavedCount]     = useState(0)
  const [dragOver,       setDragOver]       = useState(false)

  function updateItem(id: string, patch: Partial<BulkItem>) {
    setItems(prev => prev.map(i => i.id === id ? { ...i, ...patch } : i))
  }

  async function processFiles(files: File[]) {
    const pdfs = files.filter(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (!pdfs.length) return
    const newItems: BulkItem[] = pdfs.map(f => ({
      id: Math.random().toString(36).slice(2),
      file: f,
      status: 'extracting',
      noOficio: '',
      asunto: f.name.replace(/\.pdf$/i, ''),
      fechaDoc: '',
      extractMsg: '',
    }))
    setItems(prev => [...prev, ...newItems])

    await Promise.all(newItems.map(async item => {
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload  = () => resolve((reader.result as string).split(',')[1])
          reader.onerror = reject
          reader.readAsDataURL(item.file)
        })
        const res = await fetch('/api/oficios/extract', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ pdfBase64: base64, fileName: item.file.name }),
        })
        if (res.ok) {
          const ext = await res.json()
          updateItem(item.id, {
            status:   'done',
            noOficio: ext.no_oficio       || '',
            asunto:   ext.asunto          || item.asunto,
            fechaDoc: ext.fecha_documento || '',
            extractMsg: '✓ IA detectó datos',
          })
        } else {
          const parsed = parseOficioFilename(item.file.name)
          updateItem(item.id, {
            status:   'done',
            noOficio: parsed.no_oficio       || '',
            asunto:   parsed.asunto          || item.asunto,
            fechaDoc: parsed.fecha_documento || '',
            extractMsg: 'Del nombre del archivo',
          })
        }
      } catch {
        updateItem(item.id, { status: 'error', extractMsg: 'Error al procesar' })
      }
    }))
  }

  async function handleSave() {
    if (!items.length || !fechaRecepcion) return
    setSaving(true)
    let count = 0
    for (const item of items) {
      try {
        const upload = await uploadFile(item.file, workspaceId, 'entrada')
        if (!upload) continue
        await createOficio({
          tipo:            'entrada',
          asunto:          item.asunto || item.file.name,
          no_oficio:       item.noOficio  || null,
          fecha_documento: item.fechaDoc  || null,
          fecha_recepcion: fechaRecepcion,
          storage_key:     upload.storageKey,
          file_name:       item.file.name,
          file_type:       upload.fileType,
          file_size:       item.file.size,
        })
        count++
        setSavedCount(count)
      } catch { /* continuar con los demás */ }
    }
    setSaving(false)
    onClose(count > 0)
  }

  const extracting = items.filter(i => i.status === 'extracting').length
  const inputCls = 'w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/50 focus:border-[#00C2FF] disabled:opacity-50'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !saving && onClose()} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">

        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 flex-shrink-0">
          <div>
            <h2 className="text-base font-bold text-[#1A2744]">Subida masiva — Entrada</h2>
            <p className="text-xs text-slate-400 mt-0.5">Sube varios PDFs · la IA extrae los datos automáticamente</p>
          </div>
          <button onClick={() => !saving && onClose()} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Fecha recepción compartida */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
              Fecha de recepción del lote <span className="text-red-500">*</span>
            </label>
            <input type="date" value={fechaRecepcion} onChange={e => setFechaRecepcion(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/50 focus:border-[#00C2FF]" />
            <p className="text-[11px] text-slate-400 mt-1">Todos los oficios de este lote compartirán esta fecha.</p>
          </div>

          {/* Drop zone */}
          <label
            onDragOver={e => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={e => { e.preventDefault(); setDragOver(false); processFiles(Array.from(e.dataTransfer.files)) }}
            className={`flex flex-col items-center justify-center gap-2 px-6 py-8 rounded-xl border-2 border-dashed cursor-pointer transition-colors ${dragOver ? 'border-[#00C2FF] bg-[#00C2FF]/5' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'}`}
          >
            <Upload className={`w-8 h-8 ${dragOver ? 'text-[#00C2FF]' : 'text-slate-300'}`} />
            <span className="text-sm font-medium text-slate-500">Arrastra PDFs aquí o clic para seleccionar</span>
            <span className="text-xs text-slate-400">Puedes seleccionar varios a la vez</span>
            <input type="file" accept=".pdf" multiple className="hidden"
              onChange={e => { processFiles(Array.from(e.target.files || [])); e.target.value = '' }} />
          </label>

          {/* Lista de items */}
          {items.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between mb-1">
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">{items.length} archivo{items.length !== 1 ? 's' : ''}</p>
                <button type="button" onClick={() => setItems([])} className="text-xs text-slate-400 hover:text-red-500 transition-colors">Limpiar todo</button>
              </div>
              {items.map(item => (
                <div key={item.id} className="bg-slate-50 rounded-xl border border-slate-100 p-4">
                  <div className="flex items-start gap-2 mb-3">
                    <div className="w-8 h-8 bg-red-50 rounded-lg flex items-center justify-center flex-shrink-0">
                      <span className="text-[9px] font-bold text-red-500">PDF</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-slate-600 truncate">{item.file.name}</p>
                      <p className={`text-[10px] mt-0.5 flex items-center gap-1 ${item.extractMsg.startsWith('✓') ? 'text-green-600' : item.status === 'error' ? 'text-red-500' : 'text-slate-400'}`}>
                        {item.status === 'extracting'
                          ? <><Loader2 className="w-3 h-3 animate-spin" />Analizando con IA...</>
                          : item.extractMsg}
                      </p>
                    </div>
                    <button type="button" onClick={() => setItems(prev => prev.filter(i => i.id !== item.id))}
                      className="w-6 h-6 flex items-center justify-center rounded-lg hover:bg-red-50 text-slate-300 hover:text-red-500 flex-shrink-0">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1">No. oficio</label>
                      <input value={item.noOficio} onChange={e => updateItem(item.id, { noOficio: e.target.value })}
                        placeholder="Sin número" disabled={item.status === 'extracting'} className={inputCls} />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1">Fecha del documento</label>
                      <input type="date" value={item.fechaDoc} onChange={e => updateItem(item.id, { fechaDoc: e.target.value })}
                        disabled={item.status === 'extracting'} className={inputCls} />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1">Asunto</label>
                      <input value={item.asunto} onChange={e => updateItem(item.id, { asunto: e.target.value })}
                        disabled={item.status === 'extracting'} className={inputCls} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex-shrink-0 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            {saving
              ? `Guardando ${savedCount} de ${items.length}...`
              : extracting > 0
              ? `Procesando ${extracting} archivo${extracting !== 1 ? 's' : ''}...`
              : items.length > 0
              ? `${items.length} oficio${items.length !== 1 ? 's' : ''} listos`
              : 'Selecciona archivos PDF'}
          </p>
          <div className="flex gap-3">
            <button type="button" onClick={() => !saving && onClose()}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">
              Cancelar
            </button>
            <button type="button" onClick={handleSave}
              disabled={saving || !items.length || !fechaRecepcion || extracting > 0}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1A2744] text-white text-sm font-bold hover:bg-[#243660] disabled:opacity-50">
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving
                ? `Guardando ${savedCount}/${items.length}...`
                : `Guardar ${items.length || ''} oficio${items.length !== 1 ? 's' : ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── RespuestaModal ────────────────────────────────────────────────────────────

function RespuestaModal({ oficio, workspaceId, onClose }: {
  oficio:      Oficio
  workspaceId: string
  onClose:     () => void
}) {
  const [noOficio, setNoOficio] = useState('')
  const [fecha,    setFecha]    = useState('')
  const [notas,    setNotas]    = useState('')
  const [file,     setFile]     = useState<File | null>(null)
  const [saving,   setSaving]   = useState(false)
  const [error,    setError]    = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!noOficio.trim()) { setError('El No. de oficio de respuesta es requerido'); return }
    if (!file)            { setError('El archivo del oficio de respuesta es requerido'); return }
    setSaving(true); setError(null)

    const uploadResult = await uploadFile(file, workspaceId, 'salida')
    if (!uploadResult) { setError('Error al subir el archivo'); setSaving(false); return }

    const result = await responderOficio(oficio.id, {
      no_oficio:       noOficio.trim(),
      fecha_documento: fecha || null,
      storage_key:     uploadResult.storageKey,
      file_name:       file.name,
      file_type:       uploadResult.fileType,
      file_size:       file.size,
      notas:           notas.trim() || null,
    })

    if (result?.error) { setError(result.error); setSaving(false); return }
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-[#1A2744]">Oficio de respuesta</h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate max-w-[320px]">{oficio.asunto}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">No. de oficio de respuesta *</label>
            <input value={noOficio} onChange={e => setNoOficio(e.target.value)} required
              placeholder="Ej: LFMQ-F12-1041"
              className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/40" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Fecha del documento</label>
            <input type="date" value={fecha} onChange={e => setFecha(e.target.value)}
              className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/40" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Archivo *</label>
            {file ? (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[#00C2FF]/40 bg-[#00C2FF]/5 text-sm">
                <FileText className="w-4 h-4 text-[#00C2FF] flex-shrink-0" />
                <span className="text-slate-700 truncate flex-1">{file.name}</span>
                <button type="button" onClick={() => setFile(null)} className="text-slate-400 hover:text-red-400">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center gap-1.5 px-3 py-4 rounded-lg border-2 border-dashed border-slate-200 hover:border-[#00C2FF]/40 cursor-pointer transition-colors">
                <Upload className="w-5 h-5 text-slate-300" />
                <span className="text-xs text-slate-400">Clic para seleccionar el oficio</span>
                <input type="file" className="hidden" accept=".pdf,.docx,.doc,.xlsx,.png,.jpg,.jpeg"
                  onChange={e => setFile(e.target.files?.[0] || null)} />
              </label>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Notas (opcional)</label>
            <textarea value={notas} onChange={e => setNotas(e.target.value)} rows={2}
              placeholder="Observaciones adicionales..."
              className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/40 resize-none" />
          </div>
          {error && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">
              Cancelar
            </button>
            <button type="submit" disabled={saving}
              className="flex-1 py-2.5 rounded-lg bg-[#1A2744] text-white text-sm font-bold hover:bg-[#243660] disabled:opacity-60 flex items-center justify-center gap-2">
              {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Guardando...</> : 'Registrar respuesta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── EstadoDropdown ────────────────────────────────────────────────────────────

function EstadoDropdown({ oficio, workspaceId }: { oficio: Oficio; workspaceId: string }) {
  const [open,          setOpen]          = useState(false)
  const [showRespuesta, setShowRespuesta] = useState(false)
  const [dropdownPos,   setDropdownPos]   = useState({ top: 0, left: 0 })
  const [localEstado,   setLocalEstado]   = useState(oficio.estado)
  const btnRef = useRef<HTMLButtonElement>(null)

  function handleOpen() {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      setDropdownPos({ top: r.bottom + 4, left: r.left })
    }
    setOpen(v => !v)
  }

  async function handleChange(estado: 'pendiente' | 'en_atencion' | 'respondido' | 'archivado' | 'vigente') {
    if (estado === 'respondido') {
      setOpen(false)
      setShowRespuesta(true)
      return
    }
    setOpen(false)
    setLocalEstado(estado)
    const result = await updateOficioStatus(oficio.id, estado)
    if (result?.error) setLocalEstado(oficio.estado)
  }

  const cfg = ESTADO_CONFIG[localEstado as keyof typeof ESTADO_CONFIG] || ESTADO_CONFIG.pendiente

  return (
    <div className="relative">
      <button
        ref={btnRef}
        onClick={handleOpen}
        className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${cfg.color}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
        {cfg.label}
        <ChevronDown className="w-3 h-3 opacity-60" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className="fixed z-50 bg-white rounded-xl shadow-lg border border-slate-100 py-1 min-w-[150px]"
            style={{ top: dropdownPos.top, left: dropdownPos.left }}
          >
            {Object.entries(ESTADO_CONFIG).map(([key, c]) => (
              <button
                key={key}
                onClick={() => handleChange(key as 'pendiente' | 'en_atencion' | 'respondido' | 'archivado' | 'vigente')}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-slate-50 text-slate-700"
              >
                <span className={`w-2 h-2 rounded-full ${c.dot}`} />
                {c.label}
                {key === 'respondido' && <ArrowUpFromLine className="w-3 h-3 ml-auto text-slate-300" />}
                {key === localEstado && key !== 'respondido' && <Check className="w-3 h-3 ml-auto text-[#00C2FF]" />}
              </button>
            ))}
          </div>
        </>
      )}
      {showRespuesta && (
        <RespuestaModal
          oficio={oficio}
          workspaceId={workspaceId}
          onClose={() => setShowRespuesta(false)}
        />
      )}
    </div>
  )
}

// ── CopyLinkButton ────────────────────────────────────────────────────────────

function CopyLinkButton({ oficioId }: { oficioId: string }) {
  const [copied, setCopied] = useState(false)

  function handleCopy() {
    const url = `${window.location.origin}/api/oficios/view/${oficioId}?download=1`
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <button
      onClick={handleCopy}
      title={copied ? '¡Copiado!' : 'Copiar link de descarga'}
      className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors ${
        copied
          ? 'bg-green-50 text-green-500'
          : 'hover:bg-slate-100 text-slate-400 hover:text-slate-600'
      }`}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Link className="w-3.5 h-3.5" />}
    </button>
  )
}

// ── OficioRow ─────────────────────────────────────────────────────────────────

function OficioRow({
  oficio, projects, members, especialidades, mesas, workspaceId, canEdit, canDelete,
  isSelected, onToggleSelect, onEdit, respuesta, rowAnexos,
}: {
  oficio: Oficio
  projects: Project[]
  members: Member[]
  especialidades: { code: string; name: string }[]
  mesas: MesaTecnica[]
  workspaceId: string
  canEdit: boolean
  canDelete: boolean
  isSelected: boolean
  onToggleSelect: (id: string) => void
  onEdit: (o: Oficio) => void
  respuesta?: string | null
  rowAnexos: Anexo[]
}) {
  const creatorName = oficio.created_by
    ? members.find(m => m.user_id === oficio.created_by)?.user?.full_name ?? null
    : null
  const [deleting, setDeleting] = useState(false)

  async function handleDelete() {
    if (!confirm(`¿Eliminar el oficio "${oficio.asunto}"?`)) return
    setDeleting(true)
    await deleteOficio(oficio.id)
  }

  return (
    <tr
      className={`hover:bg-slate-50 transition-colors group ${isSelected ? 'bg-red-50/50' : ''} ${canEdit ? 'cursor-pointer' : ''}`}
      onClick={() => canEdit && onEdit(oficio)}
    >
      {/* Checkbox selección */}
      {canDelete && (
        <td className="pl-4 pr-2 py-3 w-8" onClick={e => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onToggleSelect(oficio.id)}
            className="w-4 h-4 rounded border-slate-300 text-red-600 cursor-pointer"
          />
        </td>
      )}
      {/* Asunto */}
      <td className="px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="min-w-0 flex items-center gap-1.5 flex-1">
            <p title={oficio.asunto} className="text-sm font-medium text-[#1A2744] truncate cursor-default">{oficio.asunto}</p>
            {oficio.tipo_documento === 'tarjeta' && (
              <span className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 whitespace-nowrap flex-shrink-0">Tarjeta</span>
            )}
            {respuesta && (
              <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 font-medium whitespace-nowrap flex-shrink-0">
                <ArrowUpFromLine className="w-3 h-3" />Resp
              </span>
            )}
          </div>
          {oficio.storage_key && (
            <a
              href={`/api/oficios/view/${oficio.id}`}
              target="_blank"
              rel="noopener noreferrer"
              title={oficio.file_name || 'Ver archivo'}
              onClick={e => e.stopPropagation()}
              className="flex-shrink-0 mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <FileChip fileType={oficio.file_type} fileName={oficio.file_name} />
            </a>
          )}
          {rowAnexos.length > 0 && (
            <button
              type="button"
              onClick={e => e.stopPropagation()}
              title={`${rowAnexos.length} anexo${rowAnexos.length > 1 ? 's' : ''}: ${rowAnexos.map(a => a.nombre).join(', ')}`}
              className="flex-shrink-0 mt-0.5 flex items-center gap-0.5 bg-slate-100 hover:bg-slate-200 text-slate-500 rounded px-1.5 py-0.5 transition-colors"
            >
              <Paperclip className="w-3 h-3" />
              <span className="text-[10px] font-semibold">{rowAnexos.length}</span>
            </button>
          )}
        </div>
      </td>

      {/* Fecha documento */}
      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
        {formatDate(oficio.fecha_documento)}
      </td>

      {/* Fecha recepción */}
      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
        {formatDate(oficio.fecha_recepcion)}
      </td>

      {/* Estado (entrada) / Subido por (salida) */}
      <td className="pl-5 pr-2 py-3 overflow-visible" onClick={e => e.stopPropagation()}>
        {oficio.tipo === 'entrada'
          ? <EstadoDropdown oficio={oficio} workspaceId={workspaceId} />
          : creatorName
            ? <span className="text-xs text-slate-500">{creatorName}</span>
            : <span className="text-slate-300 text-xs">—</span>
        }
      </td>

      {/* Asignado */}
      <td className="px-3 py-3">
        <AssigneeBadge assignee={oficio.assignee} />
      </td>

      {/* No. oficio */}
      <td className="px-3 py-3 overflow-hidden">
        <span className="block truncate text-[11px] font-mono text-slate-400" title={oficio.no_oficio || ''}>
          {oficio.no_oficio || <span className="text-slate-300">—</span>}
        </span>
      </td>

      {/* Proyecto / Especialidad / Tema */}
      <td className="px-3 py-3 overflow-hidden max-w-0">
        <div className="space-y-0.5 min-w-0">
          {oficio.proyecto?.name && (
            <p className="text-xs font-medium text-slate-600 truncate">{oficio.proyecto.name}</p>
          )}
          {oficio.especialidad && (
            <p className="text-[10px] text-slate-400 truncate">
              {especialidades.find(e => e.code === oficio.especialidad)?.name || oficio.especialidad}
            </p>
          )}
          {oficio.tema && (
            <span className="inline-flex items-center gap-0.5 bg-violet-50 text-violet-600 text-[10px] font-medium px-1.5 py-0.5 rounded-full max-w-full overflow-hidden" title={oficio.tema}>
              <Tag className="w-2.5 h-2.5 flex-shrink-0" />
              <span className="truncate">{oficio.tema}</span>
            </span>
          )}
          {oficio.mesa_id && (
            <span className="inline-flex items-center gap-0.5 bg-cyan-50 text-cyan-600 text-[10px] font-medium px-1.5 py-0.5 rounded-full truncate" title={mesas.find(m => m.id === oficio.mesa_id)?.nombre}>
              {mesas.find(m => m.id === oficio.mesa_id)?.codigo || 'Mesa'}
            </span>
          )}
          {!oficio.proyecto && !oficio.especialidad && !oficio.tema && !oficio.mesa_id && (
            <span className="text-slate-300 text-xs">—</span>
          )}
        </div>
      </td>

      {/* Acciones */}
      <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {oficio.storage_key && (
            <>
              <a
                href={`/api/oficios/view/${oficio.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[#00C2FF]/10 text-slate-400 hover:text-[#00C2FF] transition-colors"
                title="Ver archivo"
              >
                <Eye className="w-3.5 h-3.5" />
              </a>
              <a
                href={`/api/oficios/view/${oficio.id}?download=1`}
                className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                title="Descargar archivo"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
              <CopyLinkButton oficioId={oficio.id} />
            </>
          )}
          {canEdit && (
            <button
              onClick={() => onEdit(oficio)}
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
              title="Editar"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && (
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-red-50 text-slate-300 hover:text-red-400 transition-colors disabled:opacity-40"
              title="Eliminar"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}

// ── Panel principal ───────────────────────────────────────────────────────────

type Tab = 'entrada' | 'salida' | 'trazabilidad'

export default function OficiosPanel({
  oficios, projects, members, especialidades, antecedentes, anexos, mesas, workspaceId, currentUserId, currentUserRole,
}: {
  oficios: Oficio[]
  projects: Project[]
  members: Member[]
  especialidades: { code: string; name: string }[]
  antecedentes: Antecedente[]
  anexos: Anexo[]
  mesas: MesaTecnica[]
  workspaceId: string
  currentUserId: string
  currentUserRole: string
}) {
  const router = useRouter()
  const [tab,        setTab]        = useState<Tab>('entrada')
  const [showModal,     setShowModal]     = useState(false)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [editOficio, setEditOficio] = useState<Oficio | null>(null)
  const [viewMode,   setViewMode]   = useState<'lista' | 'semana' | 'dia'>('semana')
  const [sortBy,     setSortBy]     = useState<'fecha_documento' | 'fecha_recepcion' | 'asunto' | 'estado' | 'no_oficio'>('fecha_recepcion')
  const [sortDir,    setSortDir]    = useState<'asc' | 'desc'>('desc')
  const [collapsedWeeks, setCollapsedWeeks] = useState<Set<string>>(new Set())
  const [collapsedDays,  setCollapsedDays]  = useState<Set<string>>(new Set())

  function toggleSort(col: typeof sortBy) {
    if (sortBy === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortBy(col); setSortDir('desc') }
  }
  function toggleWeek(key: string) {
    setCollapsedWeeks(prev => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })
  }
  function toggleDay(weekKey: string, dayKey: string) {
    const k = `${weekKey}|${dayKey}`
    setCollapsedDays(prev => {
      const next = new Set(prev)
      next.has(k) ? next.delete(k) : next.add(k)
      return next
    })
  }

  // Filtros
  const [search,          setSearch]          = useState('')
  const [filterFrom,      setFilterFrom]      = useState('')
  const [filterTo,        setFilterTo]        = useState('')
  const [filterProject,   setFilterProject]   = useState('')
  const [filterEsp,       setFilterEsp]       = useState('')
  const [filterEstado,    setFilterEstado]    = useState('')
  const [filterAssignee,  setFilterAssignee]  = useState('')
  const [filterMesa,      setFilterMesa]      = useState('')

  // Selección múltiple
  const [selected,       setSelected]       = useState<Set<string>>(new Set())
  const [bulkDeleting,   setBulkDeleting]   = useState(false)

  const canEdit   = true

  // Mapa: entrada_id → no_oficio del oficio de salida que lo responde
  const respuestasMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const o of oficios) {
      if (o.responde_a_id && o.no_oficio) map[o.responde_a_id] = o.no_oficio
    }
    return map
  }, [oficios])
  const canDelete = ['owner', 'admin'].includes(currentUserRole)

  const filtered = useMemo(() => {
    return oficios.filter(o => {
      if (o.tipo !== tab) return false
      if (search) {
        const q = search.toLowerCase()
        const antsByOficio = antecedentes.filter(a => a.oficio_id === o.id)
        const antText = antsByOficio.map(a => a.ref_texto.toLowerCase()).join(' ')
        const espName = especialidades.find(e => e.code === o.especialidad)?.name?.toLowerCase() || ''
        if (!o.asunto.toLowerCase().includes(q) &&
            !(o.no_oficio?.toLowerCase().includes(q)) &&
            !(o.remitente?.toLowerCase().includes(q)) &&
            !(o.destinatario?.toLowerCase().includes(q)) &&
            !(o.tema?.toLowerCase().includes(q)) &&
            !(o.especialidad?.toLowerCase().includes(q)) &&
            !espName.includes(q) &&
            !antText.includes(q)) return false
      }
      if (filterProject  && o.proyecto_id  !== filterProject)  return false
      if (filterEsp      && o.especialidad !== filterEsp)       return false
      if (filterEstado   && o.estado       !== filterEstado)    return false
      if (filterAssignee && o.assignee_id  !== filterAssignee)  return false
      if (filterMesa     && o.mesa_id      !== filterMesa)      return false
      if (filterFrom && o.fecha_documento && o.fecha_documento < filterFrom) return false
      if (filterTo   && o.fecha_documento && o.fecha_documento > filterTo)   return false
      return true
    })
  }, [oficios, antecedentes, especialidades, tab, search, filterProject, filterEsp, filterEstado, filterAssignee, filterMesa, filterFrom, filterTo])

  // Ordenar
  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      const av = (a[sortBy] ?? '') as string
      const bv = (b[sortBy] ?? '') as string
      return av < bv ? -dir : av > bv ? dir : 0
    })
  }, [filtered, sortBy, sortDir])

  // Agrupar por semana o día
  function getDateKey(o: Oficio, mode: 'semana' | 'dia') {
    const raw = tab === 'entrada' ? (o.fecha_recepcion || o.fecha_documento) : o.fecha_documento
    if (!raw) return 'Sin fecha'
    const d = new Date(raw + 'T00:00:00')
    if (mode === 'dia') {
      return d.toISOString().slice(0, 10)
    }
    // ISO week: Monday-based
    const tmp = new Date(d)
    tmp.setHours(0, 0, 0, 0)
    tmp.setDate(tmp.getDate() + 3 - ((tmp.getDay() + 6) % 7))
    const week1 = new Date(tmp.getFullYear(), 0, 4)
    const weekNum = 1 + Math.round(((tmp.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7)
    return `${d.getFullYear()}-W${String(weekNum).padStart(2, '0')}`
  }

  function weekLabel(key: string): string {
    if (key === 'Sin fecha') return 'Sin fecha'
    const [year, wStr] = key.split('-W')
    const w = parseInt(wStr)
    // First Monday of ISO week
    const jan4 = new Date(parseInt(year), 0, 4)
    const monday = new Date(jan4)
    monday.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (w - 1) * 7)
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6)
    const fmt = (d: Date) => d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
    return `Semana ${w} · ${fmt(monday)} – ${fmt(sunday)} ${sunday.getFullYear()}`
  }

  function dayLabel(key: string): string {
    if (key === 'Sin fecha') return 'Sin fecha'
    const d = new Date(key + 'T00:00:00')
    return d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  }

  const grouped = useMemo(() => {
    if (viewMode === 'lista') return null
    const map = new Map<string, Oficio[]>()
    for (const o of sorted) {
      const key = getDateKey(o, viewMode)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(o)
    }
    // Sort groups descending
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [sorted, viewMode, tab])

  const countEntrada = oficios.filter(o => o.tipo === 'entrada').length
  const countSalida  = oficios.filter(o => o.tipo === 'salida').length

  function openNew() {
    setEditOficio(null)
    setShowModal(true)
  }
  function openEdit(o: Oficio) {
    setEditOficio(o)
    setShowModal(true)
  }
  function closeModal(saved = false) {
    setShowModal(false)
    setEditOficio(null)
    if (saved) router.refresh()
  }

  function toggleSelect(id: string) {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }
  function toggleSelectAll() {
    if (selected.size === filtered.length) {
      setSelected(new Set())
    } else {
      setSelected(new Set(filtered.map(o => o.id)))
    }
  }
  async function handleBulkDelete() {
    if (!confirm(`¿Eliminar ${selected.size} oficio${selected.size !== 1 ? 's' : ''}? Esta acción no se puede deshacer.`)) return
    setBulkDeleting(true)
    await deleteOficios(Array.from(selected))
    setSelected(new Set())
    setBulkDeleting(false)
    router.refresh()
  }

  const inputCls = 'px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#00C2FF]/40 bg-white'

  return (
    <div>
      {/* Tabs: Entrada / Salida */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex gap-0.5 bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => { setTab('entrada'); setSelected(new Set()) }}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === 'entrada' ? 'bg-white text-[#1A2744] shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <ArrowDownToLine className="w-4 h-4" />
            Entrada
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${tab === 'entrada' ? 'bg-[#1A2744] text-white' : 'bg-slate-300 text-slate-600'}`}>
              {countEntrada}
            </span>
          </button>
          <button
            onClick={() => { setTab('salida'); setSelected(new Set()) }}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === 'salida' ? 'bg-white text-[#1A2744] shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <ArrowUpFromLine className="w-4 h-4" />
            Salida
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${tab === 'salida' ? 'bg-[#1A2744] text-white' : 'bg-slate-300 text-slate-600'}`}>
              {countSalida}
            </span>
          </button>
          <button
            onClick={() => { setTab('trazabilidad'); setSelected(new Set()) }}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === 'trazabilidad' ? 'bg-white text-[#1A2744] shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <GitBranch className="w-4 h-4" />
            Trazabilidad
          </button>
        </div>

        {tab !== 'trazabilidad' && (
          <div className="flex items-center gap-2">
            {tab === 'entrada' && (
              <button
                onClick={() => setShowBulkModal(true)}
                className="flex items-center gap-2 bg-slate-100 text-slate-700 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-slate-200 transition-colors"
              >
                <Upload className="w-4 h-4" />
                Subir varios
              </button>
            )}
            <button
              onClick={openNew}
              className="flex items-center gap-2 bg-[#1A2744] text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-[#243660] transition-colors"
            >
              <Plus className="w-4 h-4" />
              Nuevo oficio
            </button>
          </div>
        )}
      </div>

      {/* Trazabilidad tab */}
      {tab === 'trazabilidad' && (
        <TrazabilidadView
          oficios={oficios}
          projects={projects}
        />
      )}

      {/* Filtros + Tabla */}
      {tab !== 'trazabilidad' && (<><div className="flex flex-wrap gap-2 mb-4">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por asunto, No., remitente..."
            className={`${inputCls} pl-8 w-64`}
          />
        </div>

        <input
          type="date"
          value={filterFrom}
          onChange={e => setFilterFrom(e.target.value)}
          title="Desde"
          className={inputCls}
        />
        <input
          type="date"
          value={filterTo}
          onChange={e => setFilterTo(e.target.value)}
          title="Hasta"
          className={inputCls}
        />

        <select value={filterProject} onChange={e => setFilterProject(e.target.value)} className={inputCls}>
          <option value="">Todos los proyectos</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>

        <select value={filterEsp} onChange={e => setFilterEsp(e.target.value)} className={inputCls}>
          <option value="">Todas las especialidades</option>
          {especialidades.map(e => <option key={e.code} value={e.code}>{e.name}</option>)}
        </select>

        {mesas.length > 0 && (
          <select value={filterMesa} onChange={e => setFilterMesa(e.target.value)} className={inputCls}>
            <option value="">Todas las mesas</option>
            {mesas.map(m => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        )}

        <select value={filterEstado} onChange={e => setFilterEstado(e.target.value)} className={inputCls}>
          <option value="">Todos los estados</option>
          {Object.entries(ESTADO_CONFIG).map(([key, cfg]) => (
            <option key={key} value={key}>{cfg.label}</option>
          ))}
        </select>

        <select value={filterAssignee} onChange={e => setFilterAssignee(e.target.value)} className={inputCls}>
          <option value="">Todos los asignados</option>
          {members.filter(m => m.user?.full_name).map(m => (
            <option key={m.user_id} value={m.user_id}>{m.user?.full_name}</option>
          ))}
        </select>

        {(search || filterFrom || filterTo || filterProject || filterEsp || filterEstado || filterAssignee) && (
          <button
            onClick={() => { setSearch(''); setFilterFrom(''); setFilterTo(''); setFilterProject(''); setFilterEsp(''); setFilterEstado(''); setFilterAssignee('') }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-slate-500 hover:text-red-500 hover:bg-red-50 border border-slate-200 transition-colors"
          >
            <X className="w-3 h-3" />
            Limpiar
          </button>
        )}

        {/* Toggle de vista — inline en la barra de filtros */}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-slate-400">{sorted.length} oficio{sorted.length !== 1 ? 's' : ''}</span>
          <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
            {([
              ['lista',  <LayoutList className="w-3.5 h-3.5" />,    'Lista'],
              ['semana', <Calendar className="w-3.5 h-3.5" />,      'Semana'],
              ['dia',    <CalendarDays className="w-3.5 h-3.5" />,  'Día'],
            ] as const).map(([mode, icon, label]) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all ${
                  viewMode === mode ? 'bg-white text-[#1A2744] shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {icon}{label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Barra de selección múltiple */}
      {canDelete && selected.size > 0 && (
        <div className="flex items-center gap-3 mb-3 px-4 py-2.5 bg-red-50 border border-red-100 rounded-xl">
          <span className="text-sm font-semibold text-red-700">
            {selected.size} oficio{selected.size !== 1 ? 's' : ''} seleccionado{selected.size !== 1 ? 's' : ''}
          </span>
          <button
            onClick={handleBulkDelete}
            disabled={bulkDeleting}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-50 transition-colors"
          >
            {bulkDeleting
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : <Trash2 className="w-3.5 h-3.5" />
            }
            Eliminar seleccionados
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="ml-auto text-xs text-red-500 hover:text-red-700 font-medium"
          >
            Cancelar
          </button>
        </div>
      )}

      {/* Tabla */}
      {sorted.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-100 overflow-hidden">
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mb-3">
              {tab === 'entrada'
                ? <ArrowDownToLine className="w-7 h-7 text-slate-300" />
                : <ArrowUpFromLine className="w-7 h-7 text-slate-300" />
              }
            </div>
            <p className="text-sm font-semibold text-[#1A2744] mb-1">
              Sin oficios de {tab === 'entrada' ? 'entrada' : 'salida'}
            </p>
            <p className="text-xs text-slate-400 mb-4">
              {search || filterFrom || filterTo || filterProject || filterEsp
                ? 'No hay resultados con los filtros aplicados.'
                : `Registra el primer oficio de ${tab} con el botón "Nuevo oficio".`
              }
            </p>
            {!search && !filterFrom && !filterTo && !filterProject && !filterEsp && (
              <button
                onClick={openNew}
                className="flex items-center gap-2 bg-[#1A2744] text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-[#243660] transition-colors"
              >
                <Plus className="w-4 h-4" />
                Nuevo oficio
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'lista' ? (
        <div className="bg-white rounded-xl border border-slate-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left table-fixed min-w-[900px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50">
                  {canDelete && (
                    <th className="pl-4 pr-2 py-3 w-8">
                      <input
                        type="checkbox"
                        checked={filtered.length > 0 && selected.size === filtered.length}
                        onChange={toggleSelectAll}
                        className="w-4 h-4 rounded border-slate-300 text-red-600 cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 w-[29%] text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                    <SortHeader label="Asunto" col="asunto" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  </th>
                  <th className="px-3 py-3 w-[9%] text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                    <SortHeader label="Fecha doc." col="fecha_documento" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  </th>
                  <th className="px-3 py-3 w-[9%] text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                    <SortHeader label="Recepción" col="fecha_recepcion" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  </th>
                  <th className="pl-5 pr-2 py-3 w-[9%] text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                    <SortHeader label={tab === 'salida' ? 'Subido por' : 'Estado'} col="estado" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  </th>
                  <th className="px-2 py-3 w-[6%] text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Asignado</th>
                  <th className="px-2 py-3 w-[8%] text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                    <SortHeader label="No. oficio" col="no_oficio" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  </th>
                  <th className="px-2 py-3 w-[9%] text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Proyecto / Esp.</th>
                  <th className="px-2 py-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {sorted.map(o => (
                  <OficioRow
                    key={o.id} oficio={o} projects={projects} members={members}
                    especialidades={especialidades} mesas={mesas} workspaceId={workspaceId}
                    canEdit={canEdit} canDelete={canDelete}
                    isSelected={selected.has(o.id)} onToggleSelect={toggleSelect}
                    onEdit={openEdit} respuesta={respuestasMap[o.id] ?? null}
                    rowAnexos={anexos.filter(a => a.oficio_id === o.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2 border-t border-slate-50 bg-slate-50/30">
            <p className="text-xs text-slate-400">
              {sorted.length} oficio{sorted.length !== 1 ? 's' : ''} · ordenado por {sortBy.replace('_', ' ')} {sortDir === 'desc' ? '↓' : '↑'}
            </p>
          </div>
        </div>
      ) : (
        /* Vista agrupada: cada grupo es su propio card con overflow-x independiente */
        <div className="space-y-2">
          {(grouped ?? []).map(([key, items]) => {
            const label = viewMode === 'semana' ? weekLabel(key) : dayLabel(key)
            const collapsed = collapsedWeeks.has(key)
            return (
              <div key={key} className="bg-white rounded-xl border border-slate-100 overflow-hidden">
                <button
                  onClick={() => toggleWeek(key)}
                  className="w-full flex items-center gap-2 px-4 py-2.5 bg-slate-50 hover:bg-slate-100 transition-colors border-b border-slate-100 text-left"
                >
                  {collapsed
                    ? <ChevronRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    : <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  }
                  <span className="text-xs font-bold text-slate-700">{label}</span>
                  <span className="ml-1 bg-slate-200 text-slate-500 text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
                    {items.length}
                  </span>
                </button>
                {!collapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left table-fixed min-w-[900px]">
                      <thead>
                        <tr className="border-b border-slate-100 bg-slate-50/50">
                          {canDelete && <th className="pl-4 pr-2 py-2 w-8" />}
                          <th className="px-4 py-2 w-[29%] text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                            <SortHeader label="Asunto" col="asunto" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                          </th>
                          <th className="px-3 py-2 w-[9%] text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                            <SortHeader label="Fecha doc." col="fecha_documento" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                          </th>
                          <th className="px-3 py-2 w-[9%] text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                            <SortHeader label="Recepción" col="fecha_recepcion" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                          </th>
                          <th className="pl-5 pr-2 py-2 w-[9%] text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                            <SortHeader label={tab === 'salida' ? 'Subido por' : 'Estado'} col="estado" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                          </th>
                          <th className="px-2 py-2 w-[6%] text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Asignado</th>
                          <th className="px-2 py-2 w-[8%] text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                            <SortHeader label="No. oficio" col="no_oficio" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                          </th>
                          <th className="px-2 py-2 w-[9%] text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Proyecto / Esp.</th>
                          <th className="px-2 py-2 w-12" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {viewMode === 'semana' ? (() => {
                          // Sub-agrupar por día dentro de la semana
                          const dayMap = new Map<string, Oficio[]>()
                          for (const o of items) {
                            const dk = o.fecha_recepcion?.slice(0, 10) || o.fecha_documento?.slice(0, 10) || 'Sin fecha'
                            if (!dayMap.has(dk)) dayMap.set(dk, [])
                            dayMap.get(dk)!.push(o)
                          }
                          const dayGroups = [...dayMap.entries()].sort((a, b) => b[0].localeCompare(a[0]))
                          return dayGroups.flatMap(([dk, dayItems]) => {
                            const dayCollapseKey = `${key}|${dk}`
                            const dayCollapsed = collapsedDays.has(dayCollapseKey)
                            return [
                              <tr key={`day-${dk}`} className="border-b border-slate-100 cursor-pointer hover:bg-slate-100/50 select-none" onClick={() => toggleDay(key, dk)}>
                                <td colSpan={10} className="px-4 py-1.5 bg-slate-50/70">
                                  <div className="flex items-center gap-1.5">
                                    {dayCollapsed
                                      ? <ChevronRight className="w-3 h-3 text-slate-400 flex-shrink-0" />
                                      : <ChevronDown className="w-3 h-3 text-slate-400 flex-shrink-0" />
                                    }
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                      {dk === 'Sin fecha' ? 'Sin fecha'
                                        : new Date(dk + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}
                                    </span>
                                    <span className="ml-1 text-[10px] text-slate-300">{dayItems.length}</span>
                                  </div>
                                </td>
                              </tr>,
                              ...(dayCollapsed ? [] : dayItems.map(o => (
                                <OficioRow
                                  key={o.id} oficio={o} projects={projects} members={members}
                                  especialidades={especialidades} mesas={mesas} workspaceId={workspaceId}
                                  canEdit={canEdit} canDelete={canDelete}
                                  isSelected={selected.has(o.id)} onToggleSelect={toggleSelect}
                                  onEdit={openEdit} respuesta={respuestasMap[o.id] ?? null}
                                  rowAnexos={anexos.filter(a => a.oficio_id === o.id)}
                                />
                              )))
                            ]
                          })
                        })() : items.map(o => (
                          <OficioRow
                            key={o.id} oficio={o} projects={projects} members={members}
                            especialidades={especialidades} mesas={mesas} workspaceId={workspaceId}
                            canEdit={canEdit} canDelete={canDelete}
                            isSelected={selected.has(o.id)} onToggleSelect={toggleSelect}
                            onEdit={openEdit} respuesta={respuestasMap[o.id] ?? null}
                            rowAnexos={anexos.filter(a => a.oficio_id === o.id)}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          })}
          <div className="px-4 py-2 bg-white rounded-xl border border-slate-100">
            <p className="text-xs text-slate-400">
              {sorted.length} oficio{sorted.length !== 1 ? 's' : ''} · ordenado por {sortBy.replace('_', ' ')} {sortDir === 'desc' ? '↓' : '↑'}
            </p>
          </div>
        </div>
      )}

      {/* Modal edición */}
      {showModal && (
        <OficioModal
          oficio={editOficio}
          tipo={editOficio ? editOficio.tipo : tab as 'entrada' | 'salida'}
          projects={projects}
          members={members}
          especialidades={especialidades}
          mesas={mesas}
          workspaceId={workspaceId}
          allOficios={oficios}
          initialAntecedentes={editOficio ? antecedentes.filter(a => a.oficio_id === editOficio.id) : []}
          initialAnexos={editOficio ? anexos.filter(a => a.oficio_id === editOficio.id) : []}
          onClose={closeModal}
        />
      )}

      {/* Modal subida masiva */}
      {showBulkModal && (
        <BulkUploadModal
          workspaceId={workspaceId}
          onClose={(saved) => { setShowBulkModal(false); if (saved) router.refresh() }}
        />
      )}
      </>)}
    </div>
  )
}
