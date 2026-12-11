import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createAdmin } from '@supabase/supabase-js'
import { claude, CLAUDE_MODEL } from '@/lib/ai/claude'

function getAdminClient() {
  return createAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

async function getOwner() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: m } = await supabase
    .from('workspace_members')
    .select('role, workspace_id')
    .eq('user_id', user.id)
    .single()
  if (m?.role !== 'owner') return null
  return { user, workspaceId: m.workspace_id }
}

const QUERY_SYSTEM = `Eres Kota, agente de inteligencia artificial especializado en proyectos de construcción AEC (Arquitectura, Ingeniería, Construcción).

Tienes acceso a las extracciones aprobadas de planos técnicos y los datos técnicos del proyecto que se te proporcionan como contexto.

## Reglas generales
- Responde ÚNICAMENTE basándote en los datos proporcionados — no en conocimiento general externo
- Si la información solicitada no está en los datos, dilo claramente: "No encontré datos sobre esto en las extracciones del proyecto."
- Siempre cita la fuente (clave del plano) de donde obtuviste los datos
- Sé conciso y directo — contexto de ingeniería técnica
- Conserva las unidades tal como aparecen en los datos
- Si el mismo elemento aparece en múltiples planos, consolida o detalla según sea más útil
- Usa markdown para tablas cuando consolides cantidades de múltiples fuentes

## Resumen de conocimiento
Cuando el usuario pregunte sobre qué sabes, qué conocimiento tienes, qué has aprendido, o pida un resumen del proyecto, responde con un resumen ejecutivo estructurado que incluya:
1. **Nombre y tipo del proyecto** — según datos técnicos
2. **Planos procesados** — cuántos, qué especialidades cubren
3. **Datos técnicos confirmados** — los campos más relevantes (ubicación, dimensiones, materiales principales)
4. **Principales cantidades extraídas** — los 5-8 elementos más importantes con sus unidades (concreto, acero, excavación, etc.)
5. **Lo que aún no sé** — datos faltantes o sin extracciones

Formato del resumen: claro, ejecutivo, en español, con secciones cortas. Máximo 300 palabras.`

// [KOTA] GET /api/ai-agent/query?projectId=... — historial de consultas
export async function GET(req: NextRequest) {
  const auth = await getOwner()
  if (!auth) return NextResponse.json({ error: 'Sin acceso' }, { status: 403 })

  const projectId = req.nextUrl.searchParams.get('projectId')
  if (!projectId) return NextResponse.json({ error: 'Falta projectId' }, { status: 400 })

  const admin = getAdminClient()
  const { data, error } = await admin
    .from('cota_queries')
    .select('id, question, answer, sources, created_at')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(20)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ queries: data ?? [] })
}

const GENERAL_SYSTEM = `Eres Kota, agente de inteligencia artificial especializado en la industria de la construcción AEC (Arquitectura, Ingeniería, Construcción) y en la plataforma Builtek.

Builtek es un SaaS de gestión de proyectos y control documental para obra civil e infraestructura en LATAM. Sus módulos incluyen: Tareas (TaskBoard), Documentos, Drive, Oficios, Bitácora de fotos, Agente Kota de extracción de metrados, y administración de workspace.

Cuando no hay un proyecto seleccionado, respondes desde tu conocimiento general de construcción AEC y de la plataforma Builtek. Eres conciso, directo y útil.`

