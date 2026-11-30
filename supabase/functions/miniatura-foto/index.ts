// Hace la copia pequena (400 px) de una foto de perfil. Ver lib/miniatura.ts.
//
// La llaman dos disparadores de la base, cuando entra una foto nueva en
// user_photos y cuando cambia users.profile_photo_url (el registro guarda la
// foto ahi sin pasar por user_photos). Asi la copia se hace en el servidor y
// sale tambien para quien todavia tiene una version vieja de la app.
//
// Pide JWT (la llave anonima basta: los disparadores la leen de app_config).
// Lo demas no necesita mas proteccion: solo acepta rutas de profile-photos que
// ya existen, no devuelve datos de nadie, y si la copia ya esta no hace nada.
//
// Cuerpo: { "path": "<uid>/<uid>-123.jpg" } o { "url": "https://.../profile-photos/..." }
// Opcional "forzar": true para rehacer una copia que ya existe.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Image } from "https://deno.land/x/imagescript@1.2.15/mod.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const BUCKET = "profile-photos";
const MARCA = `/storage/v1/object/public/${BUCKET}/`;
const LADO = 400;
const CALIDAD = 78;

// La misma regla de lib/miniatura.ts. Si cambias una, cambia la otra.
function rutaMiniatura(ruta: string): string {
  return ruta.replace(/\.[a-z0-9]+$/i, "") + "_m.jpg";
}

// Orientacion EXIF de un JPEG (1 = derecha). Las fotos que se subieron antes
// de agosto de 2026 salian tal cual de la camara, y muchas vienen "acostadas"
// con una marca EXIF que dice como girarlas. El telefono la respeta al mostrar
// la original; la libreria de imagenes no, asi que sin esto la copia pequena
// saldria de lado.
function orientacionExif(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  let i = 2;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return 1;
    const marca = b[i + 1];
    const largo = (b[i + 2] << 8) | b[i + 3];
    if (marca === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      const t = i + 10; // inicio del encabezado TIFF
      const le = b[t] === 0x49; // "II" = little endian
      const u16 = (o: number) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
      const u32 = (o: number) =>
        le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
           : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
      const ifd = t + u32(t + 4);
      const n = u16(ifd);
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (u16(e) === 0x0112) return u16(e + 8);
      }
      return 1;
    }
    if (marca === 0xda) return 1; // empezo la imagen: ya no hay EXIF
    i += 2 + largo;
  }
  return 1;
}

// EXIF 5 y 7: la foto esta girada Y en espejo (pasa con algunas camaras
// frontales). Son una trasposicion: 5 cambia x por y; 7 hace lo mismo en la
// otra diagonal. imagescript no lo trae, asi que se mueve pixel por pixel;
// se hace despues de achicar, sobre 400 px, para que sea barato. Las formulas
// se verificaron contra Image.Transpose de Pillow, que es la referencia.
function trasponer(img: Image, otraDiagonal: boolean): Image {
  const w = img.width, h = img.height;
  const src = new Uint32Array(img.bitmap.buffer, img.bitmap.byteOffset, w * h);
  const out = new Image(h, w);
  const dst = new Uint32Array(out.bitmap.buffer, out.bitmap.byteOffset, w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = otraDiagonal ? h - 1 - y : y;
      const ny = otraDiagonal ? w - 1 - x : x;
      dst[ny * h + nx] = src[y * w + x];
    }
  }
  return out;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  let ruta = typeof body?.path === "string" ? body.path : "";
  if (!ruta && typeof body?.url === "string" && body.url.includes(MARCA)) {
    ruta = decodeURIComponent(body.url.split(MARCA)[1].split("?")[0]);
  }
  // <uid>/<archivo>.<ext>, y nunca una copia: hacerle copia a la copia no sirve.
  if (!/^[0-9a-f-]{36}\/[^/]+\.(jpe?g|png|webp)$/i.test(ruta) || /_m\.jpg$/i.test(ruta)) {
    return json({ ok: false, error: "ruta invalida" }, 400);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  const destino = rutaMiniatura(ruta);
  const [carpeta, nombreDestino] = [destino.split("/")[0], destino.split("/")[1]];

  if (!body?.forzar) {
    const { data: ya } = await supabase.storage.from(BUCKET).list(carpeta, { search: nombreDestino });
    if ((ya || []).some((o) => o.name === nombreDestino)) return json({ ok: true, ya_existia: true, destino });
  }

  const { data: original, error: errBajar } = await supabase.storage.from(BUCKET).download(ruta);
  if (errBajar || !original) return json({ ok: false, error: "no existe", ruta }, 404);

  try {
    const bytes = new Uint8Array(await original.arrayBuffer());
    const img = await Image.decode(bytes);
    // Image.rotate gira en contra de las manecillas del reloj (lo verifique en
    // el codigo de imagescript 1.2.15). EXIF 6 pide girar 90 a favor: 270 en
    // contra. 5 y 7 van mas abajo (trasponer). 2 y 4 (solo espejo) no
    // aparecieron en ninguna de las 1.384 fotos de noviembre de 2026.
    const orientacion = orientacionExif(bytes);
    if (orientacion === 3) img.rotate(180);
    else if (orientacion === 6) img.rotate(270);
    else if (orientacion === 8) img.rotate(90);
    // El lado CORTO queda en 400: el avatar es un circulo que recorta la foto
    // ("cover"), y lo que lo llena es el lado corto. Si se achicara el largo,
    // una foto vertical quedaria de 300 de ancho y se veria borrosa.
    // Solo se achica: una original menor que 400 se recomprime sin agrandarla.
    if (Math.min(img.width, img.height) > LADO) {
      if (img.width <= img.height) img.resize(LADO, Image.RESIZE_AUTO);
      else img.resize(Image.RESIZE_AUTO, LADO);
    }
    const final = orientacion === 5 ? trasponer(img, false) : orientacion === 7 ? trasponer(img, true) : img;
    const salida = await final.encodeJPEG(CALIDAD);

    const { error: errSubir } = await supabase.storage.from(BUCKET).upload(destino, salida, {
      contentType: "image/jpeg",
      // El nombre nunca cambia de contenido: un ano de cache en el telefono.
      cacheControl: "31536000",
      upsert: true,
    });
    if (errSubir) return json({ ok: false, error: errSubir.message }, 500);

    return json({ ok: true, destino, antes: bytes.length, despues: salida.length, ancho: final.width, alto: final.height, orientacion });
  } catch (e) {
    // Una foto que no se puede decodificar (formato raro) se queda sin copia:
    // la app cae sola a la original.
    return json({ ok: false, error: String(e), ruta }, 422);
  }
});
