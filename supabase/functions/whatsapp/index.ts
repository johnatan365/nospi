// Funcion "whatsapp": unica puerta de salida de los mensajes automaticos de
// Nospi por la API oficial de WhatsApp (numero Nospi Avisos, +57 312 804 7187).
//
// - Solo se puede llamar con la cabecera x-nospi-clave (vault
//   'nospi_wa_clave_interna'); desde la base se usa public.wa_llamar(accion, datos).
// - El token de Meta vive SOLO en el secreto NOSPI_WA_TOKEN (lo pego Johnatan).
//   Las funciones viejas (send-whatsapp-reminders, etc.) leen otro nombre y
//   siguen apagadas.
// - Los envios reales a participantes solo salen si app_config.wa_envios_activos
//   = 'true'. Las pruebas solo van a los numeros de app_config.wa_numeros_prueba.
// - Todo queda en public.wa_log. Nunca se devuelve ni se guarda el token ni el PIN.
import { createClient } from 'npm:@supabase/supabase-js@2';

const GRAPH = 'https://graph.facebook.com/v23.0';
const LINK_APP = 'nospi.co/app';
const MAPS = 'https://www.google.com/maps/search/?api=1&query=';

// Plantillas (categoria utilidad, idioma "es"). Textos aprobados por Johnatan,
// iguales a los del admin. {{n}} = variables en orden.
const PLANTILLAS: Record<string, { cuerpo: string; ejemplo: string[]; boton?: boolean; respuestas?: string[] }> = {
  nospi_quedaste_dentro: {
    cuerpo: [
      '¡Hola {{1}}! 👋',
      '',
      'Quedaste dentro de *{{2}}*.',
      '📅 {{3}}',
      '📍 El lugar te lo mandamos un día antes.',
      '',
      '📲 *Para vivir la dinámica completa, instala Nospi:*',
      `👉 ${LINK_APP}`,
      'Ahí te avisamos cuando revelamos el lugar, cuando arranca la dinámica y cuando alguien con quien hiciste clic te escribe 💬',
      '',
      'Cancelas desde la app hasta 24 h antes y conservas tu saldo. Con menos de 24 h o si no llegas, pierdes el saldo y te queda una falta, y con faltas se suspende la cuenta para reservar.',
      '📋 https://app.nospi.co/politica-asistencia',
      '',
      '¡Nos pillamos! 😎',
      '_Equipo Nospi_',
    ].join('\n'),
    ejemplo: ['Laura', 'Cena (8 de enero)', 'jueves, 8 de enero a las 7:00 p. m.'],
  },
  nospi_lugar_revelado: {
    cuerpo: [
      '¡Hola {{1}}! 👋',
      '',
      'Ya tenemos el lugar de *{{2}}* 📍',
      '📅 {{3}}',
      '📍 {{4}}',
      '',
      `📲 *La dinámica se juega desde el celular.* Instala Nospi hoy para que te avise cuando arranca y no te pierdas ningún match 👉 ${LINK_APP}`,
      '',
      '¿No puedes ir? Cancela en la app {{5}} y conservas tu saldo. Después ya no alcanzamos a devolverlo y te queda una falta.',
      '',
      '¡Nos pillamos! 😄',
      '_Equipo Nospi_',
    ].join('\n'),
    ejemplo: ['Laura', 'Cena (8 de enero)', 'jueves, 8 de enero a las 7:00 p. m.', 'Casa Peppe — Cra. 35 #8A-3, El Poblado', 'antes de hoy a las 7:00 p. m.'],
    boton: true,
  },
  nospi_hoy_es: {
    cuerpo: [
      '¡Hola {{1}}! 👋',
      '',
      '*Hoy es {{2}}*, a las {{3}}.',
      '📍 {{4}}',
      '',
      'Al llegar di que vienes de *{{5}}* y te indican tu mesa. Llega puntual: arrancamos con la dinámica para romper el hielo.',
      '',
      'Ya en la mesa abres la Dinámica y confirmas tu llegada: si no confirmas cuenta como falta, y con faltas se suspende la cuenta para reservar. Al final eliges con quién hiciste clic: nadie se entera, y si es mutuo se abre un *chat privado* 🔒',
      '',
      `📲 ¿Aún sin la app? Instálala antes de salir: sin ella te pierdes los avisos de la dinámica y de tus matches 👉 ${LINK_APP}`,
      '',
      '¡Hoy Nospi! 🎉',
    ].join('\n'),
    ejemplo: ['Laura', 'Cena (8 de enero)', '7:00 p. m.', 'Casa Peppe — Cra. 35 #8A-3, El Poblado', 'Nospi Mesa 10'],
    boton: true,
  },
  // "Ya tenemos el lugar" con botones para confirmar o cancelar desde WhatsApp.
  // Las respuestas las maneja whatsapp-entrante (confirmar -> boton Como llegar;
  // no puedo ir -> pregunta si esta seguro -> cancela la cita).
  nospi_lugar_confirmar: {
    cuerpo: [
      '¡Hola {{1}}! 👋',
      '',
      'Ya tenemos el lugar de *{{2}}* 📍',
      '📅 {{3}}',
      '📍 {{4}}',
      '',
      `📲 *La dinámica se juega desde el celular.* Instala Nospi hoy para que te avise cuando arranca y no te pierdas ningún match 👉 ${LINK_APP}`,
      '',
      '¿Confirmas tu asistencia? Si no puedes ir, avísanos {{5}} y cancelas sin penalidad.',
      '',
      '_Equipo Nospi_',
    ].join('\n'),
    ejemplo: ['Laura', 'Cena (8 de enero)', 'viernes, 8 de enero a las 7:00 p. m.', 'Casa Peppe — Cra. 43B #12-39, El Poblado', 'hoy antes de las 7:00 p. m.'],
    respuestas: ['Sí, confirmo', 'No puedo ir'],
  },
  // Version solo informativa de "Quedaste dentro" (Meta paso la original a
  // marketing por la linea de instalar la app). Esta es la que se usa.
  nospi_inscripcion_confirmada: {
    cuerpo: [
      '¡Hola {{1}}! 👋',
      '',
      'Tu inscripción a *{{2}}* quedó confirmada.',
      '📅 {{3}}',
      '📍 El lugar te lo enviamos un día antes del evento.',
      '',
      'Puedes cancelar desde la app hasta 24 h antes y conservas tu saldo. Con menos de 24 h o si no llegas, pierdes el saldo y te queda una falta, y con faltas se suspende la cuenta para reservar.',
      '📋 https://app.nospi.co/politica-asistencia',
      '',
      '_Equipo Nospi_',
    ].join('\n'),
    ejemplo: ['Laura', 'Cena (8 de enero)', 'jueves, 8 de enero a las 7:00 p. m.'],
  },
  // La misma confirmacion para quien no tiene saldo que conservar: suscripcion,
  // cortesia o codigo al 100%. A ellos solo les aplica la falta.
  nospi_inscripcion_sin_saldo: {
    cuerpo: [
      '¡Hola {{1}}! 👋',
      '',
      'Tu inscripción a *{{2}}* quedó confirmada.',
      '📅 {{3}}',
      '📍 El lugar te lo enviamos un día antes del evento.',
      '',
      'Puedes cancelar desde la app hasta 24 h antes, sin ningún problema. Con menos de 24 h o si no llegas, te queda una falta, y con faltas se suspende la cuenta para reservar.',
      '📋 https://app.nospi.co/politica-asistencia',
      '',
      '_Equipo Nospi_',
    ].join('\n'),
    ejemplo: ['Laura', 'Cena (8 de enero)', 'jueves, 8 de enero a las 7:00 p. m.'],
  },
  // Version solo informativa de la alerta de division para Johnatan.
  nospi_aviso_inscritos: {
    cuerpo: [
      'Hola {{1}}, el evento *{{2}}* tiene {{3}} inscritos confirmados.',
      '',
      'Sugerencia de mesas: {{4}}.',
      '',
      'Confirma la división en el panel de administración antes del recordatorio del día del evento.',
    ].join('\n'),
    ejemplo: ['Johnatan', 'Cena (8 de enero)', '14', 'Mesa 10 con 7 personas y Mesa 20 con 7 personas'],
  },
  nospi_alerta_division: {
    cuerpo: [
      'Hola {{1}}, *{{2}}* tiene {{3}} inscritos confirmados.',
      '',
      'Propuesta: {{4}}.',
      '',
      'Revisa y decide en el admin de Nospi antes de que se envíe el recordatorio de mañana.',
    ].join('\n'),
    ejemplo: ['Johnatan', 'Cena (8 de enero)', '14', 'Mesa 10 con 7 personas y Mesa 20 con 7 personas'],
  },
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

const soloDigitos = (t: string) => (t || '').replace(/\D/g, '');

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: clave } = await sb.rpc('wa_clave_interna');
  if (!clave || req.headers.get('x-nospi-clave') !== clave) return json({ error: 'no_autorizado' }, 401);

  const token = Deno.env.get('NOSPI_WA_TOKEN');
  if (!token) return json({ error: 'sin_token' }, 500);

  const { data: filas } = await sb.from('app_config').select('key, value').like('key', 'wa_%');
  const cfg: Record<string, string> = Object.fromEntries((filas || []).map((f: any) => [f.key, String(f.value ?? '')]));
  const telId = cfg.wa_phone_number_id;
  const waba = cfg.wa_business_account_id;

  const graph = async (ruta: string, metodo = 'GET', cuerpo?: unknown) => {
    const r = await fetch(`${GRAPH}/${ruta}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    const datos = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, datos };
  };
  const log = (fila: Record<string, unknown>) => sb.from('wa_log').insert(fila);

  const body = await req.json().catch(() => ({} as any));
  const accion = String(body.accion || '');

  try {
    if (accion === 'estado') {
      const tel = await graph(`${telId}?fields=display_phone_number,verified_name,name_status,status,quality_rating,code_verification_status,platform_type,messaging_limit_tier`);
      const apps = await graph(`${waba}/subscribed_apps`);
      const plantillas = await graph(`${waba}/message_templates?fields=name,status,category,language,rejected_reason&limit=50`);
      return json({ telefono: tel.datos, apps: apps.datos, plantillas: plantillas.datos });
    }

    if (accion === 'registrar') {
      const { data: pin } = await sb.rpc('wa_pin');
      const r = await graph(`${telId}/register`, 'POST', { messaging_product: 'whatsapp', pin });
      await log({ accion, ok: r.ok, detalle: r.datos });
      return json({ ok: r.ok, respuesta: r.datos });
    }

    if (accion === 'suscribir') {
      const r = await graph(`${waba}/subscribed_apps`, 'POST');
      await log({ accion, ok: r.ok, detalle: r.datos });
      return json({ ok: r.ok, respuesta: r.datos });
    }

    if (accion === 'perfil') {
      const r = await graph(`${telId}/whatsapp_business_profile`, 'POST', {
        messaging_product: 'whatsapp',
        about: 'Avisos de tus eventos Nospi',
        description: 'Aquí te llegan los avisos de tus eventos Nospi. Para dudas escríbenos al 301 771 4655.',
        email: 'nospisocial@gmail.com',
        websites: ['https://nospi.co/'],
        vertical: 'ENTERTAIN',
      });
      await log({ accion, ok: r.ok, detalle: r.datos });
      return json({ ok: r.ok, respuesta: r.datos });
    }

    if (accion === 'crear_plantillas') {
      const resultados: Record<string, unknown> = {};
      // body.solo = ['nombre', ...] para crear solo esas (las demas ya existen).
      const solo: string[] | null = Array.isArray(body.solo) ? body.solo.map(String) : null;
      for (const [nombre, p] of Object.entries(PLANTILLAS)) {
        if (solo && !solo.includes(nombre)) continue;
        const componentes: any[] = [{ type: 'BODY', text: p.cuerpo, example: { body_text: [p.ejemplo] } }];
        if (p.boton) {
          componentes.push({ type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Cómo llegar', url: `${MAPS}{{1}}`, example: [`${MAPS}6.2088,-75.5673`] }] });
        } else if (p.respuestas) {
          componentes.push({ type: 'BUTTONS', buttons: p.respuestas.map((t) => ({ type: 'QUICK_REPLY', text: t })) });
        }
        const r = await graph(`${waba}/message_templates`, 'POST', { name: nombre, language: 'es', category: 'UTILITY', components: componentes });
        resultados[nombre] = r.datos;
        await log({ accion, plantilla: nombre, ok: r.ok, detalle: r.datos });
      }
      return json(resultados);
    }

    // Envio de una plantilla. Prueba: solo a numeros de wa_numeros_prueba.
    // Real: exige wa_envios_activos = 'true'.
    if (accion === 'enviar_prueba' || accion === 'enviar') {
      const destino = soloDigitos(body.destino);
      const plantilla = String(body.plantilla || '');
      const variables: string[] = Array.isArray(body.variables) ? body.variables.map((v: unknown) => String(v ?? '').replace(/\s*\n\s*/g, ' ').trim() || '-') : [];
      if (!destino || !PLANTILLAS[plantilla]) return json({ error: 'datos_invalidos' }, 400);
      if (accion === 'enviar_prueba') {
        const permitidos = (cfg.wa_numeros_prueba || '').split(',').map(soloDigitos).filter(Boolean);
        if (!permitidos.includes(destino)) return json({ error: 'numero_no_es_de_prueba' }, 403);
      } else if (cfg.wa_envios_activos !== 'true') {
        return json({ error: 'envios_apagados' }, 409);
      }
      const componentes: any[] = [{ type: 'body', parameters: variables.map((t) => ({ type: 'text', text: t })) }];
      if (PLANTILLAS[plantilla].boton) {
        componentes.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(body.coordenadas || '6.2088,-75.5673') }] });
      }
      const r = await graph(`${telId}/messages`, 'POST', {
        messaging_product: 'whatsapp', to: destino, type: 'template',
        template: { name: plantilla, language: { code: 'es' }, components: componentes },
      });
      // Texto tal como le llega a la persona (para verlo en el admin).
      const texto = PLANTILLAS[plantilla].cuerpo.replace(/\{\{(\d+)\}\}/g, (_m: string, n: string) => variables[Number(n) - 1] ?? '');
      await log({
        accion, destino, plantilla, ok: r.ok, texto,
        event_id: body.event_id || null, user_id: body.user_id || null,
        wa_message_id: r.datos?.messages?.[0]?.id || null, detalle: r.datos,
      });
      return json({ ok: r.ok, respuesta: r.datos });
    }

    return json({ error: 'accion_desconocida' }, 400);
  } catch (e) {
    await log({ accion, ok: false, detalle: { error: String(e) } });
    return json({ error: String(e) }, 500);
  }
});
