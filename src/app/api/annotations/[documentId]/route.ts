import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

/**
 * GET /api/annotations/[documentId]
 * Returns the saved canvas_json for a document, or null if none exist.
 * Verifies the document belongs to a workspace where the user is a member.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await params

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  // Verify document exists and belongs to a workspace where user is member
  const { data: doc } = await supabase
    .from('documents')
    .select('id, workspace_id')
    .eq('id', documentId)
    .single()

  if (!doc) return NextResponse.json({ error: 'Documento no encontrado' }, { status: 404 })

  const { data: membership } = await supabase
    .from('workspace_members')
    .select('id')
    .eq('workspace_id', doc.workspace_id)
    .eq('user_id', user.id)
    .single()

  if (!membership) return NextResponse.json({ error: 'Documento no encontrado' }, { status: 404 })

  const { data: annotation } = await supabase
    .from('plan_annotations')
    .select('canvas_json, updated_at')
    .eq('document_id', documentId)
    .eq('workspace_id', doc.workspace_id)
    .single()

  return NextResponse.json({ data: annotation ?? null })
}

/**
 * POST /api/annotations/[documentId]
 * Upserts the canvas_json for a document.
 * Only owner/admin can write.
 * Body: { canvas_json: object, workspace_id: string }
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await params

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  const body = await req.json()
  const { canvas_json, workspace_id } = body as { canvas_json: object; workspace_id: string }

  if (!canvas_json || !workspace_id) {
    return NextResponse.json({ error: 'canvas_json y workspace_id son requeridos' }, { status: 400 })
  }

  // Verify role owner/admin
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspace_id)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return NextResponse.json({ error: 'Sin permiso' }, { status: 403 })
  }

  const { error } = await supabase
    .from('plan_annotations')
    .upsert(
      {
        workspace_id,
        document_id: documentId,
        canvas_json,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
        created_by: user.id,
      },
      { onConflict: 'workspace_id,document_id' }
    )

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ ok: true })
}