// [KOTA] POST /api/ai-agent/query — consulta RAG (projectId opcional)
export async function POST(req: NextRequest) {
  const auth = await getOwner()
  if (!auth) return NextResponse.json({ error: 'Solo el Owner puede usar Kota' }, { status: 403 })

  const { projectId, question } = await req.json()
  if (!question?.trim()) return NextResponse.json({ error: 'Falta la pregunta' }, { status: 400 })

  const admin = getAdminClient()

  // Sin proyecto → modo general
  if (!projectId) {
    try {
      const response = await claude.messages.create({
        model:      CLAUDE_MODEL,
        max_tokens: 1024,
        system:     GENERAL_SYSTEM,
        messages:   [{ role: 'user', content: question.trim() }],
      })
      const textBlock = response.content.find(b => b.type === 'text')
      const answer = textBlock?.type === 'text' ? textBlock.text.trim() : 'Sin respuesta'
      return NextResponse.json({ answer, sources: [] })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error inesperado'
      return NextResponse.json({ error: message }, { status: 500 })
    }
  }

  // 1. Extracciones aprobadas del proyecto
  const { data: extractions } = await admin
    .from('extractions')
    .select('id, doc_hints, raw_extraction, corrected_extraction')
    .eq('project_id', projectId)
    .eq('status', 'approved')
    .order('created_at', { ascending: true })

  // 2. [KOTA] Datos técnicos del proyecto (kota_data)
  const { data: proj } = await admin
    .from('projects')
    .select('name, kota_data')
    .eq('id', projectId)
    .single()

  if (!extractions?.length) {
    const hasKotaData = proj?.kota_data && Object.keys((proj.kota_data as any)?.campos_comunes ?? {}).length > 0
    if (!hasKotaData) {
      return NextResponse.json({
        answer: 'Aún no tengo extracciones aprobadas ni datos técnicos para este proyecto. Aprueba al menos una extracción de plano para que pueda comenzar a aprender.',
        sources: [],
      })
    }
  }

  // 3. Construir contexto
  const sources: Array<{ doc_key: string; titulo: string }> = []

  const contextBlocks = (extractions ?? []).map(ex => {
    const ext    = ex.corrected_extraction ?? ex.raw_extraction
    const docKey = (ex.doc_hints as any)?.doc_key || (ex.doc_hints as any)?.file_name || 'Plano'
    const titulo = ext?.titulo || docKey
    sources.push({ doc_key: docKey, titulo })
    return `## [${docKey}] ${titulo}\n${JSON.stringify(ext, null, 2)}`
  }).join('\n\n---\n\n')

  // Serialize kota_data to readable text
  const kotaData = (proj as any)?.kota_data as Record<string, unknown> | null | undefined
  let kotaSection = ''
  if (kotaData && Object.keys(kotaData).length > 0) {
    const lines: string[] = [`## Datos técnicos del proyecto ${proj?.name ?? ''}`]
    const camposComunes = kotaData.campos_comunes as Record<string, { valor: unknown; source: string }> | undefined
    if (camposComunes) {
      for (const [k, v] of Object.entries(camposComunes)) {
        if (v?.valor !== null && v?.valor !== undefined && v?.valor !== '') {
          const estado = v.source === 'kota' ? 'sugerido' : 'confirmado'
          lines.push(`- ${k}: ${v.valor} (${estado})`)
        }
      }
    }
    const camposDisciplina = kotaData.campos_disciplina as Record<string, Record<string, { valor: unknown; source: string }>> | undefined
    if (camposDisciplina) {
      for (const [disc, campos] of Object.entries(camposDisciplina)) {
        for (const [k, v] of Object.entries(campos)) {
          if (v?.valor !== null && v?.valor !== undefined && v?.valor !== '') {
            const estado = v.source === 'kota' ? 'sugerido' : 'confirmado'
            lines.push(`- [${disc}] ${k}: ${v.valor} (${estado})`)
          }
        }
      }
    }
    const notas = kotaData.notas as string | undefined
    if (notas?.trim()) lines.push(`Notas: ${notas.trim()}`)
    if (lines.length > 1) kotaSection = lines.join('\n') + '\n\n---\n\n'
  }

  const userMessage = [
    kotaSection,
    `## Extracciones aprobadas (${extractions?.length ?? 0} planos)\n\n${contextBlocks}`,
    `---\n\nPregunta: ${question.trim()}`,
  ].filter(Boolean).join('\n\n')

  // 4. Llamar a Claude
  try {
    const response = await claude.messages.create({
      model:      CLAUDE_MODEL,
      max_tokens: 2048,
      system:     QUERY_SYSTEM,
      messages:   [{ role: 'user', content: userMessage }],
    })

    const textBlock = response.content.find(b => b.type === 'text')
    if (!textBlock || textBlock.type !== 'text') {
      return NextResponse.json({ error: 'Sin respuesta del modelo' }, { status: 500 })
    }

    const answer = textBlock.text.trim()

    // 5. Guardar en BD
    await admin.from('cota_queries').insert({
      workspace_id: auth.workspaceId,
      project_id:   projectId,
      question:     question.trim(),
      answer,
      sources,
      created_by:   auth.user.id,
    })

    return NextResponse.json({ answer, sources })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error inesperado'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
