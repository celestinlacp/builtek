'use client'

import { useEffect, useRef, useState, useCallback } from 'react'

export interface PlanAnnotationCanvasProps {
  documentId: string
  workspaceId: string
  canEdit: boolean
  isActive: boolean
  onDeactivate: () => void
}

type Tool = 'select' | 'line' | 'arrow' | 'rect' | 'circle' | 'text'

// Fabric types — using any to avoid installing @types/fabric which conflicts with dynamic import
// FORGE-NOTE: fabric types are intentionally loose here because fabric is imported dynamically.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FabricCanvas = any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FabricObject = any

export default function PlanAnnotationCanvas({
  documentId,
  workspaceId,
  canEdit,
  isActive,
  onDeactivate,
}: PlanAnnotationCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasElRef = useRef<HTMLCanvasElement>(null)
  const fabricRef = useRef<FabricCanvas | null>(null)
  const historyRef = useRef<string[]>([])
  const isDrawingRef = useRef(false)
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const activeShapeRef = useRef<FabricObject | null>(null)
  const activeToolRef = useRef<Tool>('select')

  const [tool, setTool] = useState<Tool>('select')
  const [color, setColor] = useState('#FF0000')
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [initialized, setInitialized] = useState(false)

  // Keep refs in sync with props/state for use inside Fabric event handlers (avoid stale closures)
  useEffect(() => { activeToolRef.current = tool }, [tool])
  const colorRef = useRef(color)
  useEffect(() => { colorRef.current = color }, [color])
  const isActiveRef = useRef(isActive)
  useEffect(() => { isActiveRef.current = isActive }, [isActive])

  // ── Initialize Fabric canvas ──────────────────────────────────────────────
  useEffect(() => {
    if (!canvasElRef.current) return

    let canvas: FabricCanvas

    async function init() {
      // fabric v5 exports everything under a 'fabric' namespace, not as direct named exports
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fabricLib = ((await import('fabric')) as any).fabric
      const { Canvas } = fabricLib

      canvas = new Canvas(canvasElRef.current!, {
        selection: true,
        isDrawingMode: false,
      })

      // Size canvas to fill container — use containerRef (not Fabric's .canvas-container which starts at 0px)
      function resize() {
        const container = containerRef.current
        if (!container || !canvas) return
        canvas.setWidth(container.clientWidth)
        canvas.setHeight(container.clientHeight)
        canvas.renderAll()
      }
      resize()
      window.addEventListener('resize', resize)

      fabricRef.current = canvas

      // Load existing annotations from API
      try {
        const res = await fetch(`/api/annotations/${documentId}`)
        const { data } = await res.json()
        if (data?.canvas_json) {
          canvas.loadFromJSON(data.canvas_json, () => {
            canvas.renderAll()
            // Disable editing if user cannot edit
            if (!canEdit) {
              canvas.forEachObject((o: FabricObject) => o.set({ selectable: false, evented: false }))
              canvas.selection = false
              canvas.renderAll()
            }
          })
        }
      } catch {
        // Silently ignore load errors — canvas starts empty
      }

      // Track history on mutations
      function saveSnapshot() {
        if (!canvas) return
        const json = JSON.stringify(canvas.toJSON())
        historyRef.current = [...historyRef.current, json]
        // Keep at most 50 snapshots
        if (historyRef.current.length > 50) historyRef.current.shift()
      }

      canvas.on('object:added', saveSnapshot)
      canvas.on('object:modified', saveSnapshot)
      canvas.on('object:removed', saveSnapshot)

      // Drawing events
      canvas.on('mouse:down', (opt: { e: MouseEvent }) => {
        if (!isActiveRef.current || !canEdit) return
        const currentTool = activeToolRef.current
        if (currentTool === 'select') return

        isDrawingRef.current = true
        const pointer = canvas.getPointer(opt.e)
        originRef.current = { x: pointer.x, y: pointer.y }

        if (currentTool === 'text') {
          // IText placed on click — no drag needed
          isDrawingRef.current = false
          const itext = new fabricLib.IText('Texto', {
            left: pointer.x,
            top: pointer.y,
            fill: colorRef.current,
            fontSize: 18,
            fontFamily: 'sans-serif',
          })
          canvas.add(itext)
          canvas.setActiveObject(itext)
          itext.enterEditing()
          canvas.renderAll()
          return
        }

        if (currentTool === 'rect') {
          const rect = new fabricLib.Rect({
            left: pointer.x,
            top: pointer.y,
            width: 1,
            height: 1,
            fill: 'transparent',
            stroke: colorRef.current,
            strokeWidth: 2,
            selectable: false,
          })
          canvas.add(rect)
          activeShapeRef.current = rect
        } else if (currentTool === 'circle') {
          const circle = new fabricLib.Circle({
            left: pointer.x,
            top: pointer.y,
            radius: 1,
            fill: 'transparent',
            stroke: colorRef.current,
            strokeWidth: 2,
            selectable: false,
          })
          canvas.add(circle)
          activeShapeRef.current = circle
        } else if (currentTool === 'line') {
          const line = new fabricLib.Line(
            [pointer.x, pointer.y, pointer.x, pointer.y],
            { stroke: colorRef.current, strokeWidth: 2, selectable: false }
          )
          canvas.add(line)
          activeShapeRef.current = line
        } else if (currentTool === 'arrow') {
          // Arrow: draw a Line, finalize on mouse:up
          const line = new fabricLib.Line(
            [pointer.x, pointer.y, pointer.x, pointer.y],
            { stroke: colorRef.current, strokeWidth: 2, selectable: false }
          )
          canvas.add(line)
          activeShapeRef.current = line
        }
      })

      canvas.on('mouse:move', (opt: { e: MouseEvent }) => {
        if (!isDrawingRef.current || !activeShapeRef.current) return
        const pointer = canvas.getPointer(opt.e)
        const origin = originRef.current
        const shape = activeShapeRef.current
        const currentTool = activeToolRef.current

        if (currentTool === 'rect') {
          const w = pointer.x - origin.x
          const h = pointer.y - origin.y
          shape.set({
            width: Math.abs(w),
            height: Math.abs(h),
            left: w < 0 ? pointer.x : origin.x,
            top: h < 0 ? pointer.y : origin.y,
          })
        } else if (currentTool === 'circle') {
          const radius = Math.sqrt(
            Math.pow(pointer.x - origin.x, 2) + Math.pow(pointer.y - origin.y, 2)
          ) / 2
          const cx = (origin.x + pointer.x) / 2
          const cy = (origin.y + pointer.y) / 2
          shape.set({ radius, left: cx - radius, top: cy - radius })
        } else if (currentTool === 'line' || currentTool === 'arrow') {
          shape.set({ x2: pointer.x, y2: pointer.y })
        }

        canvas.renderAll()
      })

      canvas.on('mouse:up', (opt: { e: MouseEvent }) => {
        if (!isDrawingRef.current) return
        isDrawingRef.current = false
        const currentTool = activeToolRef.current

        if (currentTool === 'arrow' && activeShapeRef.current) {
          // Replace temp line with Line + Triangle group
          const tempLine = activeShapeRef.current
          const x1 = tempLine.get('x1') as number
          const y1 = tempLine.get('y1') as number
          const x2 = tempLine.get('x2') as number
          const y2 = tempLine.get('y2') as number

          canvas.remove(tempLine)

          const dx = x2 - x1
          const dy = y2 - y1
          const angle = (Math.atan2(dy, dx) * 180) / Math.PI

          const line = new fabricLib.Line([x1, y1, x2, y2], {
            stroke: colorRef.current,
            strokeWidth: 2,
          })

          const arrowSize = 12
          const arrowHead = new fabricLib.Triangle({
            width: arrowSize,
            height: arrowSize,
            fill: colorRef.current,
            left: x2,
            top: y2,
            angle: angle + 90,
            originX: 'center',
            originY: 'center',
          })

          const group = new fabricLib.Group([line, arrowHead], {
            selectable: true,
          })
          canvas.add(group)
          canvas.renderAll()
        } else if (activeShapeRef.current) {
          // Make shape selectable after drawing
          activeShapeRef.current.set({ selectable: true, evented: true })
          canvas.renderAll()
        }

        activeShapeRef.current = null
      })

      setInitialized(true)

      return () => {
        window.removeEventListener('resize', resize)
        canvas.dispose()
        fabricRef.current = null
      }
    }

    const cleanup = init()
    return () => { cleanup.then(fn => fn?.()) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, canEdit])

  // ── Sync isActive with canvas pointer-events (handled via CSS on wrapper) ──
  // Also set canvas selection mode
  useEffect(() => {
    const canvas = fabricRef.current
    if (!canvas) return
    if (isActive && canEdit) {
      canvas.selection = tool === 'select'
    } else {
      canvas.selection = false
    }
  }, [isActive, canEdit, tool])

  // ── Undo ─────────────────────────────────────────────────────────────────
  const handleUndo = useCallback(() => {
    const canvas = fabricRef.current
    if (!canvas) return
    const history = historyRef.current
    if (history.length === 0) return

    // Remove current state (the last snapshot we saved after last action)
    const prev = history[history.length - 2] ?? null
    historyRef.current = history.slice(0, -1)

    if (prev) {
      canvas.loadFromJSON(JSON.parse(prev), () => canvas.renderAll())
    } else {
      canvas.clear()
      canvas.renderAll()
    }
  }, [])

  // ── Delete selected object ───────────────────────────────────────────────
  const handleDelete = useCallback(() => {
    const canvas = fabricRef.current
    if (!canvas) return
    const active = canvas.getActiveObject()
    if (active) {
      canvas.remove(active)
      canvas.discardActiveObject()
      canvas.renderAll()
    }
  }, [])

  // ── Save ─────────────────────────────────────────────────────────────────
  const handleSave = useCallback(async () => {
    const canvas = fabricRef.current
    if (!canvas) return
    setSaveStatus('saving')
    try {
      const canvas_json = canvas.toJSON()
      const res = await fetch(`/api/annotations/${documentId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canvas_json, workspace_id: workspaceId }),
      })
      if (!res.ok) throw new Error('Error al guardar')
      setSaveStatus('saved')
      setTimeout(() => setSaveStatus('idle'), 2000)
    } catch {
      setSaveStatus('idle')
    }
  }, [documentId, workspaceId])

  // ── Color sync: colorRef declared above near other refs ──────────────────

  if (!initialized && !canEdit) return null

  return (
    <div ref={containerRef} style={{ position: 'absolute', inset: 0 }}>
      {/* Canvas fills the container — Fabric wraps this in .canvas-container so we size via containerRef */}
      <canvas ref={canvasElRef} />

      {/* Toolbar — only shown when editing is active */}
      {isActive && canEdit && (
        <div
          className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-black/80 backdrop-blur-sm rounded-xl px-3 py-2 z-10 shadow-xl"
          style={{ pointerEvents: 'auto' }}
        >
          {/* Tool buttons */}
          {(
            [
              { id: 'select', label: 'Seleccionar', icon: '↖' },
              { id: 'line',   label: 'Línea',       icon: '╱' },
              { id: 'arrow',  label: 'Flecha',       icon: '→' },
              { id: 'rect',   label: 'Rectángulo',   icon: '□' },
              { id: 'circle', label: 'Círculo',      icon: '○' },
              { id: 'text',   label: 'Texto',        icon: 'T' },
            ] as { id: Tool; label: string; icon: string }[]
          ).map(({ id, label, icon }) => (
            <button
              key={id}
              title={label}
              onClick={() => setTool(id)}
              className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm font-bold transition-colors ${
                tool === id
                  ? 'bg-[#00C2FF] text-black'
                  : 'text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              {icon}
            </button>
          ))}

          <div className="w-px h-5 bg-white/20 mx-1" />

          {/* Color picker */}
          <label title="Color" className="w-8 h-8 flex items-center justify-center rounded-lg cursor-pointer hover:bg-white/10 relative overflow-hidden">
            <span
              className="w-5 h-5 rounded-full border-2 border-white/40 block"
              style={{ background: color }}
            />
            <input
              type="color"
              value={color}
              onChange={e => setColor(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            />
          </label>

          <div className="w-px h-5 bg-white/20 mx-1" />

          {/* Borrador */}
          <button
            title="Borrar seleccionado"
            onClick={handleDelete}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-white/70 hover:bg-red-500/20 hover:text-red-400 transition-colors text-base"
          >
            ✕
          </button>

          {/* Deshacer */}
          <button
            title="Deshacer"
            onClick={handleUndo}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white transition-colors text-sm font-bold"
          >
            ↩
          </button>

          <div className="w-px h-5 bg-white/20 mx-1" />

          {/* Guardar */}
          <button
            title="Guardar anotaciones"
            onClick={handleSave}
            disabled={saveStatus === 'saving'}
            className={`flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-bold transition-colors ${
              saveStatus === 'saved'
                ? 'bg-green-500/20 text-green-400'
                : saveStatus === 'saving'
                ? 'bg-white/10 text-white/40'
                : 'bg-[#00C2FF]/20 text-[#00C2FF] hover:bg-[#00C2FF]/30'
            }`}
          >
            {saveStatus === 'saving' ? 'Guardando...' : saveStatus === 'saved' ? '✓ Guardado' : 'Guardar'}
          </button>

          {/* Salir del modo edición */}
          <button
            title="Salir de edición"
            onClick={onDeactivate}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white transition-colors ml-1"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  )
}
