// Funcion "whatsapp-entrante": webhook de Meta para el numero Nospi Avisos
// (+57 312 804 7187). Ese numero es SOLO informativo:
// - Botones del aviso "Ya tenemos el lugar" (plantilla nospi_lugar_confirmar):
//     "Si, confirmo"  -> "Listo, te esperamos" + boton Como llegar.
//     "No puedo ir"   -> pregunta si esta seguro (con advertencia de saldo/falta
//                        si ya paso el limite de 24 h) -> "Si, cancelar" cancela
//                        la cita con las mismas reglas de la app.
// - Texto libre: una respuesta (max. cada 12 h) con el enlace al WhatsApp de soporte.
// - Estados de entrega (enviado/entregado/leido/fallido) en wa_log.
//
// Seguridad: verificacion del webhook con NOSPI_WA_VERIFY_TOKEN y firma
// X-Hub-Signature-256 con NOSPI_WA_APP_SECRET (los pega Johnatan en Supabase).
// Solo se toca la cita si el telefono que responde es el de la persona.
import { createClient } from 'npm:@supabase/supabase-js@2';

const GRAPH = 'https://graph.facebook.com/v23.0';
// ¿La cita devolvia saldo al cancelar a tiempo? Igual que cancelar_mi_cita.
function sinSaldo(a: any): boolean {
  const pm = String(a?.payment_method || '').toLowerCase();
  if (pm === 'subscription' || pm === 'free') return true;
  return a?.amount_paid_cop !== null && a?.amount_paid_cop !== undefined && Number(a.amount_paid_cop) <= 0;
}

const SOPORTE = 'https://wa.me/573017714655';
const MAPS = 'https://www.google.com/maps/search/?api=1&query=';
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

const soloDigitos = (t: string) => (t || '').replace(/\D/g, '');
function telNormal(t: string | null | undefined): string {
  const d = soloDigitos(t || '');
  if (d.length === 10 && d.startsWith('3')) return '57' + d;
  return d;
}
function fechaTexto(iso: string): string {
  const d = new Date(iso);
  const f = d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' });
  const h = d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });
  return `${f} a las ${h}`;
}
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;

