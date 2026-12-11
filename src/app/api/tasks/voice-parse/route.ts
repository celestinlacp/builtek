import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { GoogleGenerativeAI } from '@google/generative-ai'

type VoiceParseRequest = {
  transcript: string
  today: string
  projects: { id: string; name: string }[]
  members: { user_id: string; full_name: string | null }[]
  specialties: string[]
}

type ParsedTask = {
  name: string
  project_id: string | null
  specialty: string | null
  priority: 'low' | 'medium' | 'high' | 'urgent'
  due_date: string | null
  assignee_ids: string[]
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const body: VoiceParseRequest = await req.json()
  if (!body.transcript?.trim()) {
    return NextResponse.json({ error: 'transcript_empty' }, { status: 400 })
  }

  const { transcript, today, projects, members, specialties } = body

  const prompt = `Hoy es ${today}.
Analiza la siguiente instrucción de voz y extrae los campos de una tarea de construcción.

Proyectos disponibles (usa el id exacto):
${JSON.stringify(projects.map(p => ({ id: p.id, name: p.name })))}

Miembros del equipo disponibles (usa el user_id exacto):
${JSON.stringify(members.map(m => ({ user_id: m.user_id, name: m.full_name })))}

Especialidades disponibles (usa el valor exacto o null):
${specialties.join(', ')}

Prioridades válidas: low, medium, high, urgent
- Por defecto usa "medium" si no se menciona.
- "urgente" o "para hoy" → "urgent"
- "alta" o "importante" → "high"
- "baja" o "cuando puedas" → "low"

Instrucción de voz: "${transcript}"

Responde ÚNICAMENTE con JSON válido, sin markdown, sin explicaciones:
{
  "name": "nombre de la tarea (obligatorio, resume la instrucción)",
  "project_id": "uuid del proyecto o null",
  "specialty": "especialidad exacta de la lista o null",
  "priority": "low|medium|high|urgent",
  "due_date": "YYYY-MM-DD o null",
  "assignee_ids": []
}`

  try {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!)
    const model = genAI.getGenerativeModel({
      model: 'gemini-2.5-flash',
      generationConfig: { responseMimeType: 'application/json' },
    })
    const result = await model.generateContent(prompt)
    const text = result.response.text()
    const parsed: ParsedTask = JSON.parse(text)
    return NextResponse.json(parsed)
  } catch (err) {
    if (err instanceof SyntaxError) {
      return NextResponse.json({ error: 'parse_error' })
    }
    console.error('[voice-parse]', err)
    return NextResponse.json({ error: 'gemini_error' }, { status: 500 })
  }
}
