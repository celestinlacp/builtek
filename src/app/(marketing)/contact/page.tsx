'use client'

import { useState } from 'react'
import Link from 'next/link'

export default function ContactPage() {
  const [form, setForm] = useState({
    name: '',
    email: '',
    whatsapp: '',
    company: '',
    message: 'Hola, me interesa conocer más sobre Builtek para mi empresa constructora. ¿Podemos agendar una llamada corta?',
  })
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setStatus('loading')
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name, email: form.email, whatsapp: form.whatsapp, company: form.company, message: form.message }),
      })
      if (res.ok) {
        setStatus('success')
      } else {
        setStatus('error')
      }
    } catch {
      setStatus('error')
    }
  }

  return (
    <div className="min-h-screen bg-[#0D1729]">
      {/* Navbar */}
      <div className="max-w-4xl mx-auto px-6 py-6 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <div className="w-7 h-7 bg-[#00C2FF] rounded-lg flex items-center justify-center">
            <span className="text-[#0D1729] text-xs font-bold">B</span>
          </div>
          <span className="text-white font-bold text-lg tracking-tight">Builtek</span>
        </Link>
        <Link href="/" className="text-white/50 hover:text-white text-sm transition-colors">
          ← Inicio
        </Link>
      </div>

      {/* Hero */}
      <div className="max-w-2xl mx-auto px-6 pt-10 pb-16 text-center">
        <h1 className="text-3xl sm:text-4xl font-bold text-white mb-3">
          ¿Tienes preguntas?
        </h1>
        <p className="text-white/40 text-lg font-light">
          Escríbenos y te respondemos en menos de 24 horas.
        </p>
      </div>

      {/* Form card */}
      <div className="max-w-xl mx-auto px-6 pb-24">
        {status === 'success' ? (
          <div className="bg-[#00C2FF]/10 border border-[#00C2FF]/25 rounded-2xl p-10 text-center">
            <div className="w-12 h-12 bg-[#00C2FF]/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6 text-[#00C2FF]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-white font-bold text-xl mb-2">Mensaje enviado</h2>
            <p className="text-white/50 text-sm font-light mb-6">
              Lo recibimos. Te respondemos en menos de 24 horas.
            </p>
            <Link href="/" className="text-[#00C2FF] text-sm hover:underline">
              Volver al inicio →
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-[#1A2744] rounded-2xl p-8 space-y-5">
            <div className="grid sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-white/60 text-xs font-semibold mb-1.5 uppercase tracking-wide">
                  Nombre *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Tu nombre"
                  className="w-full bg-[#0D1729] border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-[#00C2FF]/50 transition-colors"
                />
              </div>
              <div>
                <label className="block text-white/60 text-xs font-semibold mb-1.5 uppercase tracking-wide">
                  Correo *
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="tu@correo.com"
                  className="w-full bg-[#0D1729] border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-[#00C2FF]/50 transition-colors"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-white/60 text-xs font-semibold mb-1.5 uppercase tracking-wide">
                  WhatsApp <span className="text-white/25 font-normal normal-case">(opcional)</span>
                </label>
                <input
                  type="tel"
                  value={form.whatsapp}
                  onChange={e => setForm(f => ({ ...f, whatsapp: e.target.value }))}
                  placeholder="+52 55 1234 5678"
                  className="w-full bg-[#0D1729] border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-[#00C2FF]/50 transition-colors"
                />
              </div>
              <div>
                <label className="block text-white/60 text-xs font-semibold mb-1.5 uppercase tracking-wide">
                  Empresa <span className="text-white/25 font-normal normal-case">(opcional)</span>
                </label>
                <input
                  type="text"
                  value={form.company}
                  onChange={e => setForm(f => ({ ...f, company: e.target.value }))}
                  placeholder="Nombre de tu constructora"
                  className="w-full bg-[#0D1729] border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-[#00C2FF]/50 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-white/60 text-xs font-semibold mb-1.5 uppercase tracking-wide">
                Mensaje *
              </label>
              <textarea
                required
                rows={5}
                value={form.message}
                onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
                className="w-full bg-[#0D1729] border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-[#00C2FF]/50 transition-colors resize-none"
              />
            </div>

            {status === 'error' && (
              <p className="text-red-400 text-sm">
                Hubo un error al enviar. Intenta de nuevo.
              </p>
            )}

            <button
              type="submit"
              disabled={status === 'loading'}
              className="w-full bg-[#00C2FF] text-[#0D1729] font-bold py-3 rounded-xl text-sm hover:bg-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {status === 'loading' ? 'Enviando...' : 'Enviar mensaje'}
            </button>

            <p className="text-white/25 text-xs text-center font-light">
              Respondemos en menos de 24 horas, de lunes a viernes.
            </p>
          </form>
        )}
      </div>
    </div>
  )
}
