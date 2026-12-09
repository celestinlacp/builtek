import { NextRequest, NextResponse } from 'next/server'
import { createClient as createAdmin } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

function getAdminClient() {
  return createAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params
  const admin = getAdminClient()

  const { data: share } = await admin
    .from('drive_shares')
    .select('id, is_active, expires_at, allow_upload, folder_id, workspace_id')
    .eq('token', token)
    .single()

  if (!share || !share.is_active) {
    return NextResponse.json({ error: 'Link no encontrado o inactivo' }, { status: 404 })
  }

  if (share.expires_at && new Date(share.expires_at) < new Date()) {
    return NextResponse.json({ error: 'El link ha expirado' }, { status: 410 })
  }

  if (!share.allow_upload) {
    return NextResponse.json({ error: 'Este link no permite subidas' }, { status: 403 })
  }

  const { storageKey, fileName, fileType, fileSize, fileId } = await req.json()

  if (!storageKey || !fileName || !fileType || !fileSize || !fileId) {
    return NextResponse.json({ error: 'Faltan parámetros' }, { status: 400 })
  }

  const now = new Date().toISOString()

  const { data: file, error } = await admin
    .from('drive_files')
    .insert({
      id:           fileId,
      name:         fileName.replace(/\.[^/.]+$/, ''),
      file_name:    fileName,
      file_type:    fileType,
      file_size:    fileSize,
      storage_key:  storageKey,
      folder_id:    share.folder_id,
      workspace_id: share.workspace_id,
      uploaded_by:  null,
      created_at:   now,
    })
    .select('id, name, file_type, file_size, created_at, folder_id')
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json(file)
}
