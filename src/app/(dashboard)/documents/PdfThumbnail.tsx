'use client'

import { useEffect, useRef, useState } from 'react'
import { FileTypeIcon } from '@/components/ui/FileTypeIcon'

type Status = 'idle' | 'loading' | 'done' | 'error'

type Props = {
  docId: string
  presignedUrl?: string
}

export default function PdfThumbnail({ docId, presignedUrl }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [status, setStatus]   = useState<Status>('idle')
  const [dataUrl, setDataUrl] = useState<string | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          observer.disconnect()
          renderThumbnail()
        }
      },
      { rootMargin: '500px' }
    )

    observer.observe(el)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId])

  async function renderThumbnail() {
    // Revisar cache en localStorage antes de ir a la red
    const cacheKey = `pt-${docId}`
    try {
      const cached = localStorage.getItem(cacheKey)
      if (cached) {
        setDataUrl(cached)
        setStatus('done')
        return
      }
    } catch { /* localStorage no disponible */ }

    setStatus('loading')
    try {
      // Usar URL presignada del servidor si está disponible, si no obtenerla vía API
      let url: string
      if (presignedUrl) {
        url = presignedUrl
      } else {
        const res = await fetch(`/api/documents/presign-read/${docId}`)
        if (!res.ok) throw new Error('presign-read failed')
        const data = await res.json() as { url: string }
        url = data.url
      }

      // Importar pdfjs-dist dinámicamente
      const pdfjsLib = await import('pdfjs-dist')

      // Configurar worker via CDN — no bundlear con webpack
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`

      const pdf = await pdfjsLib.getDocument({ url }).promise
      const page = await pdf.getPage(1)

      // Renderizar a canvas offscreen con escala para ~160px de ancho
      const viewport = page.getViewport({ scale: 1 })
      const scale    = 160 / viewport.width
      const scaled   = page.getViewport({ scale })

      const canvas  = document.createElement('canvas')
      canvas.width  = scaled.width
      canvas.height = scaled.height

      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('no canvas context')

      await page.render({ canvasContext: ctx, viewport: scaled, canvas }).promise

      const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
      setDataUrl(dataUrl)
      setStatus('done')

      // Guardar en cache para carga instantánea en próximas visitas
      try { localStorage.setItem(cacheKey, dataUrl) } catch { /* cuota llena */ }
    } catch {
      setStatus('error')
    }
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-full flex items-center justify-center bg-slate-50"
    >
      {status === 'idle' && (
        // Placeholder vacío — el observer inicia el render al entrar al viewport
        <span />
      )}

      {status === 'loading' && (
        <div className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-red-400 animate-spin" />
      )}

      {status === 'done' && dataUrl && (
        <img
          src={dataUrl}
          alt="Thumbnail PDF"
          className="w-full h-full object-contain"
        />
      )}

      {status === 'error' && (
        <FileTypeIcon fileType="pdf" size={56} />
      )}
    </div>
  )
}
