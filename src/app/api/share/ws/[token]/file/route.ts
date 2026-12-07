import { NextRequest, NextResponse } from 'next/server'
import { createClient as createAdmin } from '@supabase/supabase-js'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { getR2Client, R2_BUCKET, r2IsConfigured } from '@/lib/r2/client'

const TYPE_TO_MIME: Record<string, string> = {
  pdf:  'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  dwg:  'application/dwg',
  dxf:  'application/dxf',
  img:  'image/jpeg',
  png:  'image/png',
  jpg:  'image/jpeg',
  other:'application/octet-stream',
}

/**
 * GET /api/share/ws/[token]/file?id=xxx&dl=1
 * Público — sirve archivos validando el token de workspace compartido.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params
  const id        = req.nextUrl.searchParams.get('id')
  const download  = req.nextUrl.searchParams.get('dl') === '1'

  if (!id) {
    return NextResponse.json({ error: 'Parámetros inválidos' }, { status: 400 })
  }

  if (!r2IsConfigured()) {
    return NextResponse.json({ error: 'Servicio no disponible' }, { status: 503 })
  }

  const admin = createAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  // Validar token
  const { data: share } = await admin
    .from('workspace_shares')
    .select('workspace_id, expires_at')
    .eq('token', token)
    .single()

  if (!share || new Date(share.expires_at) < new Date()) {
    return NextResponse.json({ error: 'Link inválido o expirado' }, { status: 410 })
  }

  // Obtener documento y verificar que pertenece al workspace
  const { data: doc } = await admin
    .from('documents')
    .select('storage_key, file_name, doc_key, file_type, project_id')
    .eq('id', id)
    .single()

  if (!doc?.storage_key) {
    return NextResponse.json({ error: 'Archivo no encontrado' }, { status: 404 })
  }

  // Verificar que el proyecto del doc pertenece al workspace
  const { data: project } = await admin
    .from('projects')
    .select('workspace_id')
    .eq('id', doc.project_id)
    .single()

  if (!project || project.workspace_id !== share.workspace_id) {
    return NextResponse.json({ error: 'Sin acceso' }, { status: 403 })
  }

  const fileType     = doc.file_type || 'other'
  const mimeType     = TYPE_TO_MIME[fileType] ?? 'application/octet-stream'
  const fileName     = doc.file_name || doc.doc_key || 'documento'
  const safeFileName = encodeURIComponent(fileName)
  const disposition  = download
    ? `attachment; filename="${safeFileName}"`
    : `inline; filename="${safeFileName}"`

  const command = new GetObjectCommand({
    Bucket: R2_BUCKET(),
    Key:    doc.storage_key,
    ResponseContentDisposition: disposition,
    ResponseContentType:        mimeType,
  })

  const url = await getSignedUrl(getR2Client(), command, { expiresIn: 3600 })
  return NextResponse.redirect(url, 302)
}
