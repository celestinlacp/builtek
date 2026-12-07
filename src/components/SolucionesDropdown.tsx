'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { ChevronDown, Users, TrendingUp, Eye, Building2, Camera, FolderOpen, Sparkles, CheckSquare } from 'lucide-react'

const POR_PERFIL = [
  { icon: Users,       label: 'Residente de obra',     desc: 'Tareas, planos y avance en campo',         href: '/para/residentes' },
  { icon: TrendingUp,  label: 'Director de proyecto',  desc: 'KPIs y control desde cualquier lugar',     href: '/para/directores' },
  { icon: Eye,         label: 'Supervisor externo',    desc: 'Acceso a documentos sin cuenta interna',   href: '/para/supervisores' },
  { icon: Building2,   label: 'Constructora mediana',  desc: 'Múltiples frentes, un solo sistema',       href: '/para/constructoras' },
]

const POR_MODULO = [
  { icon: Camera,      label: 'Bitácora de obra',      desc: 'Registro fotográfico con trazabilidad',    href: '/modulo/bitacora' },
  { icon: FolderOpen,  label: 'Control documental',    desc: 'Planos, versiones y flujos de aprobación', href: '/modulo/control-documental' },
  { icon: Sparkles,    label: 'Kota AI',               desc: 'Extracción automática de planos',          href: '/#ia' },
  { icon: CheckSquare, label: 'Gestión de tareas',     desc: 'Kanban y seguimiento por obra',            href: '/#modulos' },
]

export default function SolucionesDropdown() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  return (
    <div
      ref={ref}
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1 text-white/50 hover:text-white text-sm font-normal transition-colors"
      >
        Soluciones
        <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 pt-3 w-[520px]">
          <div className="bg-[#111c30] border border-white/10 rounded-2xl shadow-2xl shadow-black/50 overflow-hidden">
            <div className="grid grid-cols-2 gap-0">
              {/* Por perfil */}
              <div className="p-5 border-r border-white/8">
                <p className="text-white/25 text-[10px] font-semibold uppercase tracking-widest mb-3">Por perfil</p>
                <div className="space-y-1">
                  {POR_PERFIL.map(item => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className="flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 transition-colors group"
                    >
                      <div className="w-7 h-7 rounded-lg bg-[#00C2FF]/10 flex items-center justify-center flex-shrink-0 mt-0.5 group-hover:bg-[#00C2FF]/20 transition-colors">
                        <item.icon className="w-3.5 h-3.5 text-[#00C2FF]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-white/80 text-sm font-medium leading-tight">{item.label}</p>
                        <p className="text-white/30 text-xs font-light mt-0.5 leading-tight">{item.desc}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Por módulo */}
              <div className="p-5">
                <p className="text-white/25 text-[10px] font-semibold uppercase tracking-widest mb-3">Por módulo</p>
                <div className="space-y-1">
                  {POR_MODULO.map(item => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className="flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 transition-colors group"
                    >
                      <div className="w-7 h-7 rounded-lg bg-violet-500/10 flex items-center justify-center flex-shrink-0 mt-0.5 group-hover:bg-violet-500/20 transition-colors">
                        <item.icon className="w-3.5 h-3.5 text-violet-400" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-white/80 text-sm font-medium leading-tight">{item.label}</p>
                        <p className="text-white/30 text-xs font-light mt-0.5 leading-tight">{item.desc}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer del dropdown */}
            <div className="border-t border-white/8 px-5 py-3 flex items-center justify-between">
              <Link href="/para/residentes" onClick={() => setOpen(false)} className="text-[#00C2FF] text-xs font-medium hover:underline">
                Ver todos los perfiles →
              </Link>
              <Link href="/modulo/bitacora" onClick={() => setOpen(false)} className="text-violet-400 text-xs font-medium hover:underline">
                Explorar módulos →
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
