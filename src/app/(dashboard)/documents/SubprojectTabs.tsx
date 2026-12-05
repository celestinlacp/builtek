'use client'
import { Project } from '@/types'

type Props = {
  subprojects: Project[]
  activeSubId: string | null
  onSelect: (id: string | null) => void
  rootLabel?: string
}

export default function SubprojectTabs({ subprojects, activeSubId, onSelect, rootLabel }: Props) {
  return (
    <div className="flex overflow-x-auto gap-2 pb-1 scrollbar-hide">
      {/* Chip "General" */}
      <button
        onClick={() => onSelect(null)}
        className={`px-3 py-1.5 rounded-full text-sm whitespace-nowrap transition-colors flex-shrink-0 ${
          activeSubId === null
            ? 'bg-[#00C2FF] text-white font-semibold'
            : 'bg-white border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-600'
        }`}
      >
        {rootLabel ?? 'General'}
      </button>

      {/* Chips de subproyectos */}
      {subprojects.map(sub => (
        <button
          key={sub.id}
          onClick={() => onSelect(sub.id)}
          className={`px-3 py-1.5 rounded-full text-sm whitespace-nowrap transition-colors flex-shrink-0 ${
            activeSubId === sub.id
              ? 'bg-[#00C2FF] text-white font-semibold'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-600'
          }`}
        >
          {sub.name}
        </button>
      ))}
    </div>
  )
}
