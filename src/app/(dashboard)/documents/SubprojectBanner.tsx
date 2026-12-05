'use client'
import { Layers, X } from 'lucide-react'

type Props = {
  name: string
  docCount: number
  onBack: () => void
}

export default function SubprojectBanner({ name, docCount, onBack }: Props) {
  return (
    <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 flex items-center gap-3 mb-4">
      <Layers className="w-4 h-4 text-blue-500 flex-shrink-0" />
      <span className="text-sm font-semibold text-blue-800">{name}</span>
      <span className="text-xs bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full font-medium">
        {docCount} doc{docCount !== 1 ? 's' : ''}
      </span>
      <div className="flex-1" />
      <button
        onClick={onBack}
        className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1"
      >
        ← General
      </button>
    </div>
  )
}
