// La copia pequena de cada foto de perfil.
//
// POR QUE EXISTE
// El 29 de noviembre de 2026 Supabase bloqueo Nospi entero (login, eventos,
// chat: todo respondia 402) porque se gastaron los 5 GB al mes de trafico de
// imagenes del plan gratis. Casi todo ese trafico eran fotos de perfil: cada
// una pesa ~250 KB (1080 px) y la app la descargaba completa para pintar un
// circulito de 34 a 120 puntos en el chat, las mesas y los participantes.
//
// Ahora cada foto tiene al lado una copia de 400 px (~30 KB), hecha en el
// servidor por la funcion `miniatura-foto` apenas se sube la original. Las
// pantallas que muestran la foto chiquita piden la copia; las que la muestran
// grande (la ficha de la persona, la foto ampliada) siguen pidiendo la
// original, asi que ahi no se pierde nada de calidad.
//
// 400 px y no menos: el avatar mas grande es el del perfil, 120 puntos, que en
// un telefono de pantalla 3x son 360 pixeles. Con menos se veria borroso.
//
// La copia vive junto a la original con el mismo nombre terminado en `_m.jpg`:
//   <uid>/<uid>-1794325279857.jpg  ->  <uid>/<uid>-1794325279857_m.jpg
// Asi no hace falta guardarla en ninguna tabla: la URL se deduce sola. Si la
// copia todavia no existe (se acaba de subir, o es de una foto que el servidor
// no alcanzo a procesar), quien la pinta cae a la original. Ver
// `useFotoLiviana` en components/AvatarNospi.tsx.
//
// La misma regla esta copiada en supabase/functions/miniatura-foto/index.ts.
// Si cambias una, cambia la otra.

const MARCA = '/storage/v1/object/public/profile-photos/';

/** Ruta en storage de la copia pequena de una foto. */
export function rutaMiniatura(ruta: string): string {
  return ruta.replace(/\.[a-z0-9]+$/i, '') + '_m.jpg';
}

/**
 * URL de la copia pequena de una foto de perfil. Para cualquier otra URL (la
 * foto de Google de quien entro con Google, un archivo local recien escogido)
 * devuelve la misma URL: no hay copia que pedir.
 */
export function miniaturaFoto(url?: string | null): string | null {
  if (!url) return null;
  if (!url.includes(MARCA)) return url;
  const [sinQuery] = url.split('?');
  if (/_m\.jpg$/i.test(sinQuery)) return sinQuery;
  return rutaMiniatura(sinQuery);
}
