import { NextRequest, NextResponse } from 'next/server'
import { createClient as createAdmin } from '@supabase/supabase-js'
import { getPresignedUploadUrl } from '@/lib/r2/upload'
import { r2IsConfigured } from '@/lib/r2/client'
import { randomUUID } from 'crypto'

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
  if (!r2IsConfigured()) {
    return NextResponse.json({ error: 'R2 no configurado en el servidor' }, { status: 503 })
  }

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

  const { fileName, contentType, fileSize } = await req.json()

  if (!fileName || !contentType || !fileSize) {
    return NextResponse.json({ error: 'Faltan parámetros: fileName, contentType, fileSize' }, { status: 400 })
  }

  const fileId    = randomUUID()
  const ext       = fileName.split('.').pop()?.toLowerCase() ?? 'bin'
  const folderId  = share.folder_id
  const storageKey = `drive/${share.workspace_id}/${folderId}/${fileId}.${ext}`

  const uploadUrl = await getPresignedUploadUrl({ storageKey, contentType, fileSizeBytes: fileSize })

  return NextResponse.json({ uploadUrl, storageKey, fileType: ext, fileId })
}
