import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { GoogleGenerativeAI } from '@google/generative-ai'

export async function POST(req: NextRequest) {
  // 1. Auth check
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // 2. Parse body
  const { project_id, workspace_id, filenames } = await req.json()
  if (!filenames?.length) return NextResponse.json({ error: 'No filenames provided' }, { status: 400 })

  // 3. Role check — owner, admin, manager, engineer
  const { data: member } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspace_id)
    .eq('user_id', user.id)
    .single()
  if (!member || !['owner', 'admin', 'manager', 'engineer'].includes(member.role)) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
  }

  // 4. Call Gemini Flash
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!)
  const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' })

  const prompt = `Eres un clasificador de documentos técnicos de construcción AEC (Arquitectura, Ingeniería, Construcción).

Analiza estos nombres de archivo y para cada uno propones la mejor clasificación posible:
- doc_type: PLA (Plano), CUA (Cuadernillo), MCA (Memoria de Cálculo), ESPTEC (Especificación Técnica), OFI (Oficio). Usa null si no puedes determinar.
- specialty_code: EEST (Estructuras), AARQ (Arquitectura), HIDR (Hidráulica), ILU (Iluminación), GECT (GECT/Topografía), GEOM (Geométrico). Usa null si no puedes determinar.
- doc_key: identificador único del plano sin número de revisión ni extensión (ej: "ET-01", "PF-ARQ-003"). null si no puedes inferir.
- revision: número o letra de revisión detectado en el nombre (ej: "R0", "R1", "A", "B"). null si no hay.
- confidence: "high" si el nombre tiene estructura clara, "medium" si es parcialmente claro, "low" si es ambiguo.

Responde SOLO con JSON válido sin markdown, con esta estructura exacta:
{"classifications":[{"filename":"...","doc_type":"...","specialty_code":"...","doc_key":"...","revision":"...","confidence":"..."}]}

Nombres de archivo a clasificar:
${filenames.map((f: string, i: number) => `${i + 1}. ${f}`).join('\n')}`

  // Suppress unused variable warning
  void project_id

  try {
    const result = await model.generateContent(prompt)
    const text = result.response.text().trim()
    const jsonText = text
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim()
    const parsed = JSON.parse(jsonText)
    return NextResponse.json(parsed)
  } catch (err: unknown) {
    const e = err as { message?: string }
    console.error('[classify-batch] Gemini error:', err)
    return NextResponse.json(
      {
        error: 'classify_failed',
        message: e?.message ?? 'Error al clasificar con Gemini',
        classifications: [],
      },
      { status: 500 }
    )
  }
}
