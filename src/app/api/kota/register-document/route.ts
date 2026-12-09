import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createAdmin } from '@supabase/supabase-js'

function getAdminClient() {
  return createAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

export async function POST(req: NextRequest) {
  // 1. Auth check
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // 2. Parse body
  const {
    project_id,
    workspace_id,
    specialty_code,
    file_name,
    display_name,
    storage_key,
    file_type,
    file_size,
    doc_type,
    doc_key,
    revision,
    emission_date,
    author,
    action,
  }: {
    project_id: string
    workspace_id: string
    specialty_code: string | null
    file_name: string
    display_name: string
    storage_key: string
    file_type: string
    file_size: number
    doc_type: string | null
    doc_key: string | null
    revision: string | null
    emission_date: string | null
    author: string | null
    action: 'new' | 'new_version' | 'replace'
  } = await req.json()

  if (!project_id || !workspace_id || !file_name || !storage_key) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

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

  const admin = getAdminClient()

  // 4. Resolve specialty_id from specialty_code
  let specialty_id: string | null = null
  if (specialty_code) {
    const { data: spec } = await admin
      .from('specialties')
      .select('id')
      .eq('code', specialty_code)
      .maybeSingle()
    specialty_id = spec?.id ?? null
  }

  // 5. Handle existing document based on action
  let previousVersionId: string | null = null
  let newVersionNumber = 1

  if ((action === 'new_version' || action === 'replace') && doc_key) {
    const { data: existing } = await admin
      .from('documents')
      .select('id, version_number')
      .eq('workspace_id', workspace_id)
      .eq('doc_key', doc_key)
      .eq('is_current', true)
      .maybeSingle()

    if (existing) {
      previousVersionId = existing.id
      newVersionNumber = (existing.version_number ?? 0) + 1

      const updatePayload: { is_current: boolean; doc_status?: string } = {
        is_current: false,
      }
      if (action === 'replace') {
        updatePayload.doc_status = 'archived'
      }

      await admin
        .from('documents')
        .update(updatePayload)
        .eq('id', existing.id)
    }
  } else if (action === 'new' && doc_key) {
    // Check if there's already an existing doc with this key (edge case)
    const { data: existing } = await admin
      .from('documents')
      .select('id, version_number')
      .eq('workspace_id', workspace_id)
      .eq('doc_key', doc_key)
      .eq('is_current', true)
      .maybeSingle()

    if (existing) {
      newVersionNumber = (existing.version_number ?? 0) + 1
      previousVersionId = existing.id
      await admin
        .from('documents')
        .update({ is_current: false })
        .eq('id', existing.id)
    }
  }

  // 6. Insert document
  const { data: inserted, error } = await admin
    .from('documents')
    .insert({
      project_id,
      workspace_id,
      specialty_id,
      specialty_code: specialty_code ?? null,
      name: display_name || file_name,
      file_name,
      display_name: display_name || null,
      storage_key,
      file_url: storage_key,
      file_type,
      file_size,
      version: newVersionNumber,
      version_number: newVersionNumber,
      doc_key: doc_key ?? null,
      doc_type: doc_type ?? null,
      mic_version: 'V0',
      emission_date: emission_date ?? null,
      author: author ?? null,
      is_current: true,
      status: 'draft',
      doc_status: 'active',
      uploaded_by: user.id,
      embedding_status: 'pending',
    })
    .select('id')
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // 7. Link previous version
  if (previousVersionId && inserted?.id) {
    await admin
      .from('documents')
      .update({ superseded_by: inserted.id })
      .eq('id', previousVersionId)
  }

  return NextResponse.json({
    success: true,
    id: inserted?.id,
    versionNumber: newVersionNumber,
    archivedPrevious: !!previousVersionId,
  })
}
