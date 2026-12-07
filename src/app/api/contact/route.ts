import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'

export async function POST(req: NextRequest) {
  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    const { name, email, whatsapp, company, message } = await req.json()

    if (!name || !email || !message) {
      return NextResponse.json({ error: 'Nombre, correo y mensaje son requeridos.' }, { status: 400 })
    }

    const { error } = await resend.emails.send({
      from: 'Builtek <hola@menvio.app>',
      to: ['celestinlacp@gmail.com', 'hola@menvio.app', 'luribe@ingeniumanalytics.mx'],
      replyTo: email,
      subject: `[Builtek] Mensaje de ${name}${company ? ` — ${company}` : ''}`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f8f9fa;border-radius:12px;">
          <div style="background:#1A2744;color:white;padding:20px 24px;border-radius:8px;margin-bottom:20px;">
            <h2 style="margin:0;font-size:18px;">Nuevo mensaje — Builtek</h2>
          </div>
          <table style="width:100%;border-collapse:collapse;">
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:13px;width:120px;">Nombre</td>
              <td style="padding:10px 0;border-bottom:1px solid #e9ecef;font-size:13px;font-weight:600;color:#1A2744;">${name}</td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:13px;">Correo</td>
              <td style="padding:10px 0;border-bottom:1px solid #e9ecef;font-size:13px;"><a href="mailto:${email}" style="color:#00C2FF;">${email}</a></td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:13px;">WhatsApp</td>
              <td style="padding:10px 0;border-bottom:1px solid #e9ecef;font-size:13px;color:#1A2744;">${whatsapp ? `<a href="https://wa.me/${whatsapp.replace(/\D/g, '')}" style="color:#25D366;">${whatsapp}</a>` : '—'}</td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:13px;">Empresa</td>
              <td style="padding:10px 0;border-bottom:1px solid #e9ecef;font-size:13px;color:#1A2744;">${company || '—'}</td>
            </tr>
          </table>
          <div style="margin-top:20px;padding:16px;background:#ffffff;border-radius:8px;border:1px solid #e9ecef;">
            <p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#6c757d;text-transform:uppercase;letter-spacing:1px;">Mensaje</p>
            <p style="margin:0;font-size:14px;color:#1A2744;line-height:1.6;">${message.replace(/\n/g, '<br>')}</p>
          </div>
          <div style="margin-top:16px;padding:14px;background:#00C2FF15;border-radius:8px;border-left:3px solid #00C2FF;">
            <p style="margin:0;font-size:12px;color:#1A2744;">Responder directamente a este correo para contactar a ${name}.</p>
          </div>
          <p style="margin-top:16px;font-size:11px;color:#adb5bd;">builtek.app · ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}</p>
        </div>
      `,
    })

    if (error) {
      console.error('Resend error:', error)
      return NextResponse.json({ error: 'Error al enviar el mensaje.' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('Contact route error:', err)
    return NextResponse.json({ error: 'Error interno.' }, { status: 500 })
  }
}
