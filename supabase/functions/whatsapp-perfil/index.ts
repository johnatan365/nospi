// Funcion "whatsapp-perfil": deja completo el perfil de empresa del numero
// Nospi Avisos (+57 312 804 7187): foto (el icono de Nospi recortado en
// circulo), descripcion, info, direccion, correo, sitios web y categoria.
// Solo con la cabecera x-nospi-clave (vault 'nospi_wa_clave_interna').
import { createClient } from 'npm:@supabase/supabase-js@2';
import { Image } from 'https://deno.land/x/imagescript@1.3.0/mod.ts';

const GRAPH = 'https://graph.facebook.com/v23.0';
const ICONO = 'https://wjdiraurfbawotlcndmk.supabase.co/storage/v1/object/public/branding/icon.png';

const PERFIL = {
  messaging_product: 'whatsapp',
  // "Info" (max 139)
  about: 'Avisos oficiales de tus eventos Nospi. Soporte: wa.me/573017714655',
  // Descripcion (max 512)
  description:
    'Nospi organiza encuentros en grupo para conocer gente nueva en Medellín: cenas, cafés, bolos, karaoke, baile, escape room y planes especiales en El Poblado y Laureles. ' +
    'Por este número te llegan los avisos de tus eventos: confirmación, lugar y recordatorios. ' +
    'Para dudas o soporte escríbenos al 301 771 4655 (wa.me/573017714655). ' +
    'Instagram: @nospi.social · Facebook: facebook.com/profile.php?id=61578524766593 · App: nospi.co/app',
  address: 'Medellín, Antioquia, Colombia',
  email: 'nospisocial@gmail.com',
  websites: ['https://nospi.co/', 'https://www.instagram.com/nospi.social'],
  vertical: 'ENTERTAIN',
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: clave } = await sb.rpc('wa_clave_interna');
  if (!clave || req.headers.get('x-nospi-clave') !== clave) return json({ error: 'no_autorizado' }, 401);
  const token = Deno.env.get('NOSPI_WA_TOKEN');
  if (!token) return json({ error: 'sin_token' }, 500);

  const { data: filas } = await sb.from('app_config').select('key, value').like('key', 'wa_%');
  const cfg: Record<string, string> = Object.fromEntries((filas || []).map((f: any) => [f.key, String(f.value ?? '')]));
  const telId = cfg.wa_phone_number_id;
  const appId = cfg.wa_app_id;
  const resultado: Record<string, unknown> = {};

  try {
    // 1) Foto: icono de Nospi, recortado y con las esquinas en el magenta de
    // la marca (WhatsApp la muestra en circulo).
    const orig = await Image.decode(new Uint8Array(await (await fetch(ICONO)).arrayBuffer()));
    const lado = Math.round(orig.width * 0.906);
    const off = Math.round((orig.width - lado) / 2);
    const img = orig.crop(off, off, lado, lado).resize(640, 640);
    const magenta = Image.rgbaToColor(158, 16, 82, 255);
    const c = 320, r = 314;
    for (let y = 1; y <= 640; y++) {
      for (let x = 1; x <= 640; x++) {
        const dx = x - c, dy = y - c;
        if (dx * dx + dy * dy > r * r) img.setPixelAt(x, y, magenta);
      }
    }
    const png = await img.encode();

    const ses = await fetch(`${GRAPH}/${appId}/uploads?file_name=nospi.png&file_length=${png.length}&file_type=image/png`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}` },
    }).then((x) => x.json());
    resultado.sesion = ses?.id ? 'ok' : ses;
    if (ses?.id) {
      const sub = await fetch(`${GRAPH}/${ses.id}`, {
        method: 'POST', headers: { Authorization: `OAuth ${token}`, file_offset: '0' }, body: png,
      }).then((x) => x.json());
      resultado.subida = sub?.h ? 'ok' : sub;
      if (sub?.h) {
        const foto = await fetch(`${GRAPH}/${telId}/whatsapp_business_profile`, {
          method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ messaging_product: 'whatsapp', profile_picture_handle: sub.h }),
        }).then((x) => x.json());
        resultado.foto = foto;
      }
    }

    // 2) Textos del perfil.
    const perfil = await fetch(`${GRAPH}/${telId}/whatsapp_business_profile`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(PERFIL),
    }).then((x) => x.json());
    resultado.perfil = perfil;

    // 3) Como quedo.
    resultado.actual = await fetch(`${GRAPH}/${telId}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((x) => x.json());

    await sb.from('wa_log').insert({ accion: 'perfil_completo', ok: true, detalle: resultado });
    return json(resultado);
  } catch (e) {
    await sb.from('wa_log').insert({ accion: 'perfil_completo', ok: false, detalle: { error: String(e), resultado } });
    return json({ error: String(e), resultado }, 500);
  }
});
