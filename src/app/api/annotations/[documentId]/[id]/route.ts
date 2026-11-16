import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

/**
 * DELETE /api/annotations/[documentId]/[id]
 * Deletes a plan_annotations row by id.
 * Only owner/admin can delete. RLS also enforces this.
 * Not exposed in UI in Fase 3 — endpoint exists for future use.
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ documentId: string; id: string }> }
) {
  const { documentId, id } = await params

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })

  // Fetch the annotation to get workspace_id for role check
  const { data: annotation } = await supabase
    .from('plan_annotations')
    .select('id, workspace_id')
    .eq('id', id)
    .eq('document_id', documentId)
    .single()

  if (!annotation) return NextResponse.json({ error: 'Anotación no encontrada' }, { status: 404 })

  // Verify role owner/admin
  const { data: membership } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', annotation.workspace_id)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return NextResponse.json({ error: 'Sin permiso' }, { status: 403 })
  }

  const { error } = await supabase
    .from('plan_annotations')
    .delete()
    .eq('id', id)
    .eq('workspace_id', annotation.workspace_id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ ok: true })
}