Deno.serve(async (req) => {
  const url = new URL(req.url);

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

  // Envia un mensaje dentro de la conversacion abierta (la persona acaba de
  // escribir o tocar un boton) y lo deja en wa_log para verlo en el admin.
  const enviar = async (para: string, mensaje: Record<string, unknown>, texto: string, extra: Record<string, unknown> = {}) => {
    if (!tokenWa) return;
    const r = await fetch(`${GRAPH}/${telId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenWa}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: para, ...mensaje }),
    });
    const res = await r.json().catch(() => ({}));
    await sb.from('wa_log').insert({
      accion: 'respuesta_boton', destino: para, ok: r.ok, texto,
      wa_message_id: res?.messages?.[0]?.id || null, detalle: res, ...extra,
    });
  };

  // Cita a la que responde la persona: por el mensaje citado (plantilla) o por
  // el id del boton (cancelar:<id> / voy:<id>). Debe ser de ese mismo telefono.
  const citaDe = async (de: string, opts: { citaId?: string; wamid?: string }) => {
    let citaId = opts.citaId;
    if (!citaId && opts.wamid) {
      const { data: l } = await sb.from('wa_log').select('user_id, event_id').eq('wa_message_id', opts.wamid).not('user_id', 'is', null).limit(1).maybeSingle();
      if (l?.user_id && l?.event_id) {
        const { data: a } = await sb.from('appointments').select('id').eq('user_id', l.user_id).eq('event_id', l.event_id).maybeSingle();
        citaId = a?.id;
      }
    }
    if (!citaId) return null;
    const { data: a } = await sb.from('appointments')
      .select('id, user_id, event_id, status, payment_method, payment_status, amount_paid_cop, users(name, phone), events(name, date, start_time, location_name, location_address, latitude, longitude)')
      .eq('id', citaId).maybeSingle();
    if (!a || telNormal((a as any).users?.phone) !== de) return null;
    return a as any;
  };

  const confirmar = async (de: string, a: any) => {
    const e = a.events;
    if (a.status !== 'confirmada') {
      const t = `Tu cupo en *${String(e.name).trim()}* está cancelado. Si quieres ir, revisa en la app si todavía hay cupo.`;
      return enviar(de, { type: 'text', text: { body: t } }, t, { event_id: a.event_id, user_id: a.user_id });
    }
    const inicio = e.start_time || e.date;
    await sb.from('appointments').update({ asistencia_confirmada_at: new Date().toISOString() }).eq('id', a.id);
    const nombre = String(a.users?.name || '').trim().split(' ')[0] || '';
    const lugar = [e.location_name, e.location_address].filter(Boolean).join(' — ');
    const marca = /\bmesa\s*(\d+)\b/i.exec(e.name || '');
    const texto = [
      `¡Listo${nombre ? ', ' + nombre : ''}! Te esperamos en *${String(e.name).trim()}* 🙌`,
      '',
      `📅 ${fechaTexto(inicio)}`,
      lugar ? `📍 ${lugar}` : '',
      '',
      `Al llegar di que vienes de *${marca ? 'Nospi Mesa ' + marca[1] : 'Nospi'}* y te indican tu mesa.`,
    ].filter((x, i, arr) => !(x === '' && arr[i - 1] === '')).join('\n');
    if (e.latitude != null && e.longitude != null) {
      await enviar(de, {
        type: 'interactive',
        interactive: { type: 'cta_url', body: { text: texto }, action: { name: 'cta_url', parameters: { display_text: 'Cómo llegar', url: `${MAPS}${e.latitude},${e.longitude}` } } },
      }, texto, { event_id: a.event_id, user_id: a.user_id });
    } else {
      await enviar(de, { type: 'text', text: { body: texto } }, texto, { event_id: a.event_id, user_id: a.user_id });
    }
  };

  const preguntarCancelar = async (de: string, a: any) => {
    const e = a.events;
    const inicio = new Date(e.start_time || e.date).getTime();
    const evento = String(e.name).trim();
    if (a.status === 'cancelada') {
      const t = `Tu cupo en *${evento}* ya estaba cancelado.`;
      return enviar(de, { type: 'text', text: { body: t } }, t, { event_id: a.event_id, user_id: a.user_id });
    }
    if (inicio <= Date.now()) {
      const t = `El evento *${evento}* ya empezó, ya no se puede cancelar.`;
      return enviar(de, { type: 'text', text: { body: t } }, t, { event_id: a.event_id, user_id: a.user_id });
    }
    // Sin saldo: suscripcion, cortesia o codigo al 100%. cancelar_mi_cita solo
    // devuelve lo pagado, asi que a ellos solo les aplica la falta.
    const suscripcion = sinSaldo(a);
    const tarde = inicio - Date.now() < 24 * 3600 * 1000;
    const texto = tarde
      ? [
          '⚠️ Ya pasó el plazo para cancelar sin penalidad (24 horas antes del evento).',
          '',
          `Si cancelas ahora ${suscripcion ? 'te queda una falta' : 'pierdes el saldo de este evento y te queda una falta'}, y con faltas se suspende la cuenta para reservar.`,
          '',
          `¿Seguro que quieres cancelar tu cupo en *${evento}*?`,
        ].join('\n')
      : [
          `¿Seguro que quieres cancelar tu cupo en *${evento}*?`,
          '',
          suscripcion ? 'Estás a tiempo: no te queda ninguna falta.' : 'Estás a tiempo: conservas tu saldo para otro evento.',
        ].join('\n');
    await enviar(de, {
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: texto },
        action: { buttons: [
          { type: 'reply', reply: { id: `cancelar:${a.id}`, title: 'Sí, cancelar' } },
          { type: 'reply', reply: { id: `voy:${a.id}`, title: 'No, sí voy' } },
        ] },
      },
    }, texto, { event_id: a.event_id, user_id: a.user_id });
  };

  const cancelar = async (de: string, a: any) => {
    const evento = String(a.events?.name || '').trim();
    if (a.status === 'cancelada') {
      const t = `Tu cupo en *${evento}* ya estaba cancelado.`;
      return enviar(de, { type: 'text', text: { body: t } }, t, { event_id: a.event_id, user_id: a.user_id });
    }
    const { data: r, error } = await sb.rpc('cancelar_cita_whatsapp', { p_appointment_id: a.id, p_user_id: a.user_id });
    let t: string;
    if (error || !r?.success) {
      t = `No pudimos cancelar tu cupo desde aquí. Cancélalo en la app o escríbenos a soporte 👉 ${SOPORTE}`;
    } else if (sinSaldo(a)) {
      t = r.tarde
        ? `Listo, tu cupo en *${evento}* quedó cancelado. Como fue con menos de 24 horas, te queda una falta.`
        : a.payment_method === 'subscription'
          ? `Listo, tu cupo en *${evento}* quedó cancelado. Con tu suscripción puedes inscribirte a otro evento cuando quieras 😊`
          : `Listo, tu cupo en *${evento}* quedó cancelado. Puedes inscribirte a otro evento desde la app cuando quieras 😊`;
    } else if (Number(r.reembolso) > 0) {
      t = `Listo, tu cupo en *${evento}* quedó cancelado. Te quedaron ${pesos(Number(r.reembolso))} de saldo en la app para tu próximo evento 😊`;
    } else if (r.tarde) {
      t = `Listo, tu cupo en *${evento}* quedó cancelado. Como fue con menos de 24 horas, no hubo devolución de saldo y te queda una falta.`;
    } else {
      t = `Listo, tu cupo en *${evento}* quedó cancelado. Puedes inscribirte a otro evento desde la app cuando quieras 😊`;
    }
    await enviar(de, { type: 'text', text: { body: t } }, t, { event_id: a.event_id, user_id: a.user_id });
  };

  let datos: any = {};
  try { datos = JSON.parse(cuerpo); } catch { return new Response('ok', { status: 200 }); }

  for (const entrada of datos.entry || []) {
    for (const cambio of entrada.changes || []) {
      const v = cambio.value || {};
      if (v.metadata?.phone_number_id && v.metadata.phone_number_id !== telId) continue;

      for (const st of v.statuses || []) {
        await sb.from('wa_log')
          .update({ estado_entrega: st.status, ...(st.status === 'failed' ? { ok: false } : {}) })
          .eq('wa_message_id', st.id);
        if (st.status === 'failed') {
          await sb.from('wa_log').insert({ accion: 'fallo_entrega', destino: st.recipient_id, wa_message_id: st.id, ok: false, detalle: st });
        }
      }

      for (const m of v.messages || []) {
        const de = String(m.from || '');
        const textoBoton = m.button?.text || m.interactive?.button_reply?.title || null;
        await sb.from('wa_log').insert({
          accion: 'entrante', destino: de, wa_message_id: m.id, ok: true,
          texto: m.text?.body || textoBoton || null, detalle: { tipo: m.type, texto: m.text?.body || null, boton: textoBoton },
        });
        if (!tokenWa || !de) continue;

        try {
          // Botones de la plantilla "Ya tenemos el lugar".
          if (m.type === 'button') {
            const a = await citaDe(de, { wamid: m.context?.id });
            if (a) {
              const t = String(m.button?.text || '').toLowerCase();
              if (t.startsWith('no')) await preguntarCancelar(de, a);
              else await confirmar(de, a);
              continue;
            }
          }
          // Botones de nuestras preguntas (Si, cancelar / No, si voy).
          if (m.type === 'interactive' && m.interactive?.button_reply?.id) {
            const [accion, citaId] = String(m.interactive.button_reply.id).split(':');
            const a = await citaDe(de, { citaId });
            if (a) {
              if (accion === 'cancelar') await cancelar(de, a);
              else await confirmar(de, a);
              continue;
            }
          }
        } catch (e) {
          await sb.from('wa_log').insert({ accion: 'error_boton', destino: de, ok: false, detalle: { error: String(e) } });
          continue;
        }

        // Texto libre: enlace a soporte, maximo una vez cada 12 h por persona.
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
