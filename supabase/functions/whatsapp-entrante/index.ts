// Funcion "whatsapp-entrante": webhook de Meta para el numero Nospi Avisos
// (+57 312 804 7187). Ese numero es SOLO informativo:
// - Si alguien le escribe, se le responde una vez (maximo cada 12 h por
//   persona) con el enlace al WhatsApp de soporte (301 771 4655).
// - Los estados de entrega (enviado/entregado/leido/fallido) se guardan en wa_log.
//
// Seguridad: la verificacion del webhook usa el secreto NOSPI_WA_VERIFY_TOKEN y
// cada aviso de Meta se valida con la firma X-Hub-Signature-256 y el secreto
// de la app NOSPI_WA_APP_SECRET (los pega Johnatan en Supabase). Sin el secreto
// de la app no se responde nada.
import { createClient } from 'npm:@supabase/supabase-js@2';

const GRAPH = 'https://graph.facebook.com/v23.0';
const SOPORTE = 'https://wa.me/573017714655';
const RESPUESTA = [
  '¡Hola! 👋 Este número de Nospi es solo para avisos automáticos de tus eventos y no recibe mensajes.',
  '',
  `Para dudas o soporte escríbenos aquí 👉 ${SOPORTE}`,
  '',
  '¡Con gusto te ayudamos! 😊',
].join('\n');

async function firmaValida(cuerpo: string, firma: string | null, secreto: string): Promise<boolean> {
  if (!firma || !firma.startsWith('sha256=')) return false;
  const llave = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', llave, new TextEncoder().encode(cuerpo));
  const hex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const esperado = firma.slice(7);
  if (hex.length !== esperado.length) return false;
  let dif = 0;
  for (let i = 0; i < hex.length; i++) dif |= hex.charCodeAt(i) ^ esperado.charCodeAt(i);
  return dif === 0;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  // Verificacion inicial del webhook (Meta manda un GET con un desafio).
  if (req.method === 'GET') {
    const token = Deno.env.get('NOSPI_WA_VERIFY_TOKEN');
    if (token && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === token) {
      return new Response(url.searchParams.get('hub.challenge') || '', { status: 200 });
    }
    return new Response('forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('ok', { status: 200 });

  const cuerpo = await req.text();
  const secreto = Deno.env.get('NOSPI_WA_APP_SECRET');
  if (!secreto || !(await firmaValida(cuerpo, req.headers.get('x-hub-signature-256'), secreto))) {
    return new Response('firma invalida', { status: 401 });
  }

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const tokenWa = Deno.env.get('NOSPI_WA_TOKEN');
  const { data: filas } = await sb.from('app_config').select('key, value').like('key', 'wa_%');
  const cfg: Record<string, string> = Object.fromEntries((filas || []).map((f: any) => [f.key, String(f.value ?? '')]));
  const telId = cfg.wa_phone_number_id;

  let datos: any = {};
  try { datos = JSON.parse(cuerpo); } catch { return new Response('ok', { status: 200 }); }

  for (const entrada of datos.entry || []) {
    for (const cambio of entrada.changes || []) {
      const v = cambio.value || {};
      if (v.metadata?.phone_number_id && v.metadata.phone_number_id !== telId) continue;

      // Estados de los mensajes que enviamos.
      for (const st of v.statuses || []) {
        await sb.from('wa_log')
          .update({ estado_entrega: st.status, ...(st.status === 'failed' ? { ok: false } : {}) })
          .eq('wa_message_id', st.id);
        if (st.status === 'failed') {
          await sb.from('wa_log').insert({ accion: 'fallo_entrega', destino: st.recipient_id, wa_message_id: st.id, ok: false, detalle: st });
        }
      }

      // Mensajes que nos escriben: respuesta automatica con el enlace de soporte.
      for (const m of v.messages || []) {
        const de = String(m.from || '');
        await sb.from('wa_log').insert({ accion: 'entrante', destino: de, wa_message_id: m.id, ok: true, texto: m.text?.body || m.button?.text || m.interactive?.button_reply?.title || null, detalle: { tipo: m.type, texto: m.text?.body || null } });
        if (!tokenWa || !de) continue;

        const hace12h = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
        const { count } = await sb.from('wa_log').select('id', { count: 'exact', head: true })
          .eq('accion', 'respuesta_soporte').eq('destino', de).gte('created_at', hace12h);
        if ((count || 0) > 0) continue;

        const r = await fetch(`${GRAPH}/${telId}/messages`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenWa}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp', to: de, type: 'text',
            context: { message_id: m.id },
            text: { body: RESPUESTA, preview_url: true },
          }),
        });
        const res = await r.json().catch(() => ({}));
        await sb.from('wa_log').insert({
          accion: 'respuesta_soporte', destino: de, ok: r.ok, texto: RESPUESTA,
          wa_message_id: res?.messages?.[0]?.id || null, detalle: res,
        });
      }
    }
  }
  return new Response('ok', { status: 200 });
});
