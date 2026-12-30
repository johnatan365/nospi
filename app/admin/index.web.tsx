import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, TextInput, Modal, Platform, Image, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { nospiColors } from '@/constants/Colors';
import { supabase } from '@/lib/supabase';
import CoronaPremium from '@/components/admin/CoronaPremium';
import WhatsAppAvisos from '@/components/admin/WhatsAppAvisos';
import { FotoLiviana } from '@/components/AvatarNospi';
import { recargarSuscriptoresActivos } from '@/lib/suscriptoresActivos';
import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { ADMIN_NAV_ITEMS } from '@/components/admin/adminNav';
import * as XLSX from 'xlsx';
import { formatTimeAmPm } from '@/utils/formatTime';
import { buscarCiudades, mismaCiudad, textoCiudadesEvento, esNacional, ciudadesDeEvento, ETIQUETA_NACIONAL } from '@/constants/Ciudades';
import { nombreLargoEvento } from '@/utils/nombreEvento';


interface Event {
  id: string;
  name: string;
  // Segundo renglon del nombre, opcional: sirve para decidir a mano donde
  // parte un nombre largo en la tarjeta de la app.
  subtitulo?: string | null;
  // Nombre y descripcion en ingles. Normalmente los llena sola la edge
  // function traducir-contenido; las banderas *_manual marcan los que
  // escribio una persona, que el traductor ya no toca.
  name_en?: string | null;
  description_en?: string | null;
  name_en_manual?: boolean | null;
  description_en_manual?: boolean | null;
  // `city` es la columna vieja (una sola ciudad): se sigue llenando para que
  // las apps ya publicadas en las tiendas no se queden sin nada que mostrar.
  // `cities` es la lista real y `nacional` marca los eventos de todo el pais.
  city: string;
  cities?: string[] | null;
  nacional?: boolean;
  // Esconde la ciudad en la app. Solo cosmetico: no cambia a quien le aparece.
  ocultar_ciudad?: boolean;
  description: string;
  aviso_consumo: string;
  aviso_consumo_en: string;
  type: string;
  date: string;
  time: string;
  location: string;
  location_name: string;
  location_address: string;
  maps_link: string;
  meet_link?: string | null;
  require_gps_verification?: boolean;
  registration_closed_men?: boolean;
  registration_closed_women?: boolean;
  is_location_revealed: boolean;
  address: string | null;
  start_time: string | null;
  max_participants: number;
  current_participants: number;
  status: string;
  event_status: 'draft' | 'published' | 'closed';
  is_full: boolean;
  price: number | null;
  // Division en mesas. `dividido_at` marca al original ya archivado y
  // `dividido_de` marca a cada grupo que salio de el. Con cualquiera de los dos
  // puesto, el evento ya no se puede volver a dividir.
  dividido_at?: string | null;
  dividido_de?: string | null;
}

// Una sala de Meet guardada. `veces_usada` no es un adorno: una sala muy usada
// es una sala que mucha gente ya se guardo, y con el link viejo se entra a una
// videollamada sin haber pagado. El contador es lo que deja saber cuando rotarla.
interface SalaMeet {
  id?: string;
  url: string;
  etiqueta?: string | null;
  veces_usada?: number;
  ultima_vez?: string | null;
}

// Un sticker del catalogo. `url` es publica y es lo que se guarda en el mensaje
// al mandarlo; `storage_path` sirve para borrar el archivo al quitarlo.
/**
 * Una categoria de Config: el titulo, y dentro los ajustes que le tocan.
 *
 * Config era UNA columna larguisima. En el telefono --que es donde se usa-- las
 * tarjetas se apilan de una en una: mas de mil pixeles hasta el final, y para
 * cambiar una sola cosa habia que recorrerla entera.
 *
 * El primer intento fue plegar CADA ajuste por separado, y quedo peor: diez
 * cajitas sueltas no son una organizacion, son lo mismo escondido. Lo que hacia
 * falta eran categorias --"Precios y planes", "Soporte"-- con sus ajustes
 * debajo. Asi la pantalla se lee como un indice y no como una lista de cosas.
 *
 * El resumen es lo que hace que cerrarlas no estorbe: dice de un vistazo lo que
 * hay dentro, asi que para MIRAR la configuracion no hay que abrir nada.
 */
function Categoria({ titulo, descripcion, resumen, abierta, onToggle, children }: {
  titulo: string;
  descripcion: string;
  resumen?: string;
  abierta: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div style={{ background: '#FFFFFF', borderRadius: 18, border: '1px solid #F1EAF4',
                  boxShadow: '0 2px 10px rgba(17,12,26,0.05)', marginBottom: 14, overflow: 'hidden' }}>
      <div
        onClick={onToggle}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); } }}
        style={{ display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer', userSelect: 'none',
                 padding: '18px 22px', borderBottom: abierta ? '1px solid #F1EAF4' : 'none' }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#6B0F3A' }}>{titulo}</div>
          <div style={{ fontSize: 13, color: '#9CA3AF', marginTop: 3 }}>
            {abierta ? descripcion : (resumen || descripcion)}
          </div>
        </div>
        <span style={{ marginLeft: 'auto', flexShrink: 0, width: 30, height: 30, borderRadius: 999,
                       background: '#F7F2F9', color: '#6B0F3A', fontSize: 13, fontWeight: 700,
                       display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {abierta ? '\u25be' : '\u25b8'}
        </span>
      </div>
      {abierta && <div style={{ padding: 22, background: '#FCFAFD' }}>{children}</div>}
    </div>
  );
}

/** La rejilla de ajustes dentro de una categoria. */
function RejillaDeAjustes({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(258px, 1fr))',
                  gap: 16, alignItems: 'start' }}>
      {children}
    </div>
  );
}

/**
 * Un ajuste suelto. Ya no se pliega: lo que se pliega es su categoria.
 * Conserva su franja de color a la izquierda, que es lo que lo distingue de un
 * vistazo dentro del grupo.
 */
function Ajuste({ titulo, color, borde, children }: {
  titulo: string;
  color: string;
  /** El valor completo de borderLeft: dos ajustes lo tienen condicional. */
  borde: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ background: '#FFFFFF', borderRadius: 12, border: '1px solid #EFE9F2',
                  borderLeft: borde, padding: 18 }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color, textTransform: 'uppercase',
                    letterSpacing: '0.05em', marginBottom: 10 }}>
        {titulo}
      </div>
      {children}
    </div>
  );
}

interface PackAdmin {
  id: string;
  nombre: string;
}

interface StickerAdmin {
  id: string;
  url: string;
  storage_path: string | null;
  etiqueta: string | null;
  orden: number;
}

// --- Ubicación: extraer coordenadas de un link largo de Google Maps ---
// Saca lat/lng del texto pegado (patrones @lat,lng, !3d!4d, q=/ll=) y, si viene,
// el nombre del lugar (segmento /place/Nombre/). No hace peticiones de red.
function extractGpsFromLink(text: string): { lat: number; lng: number; name: string } | null {
  if (!text) return null;
  let m = text.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (!m) m = text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (!m) m = text.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (!m) return null;
  const lat = parseFloat(m[1]);
  const lng = parseFloat(m[2]);
  if (isNaN(lat) || isNaN(lng)) return null;
  let name = '';
  const nameMatch = text.match(/\/place\/([^/@]+)/);
  if (nameMatch) {
    try { name = decodeURIComponent(nameMatch[1].replace(/\+/g, ' ')); }
    catch { name = nameMatch[1].replace(/\+/g, ' '); }
  }
  return { lat, lng, name };
}

// Arma un link limpio (con nombre si lo hay) a partir de las coordenadas.
function buildCleanMapsLink(lat: number, lng: number, name: string): string {
  if (name) {
    return 'https://www.google.com/maps/place/' + encodeURIComponent(name).replace(/%20/g, '+') + '/@' + lat + ',' + lng + ',17z';
  }
  return 'https://maps.google.com/?q=' + lat + ',' + lng;
}

// Chequeo de cordura: coordenadas dentro de Colombia (lat positiva, lng negativa).
function coordsEnColombia(lat: number, lng: number): boolean {
  return lat > 3 && lat < 9 && lng < -70 && lng > -79;
}

interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  country: string;
  interested_in: string;
  gender?: string;
  age?: number;
  age_range_min?: number;
  age_range_max?: number;
  created_at?: string;
  registered_from?: string;
  utm_source?: string | null;
  utm_campaign?: string | null;
  utm_medium?: string | null;
  click_id?: string | null;
  age_range_fallback?: string | null;
  age_range_confirmed_at?: string | null;
  /** Etiqueta ya calculada de la columna "Si no hay afines". */
  _afines?: string;
}

// Momento en que se publico la pregunta "si no completamos tu mesa dentro del
// rango que elegiste, prefieres asistir igual o aplazar la reserva".
const PREGUNTA_AFINES_DESDE = new Date('2026-09-09T03:32:55Z');

// Etiqueta de la columna "Si no hay afines".
//
// Quien se registro ANTES de esa fecha nunca vio la pregunta, asi que se deja
// en blanco en vez de marcarlo como indeciso: serian 2.551 filas diciendo "sin
// responder" que taparian las respuestas de verdad.
//
// Si HAY respuesta se muestra siempre, aunque la persona sea antigua: se puede
// contestar tambien desde el perfil, y de hecho ya hay quien lo hizo.
function etiquetaAfines(respuesta: any, createdAt: string | null): string {
  if (respuesta === 'attend') return 'Asiste igual';
  if (respuesta === 'postpone') return 'Aplaza';
  if (createdAt && new Date(createdAt) >= PREGUNTA_AFINES_DESDE) return 'Sin responder';
  return '';
}

interface Appointment {
  id: string;
  user_id: string;
  event_id: string;
  status: string;
  payment_status: string;
  created_at: string;
  purchase_whatsapp_sent_at?: string | null;
  reminder_48h_sent_at?: string | null;
  sameday_reminder_sent_at?: string | null;
  users: User;
  events: Event;
}

interface EventParticipant {
  id: string;
  event_id: string;
  user_id: string;
  confirmed: boolean;
  check_in_time: string | null;
  is_presented: boolean;
  presented_at: string | null;
  users: User;
}

interface EventAttendee {
  id: string;
  user_id: string;
  event_id: string;
  status: string;
  payment_status: string;
  created_at: string;
  users: User;
}

interface AdminEventConversation {
  conversation_id: string;
  conv_type: 'event_group' | 'direct';
  label: string | null;
  last_message: string | null;
  last_message_at: string | null;
  message_count: number;
}

interface AdminChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_photo: string | null;
  content: string;
  created_at: string;
  media_path?: string | null;
  media_kind?: 'image' | 'video' | 'audio' | null;
  media_mime?: string | null;
  media_size?: number | null;
  media_duration?: number | null;
  // Las fotos y videos se borran solos al mes; las notas de voz se quedan.
  media_expired?: boolean | null;
  hidden_at?: string | null;
}

// Bucket privado de las fotos y videos del chat: el admin tiene permiso para
// firmarlos (politica "chat media: admins pueden ver") y asi poder moderar.
const CHAT_MEDIA_BUCKET = 'chat-media';

// Los GIFs guardan el enlace publico de GIPHY en media_path, no una ruta del
// bucket. Firmarlo devuelve basura y el GIF no se ve: hay que usarlo tal cual.
// Mismo criterio que esEnlaceDirecto en app/chat/[conversationId].tsx.
const esEnlaceDirecto = (path?: string | null) =>
  !!path && /^(https?|file|blob|data|content):/.test(path);

// Segundos a "0:19", para la nota de voz.
const duracionCorta = (seg?: number | null) => {
  if (!seg || seg <= 0) return '';
  const total = Math.round(seg);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
const CHAT_MEDIA_TTL_SECONDS = 60 * 60;

interface AdminDirectConversation {
  conversation_id: string;
  person_a_id: string; person_a_name: string | null; person_a_photo: string | null;
  person_b_id: string; person_b_name: string | null; person_b_photo: string | null;
  event_id: string | null; event_name: string | null;
  last_message: string | null; last_message_at: string | null;
  message_count: number; created_at: string;
}

interface AdminMatch {
  match_id: string;
  event_id: string | null; event_name: string | null;
  user_a_id: string; user_a_name: string | null; user_a_photo: string | null;
  user_b_id: string; user_b_name: string | null; user_b_photo: string | null;
  conversation_id: string | null; created_at: string;
}

type AdminView = 'dashboard' | 'events' | 'users' | 'questions' | 'realtime' | 'reconciliation' | 'subscriptions' | 'promo-codes' | 'stats' | 'moderation' | 'config' | 'origen' | 'negocios';



// ── Tabla ancha con barra de scroll horizontal duplicada arriba, sincronizada
// con la de abajo — evita tener que bajar hasta el final de la tabla para
// poder desplazarse lateralmente.
// Link de pago de Wompi por fuera de la app ($15.000, reutilizable). Se le manda
// a quien se le cayo el pago dentro de la app: el checkout propio de Wompi no
// arrastra la sesion ni el estado de la app, que es donde se caen la mayoria de
// los intentos. Si algun dia se cambia el link en Wompi, se cambia aqui.
const LINK_PAGO_DIRECTO = 'https://checkout.wompi.co/l/mVzF1m';

// Bloque que recomienda instalar la app. El gancho es la dinamica, que es lo
// unico que de verdad se hace mejor desde la app: no se obliga a nadie, se
// recomienda en el momento en que tiene sentido.
// Links cortos (nospi.co/app, nospi.co/meet): cada uno detecta el celular y
// manda a la tienda correcta. Una linea en vez de una por tienda.
const LINK_APP = 'nospi.co/app';
const LINK_MEET = 'nospi.co/meet';

// ── Plantillas de los mensajes de videollamada ──────────────────────────────
// El texto vive en app_config y se edita desde Configuracion, sin desplegar.
// La MISMA plantilla arma el WhatsApp de aqui y los dos correos (texto plano y
// HTML) de la funcion send-email-reminders, asi que no se pueden desincronizar.
//
// Formato: el de WhatsApp.  *negrita*   _cursiva_   linea en blanco = parrafo.
// Comodines: {nombre} {evento} {fecha} {hora} {horaBoton}
//
// Estos son LOS textos, no un respaldo: hasta sep 2026 se podian editar desde
// Configuracion en el admin y se guardaban en app_config. Se quito ese editor
// porque tener el mensaje en dos sitios -- codigo y base -- hacia que corregir
// algo aca no sirviera de nada mientras la base tuviera su propia copia.
// Espejo de supabase/functions/send-email-reminders/index.ts: si se cambia uno,
// cambiar el otro, que es de donde sale el correo.
const PLANTILLA_VIRTUAL_HOY_DEFECTO = [
  `¡Hola {nombre}! 👋`,
  ``,
  `🎥 *Hoy a las {hora}* es tu videollamada.`,
  ``,
  `*Entras desde la app, en 3 toques:*`,
  `1️⃣ Abre Nospi → pestaña *Dinámica* (desde las {horaBoton})`,
  `2️⃣ *Confirmar asistencia*`,
  `3️⃣ Ahí mismo sale el botón *Ir a Meet*: lo tocas y te abre la llamada`,
  ``,
  `🎤 Uno de ustedes modera: si te animas, toca *"Quiero ser el moderador"*`,
  `📹 Te recomendamos entrar con la cámara prendida: nos conocemos mejor viéndonos las caras`,
  ``,
  `Al final eliges con quién hiciste clic — si es mutuo, se abre un *chat privado* 🔒`,
  ``,
  `📲 ¿Aún sin las apps?`,
  `Nospi 👉 nospi.co/app`,
  `Google Meet 👉 nospi.co/meet`,
  ``,
  `¡Hoy Nospi! 🎉`,
].join('\n');

const PLANTILLA_VIRTUAL_VISPERA_DEFECTO = [
  `¡Hola {nombre}! 👋`,
  ``,
  `🎥 *Mañana a las {hora}* es tu videollamada — desde donde estés.`,
  ``,
  `📲 *Instálalas hoy:*`,
  `Nospi 👉 nospi.co/app`,
  `Google Meet 👉 nospi.co/meet`,
  `En Nospi está el enlace, la dinámica y el chat con tus matches. Y te avisa cuando arranca 🔔`,
  ``,
  `Mañana desde las {horaBoton} confirmas en la pestaña *Dinámica*, uno del grupo se anima a moderar y entran a la llamada.`,
  ``,
  `📹 Te recomendamos entrar con la cámara prendida: nos conocemos mejor viéndonos las caras 😉`,
  ``,
  `¿No puedes ir? Cancela hoy y conservas tu saldo. Mañana ya no alcanzamos a devolverlo y te queda una falta.`,
  ``,
  `¡Nos pillamos! 😄`,
  `_Equipo Nospi_`,
].join('\n');

// Un comodin que no exista se deja tal cual: es preferible ver "{hroa}" y
// notar el error de dedo, a que salga un hueco silencioso en el mensaje.
// Texto de partida para un evento de rooftop. Se pone en el formulario al
// escoger la categoria, y se puede editar antes de guardar.
const DESCRIPCION_BASE_ROOFTOP =
  'Una noche en un rooftop con vista a la ciudad, buena música y gente nueva por conocer. ' +
  'Llegas, te sientas en la mesa de Nospi y la dinámica rompe el hielo por ti: preguntas para ' +
  'conversar, reírse y conocerse sin presión. Después la noche sigue con la ciudad iluminada de fondo.';

function aplicarComodines(plantilla: string, datos: Record<string, string>): string {
  return (plantilla || '').replace(/\{(\w+)\}/g, (m, k) => (k in datos ? datos[k] : m));
}

const BLOQUE_INSTALAR_VISPERA = [
  `📲 *Mañana la dinámica se juega desde el celular.* Instala Nospi hoy para que te avise cuando arranca y no te pierdas ningún match 👉 ${LINK_APP}`,
].join('\n');

// En un evento virtual el enlace NO viaja por aqui: vive detras del boton de
// la app, porque ese boton es el que registra la asistencia. Por eso el bloque
// de instalacion cambia de tono — deja de ser una recomendacion.
const BLOQUE_INSTALAR_VIRTUAL = [
  `📲 *Instálalas hoy:*`,
  `Nospi 👉 ${LINK_APP}`,
  `Google Meet 👉 ${LINK_MEET}`,
  `En Nospi está el enlace, la dinámica y el chat con tus matches. Y te avisa cuando arranca 🔔`,
].join('\n');


// Compra presencial: el lugar llega despues, asi que aqui solo se sugiere
// instalar Nospi (mismo formato que el bloque virtual, sin Meet).
const BLOQUE_INSTALAR_COMPRA = [
  `📲 *Para vivir la dinámica completa, instala Nospi:*`,
  `👉 ${LINK_APP}`,
  `Ahí te avisamos cuando revelamos el lugar, cuando arranca la dinámica y cuando alguien con quien hiciste clic te escribe 💬`,
].join('\n');

const BLOQUE_INSTALAR_MISMO_DIA = [
  `📲 ¿Aún sin la app? Instálala antes de salir: sin ella te pierdes los avisos de la dinámica y de tus matches 👉 ${LINK_APP}`,
].join('\n');

// La hora en que se habilita el boton de entrar: la del evento menos 15 min,
// la misma ventana que usa la app (MINUTOS_ANTES_ENTRAR en event-details,
// VIRTUAL_CONFIRM_MINUTES en dinamica.tsx) y el mismo numero que el correo y el
// push. OJO: este default ya decia 15 pero las dos llamadas pasaban 10, asi que
// el WhatsApp anunciaba una hora y la app abria diez minutos despues. No volver
// a pasar el minutaje en la llamada: el numero vive aqui y en ningun otro lado.
// Las horas de los eventos son SIEMPRE hora Colombia, sin importar en que
// pais este el computador desde el que se abre el admin. Antes el formulario
// leia y guardaba la hora con la zona del navegador: editando desde Mexico,
// abrir un evento de las 9:00 p.m. mostraba 8:00 (o 6:00) y al guardar ese
// texto quedaba como la hora que ven los participantes, aunque solo se
// hubiera cambiado el lugar o la descripcion. Paso con el Cafe del 21, el
// Baile del 22, la Alborada del 30 y la Videollamada del 25 de noviembre.
const ZONA_EVENTOS = 'America/Bogota';

function fechaHoraColombia(iso: string): { fecha: string; hora: string } {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_EVENTOS, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const v = (t: string) => partes.find((p) => p.type === t)?.value || '';
  return { fecha: `${v('year')}-${v('month')}-${v('day')}`, hora: `${v('hour')}:${v('minute')}` };
}

// Colombia no tiene horario de verano: siempre es UTC-5.
function fechaDesdeHoraColombia(fecha: string, hora: string): Date {
  return new Date(`${fecha}T${hora}:00-05:00`);
}

function restarMinutos(time24?: string, minutos: number = 15): string {
  const m = /^(\d{1,2}):(\d{2})/.exec((time24 || '').trim());
  if (!m) return '';
  let total = parseInt(m[1], 10) * 60 + parseInt(m[2], 10) - minutos;
  if (total < 0) total += 24 * 60;
  const h24 = Math.floor(total / 60), mm = total % 60;
  const suf = h24 >= 12 ? 'p.m.' : 'a.m.';
  let h = h24 % 12; if (h === 0) h = 12;
  return `${h}:${String(mm).padStart(2, '0')} ${suf}`;
}

// Arma el link de WhatsApp con el saludo predeterminado de Nospi, personalizado
// con el primer nombre de la persona y, si se conoce, la fecha/hora del evento.
function buildWhatsAppLink(phone: string, name?: string, eventName?: string, eventDate?: string, eventTime?: string, eventType?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const firstName = (name || '').trim().split(' ')[0] || 'ahí';

  let eventBlock = '';
  if (eventName && eventDate) {
    const formattedDate = new Date(eventDate).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' });
    const timePart = eventTime ? ` a las ${formatTimeAmPm(eventTime)}` : '';
    eventBlock = ` *${eventName.trim()}*.\n📅 ${formattedDate}${timePart}`;
  } else if (eventName) {
    eventBlock = ` *${eventName.trim()}*.`;
  } else {
    eventBlock = ' tu evento.';
  }

  const esVirtual = eventType === 'virtual';

  const message = (esVirtual ? [
    `¡Hola ${firstName}! 👋`,
    ``,
    `Quedaste dentro de${eventBlock}`,
    `🎥 Es por videollamada, desde donde estés.`,
    `📹 Ojo: es con la cámara prendida. De eso se trata, de conocernos las caras, no de hablar con cuadritos negros 😉`,
    ``,
    BLOQUE_INSTALAR_VIRTUAL,
    ``,
    `Cancelas gratis desde la app hasta 24 h antes y conservas tu saldo. Con menos de 24 h o si no entras, pierdes el saldo y te queda una falta — y con faltas se suspende la cuenta para reservar.`,
    `📋 https://app.nospi.co/politica-asistencia`,
    ``,
    `¡Nos pillamos! 😎`,
    `_Equipo Nospi_`,
  ] : [
    `¡Hola ${firstName}! 👋`,
    ``,
    `Quedaste dentro de${eventBlock}`,
    `📍 El lugar te lo mandamos un día antes.`,
    ``,
    BLOQUE_INSTALAR_COMPRA,
    ``,
    `Cancelas gratis desde la app hasta 24 h antes y conservas tu saldo. Con menos de 24 h o si no llegas, pierdes el saldo y te queda una falta — y con faltas se suspende la cuenta para reservar.`,
    `📋 https://app.nospi.co/politica-asistencia`,
    ``,
    `¡Nos pillamos! 😎`,
    `_Equipo Nospi_`,
  ]).join('\n');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// Arma el link de WhatsApp para el recordatorio general del evento (distinto
// al de confirmación de compra) — incluye el lugar si ya fue revelado, o
// avisa que se revela 48h antes si aún no.
function buildEventReminderWhatsAppLink(
  phone: string,
  name?: string,
  eventName?: string,
  eventDate?: string,
  eventTime?: string,
  isLocationRevealed?: boolean,
  locationName?: string,
  locationAddress?: string,
  mapsLink?: string,
  eventType?: string,
  ): string {
  const digits = (phone || '').replace(/\D/g, '');
  const firstName = (name || '').trim().split(' ')[0] || 'ahí';
  const formattedDate = eventDate
  ? new Date(eventDate).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' })
    : '';
  const timePart = eventTime ? ` a las ${formatTimeAmPm(eventTime)}` : '';
      const eventLabel = (eventName || 'evento').trim();
  const dateLine = eventDate ? `📅 ${formattedDate}${timePart}` : (eventTime ? `🕖${timePart}` : '');

  let locationBlock: string;
  if (isLocationRevealed && locationName) {
    const addressPart = locationAddress ? ` — ${locationAddress}` : '';
    const mapsLine = mapsLink ? `\n🗺️ ${mapsLink}` : '';
    locationBlock = `📍 ${locationName}${addressPart}${mapsLine}`;
  } else {
    locationBlock = `📍 El lugar te lo mandamos hoy mismo.`;
  }

  const esVirtual = eventType === 'virtual';
  const horaBoton = restarMinutos(eventTime);

  const message = (esVirtual ? [
    // Texto unico, el mismo que sale por correo (ver send-email-reminders).
    aplicarComodines(PLANTILLA_VIRTUAL_VISPERA_DEFECTO, {
      nombre: firstName,
      evento: eventLabel,
      fecha: formattedDate,
      hora: eventTime ? formatTimeAmPm(eventTime) : '',
      horaBoton: horaBoton || '15 minutos antes',
    }),
  ] : [
    `¡Hola ${firstName}! 👋`,
    ``,
    `Mañana es *${eventLabel}*.`,
    dateLine,
    locationBlock,
    ``,
    BLOQUE_INSTALAR_VISPERA,
    ``,
    `¿No puedes ir? Cancela hoy y conservas tu saldo. Mañana ya no alcanzamos a devolverlo y te queda una falta.`,
    ``,
    `¡Nos pillamos! 😄`,
    `_Equipo Nospi_`,
  ]).join('\n');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// Cuando un evento se divide en mesas, el nombre lleva "Mesa N" y al llegar al
// establecimiento hay que pedir esa mesa concreta, no solo "Nospi": si los dos
// grupos dicen lo mismo, el mesero no sabe a cual sentar a quien. Si el evento
// no esta dividido no hay match y el texto queda igual que siempre.
function marcaDeLlegada(eventName?: string): string {
  const m = /\bmesa\s*(\d+)\b/i.exec(eventName || '');
  return m ? `Nospi Mesa ${m[1]}` : 'Nospi';
}

// Arma el link de WhatsApp para el recordatorio del MISMO DÍA del evento —
// en bloques separados para que no se vea como un bloque de texto pesado.
function buildSameDayWhatsAppLink(
  phone: string,
  name?: string,
  eventName?: string,
  eventTime?: string,
  locationName?: string,
  locationAddress?: string,
  mapsLink?: string,
  eventType?: string,
  ): string {
  const digits = (phone || '').replace(/\D/g, '');
  const firstName = (name || '').trim().split(' ')[0] || 'ahí';
  const timePart = eventTime ? ` a las ${formatTimeAmPm(eventTime)}` : '';
  const addressPart = locationAddress ? ` — ${locationAddress}` : '';
  const mapsLine = mapsLink ? `\n🗺️ ${mapsLink}` : '';

  const esVirtual = eventType === 'virtual';
  const horaBoton = restarMinutos(eventTime);

  const message = (esVirtual ? [
    // Texto unico, el mismo que sale por correo (ver send-email-reminders).
    aplicarComodines(PLANTILLA_VIRTUAL_HOY_DEFECTO, {
      nombre: firstName,
      evento: (eventName || 'tu evento').trim(),
      fecha: '',
      hora: eventTime ? formatTimeAmPm(eventTime) : '',
      horaBoton: horaBoton || '15 minutos antes',
    }),
  ] : [
    `¡Hola ${firstName}! 👋`,
    ``,
    `*Hoy es ${(eventName || 'tu evento').trim()}*${timePart ? `,${timePart}` : '.'}`,
    `📍 ${locationName || 'el lugar acordado'}${addressPart}${mapsLine}`,
    ``,
    `Al llegar di que vienes de *${marcaDeLlegada(eventName)}* y te indican tu mesa. Llega puntual: arrancamos con la dinámica para romper el hielo.`,
    ``,
    `Ya en la mesa abres la Dinámica y confirmas tu llegada: si no confirmas cuenta como falta, y con faltas se suspende la cuenta para reservar. Al final eliges con quién hiciste clic: nadie se entera, y si es mutuo se abre un *chat privado* 🔒`,
    ``,
    BLOQUE_INSTALAR_MISMO_DIA,
    ``,
    `¡Hoy Nospi! 🎉`,
  ]).join('\n');

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// Arma el link de WhatsApp para las personas cuyo último intento de pago
// quedó declinado/con error. El mensaje NO las devuelve al flujo de pago que se
// les acaba de caer ni les pregunta si quieren el link: se lo manda de una, que
// es lo unico que ha convertido a este grupo. Deja la transferencia de segunda
// opcion y abre la puerta a la duda, que es la otra mitad de los rechazos.
function buildDeclinedPaymentWhatsAppLink(phone: string, name?: string, eventName?: string, eventDate?: string, eventTime?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const firstName = (name || '').trim().split(' ')[0];
  const saludo = firstName ? `¡Hola ${firstName}! 👋` : '¡Hola! 👋';
  const formattedDate = eventDate
    ? new Date(eventDate).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' })
    : '';
  const timePart = eventTime ? ` a las ${formatTimeAmPm(eventTime)}` : '';
  const eventPart = eventName
    ? `*${eventName.trim()}*${formattedDate ? ` del ${formattedDate}` : ''}${timePart}`
    : 'tu evento';

  const message = [
    `${saludo} Soy Evelyn, de Nospi.`,
    ``,
    `Vi que intentaste reservar tu cupo para ${eventPart} y el pago no alcanzó a pasar. Tranqui, *no se te hizo ningún cobro*.`,
    ``,
    `Para que no te vuelva a pasar te dejo un link de pago directo, por fuera de la app. Ahí puedes pagar con Nequi, tarjeta o PSE y suele pasar de una:`,
    ``,
    `👉 ${LINK_PAGO_DIRECTO}`,
    ``,
    `Si prefieres hacer una transferencia, dime y te paso los datos.`,
    ``,
    `Y si lo que te frenó no fue el pago sino una duda —no conoces a nadie, no sabes bien cómo funciona, te da cosa ir— escríbeme por aquí y te la resuelvo yo misma. Ir sin conocer a nadie es justamente la idea.`,
    ``,
    `_Evelyn · Nospi_`,
  ].join('\n');

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// ── Tabla ancha con una barra de scroll horizontal "sticky" pegada al fondo
// del viewport, visible en todo momento mientras la tabla está en pantalla —
// no solo arriba ni solo abajo del todo.
function formatPlatformRecency(dateStr: string): string {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 60) return 'hoy';
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return 'hoy';
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'ayer';
  if (diffDays < 30) return `hace ${diffDays}d`;
  const diffMonths = Math.floor(diffDays / 30);
  return `hace ${diffMonths}m`;
}

function HorizontalScrollSync({ children, minWidth }: { children: React.ReactNode; minWidth: number }) {
  const tableRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const syncingFrom = useRef<'table' | 'sticky' | null>(null);
  const [spacerWidth, setSpacerWidth] = useState(minWidth);

  useEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    const update = () => setSpacerWidth(Math.max(el.scrollWidth, minWidth));
    update();
    // ResizeObserver detecta cuando la tabla cambia de tamaño (ej: cargan los datos)
    // y actualiza el ancho del espaciador de la barra sticky automáticamente.
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild as Element);
    return () => ro.disconnect();
  }, [minWidth]);

  const handleTableScroll = () => {
    if (syncingFrom.current === 'sticky') { syncingFrom.current = null; return; }
    if (tableRef.current && stickyRef.current) {
      syncingFrom.current = 'table';
      stickyRef.current.scrollLeft = tableRef.current.scrollLeft;
    }
  };
  const handleStickyScroll = () => {
    if (syncingFrom.current === 'table') { syncingFrom.current = null; return; }
    if (tableRef.current && stickyRef.current) {
      syncingFrom.current = 'sticky';
      tableRef.current.scrollLeft = stickyRef.current.scrollLeft;
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      <div ref={tableRef} onScroll={handleTableScroll} style={{ overflowX: 'auto', borderRadius: 12, boxShadow: '0 1px 8px rgba(0,0,0,0.08)', border: '1px solid #EDE9FE' }}>
        {children}
      </div>
      <div
        ref={stickyRef}
        onScroll={handleStickyScroll}
        style={{
          position: 'sticky', bottom: 0, overflowX: 'auto', overflowY: 'hidden',
          height: 16, marginTop: 2, background: '#F3E8FF', borderRadius: 8,
          border: '1px solid #DDD6FE', zIndex: 5,
        }}
      >
        <div style={{ width: spacerWidth, height: 1 }} />
      </div>
    </div>
  );
}

// ── Real React component so useState persists across parent re-renders ──
function ExcelFilterTh({
  colKey, label, sortCol, sortAsc, onSort,
  filters, setFilters, allRows, width,
}: {
  colKey: string; label: string; sortCol: string; sortAsc: boolean;
  onSort: (k: string) => void;
  filters: Record<string, Set<string>>;
  setFilters: (f: Record<string, Set<string>>) => void;
  allRows: any[];
  width?: number;
}) {
  const [open, setOpen] = React.useState(false);
  const [dropPos, setDropPos] = React.useState({ top: 0, left: 0 });
  const thRef = React.useRef<any>(null);

  const isFiltered = !!(filters[colKey] && filters[colKey].size > 0);
  const selected: Set<string> = filters[colKey] || new Set<string>();
  const allSelected = selected.size === 0;

  const valSet = new Set<string>();
  allRows.forEach(row => {
    let v = row[colKey] ?? '';
    if (v === '' || v === null || v === undefined) {
      valSet.add('(Vacío)');
      return;
    }
    // For timestamp columns, show only the date part
    const str = String(v);
    if (str.includes('T') && str.includes(':')) {
      v = new Date(str).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
    }
    valSet.add(String(v));
  });
  const uniqueVals = Array.from(valSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const toggle = (val: string) => {
    const next = new Set(selected);
    if (next.has(val)) next.delete(val); else next.add(val);
    setFilters({ ...filters, [colKey]: next.size === uniqueVals.length ? new Set() : next });
  };
  const selectAll = () => setFilters({ ...filters, [colKey]: new Set() });

  const handleOpen = (e: any) => {
    e.stopPropagation();
    if (!open && thRef.current) {
      const rect = thRef.current.getBoundingClientRect();
      setDropPos({ top: rect.bottom + window.scrollY, left: rect.left + window.scrollX });
    }
    setOpen(o => !o);
  };

  const H: any = 'th';
  const D: any = 'div';
  const Sp: any = 'span';
  const Lbl: any = 'label';
  const Inp: any = 'input';
  const Btn: any = 'button';

  return (
    <H ref={thRef} style={{ padding: '8px 10px', verticalAlign: 'middle', minWidth: width || 100, position: 'relative', fontSize: 12, fontWeight: 700, color: '#6B21A8', backgroundColor: '#F5F3FF', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', borderBottom: '2px solid #DDD6FE' }}>
      <D style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'space-between' }}>
        <D onClick={() => onSort(colKey)} style={{ cursor: 'pointer', userSelect: 'none', display: 'flex', alignItems: 'center', gap: 3, flex: 1 }}>
          {label}
          <Sp style={{ fontSize: 10, opacity: sortCol === colKey ? 1 : 0.3 }}>
            {sortCol === colKey ? (sortAsc ? '▲' : '▼') : '⇅'}
          </Sp>
        </D>
        <D
          onClick={handleOpen}
          style={{ cursor: 'pointer', fontSize: 13, lineHeight: 1, color: isFiltered ? '#6B21A8' : '#9CA3AF', background: isFiltered ? '#EDE9FE' : 'transparent', borderRadius: 4, padding: '2px 5px', border: isFiltered ? '1px solid #DDD6FE' : '1px solid transparent' }}
          title="Filtrar"
        >
          {isFiltered ? '🔽' : '▾'}
        </D>
      </D>

      {open && (
        <D
          style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, zIndex: 99999, backgroundColor: 'white', border: '1px solid #DDD6FE', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', minWidth: 200, maxHeight: 320, display: 'flex', flexDirection: 'column' }}
          onMouseDown={(e: any) => e.stopPropagation()}
          onClick={(e: any) => e.stopPropagation()}
        >
          <D style={{ padding: '10px 12px 8px', borderBottom: '1px solid #F3F4F6', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Lbl style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#6B21A8' }}>
              <Inp type="checkbox" checked={allSelected} onChange={selectAll} style={{ cursor: 'pointer', width: 15, height: 15, accentColor: '#6B21A8' }} />
              Seleccionar todo
            </Lbl>
            <Btn onClick={(e: any) => { e.stopPropagation(); setOpen(false); }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, color: '#9CA3AF' }}>✕</Btn>
          </D>
          <D style={{ overflowY: 'auto', flex: 1, padding: '4px 0' }}>
            {uniqueVals.map((val: string) => (
              <Lbl key={val} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px', cursor: 'pointer', fontSize: 13, color: '#374151' }}>
                <Inp
                  type="checkbox"
                  checked={allSelected || selected.has(val)}
                  onChange={() => toggle(val)}
                  style={{ cursor: 'pointer', width: 15, height: 15, accentColor: '#6B21A8', flexShrink: 0 }}
                />
                <Sp style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{val}</Sp>
              </Lbl>
            ))}
          </D>
        </D>
      )}
    </H>
  );
}

// Categorías temáticas de preguntas (independientes del nivel Divertido/Coqueto/
// Atrevido): clasifican de qué TRATA la pregunta, no qué tan subida de tono es.
const QUESTION_CATEGORIES = ['debate_genero', 'opinion', 'anecdota', 'grupo'] as const;
type QuestionCategory = typeof QUESTION_CATEGORIES[number];
const CATEGORY_META: Record<QuestionCategory, { label: string; short: string; bg: string; fg: string; desc: string }> = {
  debate_genero: { label: '⚔️ Debate H vs M', short: '⚔️ Debate', bg: '#FFEDD5', fg: '#9A3412', desc: 'Enfrenta opiniones entre hombres y mujeres.' },
  opinion: { label: '💭 Opinión / dilema', short: '💭 Opinión', bg: '#E0E7FF', fg: '#3730A3', desc: 'Posturas y dilemas sobre relaciones.' },
  anecdota: { label: '📖 Anécdota', short: '📖 Anécdota', bg: '#DCFCE7', fg: '#166534', desc: 'Historias personales — "cuéntanos una vez que...".' },
  grupo: { label: '🎯 Grupo / en la mesa', short: '🎯 Grupo', bg: '#FCE7F3', fg: '#9D174D', desc: 'Sobre los presentes: "¿quién de este grupo...?".' },
};
const nextCategory = (c: QuestionCategory): QuestionCategory => {
  const i = QUESTION_CATEGORIES.indexOf(c);
  return QUESTION_CATEGORIES[(i + 1) % QUESTION_CATEGORIES.length];
};

export default function AdminPanelScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  // Los paneles de chat (canales, grupos, privados) estaban armados como en un
  // computador: lista fija de 220-260px a la izquierda y la conversacion a la
  // derecha. En un celular eso deja la conversacion en ~100px de ancho y el
  // texto sale una letra por renglon, ilegible. Debajo de 900px se cambia a una
  // cosa a la vez: primero la lista, y al tocar una conversacion, esa
  // conversacion a pantalla completa con un boton para volver.
  const chatAngosto = width < 900;
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Password visibility
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Users table: sort + per-column filters
  const [userSortCol, setUserSortCol] = useState<string>('');
  const [userSortAsc, setUserSortAsc] = useState(true);
  const [userColFilters, setUserColFilters] = useState<Record<string, Set<string>>>({});
  const [userSearchQuery, setUserSearchQuery] = useState('');
  // La tabla de usuarios se pagina: pintar 2.700 filas de golpe son ~55.000
  // celdas y deja el navegador pegado varios segundos.
  const [usersPage, setUsersPage] = useState(1);
  // Usuarios, citas y calificaciones ya no bloquean la pantalla: se cargan
  // despues de pintar el panel. Esta bandera es solo para avisarlo en la UI.
  const [heavyLoading, setHeavyLoading] = useState(false);
  const [usersLoadError, setUsersLoadError] = useState<string | null>(null);

  // Change admin password (Config section)
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [savingAdminPassword, setSavingAdminPassword] = useState(false);
  const [adminPasswordSaved, setAdminPasswordSaved] = useState<'success' | 'error' | 'mismatch' | null>(null);

    // Enviar promo/notificacion push (Config section)
    const [broadcastAudience, setBroadcastAudience] = useState<'all' | 'event'>('all');
    // Sin valor por defecto A PROPOSITO: el sistema no puede adivinar si un
    // texto es una novedad o una promocion, y equivocarse significa mandarle
    // publicidad a quien la apago. Se obliga a elegir.
    const [broadcastCategoria, setBroadcastCategoria] = useState<'novedades' | 'promociones' | ''>('');
    const [broadcastEventId, setBroadcastEventId] = useState('');
    const [broadcastTitle, setBroadcastTitle] = useState('');
    const [broadcastBody, setBroadcastBody] = useState('');
    const [sendingBroadcast, setSendingBroadcast] = useState(false);
    const [broadcastResult, setBroadcastResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [currentView, setCurrentView] = useState<AdminView>('events');
  // Las paginas aparte del admin (Negocios, Origen, etc.) traen el mismo menu
  // lateral; al tocar una vista del panel principal llegan aqui con ?vista=<key>.
  const { vista: vistaParam } = useLocalSearchParams<{ vista?: string }>();
  useEffect(() => {
    if (!vistaParam || !ADMIN_NAV_ITEMS.some((i) => i.key === vistaParam && !i.paginaAparte)) return;
    const v = vistaParam as AdminView;
    if (v === 'questions') loadQuestions();
    if (v === 'config') { cargarSalas(); cargarStickers(); }
    if (v === 'moderation') { loadGroupChats(); loadChannels(); loadAllDirectConversations(); loadAllMatches(); loadFeedback(); }
    if (v === 'subscriptions') loadSubscriptions();
    setCurrentView(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vistaParam]);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [checkingSession, setCheckingSession] = useState(true);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

    // Login real con Supabase Auth: revisa si ya hay sesion valida y se queda
    // escuchando cambios (login / logout / expiracion de sesion).
    //
    // IMPORTANTE: no basta con que exista una sesion — tiene que ser de una
    // cuenta admin. El admin vive en el mismo dominio que la app
    // (app.nospi.co/admin) y COMPARTE el almacenamiento de sesion de Supabase
    // con la app. Si en este navegador hay una sesion de una cuenta normal
    // (p. ej. una cuenta de prueba usada en la dinamica), antes el panel la
    // tomaba como valida, dejaba entrar, y todas las consultas de admin
    // fallaban con "not authorized". Por eso validamos con el RPC is_admin()
    // (SECURITY DEFINER contra la tabla admin_users) antes de dejar pasar.
    const verifyAdminSession = async (): Promise<boolean> => {
      const { data: isAdmin, error } = await supabase.rpc('is_admin');
      if (error) {
        console.warn('is_admin() fallo, reintentando tras refresh de sesion:', error.message);
        await supabase.auth.refreshSession();
        const retry = await supabase.rpc('is_admin');
        return !retry.error && retry.data === true;
      }
      return isAdmin === true;
    };

    useEffect(() => {
      let mounted = true;
      const init = async () => {
        // getSession() ya renueva el token por su cuenta SOLO si esta vencido.
        // Antes aqui se llamaba refreshSession() incondicionalmente en cada
        // carga de pagina, y eso causaba dos problemas: (1) cualquier error
        // transitorio de red en ese refresh botaba al login aunque el token
        // actual siguiera siendo valido, y (2) rotar el refresh token en cada
        // recarga, con otras pestañas de app.nospi.co abiertas usando la misma
        // sesion, provocaba colisiones de rotacion que invalidaban la sesion
        // completa ("se sale solo al refrescar"). Si el token esta vencido de
        // verdad, verifyAdminSession() ya refresca y reintenta por dentro.
        const { data: { session } } = await supabase.auth.getSession();
        const okAdmin = session ? await verifyAdminSession() : false;
        if (!mounted) return;
        setIsAuthenticated(okAdmin);
        setCheckingSession(false);
      };
      init();
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!session) {
          setIsAuthenticated(false);
          return;
        }
        // Sesion nueva (login) o refrescada: validar que sea admin de verdad.
        verifyAdminSession().then((ok) => setIsAuthenticated(ok));
      });
      return () => {
        mounted = false;
        listener.subscription.unsubscribe();
      };
    }, []);

  // App config state
  const [configEventPrice, setConfigEventPrice] = useState('');
  const [configSubscriptionPrice, setConfigSubscriptionPrice] = useState('');
  const [configSupportEmail, setConfigSupportEmail] = useState('');
  const [configSupportWhatsapp, setConfigSupportWhatsapp] = useState('');
  // Interruptores de la traduccion automatica al ingles, por tipo de
  // contenido. La comunidad va aparte de los canales porque es la que se come
  // el saldo: ~62.000 caracteres al mes contra ~10.000 de los avisos.
  const [configTraducirComunidad, setConfigTraducirComunidad] = useState(false);
  const [configTraducirCanales, setConfigTraducirCanales] = useState(true);
  const [configTraducirEventos, setConfigTraducirEventos] = useState(true);
  const [configTraducirPreguntas, setConfigTraducirPreguntas] = useState(true);
  const [configTraducirBios, setConfigTraducirBios] = useState(true);
  const [usoTraduccion, setUsoTraduccion] = useState<{ usados: number; tope: number } | null>(null);
  const [usoTraduccionError, setUsoTraduccionError] = useState<string | null>(null);
  const [cargandoUso, setCargandoUso] = useState(false);
  const [configSubPrice3m, setConfigSubPrice3m] = useState('');
  const [configSubPrice6m, setConfigSubPrice6m] = useState('');
  // Interruptor de la prueba de solo-suscripcion (puerta 2). Ver PUERTA-2.md.
  const [configPuerta2, setConfigPuerta2] = useState(false);
  // Oculta el pago por evento a todos en la app (solo queda la suscripcion).
  const [configOcultarPagoEvento, setConfigOcultarPagoEvento] = useState(false);
  const [configMinAppVersion, setConfigMinAppVersion] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSaved, setConfigSaved] = useState<'success' | 'error' | null>(null);

  // Salas de videollamada guardadas. Se editan aparte de los demas valores de
  // Config porque van a su propia tabla, no a app_config.
  const [salas, setSalas] = useState<SalaMeet[]>([]);
  const [salasGuardando, setSalasGuardando] = useState(false);
  const [salasMsg, setSalasMsg] = useState('');
  // Las libres para el dia que tenga puesto el formulario de evento.
  const [salasLibresForm, setSalasLibresForm] = useState<SalaMeet[]>([]);

  // Stickers de Nospi: el catalogo que la gente manda en el chat.
  const [stickersAdmin, setStickersAdmin] = useState<StickerAdmin[]>([]);
  const [packs, setPacks] = useState<PackAdmin[]>([]);
  const [packId, setPackId] = useState<string | null>(null);
  // El paquete elegido, en un ref ademas del estado: cargarStickers se llama
  // despues de subir o borrar y tiene que quedarse donde estaba, pero no debe
  // rehacerse cada vez que cambia el paquete.
  const packElegidoRef = useRef<string | null>(null);
  const [packNuevo, setPackNuevo] = useState('');
  // La tarjeta arranca CERRADA. Con 70 miniaturas era un muro que habia que
  // recorrer entero para llegar a "Guardar Configuracion", que esta justo
  // debajo. Cerrada tampoco pinta los <img>, asi que entrar en Config deja de
  // descargar 70 imagenes que casi nunca se van a mirar.
  // Que secciones de Config estan abiertas. Todas cerradas al entrar.
  const [seccionesAbiertas, setSeccionesAbiertas] = useState<Record<string, boolean>>({});
  const alternarSeccion = (k: string) =>
    setSeccionesAbiertas((prev) => ({ ...prev, [k]: !prev[k] }));
  const [stickersTotal, setStickersTotal] = useState(0);
  const [stickerSubiendo, setStickerSubiendo] = useState(false);
  const [stickerMsg, setStickerMsg] = useState('');
  // Mostrar u ocultar los originales que ya se dividieron en mesas.
  const [verDivididos, setVerDivididos] = useState(false);

  // Dashboard stats
  const [totalEvents, setTotalEvents] = useState(0);
  const [totalUsers, setTotalUsers] = useState(0);
  const [totalAppointments, setTotalAppointments] = useState(0);
  const [activeEvents, setActiveEvents] = useState(0);
  // Data lists
  const [events, setEvents] = useState<Event[]>([]);
  // Reserva abierta o confirmada de cada evento (tablero de la pestana
  // Negocios): event_id -> estado y nombre del negocio. Con esto la lista de
  // eventos muestra si el lugar ya esta reservado o todavia no.
  const [reservaPorEvento, setReservaPorEvento] = useState<Record<string, { estado: string; negocio: string }>>({});
  const cargarReservasEventos = useCallback(async () => {
    const { data, error } = await supabase
      .from('reservas_negocio')
      .select('event_id, estado, negocios(nombre)')
      .in('estado', ['por_contactar', 'contactado', 'confirmado']);
    if (error) { console.error('Error cargando reservas de negocios:', error); return; }
    const m: Record<string, { estado: string; negocio: string }> = {};
    (data || []).forEach((r: any) => { m[r.event_id] = { estado: r.estado, negocio: r.negocios?.nombre || '' }; });
    setReservaPorEvento(m);
  }, []);
  const [eventStatusFilter, setEventStatusFilter] = useState<'published' | 'draft' | 'closed' | 'all'>('published');
  // Filtro de ciudad de la gestion de eventos. Lista vacia = todas las
  // ciudades. Los eventos nacionales salen siempre, se filtre lo que se
  // filtre, porque en esa ciudad tambien se ven.
  const [eventCityFilter, setEventCityFilter] = useState<string[]>([]);
  const [cityFilterOpen, setCityFilterOpen] = useState(false);
  const [cityFilterSearch, setCityFilterSearch] = useState('');
  // Buscador del selector de ciudades del formulario de evento.
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [cityPickerSearch, setCityPickerSearch] = useState('');

  // Las ciudades que la gente busca y no existen YA NO SE MUESTRAN aqui.
  //
  // Se siguen guardando igual: lo apunta utils/ciudadNoEncontrada.ts en la
  // tabla city_search_misses cada vez que alguien escribe una que no esta. Lo
  // que se quito es el recuadro que las listaba al abrir Gestion de eventos
  // --y con el, una consulta de hasta 2000 filas en cada carga del panel--,
  // porque ocupaba la parte de arriba de la pestaña todos los dias para un dato
  // que se consulta de vez en cuando. Se pide cuando haga falta.
  const [eventTypeFilter, setEventTypeFilter] = useState<'all' | 'restaurante' | 'cafe' | 'caminata' | 'bolos' | 'bar' | 'baile' | 'karaoke' | 'rooftop' | 'escape' | 'virtual'>('all');
  const [eventSearch, setEventSearch] = useState('');
  // Orden de la lista de eventos. Por defecto la pestaña "Publicados" arranca en
  // ascendente (los más próximos a venir primero); las demás pestañas en
  // descendente (el más reciente primero). Se ajusta al cambiar de pestaña.
  const [eventSortDesc, setEventSortDesc] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [recurringCustomers, setRecurringCustomers] = useState<any[]>([]);
  const [loadingRecurring, setLoadingRecurring] = useState(false);
  const [showRecurringPanel, setShowRecurringPanel] = useState(false);
  const [userRatingAverages, setUserRatingAverages] = useState<Record<string, { avg: number; count: number }>>({}); 
  const [userPlatformActivity, setUserPlatformActivity] = useState<Record<string, { platform: string; last_seen_at: string; first_seen_at: string }[]>>({});
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  // Ultima foto de usuarios y eventos, para poder rearmar las citas desde un
  // callback de realtime (ahi el estado que se ve es el del momento en que se
  // suscribio, no el de ahora).
  const usersRef = useRef<any[]>([]);
  const eventsRef = useRef<any[]>([]);

  const [paymentAttempts, setPaymentAttempts] = useState<any[]>([]);
  const [reconciling, setReconciling] = useState(false);
  const [reconcileMessage, setReconcileMessage] = useState<string | null>(null);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [eventParticipants, setEventParticipants] = useState<EventParticipant[]>([]);

  // Suscripciones mensuales (para la pestaña "Suscripciones" del admin)
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [subscriptionEvents, setSubscriptionEvents] = useState<any[]>([]);
  const [subscriptionRevenue, setSubscriptionRevenue] = useState<any>(null);
  // Renovaciones agrupadas por mes (YYYY-MM, hora Colombia) y el mes elegido en
  // la tarjeta "Renovaciones del mes". Vacio = el mes en curso.
  const [renovacionesPorMes, setRenovacionesPorMes] = useState<any[]>([]);
  const [mesRenovacionSel, setMesRenovacionSel] = useState<string>('');
  const [subscriptionsLoading, setSubscriptionsLoading] = useState(false);
  const [subscriptionsLoaded, setSubscriptionsLoaded] = useState(false);
  const [expandedSubscriptionId, setExpandedSubscriptionId] = useState<string | null>(null);
  const [subscriptionStatusFilter, setSubscriptionStatusFilter] = useState<string>('all');
  const [subscriptionSearchQuery, setSubscriptionSearchQuery] = useState('');

  // Event attendees modal
  const [showAttendeesModal, setShowAttendeesModal] = useState(false);
  const [selectedEventForAttendees, setSelectedEventForAttendees] = useState<Event | null>(null);
  const [eventAttendees, setEventAttendees] = useState<EventAttendee[]>([]);
  const [loadingAttendees, setLoadingAttendees] = useState(false);
  // Búsqueda dentro del modal de asistentes (por nombre, correo o celular).
  const [attendeeSearch, setAttendeeSearch] = useState('');
  // Solapa del modal de asistentes. Los cancelados van en su propia lista y
  // nunca se mezclan con los confirmados: quien cancela desaparece de la mesa,
  // y verlo ahi solo estorba al armar el grupo.
  const [attendeesTab, setAttendeesTab] = useState<'confirmados' | 'cancelados'>('confirmados');
  const [eventCancelled, setEventCancelled] = useState<any[]>([]);
  // Asistente al que apunto la ultima burbuja de edad. Se resalta unos segundos
  // y se apaga solo: si quedara encendido, la proxima vez que se abre el modal
  // habria una ficha marcada sin que nadie la haya pedido.
  const [asistenteResaltado, setAsistenteResaltado] = useState<string | null>(null);

  // Lleva la lista hasta la persona de esa burbuja y la marca. Limpia el
  // buscador primero, porque si hay un filtro puesto la ficha puede no estar
  // en pantalla y el salto no haria nada.
  const irAlAsistente = useCallback((appointmentId?: string | null) => {
    if (!appointmentId) return;
    setAttendeeSearch('');
    setAsistenteResaltado(appointmentId);
    // Un frame para que la lista termine de re-renderizar sin el filtro.
    requestAnimationFrame(() => {
      document.getElementById(`asistente-${appointmentId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    window.setTimeout(() => {
      setAsistenteResaltado((actual) => (actual === appointmentId ? null : actual));
    }, 2600);
  }, []);

  // Move attendee modal
  const [showMoveAttendeeModal, setShowMoveAttendeeModal] = useState(false);
  const [selectedAttendeeToMove, setSelectedAttendeeToMove] = useState<EventAttendee | null>(null);
  const [targetEventId, setTargetEventId] = useState<string>('');

  // Edit user modal
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  // Borrado definitivo de una persona desde la pestana de Usuarios. Se pide
  // escribir el correo a mano: es la unica accion del panel que no tiene vuelta
  // atras, y un clic por equivocacion borraria a alguien de verdad.
  const [borrarUsuario, setBorrarUsuario] = useState<any | null>(null);
  const [borrarConfirma, setBorrarConfirma] = useState('');
  const [borrando, setBorrando] = useState(false);
  const [borrarError, setBorrarError] = useState<string | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserForm, setEditUserForm] = useState<Record<string, any>>({});
  const [savingUserEdit, setSavingUserEdit] = useState(false);
  const [userEditError, setUserEditError] = useState<string | null>(null);
  const [movingAttendee, setMovingAttendee] = useState(false);

  // Add existing user to event modal
  const [showAddExistingUserModal, setShowAddExistingUserModal] = useState(false);
  const [addUserSearchQuery, setAddUserSearchQuery] = useState('');
  const [addingUserId, setAddingUserId] = useState<string | null>(null);
  const [addUserError, setAddUserError] = useState<string | null>(null);
  const [addUserSuccess, setAddUserSuccess] = useState<string | null>(null);

  // Manual confirmation


  // Event creation/edit modal
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventForm, setEventForm] = useState({
    name: '',
    subtitulo: '',
    name_en: '',
    description_en: '',
    city: '',
    cities: [] as string[],
    nacional: false,
    ocultar_ciudad: false,
    description: '',
    aviso_consumo: '',
    aviso_consumo_en: '',
    type: 'bar',
    date: '',
    time: '',
    location_name: '',
    location_address: '',
    maps_link: '',
    meet_link: '',
    require_gps_verification: true,
    registration_closed_men: false,
    registration_closed_women: false,
    max_participants: 6,
    is_location_revealed: false,
    event_status: 'draft' as 'draft' | 'published' | 'closed',
    price: '',
  });

  // Un evento de Medellin se ve solo en Medellin, pero la ciudad es un dato
  // que la persona declara: nadie verifica donde vive. Esto NO lo impide, solo
  // lo hace visible — se ve la ciudad en rojo al lado del nombre antes de la
  // videollamada, a tiempo para moverlo o devolverle la plata.
  const ciudadNoCoincide = (evento: Event | null | undefined, ciudadPersona: string | null | undefined) => {
    if (!evento || !ciudadPersona) return false;
    if (esNacional(evento)) return false;
    const lista = ciudadesDeEvento(evento);
    if (lista.length === 0) return false;
    return !lista.some((c) => mismaCiudad(c, ciudadPersona));
  };

  // Marca / desmarca una ciudad del evento que se esta creando o editando.
  const toggleCiudadEvento = (nombre: string) => {
    setEventForm((prev) => {
      const actual = prev.cities || [];
      const next = actual.includes(nombre)
        ? actual.filter((c) => c !== nombre)
        : [...actual, nombre];
      return { ...prev, cities: next };
    });
  };

  const [mapsLinkCheck, setMapsLinkCheck] = useState<{ status: 'idle' | 'checking' | 'ok' | 'fail'; lat?: number; lng?: number; error?: string }>({ status: 'idle' });

  // "Link del computador (para el GPS)": campo aparte donde se pega el link largo.
  // Al pegarlo se extraen las coordenadas localmente (sin red) y, si el "Link
  // para mostrar" está vacío, se autollena con un link limpio.
  const [gpsLink, setGpsLink] = useState('');
  const handleGpsLinkChange = (text: string) => {
    setGpsLink(text);
    const t = text.trim();
    if (!t) { setMapsLinkCheck({ status: 'idle' }); return; }
    const g = extractGpsFromLink(t);
    if (!g) { setMapsLinkCheck({ status: 'fail', error: 'sin-coordenadas' }); return; }
    if (!coordsEnColombia(g.lat, g.lng)) { setMapsLinkCheck({ status: 'fail', error: 'fuera-rango', lat: g.lat, lng: g.lng }); return; }
    setMapsLinkCheck({ status: 'ok', lat: g.lat, lng: g.lng });
    setEventForm((prev) => prev.maps_link.trim() ? prev : { ...prev, maps_link: buildCleanMapsLink(g.lat, g.lng, g.name) });
  };

  // Autocompletado de lugares ya usados en eventos anteriores.
  const [showVenueSuggestions, setShowVenueSuggestions] = useState(false);

  // Lista deduplicada de lugares usados en eventos previos. Como `events`
  // viene ordenado por fecha ascendente, la última aparición de cada lugar
  // (la más reciente) es la que queda, y esa es la que sugerimos.
  const knownVenues = useMemo(() => {
    const byName = new Map<string, { location_name: string; location_address: string; maps_link: string; gps_link: string; latitude: number | null; longitude: number | null }>();
    for (const ev of events) {
      const name = (ev.location_name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const prev = byName.get(key);
      byName.set(key, {
        location_name: name,
        location_address: (ev.location_address || '').trim(),
        maps_link: (ev.maps_link || '').trim(),
        // gps_link y coordenadas: se conserva el más reciente que NO esté vacío,
        // para que reusar un lugar traiga su GPS aunque un evento posterior no lo tuviera.
        gps_link: ((ev as any).gps_link || '').trim() || (prev ? prev.gps_link : ''),
        latitude: ((ev as any).latitude ?? null) ?? (prev ? prev.latitude : null),
        longitude: ((ev as any).longitude ?? null) ?? (prev ? prev.longitude : null),
      });
    }
    return Array.from(byName.values());
  }, [events]);

  // Sugerencias que empiezan por lo que se está escribiendo en "Nombre del
  // Lugar". Solo aparecen al escribir (campo vacío = sin lista), se van
  // descartando conforme se agregan letras, y toleran tildes (escribir "cafe"
  // encuentra "Café"). Si el texto coincide exacto con un lugar, queda ese.
  const venueSuggestions = useMemo(() => {
    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    const q = norm(eventForm.location_name || '');
    if (!q) return [];
    return knownVenues.filter(v => norm(v.location_name).startsWith(q)).slice(0, 6);
  }, [knownVenues, eventForm.location_name]);

  const checkMapsLink = async (link: string) => {
    if (!link || !link.trim()) return;
    setMapsLinkCheck({ status: 'checking' });
    try {
      const { data, error } = await supabase.functions.invoke('preview-event-location', {
        body: { maps_link: link },
      });
      if (error || !data || data.success === false) {
        setMapsLinkCheck({ status: 'fail', error: (data && data.error) || error?.message });
        return;
      }
      setMapsLinkCheck({ status: 'ok', lat: data.lat, lng: data.lng });
    } catch (e) {
      setMapsLinkCheck({ status: 'fail', error: e?.message });
    }
  };

  // Event questions management (for specific event)
  // Cada pregunta guarda su id real (si ya existía en la BD), texto y
  // categoría — así, al editar/guardar, solo se toca lo que realmente
  // cambió: no se re-sortea el orden ni se pierde la categoría de las demás.
  type EventQuestionDraft = { id?: string; text: string; category: QuestionCategory; is_pinned?: boolean };
  const [eventQuestions, setEventQuestions] = useState<{
    divertido: EventQuestionDraft[];
    sensual: EventQuestionDraft[];
    atrevido: EventQuestionDraft[];
  }>({
    divertido: [],
    sensual: [],
    atrevido: [],
  });
  const [showEventQuestionsSection, setShowEventQuestionsSection] = useState(false);

  // Question management
  const [showQuestionsModal, setShowQuestionsModal] = useState(false);
  const [questions, setQuestions] = useState<any[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState<'divertido' | 'sensual' | 'atrevido'>('divertido');

  // ── Ranking de preguntas ───────────────────────────────────────────────
  // Cuarta pestana junto a los niveles: la evidencia queda a un clic de donde
  // se podan las preguntas, en vez de en otro sitio del menu.
  const [showRanking, setShowRanking] = useState(false);
  const [ranking, setRanking] = useState<any[]>([]);
  const [rankingLoading, setRankingLoading] = useState(false);
  const [rankOrden, setRankOrden] = useState<'combinado' | 'mejor' | 'peor' | 'mas' | 'menos' | 'mesas'>('combinado');
  const [rankNivel, setRankNivel] = useState('');
  const [rankSoloSolidas, setRankSoloSolidas] = useState(true);

  // Sub-vistas del ranking: el resumen de siempre, el detalle de una noche, y
  // el historial de una pregunta mesa por mesa.
  const [rankVista, setRankVista] = useState<'resumen' | 'evento' | 'pregunta'>('resumen');
  const [eventosDinamica, setEventosDinamica] = useState<any[]>([]);
  const [eventoDetalleId, setEventoDetalleId] = useState<string>('');
  const [eventoDetalle, setEventoDetalle] = useState<any[]>([]);
  // Como termino la noche del evento que se esta viendo en "Por evento".
  const [detalleCierre, setDetalleCierre] = useState<{
    primer_ingreso: string | null;
    inicio_dinamica: string | null; inicio_exacto: boolean;
    fin_dinamica: string | null; fin_exacto: boolean; preguntas: number;
    ultima_presencia: string | null; reportaron: number; total: number;
  } | null>(null);
  const [preguntaHistorialTexto, setPreguntaHistorialTexto] = useState<string>('');
  const [preguntaHistorial, setPreguntaHistorial] = useState<any[]>([]);
  const [detalleCargando, setDetalleCargando] = useState(false);

  const loadEventosDinamica = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_get_events_with_dynamic');
    if (error) { console.error('Error cargando eventos con dinámica:', error); return; }
    setEventosDinamica(data || []);
    if ((data || []).length > 0) {
      setEventoDetalleId(prev => prev || data[0].event_id);
    }
  }, []);

  // Cuando llega la lista de eventos se elige el mas reciente; aqui se carga
  // su detalle, para que la vista no salga vacia esperando un clic.
  useEffect(() => {
    if (rankVista !== 'evento' || !eventoDetalleId) return;
    loadEventoDetalleRef.current?.(eventoDetalleId);
  }, [rankVista, eventoDetalleId]);

  const loadEventoDetalleRef = useRef<((id: string) => void) | null>(null);

  const loadEventoDetalle = useCallback(async (eventId: string) => {
    if (!eventId) return;
    setDetalleCargando(true);
    try {
      const { data, error } = await supabase.rpc('admin_get_event_dynamic_detail', { p_event_id: eventId });
      if (error) { console.error('Error cargando el detalle del evento:', error); setEventoDetalle([]); return; }
      setEventoDetalle(data || []);
      const { data: cierre } = await supabase.rpc('admin_get_cierre_evento', { p_event_id: eventId });
      setDetalleCierre((cierre as any[])?.[0] || null);
    } finally { setDetalleCargando(false); }
  }, []);
  loadEventoDetalleRef.current = loadEventoDetalle;

  const loadPreguntaHistorial = useCallback(async (texto: string) => {
    if (!texto) return;
    setDetalleCargando(true);
    try {
      const { data, error } = await supabase.rpc('admin_get_question_by_event', { p_question_text: texto });
      if (error) { console.error('Error cargando el historial de la pregunta:', error); setPreguntaHistorial([]); return; }
      setPreguntaHistorial(data || []);
    } finally { setDetalleCargando(false); }
  }, []);

  const loadRanking = useCallback(async () => {
    setRankingLoading(true);
    try {
      const { data, error } = await supabase.rpc('admin_get_question_ranking');
      if (error) { console.error('Error cargando el ranking:', error); setRanking([]); return; }
      setRanking(data || []);
    } finally {
      setRankingLoading(false);
    }
  }, []);

  const [newQuestionText, setNewQuestionText] = useState('');
  const [draggedQuestionId, setDraggedQuestionId] = useState<string | null>(null);
  // Buscador (R): filtra en los 3 niveles a la vez sobre allQuestions.
  const [allQuestions, setAllQuestions] = useState<any[]>([]);
  const [questionSearch, setQuestionSearch] = useState('');
  // Ranking de impacto (S): resumen mesas/promedio por texto de pregunta.
  const [questionStats, setQuestionStats] = useState<Map<string, { mesas: number; avg: number }>>(new Map());
  const [rankingMode, setRankingMode] = useState(false);
  // Votación 👍/👎 (U): agregados anónimos por pregunta + ayuda de lectura.
  const [questionVotes, setQuestionVotes] = useState<Map<string, { up: number; down: number; pct: number }>>(new Map());
  const [showMetricsHelp, setShowMetricsHelp] = useState(false);
  // Categorías temáticas (⚔️💭📖🎯): filtro para revisar el banco por tema,
  // y categoría elegida al agregar una pregunta nueva.
  const [categoryFilter, setCategoryFilter] = useState<'all' | QuestionCategory>('all');
  const [newQuestionCategory, setNewQuestionCategory] = useState<QuestionCategory>('opinion');
  // Cupo de preguntas por evento por nivel (Q), leído de app_config.
  const [questionsPerLevel, setQuestionsPerLevel] = useState<{ divertido: number; sensual: number; atrevido: number }>({ divertido: 8, sensual: 8, atrevido: 8 });
  const [qplDraft, setQplDraft] = useState<{ divertido: string; sensual: string; atrevido: string }>({ divertido: '8', sensual: '8', atrevido: '8' });

  // Matches and ratings

  // Realtime monitoring
  const [selectedEventForMonitoring, setSelectedEventForMonitoring] = useState<string | null>(null);
  // "2 h 42 min", "48 min". Se usa en los dos sitios donde se muestra cuanto
  // duro la dinamica.
  const duracionLarga = (desde: string, hasta: string): string | null => {
    const min = Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / 60000);
    if (!Number.isFinite(min) || min <= 0) return null;
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
  };

  // Estado de la dinamica del evento que se esta monitoreando: en que pregunta
  // van ahora mismo. Se consulta aparte de `events` porque esa lista se carga
  // una sola vez y esto cambia solo mientras la mesa juega.
  const [dinamicaViva, setDinamicaViva] = useState<{
    game_phase: string | null;
    current_question_index: number | null;
    // OJO: la buena es current_level. events tiene tambien
    // current_question_level, que NO la escribe nadie (esta NULL en los 31
    // eventos jugados). Por eso el nivel salia vacio.
    current_level: string | null;
    current_question: string | null;
    current_question_started_at: string | null;
    // Quien modera AHORA. El historial completo va aparte (moderadores): este
    // campo solo hace falta para los eventos anteriores al registro, que
    // tienen moderador pero ninguna fila de historial.
    moderator_id: string | null;
  } | null>(null);

  // Turnos de moderador del evento que se monitorea, del mas reciente al mas
  // viejo. El rol puede rotar sin limite durante la dinamica ("Cambiar
  // moderador" no tiene candado), y que rote mucho suele ser la senal de que
  // algo paso: por eso se muestra el historial y no solo el nombre de turno.
  const [moderadores, setModeradores] = useState<Array<{
    user_id: string; nombre: string; desde: string; hasta: string | null;
  }>>([]);

  // Hasta que hora se vio a cada persona EN EL SITIO. Es un PISO: la app solo
  // reporta con la pantalla abierta, asi que si guardan el telefono deja de
  // contar. Nunca dice de mas.
  const [presencia, setPresencia] = useState<Record<string, { checked_in_at: string | null; last_seen_at: string | null }>>({});

  // Cierre del evento que se monitorea: a que hora acabo la dinamica.
  const [cierreVivo, setCierreVivo] = useState<{
    primer_ingreso: string | null;
    inicio_dinamica: string | null; inicio_exacto: boolean;
    fin_dinamica: string | null; fin_exacto: boolean; preguntas: number;
    ultima_presencia: string | null; reportaron: number; total: number;
  } | null>(null);

  // Se refresca sola cada 10 s mientras se esta mirando "En Vivo" con un evento
  // elegido. Durante el evento la mesa avanza de pregunta sin que nadie toque
  // el admin; obligar a recargar seria justo lo contrario de "en vivo".
  useEffect(() => {
    // Se limpia SIEMPRE que cambia el evento elegido, no solo al salir. Si no,
    // los datos del evento anterior se quedan en pantalla hasta que vuelven las
    // consultas del nuevo, y el admin ve el moderador (o la pregunta en curso)
    // de un evento debajo del nombre de otro. En una pantalla cuyo trabajo es
    // decir quien tiene el microfono ahora, mostrar al de otra mesa es peor que
    // no mostrar nada.
    setDinamicaViva(null);
    setPresencia({});
    setCierreVivo(null);
    setModeradores([]);
    if (currentView !== 'realtime' || !selectedEventForMonitoring) return;
    let vivo = true;
    const leer = async () => {
      const { data } = await supabase
        .from('events')
        .select('game_phase, current_question_index, current_level, current_question, current_question_started_at, moderator_id')
        .eq('id', selectedEventForMonitoring)
        .maybeSingle();
      if (vivo && data) setDinamicaViva(data as any);

      const { data: mods } = await supabase.rpc('admin_get_moderadores', {
        p_event_id: selectedEventForMonitoring,
      });
      if (vivo) setModeradores((mods as any[]) || []);

      const { data: pres } = await supabase.rpc('admin_get_presencia', {
        p_event_id: selectedEventForMonitoring,
      });
      if (vivo && pres) {
        const mapa: Record<string, any> = {};
        (pres as any[]).forEach(r => { mapa[r.user_id] = r; });
        setPresencia(mapa);
      }

      const { data: cierre } = await supabase.rpc('admin_get_cierre_evento', {
        p_event_id: selectedEventForMonitoring,
      });
      if (vivo) setCierreVivo((cierre as any[])?.[0] || null);
    };
    leer();
    const id = setInterval(leer, 10000);
    return () => { vivo = false; clearInterval(id); };
  }, [currentView, selectedEventForMonitoring]);

  // Refresco manual del admin: al estar instalado como app desde Safari no hay
  // barra del navegador ni boton de recargar, asi que hace falta uno propio.
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshAt, setLastRefreshAt] = useState<Date | null>(null);


  // Muro de "En vivo": todos los eventos que estan corriendo a la misma hora.
  // Antes habia que cambiar el selector uno por uno para saber cual ya habia
  // arrancado, justo en el rato de mas afan (tres videollamadas a las 9, o un
  // cafe partido en dos mesas). La RPC los trae en UNA consulta con su resumen
  // ya calculado: pedir cuatro consultas por evento cada diez segundos ponia
  // lento el panel justo cuando mas se necesita.
  const [eventosEnVivo, setEventosEnVivo] = useState<any[]>([]);
  const [buscadorAbierto, setBuscadorAbierto] = useState(false);

  useEffect(() => {
    if (currentView !== 'realtime') { setEventosEnVivo([]); return; }
    let vivo = true;
    const leer = async () => {
      const { data, error } = await supabase.rpc('admin_get_panel_en_vivo');
      if (error) { console.warn('Error cargando eventos en vivo', error); return; }
      if (vivo) setEventosEnVivo((data as any[]) || []);
    };
    leer();
    const id = setInterval(leer, 10000);
    return () => { vivo = false; clearInterval(id); };
  }, [currentView]);

  const [declinedPayments, setDeclinedPayments] = useState<any[]>([]);
  const [loadingDeclinedPayments, setLoadingDeclinedPayments] = useState(false);

  // NEW: Event configuration modal
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [selectedEventForConfig, setSelectedEventForConfig] = useState<Event | null>(null);
  // Visor de preguntas REALES asignadas a un evento específico (con categoría):
  // distinto del editor de preguntas custom — esto solo lee lo que ya quedó
  // guardado en event_questions para ese event_id.
  const [showEventQuestionsViewer, setShowEventQuestionsViewer] = useState(false);
  const [eventAssignedQuestions, setEventAssignedQuestions] = useState<any[]>([]);
  const [loadingEventAssignedQuestions, setLoadingEventAssignedQuestions] = useState(false);
    // NEW: Event chat viewer (admin)
  const [showEventChatModal, setShowEventChatModal] = useState(false);
  const [eventConversations, setEventConversations] = useState<AdminEventConversation[]>([]);
  const [eventConversationsLoading, setEventConversationsLoading] = useState(false);
  const [activeEventConversationId, setActiveEventConversationId] = useState<string | null>(null);
  const [eventChatMessages, setEventChatMessages] = useState<AdminChatMessage[]>([]);
  const [eventChatMessagesLoading, setEventChatMessagesLoading] = useState(false);
  const [eventChatDraft, setEventChatDraft] = useState('');
  const [eventChatSending, setEventChatSending] = useState(false);

  // ── Moderación: visor global de chats privados y matches (solo admin)
  const [moderationTab, setModerationTab] = useState<'grupos' | 'canales' | 'chats' | 'matches' | 'feedback' | 'retenidos' | 'whatsapp'>('grupos');

  // Chats grupales de todos los eventos, en un solo lugar. Antes solo se podian
  // ver entrando evento por evento desde Gestion de eventos.
  const [groupChats, setGroupChats] = useState<any[]>([]);
  const [groupChatsLoading, setGroupChatsLoading] = useState(false);
  const [activeGroupChatId, setActiveGroupChatId] = useState<string | null>(null);
  const [groupChatMessages, setGroupChatMessages] = useState<any[]>([]);
  const [groupChatDraft, setGroupChatDraft] = useState('');
  const [sendingGroupChat, setSendingGroupChat] = useState(false);

  // Id del admin logueado (para pintar sus mensajes a la derecha) y un indice
  // de usuarios por id (para mostrar el nombre de quien escribio).
  const [adminUserId, setAdminUserId] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setAdminUserId(data?.user?.id ?? null));
  }, []);
  const usersById = useMemo(() => {
    const map: Record<string, any> = {};
    for (const u of users || []) map[u.id] = u;
    return map;
  }, [users]);

  // ── Canales (global y por evento) ────────────────────────────────────────
  const [channels, setChannels] = useState<any[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [channelMessages, setChannelMessages] = useState<any[]>([]);
  const [channelDraft, setChannelDraft] = useState('');
  const [sendingChannel, setSendingChannel] = useState(false);
  const [channelEventPicker, setChannelEventPicker] = useState('');
  // Quién vio cada mensaje del canal. "Visto" = abrió el chat después de que
  // se publicó el mensaje (la app guarda last_read_at por persona y chat).
  const [readersModal, setReadersModal] = useState<{ messageId: string; content: string; rows: any[] } | null>(null);
  const [readersLoading, setReadersLoading] = useState(false);

  const abrirVistos = async (messageId: string, content: string) => {
    setReadersLoading(true);
    setReadersModal({ messageId, content, rows: [] });
    const { data, error } = await supabase.rpc('admin_get_message_readers', { p_message_id: messageId });
    setReadersLoading(false);
    if (error) { window.alert('No se pudo cargar quién lo vio: ' + error.message); setReadersModal(null); return; }
    setReadersModal({ messageId, content, rows: (data as any[]) || [] });
  };

  // Copiar una conversacion entera al portapapeles.
  //
  // Para que sirve: pegar un pedazo de chat en un correo, en un WhatsApp o
  // guardarlo como prueba de lo que se dijo. Antes tocaba seleccionar con el
  // mouse, y en estas listas la seleccion se rompe con cada burbuja.
  //
  // Sale en texto plano con fecha, hora y nombre por renglon, que es lo que se
  // lee bien pegado en cualquier lado:
  //   [17 sep, 07:30] Equipo Nospi: Hola a todos...
  const [copiado, setCopiado] = useState<string | null>(null);

  const copiarAlPortapapeles = useCallback(async (texto: string, etiqueta: string) => {
    try {
      // navigator.clipboard no existe en http ni en navegadores viejos; el
      // textarea invisible con execCommand es el respaldo de toda la vida.
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
      } else {
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiado(etiqueta);
      setTimeout(() => setCopiado(null), 2200);
    } catch (e) {
      window.alert('No se pudo copiar. Puede que el navegador lo esté bloqueando.');
    }
  }, []);

  // Menu de UN mensaje suelto: se abre al hacer clic sobre la burbuja, en
  // cualquiera de los chats del panel (canal, grupo, moderacion, evento).
  //
  // Desde aca se copia, se oculta o se elimina el mensaje que se toco. El
  // boton de arriba que copiaba la conversacion ENTERA se quito: no se usaba
  // y esto es lo que hacia falta.
  const [menuMensaje, setMenuMensaje] = useState<
    { id: string; autor: string; content: string; created_at: string; hidden: boolean; sender_id: string | null } | null
  >(null);
  const [ocultando, setOcultando] = useState(false);
  // Texto del mensaje mientras se edita desde el menu (null = no se esta
  // editando). Solo los mensajes de Nospi: los de la cuenta con la que se
  // entro al panel y los de "Equipo Nospi". Lo de los usuarios no se reescribe.
  const [textoEdicionAdmin, setTextoEdicionAdmin] = useState<string | null>(null);
  const [guardandoEdicionAdmin, setGuardandoEdicionAdmin] = useState(false);

  const abrirMenuMensaje = useCallback(
    (m: { id: string; content?: string | null; created_at: string; hidden_at?: string | null; sender_id?: string | null }, autor: string) => {
      setTextoEdicionAdmin(null);
      setMenuMensaje({
        id: m.id,
        autor,
        content: m.content || '',
        created_at: m.created_at,
        hidden: !!m.hidden_at,
        sender_id: m.sender_id || null,
      });
    },
    [],
  );


  const fechaCorta = (v: any) => {
    try {
      return new Date(v).toLocaleString('es-CO', {
        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
      });
    } catch { return ''; }
  };

  // mensajes -> texto. nombreDe cambia segun el panel porque cada uno guarda el
  // nombre en un sitio distinto (unos traen sender_name, otros hay que buscarlo
  // en usersById).
  const armarTextoChat = useCallback(
    (titulo: string, mensajes: any[], nombreDe: (m: any) => string) => {
      const cuerpo = (mensajes || []).map((m) => {
        const adjunto = m.media_kind ? `[${m.media_kind}] ` : '';
        const encuesta = m.poll_id ? '[encuesta] ' : '';
        const texto = (m.content || '').trim();
        return `[${fechaCorta(m.created_at)}] ${nombreDe(m)}: ${adjunto}${encuesta}${texto}`;
      }).join('\n');
      return `${titulo}\n${'─'.repeat(40)}\n${cuerpo}\n`;
    },
    [],
  );

  const loadChannels = useCallback(async () => {
    setChannelsLoading(true);
    try {
      const { data, error } = await supabase.rpc('admin_get_channels');
      if (error) {
        console.error('Error cargando canales:', error);
      } else {
        setChannels(data || []);
      }
    } finally {
      setChannelsLoading(false);
    }
  }, []);

  // loadPollResults se define mas abajo; el ref evita el orden de declaracion.
  const loadPollResultsRef = useRef<((msgs: any[]) => void) | null>(null);
  // Lo mismo con signChatMedia: los visores de canales y grupos se declaran
  // antes que ella, y sin esto habria que reordenar medio archivo.
  const signChatMediaRef = useRef<((msgs: AdminChatMessage[] | null) => void) | null>(null);

  const loadChannelMessages = useCallback(async (conversationId: string) => {
    const { data, error } = await supabase
      .from('chat_messages')
      .select('id, sender_id, content, created_at, is_system, media_path, media_kind, media_mime, media_duration, media_expired, poll_id, hidden_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (error) { console.error('Error cargando mensajes del canal:', error); return; }
    setChannelMessages(data || []);
    signChatMediaRef.current?.(data as any);
    loadPollResultsRef.current?.(data || []);
  }, []);

  const sendChannelMessage = async () => {
    const text = channelDraft.trim();
    if (!text || !activeChannelId || sendingChannel) return;
    setSendingChannel(true);
    try {
      const { data: sess } = await supabase.auth.getUser();
      const { error } = await supabase.from('chat_messages').insert({
        conversation_id: activeChannelId,
        sender_id: sess?.user?.id,
        content: text,
      });
      if (error) { window.alert('No se pudo enviar: ' + error.message); return; }
      setChannelDraft('');
      await loadChannelMessages(activeChannelId);
      loadChannels();
    } finally {
      setSendingChannel(false);
    }
  };

  // Interruptor: permitir o no que la gente responda en el canal.
  const toggleChannelReplies = async (conversationId: string, open: boolean) => {
    const { error } = await supabase.rpc('admin_set_channel_replies', {
      p_conversation_id: conversationId,
      p_open: open,
    });
    if (error) { window.alert('No se pudo cambiar: ' + error.message); return; }
    loadChannels();
  };

  // Crea el canal global (si no existe) o el canal de avisos de un evento.
  const createChannel = async (eventId?: string) => {
    const fn = eventId ? 'admin_ensure_event_channel' : 'admin_ensure_global_channel';
    const args = eventId ? { p_event_id: eventId } : {};
    const { data, error } = await supabase.rpc(fn, args as any);
    if (error) { window.alert('No se pudo crear el canal: ' + error.message); return; }
    await loadChannels();
    if (data) { setActiveChannelId(data as string); loadChannelMessages(data as string); }
  };

  // ── Encuestas y calificaciones dentro de un canal ────────────────────────
  // Se responden aunque el canal este en solo lectura: lo unico que se exige
  // es pertenecer a la conversacion.
  const [pollResults, setPollResults] = useState<Record<string, any>>({});
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [pollKind, setPollKind] = useState<'choice' | 'rating'>('choice');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAnonymous, setPollAnonymous] = useState(false);
  const [pollSaving, setPollSaving] = useState(false);
  const [pollVotersOpen, setPollVotersOpen] = useState<string | null>(null);

  // Carga (o recarga) los resultados de las encuestas que aparecen en un hilo.
  const loadPollResults = useCallback(async (msgs: any[]) => {
    const ids = Array.from(new Set((msgs || []).map(m => m.poll_id).filter(Boolean)));
    if (ids.length === 0) return;
    const settled = await Promise.all(
      ids.map(id => supabase.rpc('get_poll_results', { p_poll_id: id }))
    );
    setPollResults(prev => {
      const next = { ...prev };
      settled.forEach((r, i) => { if (!r.error && r.data) next[ids[i] as string] = r.data; });
      return next;
    });
  }, []);

  loadPollResultsRef.current = loadPollResults;

  const resetPollForm = () => {
    setPollKind('choice');
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollAnonymous(false);
  };

  const createPoll = async () => {
    if (!activeChannelId || pollSaving) return;
    const question = pollQuestion.trim();
    if (!question) { window.alert('Escribe la pregunta.'); return; }
    const opts = pollOptions.map(o => o.trim()).filter(Boolean);
    if (pollKind === 'choice' && opts.length < 2) {
      window.alert('Una encuesta de opciones necesita al menos 2 opciones.');
      return;
    }
    setPollSaving(true);
    try {
      const { error } = await supabase.rpc('admin_create_poll', {
        p_conversation_id: activeChannelId,
        p_kind: pollKind,
        p_question: question,
        p_options: pollKind === 'choice' ? opts : [],
        p_anonymous: pollAnonymous,
      });
      if (error) { window.alert('No se pudo publicar: ' + error.message); return; }
      setPollModalOpen(false);
      resetPollForm();
      await loadChannelMessages(activeChannelId);
      loadChannels();
    } finally {
      setPollSaving(false);
    }
  };

  const setPollClosed = async (pollId: string, closed: boolean) => {
    const { error } = await supabase.rpc('admin_set_poll_closed', { p_poll_id: pollId, p_closed: closed });
    if (error) { window.alert('No se pudo cambiar: ' + error.message); return; }
    const { data } = await supabase.rpc('get_poll_results', { p_poll_id: pollId });
    if (data) setPollResults(prev => ({ ...prev, [pollId]: data }));
  };

  const loadGroupChats = useCallback(async () => {
    setGroupChatsLoading(true);
    try {
      const { data, error } = await supabase.rpc('admin_get_all_group_chats');
      if (error) {
        console.error('Error cargando chats grupales:', error);
        window.alert('No se pudieron cargar los chats grupales: ' + error.message);
      } else {
        setGroupChats(data || []);
      }
    } finally {
      setGroupChatsLoading(false);
    }
  }, []);

  const loadGroupChatMessages = useCallback(async (conversationId: string) => {
    const { data, error } = await supabase
      .from('chat_messages')
      .select('id, sender_id, content, created_at, is_system, media_path, media_kind, media_mime, media_duration, media_expired')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (error) { console.error('Error cargando mensajes:', error); return; }
    setGroupChatMessages(data || []);
    signChatMediaRef.current?.(data as any);
  }, []);

  const sendGroupChatMessage = async () => {
    const text = groupChatDraft.trim();
    if (!text || !activeGroupChatId || sendingGroupChat) return;
    setSendingGroupChat(true);
    try {
      const { data: sess } = await supabase.auth.getUser();
      const { error } = await supabase.from('chat_messages').insert({
        conversation_id: activeGroupChatId,
        sender_id: sess?.user?.id,
        content: text,
      });
      if (error) {
        window.alert('No se pudo enviar: ' + error.message);
        return;
      }
      setGroupChatDraft('');
      await loadGroupChatMessages(activeGroupChatId);
      loadGroupChats();
    } finally {
      setSendingGroupChat(false);
    }
  };

  // Evaluaciones de fin de dinamica (event_feedback): que opino la gente del
  // evento y de la app. Antes no se veian en ninguna parte del admin.
  const [feedbackRows, setFeedbackRows] = useState<any[]>([]);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackEventFilter, setFeedbackEventFilter] = useState<string>('all');

  const loadFeedback = async () => {
    setFeedbackLoading(true);
    try {
      const { data, error } = await supabase.rpc('admin_event_feedback_report');
      if (error) {
        console.error('Error cargando evaluaciones:', error);
        window.alert('No se pudieron cargar las evaluaciones: ' + error.message);
      } else {
        setFeedbackRows(data || []);
      }
    } catch (e: any) {
      console.error('loadFeedback error:', e);
    } finally {
      setFeedbackLoading(false);
    }
  };
  const [allDirectConvos, setAllDirectConvos] = useState<AdminDirectConversation[]>([]);
  const [allDirectConvosLoading, setAllDirectConvosLoading] = useState(false);
  const [allMatches, setAllMatches] = useState<AdminMatch[]>([]);
  const [allMatchesLoading, setAllMatchesLoading] = useState(false);
  const [activeModConvId, setActiveModConvId] = useState<string | null>(null);
  const [modMessages, setModMessages] = useState<AdminChatMessage[]>([]);
  // Enlaces firmados de los adjuntos del chat, por ruta en el bucket.
  const [chatMediaUrls, setChatMediaUrls] = useState<Record<string, string>>({});
  const [modMessagesLoading, setModMessagesLoading] = useState(false);
  const [zoomedPhoto, setZoomedPhoto] = useState<string | null>(null);

  // Al abrir un chat, arrancar abajo del todo: lo que importa es lo ultimo
  // que se dijo, no lo primero. Antes tocaba bajar a mano cada vez.
  //
  // Se engancha a onContentSizeChange en vez de a un useEffect: el alto real
  // de la lista se conoce cuando el contenido ya se midio, y ahi es cuando
  // scrollToEnd cae en el sitio correcto. De paso sigue a los mensajes nuevos.
  const refChatCanal = useRef<ScrollView | null>(null);
  const refChatGrupo = useRef<ScrollView | null>(null);
  const refChatMod = useRef<ScrollView | null>(null);
  const refChatEvento = useRef<ScrollView | null>(null);
  const irAlFinal = useCallback((ref: React.MutableRefObject<ScrollView | null>) => {
    ref.current?.scrollToEnd({ animated: false });
  }, []);

  // Ocultar deja el mensaje visible SOLO para quien lo escribio (y para los
  // admins, para poder revisarlo). El resto del chat deja de verlo, y tampoco
  // les aparece como ultima linea ni les suma al globo de no leidos.
  // Es reversible: el mismo boton lo vuelve a mostrar.
  //
  // Va aca abajo y no junto al resto del menu porque necesita los setters de
  // las tres listas de mensajes, que se declaran a esta altura.
  const alternarOculto = useCallback(async () => {
    if (!menuMensaje) return;
    setOcultando(true);
    const { error } = await supabase.rpc('admin_set_message_hidden', {
      p_message_id: menuMensaje.id,
      p_hidden: !menuMensaje.hidden,
    });
    setOcultando(false);
    if (error) {
      window.alert('No se pudo cambiar el mensaje: ' + error.message);
      return;
    }
    const nuevo = !menuMensaje.hidden ? new Date().toISOString() : null;
    const marcar = (arr: any[]) => arr.map((x) => (x.id === menuMensaje.id ? { ...x, hidden_at: nuevo } : x));
    setChannelMessages((prev) => marcar(prev));
    setModMessages((prev) => marcar(prev) as AdminChatMessage[]);
    setEventChatMessages((prev) => marcar(prev) as AdminChatMessage[]);
    setMenuMensaje(null);
  }, [menuMensaje]);

  // Eliminar borra el mensaje para TODOS, incluida la persona que lo escribio
  // — a diferencia de ocultar, donde el autor lo sigue viendo. Por eso pide
  // confirmacion: no hay boton para devolverlo desde el panel.
  // Editar un mensaje de Nospi, sin limite de tiempo para admins: es la misma
  // funcion que usa la app (editar_mi_mensaje), que valida que sea propio o de
  // "Equipo Nospi". Si el canal se traduce, el ingles se rehace solo.
  const MENSAJE_SISTEMA_ID = '00000000-0000-0000-0000-000000000099';
  const esMensajeDeNospi = !!menuMensaje && !!menuMensaje.sender_id
    && (menuMensaje.sender_id === adminUserId || menuMensaje.sender_id === MENSAJE_SISTEMA_ID);
  const guardarEdicionAdmin = useCallback(async () => {
    if (!menuMensaje || textoEdicionAdmin === null) return;
    const nuevo = textoEdicionAdmin.trim();
    if (!nuevo) { window.alert('El mensaje no puede quedar vacío.'); return; }
    if (nuevo === (menuMensaje.content || '').trim()) { setTextoEdicionAdmin(null); setMenuMensaje(null); return; }
    setGuardandoEdicionAdmin(true);
    const { error } = await supabase.rpc('editar_mi_mensaje', { p_id: menuMensaje.id, p_contenido: nuevo });
    setGuardandoEdicionAdmin(false);
    if (error) { window.alert('No se pudo editar: ' + error.message); return; }
    const cambiar = (arr: any[]) => arr.map((x) => (x.id === menuMensaje.id ? { ...x, content: nuevo, edited_at: new Date().toISOString() } : x));
    setChannelMessages((prev) => cambiar(prev));
    setModMessages((prev) => cambiar(prev) as AdminChatMessage[]);
    setEventChatMessages((prev) => cambiar(prev) as AdminChatMessage[]);
    setTextoEdicionAdmin(null);
    setMenuMensaje(null);
  }, [menuMensaje, textoEdicionAdmin]);

  const [eliminando, setEliminando] = useState(false);
  const eliminarMensaje = useCallback(async () => {
    if (!menuMensaje) return;
    const ok = window.confirm(
      `¿Eliminar este mensaje de ${menuMensaje.autor}?\n\n` +
      `"${(menuMensaje.content || '').slice(0, 140)}"\n\n` +
      'Desaparece para todos, incluida la persona que lo escribió.',
    );
    if (!ok) return;
    setEliminando(true);
    const { error } = await supabase.rpc('admin_delete_message', { p_id: menuMensaje.id });
    setEliminando(false);
    if (error) { window.alert('No se pudo eliminar: ' + error.message); return; }
    const quitar = (arr: any[]) => arr.filter((x) => x.id !== menuMensaje.id);
    setChannelMessages((prev) => quitar(prev));
    setModMessages((prev) => quitar(prev) as AdminChatMessage[]);
    setEventChatMessages((prev) => quitar(prev) as AdminChatMessage[]);
    setMenuMensaje(null);
  }, [menuMensaje]);

  // Bandeja de mensajes que el filtro retuvo y esperan tu visto bueno.
  const [retenidos, setRetenidos] = useState<any[]>([]);
  const [retenidosCargando, setRetenidosCargando] = useState(false);
  const cargarRetenidos = useCallback(async () => {
    setRetenidosCargando(true);
    const { data, error } = await supabase.rpc('admin_mensajes_retenidos');
    if (error) console.error('Admin: error cargando retenidos', error);
    setRetenidos((data as any[]) || []);
    setRetenidosCargando(false);
  }, []);

  const resolverRetenido = useCallback(async (id: string, aprobar: boolean) => {
    const { error } = await supabase.rpc('admin_aprobar_mensaje', { p_id: id, p_aprobar: aprobar });
    if (error) { window.alert('No se pudo: ' + error.message); return; }
    setRetenidos((prev) => prev.filter((r) => r.id !== id));
  }, []);

  // Tercera salida, ademas de publicar y eliminar: el mensaje sale de la
  // bandeja y queda oculto para el grupo, pero su autor lo sigue viendo igual
  // que siempre. No pide confirmacion porque se deshace desde el menu del
  // mensaje dentro del chat, a diferencia de eliminar.
  const ocultarRetenido = useCallback(async (id: string) => {
    const { error } = await supabase.rpc('admin_ocultar_retenido', { p_id: id });
    if (error) { window.alert('No se pudo ocultar: ' + error.message); return; }
    setRetenidos((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const eliminarRetenido = useCallback(async (id: string, autor: string) => {
    if (!window.confirm(`¿Eliminar definitivamente el mensaje de ${autor}?`)) return;
    const { error } = await supabase.rpc('admin_delete_message', { p_id: id });
    if (error) { window.alert('No se pudo eliminar: ' + error.message); return; }
    setRetenidos((prev) => prev.filter((r) => r.id !== id));
  }, []);

  // Se cargan al entrar al panel, no al abrir la pestaña: el contador tiene
  // que verse en el boton apenas entras, o no te enterarias de que hay algo
  // esperando.
  useEffect(() => { cargarRetenidos(); }, [cargarRetenidos]);

  const loadAllDirectConversations = useCallback(async () => {
    setAllDirectConvosLoading(true);
    const { data, error } = await supabase.rpc('admin_get_all_direct_conversations');
    if (error) { console.error('Admin: error cargando chats privados', error); setAllDirectConvos([]); }
    else setAllDirectConvos((data as AdminDirectConversation[]) || []);
    setAllDirectConvosLoading(false);
  }, []);

  // Sub-vista dentro de Matches: correspondidos vs sin corresponder.
  const [matchesView, setMatchesView] = useState<'mutuos' | 'unilaterales'>('mutuos');
  const [unmatched, setUnmatched] = useState<any[]>([]);
  const [unmatchedLoading, setUnmatchedLoading] = useState(false);

  const loadUnmatched = useCallback(async () => {
    setUnmatchedLoading(true);
    try {
      const { data, error } = await supabase.rpc('admin_get_unmatched_affinity');
      if (error) {
        console.error('Error cargando afinidades sin corresponder:', error);
        window.alert('No se pudieron cargar: ' + error.message);
      } else {
        setUnmatched(data || []);
      }
    } finally {
      setUnmatchedLoading(false);
    }
  }, []);

  const loadAllMatches = useCallback(async () => {
    setAllMatchesLoading(true);
    const { data, error } = await supabase.rpc('admin_get_all_matches');
    if (error) { console.error('Admin: error cargando matches', error); setAllMatches([]); }
    else setAllMatches((data as AdminMatch[]) || []);
    setAllMatchesLoading(false);
  }, []);

  // Pide los enlaces firmados de los adjuntos de una tanda de mensajes. Sin
  // esto las fotos no cargan: el bucket es privado.
  const signChatMedia = useCallback(async (msgs: AdminChatMessage[] | null) => {
    // Se excluyen los GIFs (ya traen enlace publico) y los caducados, cuyo
    // archivo ya no existe: pedir su firma era una peticion condenada a fallar
    // que dejaba la burbuja en "cargando..." para siempre.
    const paths = Array.from(
      new Set(
        (msgs || [])
          .filter((m) => !m.media_expired && !esEnlaceDirecto(m.media_path))
          .map((m) => m.media_path)
          .filter(Boolean) as string[]
      )
    );
    if (paths.length === 0) return;
    const { data, error } = await supabase.storage
      .from(CHAT_MEDIA_BUCKET)
      .createSignedUrls(paths, CHAT_MEDIA_TTL_SECONDS);
    if (error) { console.error('Admin: error firmando adjuntos del chat', error); return; }
    setChatMediaUrls((prev) => {
      const next = { ...prev };
      (data || []).forEach((item: any) => {
        if (item?.path && item?.signedUrl) next[item.path] = item.signedUrl;
      });
      return next;
    });
  }, []);

  useEffect(() => { signChatMediaRef.current = signChatMedia; }, [signChatMedia]);

  // Baja el archivo como blob (el enlace firmado es de otro origen, asi que el
  // atributo download no basta) y lo guarda, o lo pasa a la hoja de compartir
  // del navegador cuando existe.
  const downloadChatMedia = async (url: string, filename: string, compartir: boolean) => {
    try {
      const blob = await (await fetch(url)).blob();
      const nav: any = navigator;
      if (compartir && nav?.canShare && typeof File !== 'undefined') {
        const file = new File([blob], filename, { type: blob.type });
        if (nav.canShare({ files: [file] })) {
          await nav.share({ files: [file] });
          return;
        }
      }
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
    } catch (e: any) {
      const msg = String(e?.message || '');
      if (!/abort|cancel/i.test(msg)) window.alert('No se pudo descargar el archivo: ' + msg);
    }
  };

  // Pinta el adjunto de un mensaje dentro de la burbuja del panel.
  //
  // La idea es poder MODERAR sin descargar: la foto se ve, el video y la nota
  // de voz se reproducen ahi mismo. Antes solo habia rama de foto y video, asi
  // que una nota de voz caia en la de foto y salia una imagen rota.
  const renderChatMedia = (msg: AdminChatMessage) => {
    if (!msg.media_path) return null;

    // El archivo ya se borro (las fotos y videos duran un mes). Se dice, en vez
    // de dejar la burbuja esperando un enlace que no va a llegar.
    if (msg.media_expired) {
      return (
        <Text style={{ fontSize: 12, color: '#9CA3AF', marginBottom: 4, fontStyle: 'italic' }}>
          🗑️ El archivo ya caducó y se borró del servidor
        </Text>
      );
    }

    // Los GIFs vienen con enlace publico de GIPHY: se usan sin firmar.
    const url = esEnlaceDirecto(msg.media_path)
      ? msg.media_path
      : chatMediaUrls[msg.media_path];
    if (!url) {
      return (
        <Text style={{ fontSize: 12, color: '#9CA3AF', marginBottom: 4 }}>
          {msg.media_kind === 'video' ? '🎥 Video (cargando...)'
            : msg.media_kind === 'audio' ? '🎤 Nota de voz (cargando...)'
            : '📷 Foto (cargando...)'}
        </Text>
      );
    }
    const filename = (msg.media_path || '').split('/').pop()
      || (msg.media_kind === 'video' ? 'video.mp4'
        : msg.media_kind === 'audio' ? 'nota-de-voz.m4a'
        : 'foto.jpg');
    const acciones = (
      <View style={{ flexDirection: 'row', gap: 14, marginBottom: 6 }}>
        <TouchableOpacity onPress={() => downloadChatMedia(url, filename, false)}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#6B21A8' }}>Descargar</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => downloadChatMedia(url, filename, true)}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#6B21A8' }}>Compartir</Text>
        </TouchableOpacity>
      </View>
    );
    // Nota de voz: el reproductor del navegador basta y trae barra, volumen y
    // velocidad. Al lado va la duracion, para saber si son 5 segundos o 2 min
    // antes de darle play.
    if (msg.media_kind === 'audio') {
      const dur = duracionCorta(msg.media_duration);
      return (
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            {React.createElement('audio', {
              src: url,
              controls: true,
              preload: 'metadata',
              style: { height: 34, width: 230, display: 'block' },
            })}
            {!!dur && <Text style={{ fontSize: 11, fontWeight: '700', color: '#6B7280' }}>{dur}</Text>}
          </View>
          {acciones}
        </View>
      );
    }

    if (msg.media_kind === 'video') {
      return (
        <View>
          {React.createElement('video', {
            src: url,
            controls: true,
            style: { width: 220, borderRadius: 10, backgroundColor: '#000', marginBottom: 6, display: 'block' },
          })}
          {acciones}
        </View>
      );
    }
    return (
      <View>
        <TouchableOpacity onPress={() => setZoomedPhoto(url)} activeOpacity={0.9}>
          <Image source={{ uri: url }} style={{ width: 220, height: 220, borderRadius: 10, marginBottom: 6 }} resizeMode="cover" />
        </TouchableOpacity>
        {acciones}
      </View>
    );
  };

  const loadModMessages = useCallback(async (conversationId: string) => {
    setModMessagesLoading(true);
    const { data, error } = await supabase.rpc('admin_get_conversation_messages', { p_conversation_id: conversationId });
    if (error) { console.error('Admin: error cargando mensajes (moderación)', error); setModMessages([]); }
    else {
      setModMessages((data as AdminChatMessage[]) || []);
      signChatMedia(data as AdminChatMessage[]);
    }
    setModMessagesLoading(false);
  }, [signChatMedia]);

  useEffect(() => {
    if (activeModConvId) loadModMessages(activeModConvId);
    else setModMessages([]);
  }, [activeModConvId, loadModMessages]);
// Envío masivo de WhatsApp de confirmación: uno por uno (el navegador móvil
  // bloquea varias pestañas si se abren todas de una), por eso mostramos un
  // modal con un botón individual por persona pendiente.
  const [bulkWhatsAppPending, setBulkWhatsAppPending] = useState<Appointment[] | null>(null);
  // Envío masivo de WhatsApp a pagos declinados: mismo motivo — uno por uno
  // en vez de abrir todas las pestañas de golpe (se bloquean en móvil).
  const [bulkDeclinedPending, setBulkDeclinedPending] = useState<any[] | null>(null);
  // Recordatorios de evento (48h / mismo día): mismo motivo que arriba — uno
  // por uno en vez de abrir todas las pestañas de golpe.
  const [reminderWhatsAppModal, setReminderWhatsAppModal] = useState<{ list: Appointment[]; kind: '48h' | 'sameday' } | null>(null);
  const buildReminderLinkForModal = (a: Appointment) => {
    if (!reminderWhatsAppModal || !selectedEventForConfig) return '';
    return reminderWhatsAppModal.kind === '48h'
    ? buildEventReminderWhatsAppLink(a.users.phone, a.users.name, selectedEventForConfig.name, selectedEventForConfig.date, selectedEventForConfig.time, selectedEventForConfig.is_location_revealed, selectedEventForConfig.location_name, selectedEventForConfig.location_address, selectedEventForConfig.maps_link, selectedEventForConfig.type)
      : buildSameDayWhatsAppLink(a.users.phone, a.users.name, selectedEventForConfig.name, selectedEventForConfig.time, selectedEventForConfig.location_name, selectedEventForConfig.location_address, selectedEventForConfig.maps_link, selectedEventForConfig.type);
  };

  const loadEventConversations = useCallback(async (eventId: string) => {
    setEventConversationsLoading(true);
    const { data, error } = await supabase.rpc('admin_get_event_conversations', { p_event_id: eventId });
    if (error) {
      console.error('Admin: error cargando conversaciones del evento', error);
      setEventConversations([]);
    } else {
      const list = (data as AdminEventConversation[]) || [];
      setEventConversations(list);
      setActiveEventConversationId((prev) => {
        if (prev && list.some((c) => c.conversation_id === prev)) return prev;
        const group = list.find((c) => c.conv_type === 'event_group');
        return group ? group.conversation_id : (list[0]?.conversation_id || null);
      });
    }
    setEventConversationsLoading(false);
  }, []);

  const loadEventChatMessages = useCallback(async (conversationId: string) => {
    setEventChatMessagesLoading(true);
    const { data, error } = await supabase.rpc('admin_get_conversation_messages', { p_conversation_id: conversationId });
    if (error) {
      console.error('Admin: error cargando mensajes', error);
      setEventChatMessages([]);
    } else {
      setEventChatMessages((data as AdminChatMessage[]) || []);
      signChatMedia(data as AdminChatMessage[]);
    }
    setEventChatMessagesLoading(false);
  }, [signChatMedia]);

  useEffect(() => {
    if (showEventChatModal && selectedEventForConfig) {
      loadEventConversations(selectedEventForConfig.id);
    }
    if (!showEventChatModal) {
      setActiveEventConversationId(null);
      setEventChatMessages([]);
    }
  }, [showEventChatModal, selectedEventForConfig, loadEventConversations]);

  useEffect(() => {
    if (!activeEventConversationId) return;
    loadEventChatMessages(activeEventConversationId);

    const channelName = `admin_event_chat_${activeEventConversationId}`;
    const stale = supabase.getChannels().find((c) => c.topic === `realtime:${channelName}`);
    if (stale) supabase.removeChannel(stale);

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${activeEventConversationId}` },
        () => loadEventChatMessages(activeEventConversationId)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeEventConversationId, loadEventChatMessages]);

  const handleSendEventChatMessage = async () => {
    const content = eventChatDraft.trim();
    if (!content || !activeEventConversationId || eventChatSending) return;
    setEventChatSending(true);
    const { error } = await supabase.rpc('admin_send_chat_message', {
      p_conversation_id: activeEventConversationId,
      p_content: content,
    });
    if (error) {
      console.error('Admin: error enviando mensaje', error);
      window.alert('No se pudo enviar el mensaje');
    } else {
      setEventChatDraft('');
      loadEventChatMessages(activeEventConversationId);
      if (selectedEventForConfig) loadEventConversations(selectedEventForConfig.id);
    }
    setEventChatSending(false);
  };

  // Matches and ratings state
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [eventMatches, setEventMatches] = useState<any[]>([]);
  const [eventRatings, setEventRatings] = useState<any[]>([]);
  const [selectedEventForMatches, setSelectedEventForMatches] = useState<string | null>(null);
  const eventsReloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Evita la doble carga: cuando el propio admin guarda/duplica/cierra/etc.
  // un evento, ya llamamos a loadDashboardData() manualmente al instante.
  // Ese mismo cambio en la tabla "events" también dispara la suscripción
  // realtime de abajo, que antes programaba OTRA recarga ~4s después
  // (de ahí el "carga 2 veces" / "carga después"). Con esta bandera,
  // marcamos que el cambio fue nuestro y la suscripción realtime lo ignora.
  const selfEventMutationRef = useRef(false);
  const selfEventMutationResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markSelfEventsMutation = () => {
    selfEventMutationRef.current = true;
    if (selfEventMutationResetTimer.current) clearTimeout(selfEventMutationResetTimer.current);
    selfEventMutationResetTimer.current = setTimeout(() => {
      selfEventMutationRef.current = false;
    }, 5000);
  };

  useEffect(() => {
  }, []);

  useEffect(() => { usersRef.current = users; }, [users]);
  useEffect(() => { eventsRef.current = events; }, [events]);

  useEffect(() => {
    if (isAuthenticated) {
      loadDashboardData();
      loadAppConfig();
    }
  }, [isAuthenticated]);

  // Realtime subscription for events table
  useEffect(() => {
    if (!isAuthenticated) return;


    const eventsChannel = supabase
      .channel('admin_events_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'events',
        },
        (payload) => {
          if (selfEventMutationRef.current) {
            // Este cambio en "events" lo acabamos de hacer nosotros mismos
            // (guardar/duplicar/cerrar/publicar/etc.) y ya recargamos los
            // datos al instante en el propio handler — ignoramos el eco de
            // la suscripción realtime para no recargar dos veces.
            return;
          }
          if (eventsReloadTimer.current) clearTimeout(eventsReloadTimer.current);
          // Solo se recargan los eventos. Antes esto disparaba un
          // loadDashboardData() completo (~2,9 MB) por cambiar una sola fila.
          eventsReloadTimer.current = setTimeout(() => {
            reloadEventsOnly();
          }, 4000);
        }
      )
      .subscribe((status) => {
      });

    return () => {
      supabase.removeChannel(eventsChannel);
    };
  }, [isAuthenticated]);

  // Realtime subscription for appointments
  //
  // Antes, cualquier cambio en "events" disparaba un loadDashboardData()
  // completo, y de rebote eso tambien refrescaba las citas: por eso al entrar
  // al panel ya se veia quien habia comprado. Cuando ese recargado completo se
  // cambio por reloadEventsOnly() (para no traer 2,9 MB por una sola fila), las
  // citas dejaron de refrescarse solas y habia que darle a Actualizar a mano.
  //
  // Esta suscripcion lo devuelve, pero barato: escucha la tabla de citas y
  // recarga SOLO las citas (~211 KB), sin volver a traerse los usuarios.
  useEffect(() => {
    if (!isAuthenticated) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel('admin_appointments_changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointments' },
        () => {
          // Si entran varias compras seguidas, se recarga una sola vez.
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => { reloadAppointmentsOnly(); }, 3000);
        }
      )
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [isAuthenticated]);

  // Realtime subscription for event participants
  useEffect(() => {
    if (!isAuthenticated || !selectedEventForMonitoring) return;


    const channel = supabase
      .channel(`admin_event_${selectedEventForMonitoring}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'event_participants',
          filter: `event_id=eq.${selectedEventForMonitoring}`,
        },
        (payload) => {
          loadEventParticipants(selectedEventForMonitoring);
          loadMonitoringAttendees(selectedEventForMonitoring);
        }
      )
      .subscribe((status) => {
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isAuthenticated, selectedEventForMonitoring]);

  const loadAppConfig = async () => {
    const { data, error } = await supabase.from('app_config').select('key, value');
    if (error || !data) return;
    for (const row of data) {
      if (row.key === 'event_price') setConfigEventPrice(row.value);
      if (row.key === 'subscription_price') setConfigSubscriptionPrice(row.value);
      if (row.key === 'support_email') setConfigSupportEmail(row.value);
      if (row.key === 'support_whatsapp') setConfigSupportWhatsapp(row.value);
      if (row.key === 'subscription_price_3m') setConfigSubPrice3m(row.value);
      if (row.key === 'subscription_price_6m') setConfigSubPrice6m(row.value);
      if (row.key === 'prueba_solo_suscripcion') setConfigPuerta2(row.value === 'true');
      if (row.key === 'ocultar_pago_por_evento') setConfigOcultarPagoEvento(row.value === 'true');
      if (row.key === 'min_app_version') setConfigMinAppVersion(row.value);
      if (row.key === 'traducir_comunidad') setConfigTraducirComunidad(row.value === 'true');
      if (row.key === 'traducir_canales') setConfigTraducirCanales(row.value !== 'false');
      if (row.key === 'traducir_eventos') setConfigTraducirEventos(row.value !== 'false');
      if (row.key === 'traducir_preguntas') setConfigTraducirPreguntas(row.value !== 'false');
      if (row.key === 'traducir_bios') setConfigTraducirBios(row.value !== 'false');
    }
  };

  const cargarSalas = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_salas_con_uso');
    if (error) { console.error('salas:', error.message); return; }
    setSalas((data as SalaMeet[]) || []);
  }, []);

  // Salas libres para el dia del formulario. Se excluye el evento que se esta
  // editando: su propia sala no se le puede presentar como ocupada.
  useEffect(() => {
    if (eventForm.type !== 'virtual' || !eventForm.date) { setSalasLibresForm([]); return; }
    let vivo = true;
    (async () => {
      const { data, error } = await supabase.rpc('admin_salas_libres', {
        p_fecha: eventForm.date,
        p_excluir_event_id: selectedEventForConfig?.id || null,
      });
      if (!vivo) return;
      if (error) { console.error('salas libres:', error.message); setSalasLibresForm([]); return; }
      setSalasLibresForm((data as SalaMeet[]) || []);
    })();
    return () => { vivo = false; };
  }, [eventForm.type, eventForm.date, selectedEventForConfig?.id]);

  // ── Stickers ─────────────────────────────────────────────────────────────

  // Antes esto pedia UN paquete --el primero-- y metia todo ahi, asi que no
  // habia forma de tener un segundo aunque la tabla los soportara desde el
  // principio. Con 70 stickers en una sola lista el selector del chat es un
  // scroll largo; por paquetes son pestañas, como en WhatsApp.
  const cargarStickers = useCallback(async (quedarseEn?: string | null) => {
    const { data: ps, error: ePs } = await supabase
      .from('sticker_packs').select('id, nombre').eq('activo', true).order('orden');
    if (ePs) { console.error('paquetes:', ePs.message); return; }
    const lista = (ps as PackAdmin[]) || [];
    setPacks(lista);

    // Solo el numero, para el encabezado: head + count no trae ninguna fila.
    const { count } = await supabase
      .from('stickers').select('id', { count: 'exact', head: true }).eq('activo', true);
    setStickersTotal(count ?? 0);

    // Se respeta el paquete en el que estaba, salvo que ya no exista.
    const pedido = quedarseEn ?? packElegidoRef.current;
    const pid = pedido && lista.some((x) => x.id === pedido) ? pedido : lista[0]?.id ?? null;
    packElegidoRef.current = pid;
    setPackId(pid);

    if (!pid) { setStickersAdmin([]); return; }
    const { data, error } = await supabase
      .from('stickers')
      .select('id, url, storage_path, etiqueta, orden')
      .eq('pack_id', pid).eq('activo', true).order('orden');
    if (error) { console.error('stickers:', error.message); return; }
    setStickersAdmin((data as StickerAdmin[]) || []);
  }, []);

  const crearPaquete = async () => {
    const nombre = packNuevo.trim();
    if (!nombre) return;
    const { data, error } = await supabase
      .from('sticker_packs')
      .insert({ nombre, orden: packs.length + 1 })
      .select('id')
      .single();
    if (error) { setStickerMsg(error.message); return; }
    setPackNuevo('');
    setStickerMsg(`Paquete «${nombre}» creado.`);
    await cargarStickers((data as { id: string }).id);
  };

  const subirStickers = async (archivos: FileList | null) => {
    if (!archivos || archivos.length === 0 || !packId) return;
    setStickerSubiendo(true); setStickerMsg('');
    let subidos = 0; const problemas: string[] = [];
    try {
      let orden = stickersAdmin.length;
      for (const f of Array.from(archivos)) {
        // El fondo transparente es lo que distingue un sticker de una foto
        // pegada encima del chat, y solo PNG y WebP lo guardan. El tope lo pone
        // el bucket; se valida aqui para explicarlo con palabras.
        if (!/^image\/(png|webp)$/.test(f.type)) { problemas.push(`${f.name}: tiene que ser PNG o WebP`); continue; }
        if (f.size > 524288) { problemas.push(`${f.name}: pesa ${Math.round(f.size / 1024)} KB y el tope son 512`); continue; }
        const ext = f.type === 'image/webp' ? 'webp' : 'png';
        const ruta = `${packId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: eUp } = await supabase.storage
          .from('stickers').upload(ruta, f, { contentType: f.type, cacheControl: '31536000', upsert: false });
        if (eUp) { problemas.push(`${f.name}: ${eUp.message}`); continue; }
        const { data: pub } = supabase.storage.from('stickers').getPublicUrl(ruta);
        const { error: eIns } = await supabase.from('stickers').insert({
          pack_id: packId, url: pub.publicUrl, storage_path: ruta,
          etiqueta: f.name.replace(/\.[^.]+$/, ''), orden: orden++,
        });
        if (eIns) { problemas.push(`${f.name}: ${eIns.message}`); continue; }
        subidos++;
      }
      setStickerMsg(
        (subidos ? `Subidos ${subidos}. ` : '') + (problemas.length ? problemas.join(' · ') : '')
        || 'No se subió ninguno.'
      );
      await cargarStickers();
    } catch (e: any) {
      setStickerMsg(e?.message || 'No se pudieron subir');
    } finally {
      setStickerSubiendo(false);
    }
  };

  const quitarSticker = async (s: StickerAdmin) => {
    if (!(typeof window !== 'undefined' && window.confirm('¿Quitar este sticker del catálogo?'))) return;
    // Primero la fila y despues el archivo: si falla el borrado del archivo
    // queda un huerfano en el bucket, que es molesto pero inofensivo. Al reves,
    // el catalogo apuntaria a una imagen que ya no existe.
    const { error } = await supabase.from('stickers').delete().eq('id', s.id);
    if (error) { setStickerMsg(error.message); return; }
    if (s.storage_path) await supabase.storage.from('stickers').remove([s.storage_path]);
    await cargarStickers();
  };

  const moverSticker = async (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= stickersAdmin.length) return;
    const a = stickersAdmin[i], b = stickersAdmin[j];
    setStickersAdmin((prev) => { const n = prev.slice(); n[i] = b; n[j] = a; return n; });
    await supabase.from('stickers').update({ orden: b.orden }).eq('id', a.id);
    await supabase.from('stickers').update({ orden: a.orden }).eq('id', b.id);
  };

  const guardarSalas = async () => {
    setSalasGuardando(true); setSalasMsg('');
    try {
      const urls = salas.map((s) => (s.url || '').trim()).filter(Boolean);
      if (new Set(urls).size !== urls.length) {
        setSalasMsg('Hay un link repetido. Cada sala tiene que ser distinta.');
        return;
      }
      const { error } = await supabase.rpc('admin_guardar_salas', { p_urls: urls });
      if (error) throw error;
      setSalasMsg(`Guardado. Quedaron ${urls.length} salas.`);
      await cargarSalas();
      setTimeout(() => setSalasMsg(''), 4000);
    } catch (e: any) {
      setSalasMsg(e?.message || 'No se pudieron guardar las salas');
    } finally {
      setSalasGuardando(false);
    }
  };

  // Cuanto saldo de DeepL queda. No se pide al cargar el admin: solo cuando
  // se abre la seccion, para no gastar una llamada en cada visita.
  //
  // Si algo falla se MUESTRA el motivo. La primera version se lo tragaba en
  // silencio y el boton parecia roto: no hacia nada ni decia por que.
  const cargarUsoTraduccion = async () => {
    setUsoTraduccionError(null);
    setCargandoUso(true);
    try {
      // Va con la sesion del admin (invoke la manda sola) y la funcion
      // comprueba is_admin(). No le pongas un token: este archivo se compila
      // al navegador, y hasta noviembre de 2026 llevaba el secreto de los
      // triggers de traduccion a la vista de cualquiera.
      const { data, error } = await supabase.functions.invoke('traducir-contenido', {
        body: { tipo: 'uso' },
      });
      if (error) {
        setUsoTraduccionError('No se pudo consultar DeepL: ' + (error.message || 'error de red'));
        return;
      }
      if (!data?.disponible) {
        setUsoTraduccionError(
          data?.error
            ? 'DeepL respondió: ' + data.error
            : 'No hay llave de traducción configurada en Supabase.',
        );
        return;
      }
      setUsoTraduccion({ usados: Number(data.usados) || 0, tope: Number(data.tope) || 0 });
    } catch (e: any) {
      setUsoTraduccionError('No se pudo consultar DeepL: ' + (e?.message || String(e)));
    } finally {
      setCargandoUso(false);
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    setConfigSaved(null);
    try {
      const rows = [
        { key: 'event_price', value: configEventPrice.trim() },
        { key: 'subscription_price', value: configSubscriptionPrice.trim() },
        { key: 'support_email', value: configSupportEmail.trim() },
        { key: 'support_whatsapp', value: configSupportWhatsapp.trim() },
        { key: 'subscription_price_3m', value: configSubPrice3m },
        { key: 'subscription_price_6m', value: configSubPrice6m },
        { key: 'prueba_solo_suscripcion', value: configPuerta2 ? 'true' : 'false' },
        { key: 'ocultar_pago_por_evento', value: configOcultarPagoEvento ? 'true' : 'false' },
        { key: 'min_app_version', value: configMinAppVersion.trim() },
        { key: 'traducir_comunidad', value: configTraducirComunidad ? 'true' : 'false' },
        { key: 'traducir_canales', value: configTraducirCanales ? 'true' : 'false' },
        { key: 'traducir_eventos', value: configTraducirEventos ? 'true' : 'false' },
        { key: 'traducir_preguntas', value: configTraducirPreguntas ? 'true' : 'false' },
        { key: 'traducir_bios', value: configTraducirBios ? 'true' : 'false' },
      ];
      const { error } = await supabase.from('app_config').upsert(rows, { onConflict: 'key' });
      if (error) {
        console.error('Error saving config:', error.message);
        setConfigSaved('error');
        return;
      }
      setConfigSaved('success');
      setTimeout(() => setConfigSaved(null), 3000);
    } catch (err) {
      console.error('Unexpected error saving config:', err);
      setConfigSaved('error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleChangeAdminPassword = async () => {
        if (!newAdminPassword.trim() || newAdminPassword.trim().length < 8) {
      setAdminPasswordSaved('error');
      setTimeout(() => setAdminPasswordSaved(null), 3000);
      return;
    }
    if (newAdminPassword !== confirmAdminPassword) {
      setAdminPasswordSaved('mismatch');
      setTimeout(() => setAdminPasswordSaved(null), 3000);
      return;
    }
    setSavingAdminPassword(true);
    setAdminPasswordSaved(null);
    try {
          const { error } = await supabase.auth.updateUser({ password: newAdminPassword.trim() });
      if (error) {
        setAdminPasswordSaved('error');
      } else {
        setAdminPasswordSaved('success');
        setNewAdminPassword('');
        setConfirmAdminPassword('');
        setTimeout(() => setAdminPasswordSaved(null), 3000);
      }
    } catch {
      setAdminPasswordSaved('error');
    } finally {
      setSavingAdminPassword(false);
    }
  };

    const handleSendBroadcast = async () => {
          if (!broadcastTitle.trim() || !broadcastBody.trim()) return;
          if (broadcastAudience === 'event' && !broadcastEventId) return;
          if (!broadcastCategoria) return;
          setSendingBroadcast(true);
          setBroadcastResult(null);
          try {
                  const { data, error } = await supabase.functions.invoke('send-broadcast', {
                            body: {
                                        audience: broadcastAudience,
                                        event_id: broadcastAudience === 'event' ? broadcastEventId : undefined,
                                        title: broadcastTitle.trim(),
                                        body: broadcastBody.trim(),
                                        categoria: broadcastCategoria,
                            },
                  });
                  if (error) {
                            setBroadcastResult({ ok: false, message: 'Error al enviar: ' + error.message });
                  } else {
                            const sentCount = data?.sent ?? 0;
                            const audienceCount = data?.audience ?? 0;
                            setBroadcastResult({ ok: true, message: `Enviado a ${sentCount} dispositivo(s) de ${audienceCount} usuario(s) en la audiencia.` });
                            setBroadcastTitle('');
                            setBroadcastBody('');
                  }
          } catch (err: any) {
                  setBroadcastResult({ ok: false, message: 'Error inesperado: ' + (err?.message || String(err)) });
          } finally {
                  setSendingBroadcast(false);
                  setTimeout(() => setBroadcastResult(null), 6000);
          }
    };

const handleLogin = async () => {
    setLoginError(null);
    setLoggingIn(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: adminEmail.trim(),
        password: adminPassword,
      });
      if (error) {
        setLoginError('Correo o contraseña incorrectos.');
      } else {
        // Credenciales validas pero ¿es una cuenta admin? Si no lo es,
        // cerramos esa sesion y avisamos claro, en vez de dejar entrar a un
        // panel donde todas las consultas fallarian con "not authorized".
        const { data: isAdmin } = await supabase.rpc('is_admin');
        if (isAdmin !== true) {
          await supabase.auth.signOut({ scope: 'local' });
          setLoginError('Esta cuenta no tiene permisos de administrador.');
        } else {
          setAdminPassword('');
        }
      }
    } catch {
      setLoginError('Error inesperado al iniciar sesión.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut({ scope: 'local' });
  };

  // Al cambiar la búsqueda, los filtros o el orden, volver a la primera página
  // (si no, te quedas mirando una página que ya no existe).
  useEffect(() => { setUsersPage(1); }, [userSearchQuery, userColFilters, userSortCol, userSortAsc]);

  // Usuarios, citas, calificaciones y actividad por plataforma: es lo mas
  // pesado del panel (los usuarios solos son ~1,4 MB de JSON). Ya NO se espera
  // para pintar la pantalla; se carga aparte y el panel se va llenando.
  // Cada carga pesada lleva un numero. Si mientras una esta en vuelo arranca
  // otra (o el admin marca algo a mano, como el WhatsApp enviado), la vieja ya
  // no puede pisar lo nuevo: se descarta al llegar. Sin esto, una respuesta
  // lenta traia datos de ANTES del cambio y revivia lo que ya se habia hecho.
  const cargaPesadaRef = useRef(0);

  // WhatsApps de confirmacion que se marcaron a mano en esta sesion. Se vuelven
  // a aplicar sobre cada carga hasta que el servidor las devuelva ya guardadas.
  const marcasWhatsAppRef = useRef<Map<string, string>>(new Map());

  // Las RPC de admin devuelven una TABLE y Supabase (PostgREST) corta la
  // respuesta a 1.000 filas por defecto. Paginamos de a 1.000 con .range()
  // hasta traer todo.
  //
  // La función valida auth.uid() contra la tabla admins (SECURITY DEFINER). Si
  // el token del navegador venció justo al cargar, Supabase puede responder
  // "not authorized" aunque sí seas admin — refrescamos la sesión una vez y
  // reintentamos esa página para evitar el falso error.
  const rpcAllForAdmin = async (fnName: string) => {
    const RPC_PAGE_SIZE = 1000;
    const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let from = 0;
    const all: any[] = [];
    while (true) {
      let data: any = null;
      let error: any = null;

      // Hasta 3 intentos por página. En celular con mala señal la petición
      // se cae con "TypeError: Load failed" y antes eso tumbaba toda la
      // carga de usuarios; ahora se reintenta con una espera creciente.
      for (let intento = 1; intento <= 3; intento++) {
        const res = await supabase.rpc(fnName).range(from, from + RPC_PAGE_SIZE - 1);
        data = res.data;
        error = res.error;

        if (error?.message?.includes('not authorized')) {
          console.warn(`${fnName}: not authorized, refrescando sesión y reintentando…`);
          await supabase.auth.refreshSession();
          const retry = await supabase.rpc(fnName).range(from, from + RPC_PAGE_SIZE - 1);
          data = retry.data;
          error = retry.error;
        }

        if (!error) break;

        const esDeRed = /load failed|failed to fetch|network|timeout|abort/i.test(error.message || '');
        if (!esDeRed || intento === 3) break;
        console.warn(`${fnName}: fallo de red (intento ${intento}/3), reintentando…`, error.message);
        await espera(intento * 1500);
      }

      if (error) return { data: all.length ? all : null, error };
      all.push(...(data || []));
      if (!data || data.length < RPC_PAGE_SIZE) break;
      from += RPC_PAGE_SIZE;
    }
    return { data: all, error: null };
  };

  // Arma las citas con los datos de usuario y evento que ya estan en memoria
  // (la RPC v2 solo trae las columnas de la cita) y vuelve a aplicar encima las
  // marcas de WhatsApp hechas a mano que el servidor todavia no devuelve.
  // Devuelve Appointment[]: users/events se arman con los campos que el panel
  // usa, no con la interfaz completa, igual que antes de sacar esto a su
  // propia funcion.
  const armarCitas = (citasCrudas: any[], usersList: any[], eventsList: any[]): Appointment[] => {
    const usersById = new Map<string, any>((usersList || []).map((u: any) => [u.id, u]));
    const eventsById = new Map<string, any>((eventsList || []).map((e: any) => [e.id, e]));
    return (citasCrudas || []).map((apt: any) => {
      const u = usersById.get(apt.user_id);
      const e = eventsById.get(apt.event_id);
      const marca = marcasWhatsAppRef.current.get(apt.id);
      if (marca && apt.purchase_whatsapp_sent_at) marcasWhatsAppRef.current.delete(apt.id);
      return {
        id: apt.id,
        user_id: apt.user_id,
        event_id: apt.event_id,
        status: apt.status,
        payment_status: apt.payment_status,
        created_at: apt.created_at,
        purchase_whatsapp_sent_at: apt.purchase_whatsapp_sent_at || marca || null,
        reminder_48h_sent_at: apt.reminder_48h_sent_at,
        sameday_reminder_sent_at: apt.sameday_reminder_sent_at,
        users: {
          id: apt.user_id,
          name: u?.name || '',
          email: u?.email || '',
          phone: u?.phone || '',
          city: u?.city || '',
          country: u?.country || '',
          interested_in: u?.interested_in || '',
          gender: u?.gender || '',
          age: u?.age ?? null,
        },
        events: {
          id: apt.event_id,
          name: e?.name || '',
          city: e?.city || '',
          type: e?.type || '',
          date: e?.date || null,
          time: e?.time || '',
          location: e?.location || '',
          location_name: e?.location_name || '',
          location_address: e?.location_address || '',
          maps_link: e?.maps_link || '',
          require_gps_verification: e?.require_gps_verification ?? true,
          is_location_revealed: e?.is_location_revealed ?? false,
          address: e?.address ?? null,
          start_time: e?.start_time ?? null,
          max_participants: e?.max_participants ?? 0,
          current_participants: e?.current_participants ?? 0,
          status: e?.status || '',
          event_status: (e?.event_status || 'published') as 'draft' | 'published' | 'closed',
          description: e?.description || '',
        },
      };
    }) as any as Appointment[];
  };

  // Solo las citas (~211 KB), sin volver a traerse los 2.700 usuarios. Se usa
  // cuando llega una compra o una cancelacion por realtime: antes eso no
  // recargaba nada y habia que darle a Actualizar a mano para ver quien compro.
  const reloadAppointmentsOnly = async () => {
    // Si los usuarios todavia no han llegado (carga inicial en vuelo), no se
    // rearman las citas: saldrian todas sin nombre ni telefono. La carga
    // pesada que viene en camino las va a dejar completas de todos modos.
    if (!usersRef.current.length || !eventsRef.current.length) return;
    const { data, error } = await rpcAllForAdmin('get_all_appointments_for_admin_v2');
    if (error) { console.warn('No se pudieron recargar las citas:', error.message); return; }
    const citas = armarCitas(data || [], usersRef.current, eventsRef.current);
    setAppointments(citas);
    setTotalAppointments(citas.length);
  };

  const loadHeavyAdminData = async (eventsList: any[]) => {
    const miCarga = ++cargaPesadaRef.current;
    const quedoVieja = () => cargaPesadaRef.current !== miCarga;
    setHeavyLoading(true);
    try {
      const [
        { data: usersData, error: usersError },
        { data: allRatings },
        { data: platformActivityData },
        { data: appointmentsRawData, error: appointmentsError },
      ] = await Promise.all([
        rpcAllForAdmin('get_all_users_for_admin'),
        supabase.from('event_ratings').select('rated_user_id, rating'),
        supabase.from('user_platform_activity').select('user_id, platform, last_seen_at, first_seen_at'),
        rpcAllForAdmin('get_all_appointments_for_admin_v2'),
      ]);

      // Si mientras se traian estos datos arranco otra carga, o el admin marco
      // algo a mano, esta respuesta ya es vieja: aplicarla borraria lo nuevo.
      if (quedoVieja()) return;

      // Usuarios. Ya no hace falta la consulta extra de fechas de registro:
      // public.users.created_at está lleno en todas las filas, así que
      // get_user_created_dates era 250 KB y 3 viajes al servidor de más.
      if (usersError) {
        console.error('Error loading users:', usersError);
        // Sin alert modal: el panel ya está pintado y usable (eventos, en vivo,
        // configuración). Se avisa en la pestaña de Usuarios y basta con darle
        // al botón de refrescar.
        setUsersLoadError(usersError.message || 'Error de conexión');
      } else {
        setUsersLoadError(null);
        const merged = (usersData || []).map((u: any) => ({
          ...u,
          _afines: etiquetaAfines(u.age_range_fallback, u.created_at),
        }));
        setUsers(merged);
        setTotalUsers(merged.length);
      }

      // Calificaciones → promedio por usuario
      if (allRatings && allRatings.length > 0) {
        const map: Record<string, { sum: number; count: number }> = {};
        for (const r of allRatings) {
          if (!map[r.rated_user_id]) map[r.rated_user_id] = { sum: 0, count: 0 };
          map[r.rated_user_id].sum += r.rating;
          map[r.rated_user_id].count += 1;
        }
        const avgs: Record<string, { avg: number; count: number }> = {};
        for (const [uid, d] of Object.entries(map)) {
          avgs[uid] = { avg: d.sum / d.count, count: d.count };
        }
        setUserRatingAverages(avgs);
      }

      // Actividad de plataformas por usuario
      if (platformActivityData && platformActivityData.length > 0) {
        const activityMap: Record<string, { platform: string; last_seen_at: string; first_seen_at: string }[]> = {};
        for (const row of platformActivityData) {
          if (!activityMap[row.user_id]) activityMap[row.user_id] = [];
          activityMap[row.user_id].push({ platform: row.platform, last_seen_at: row.last_seen_at, first_seen_at: row.first_seen_at });
        }
        setUserPlatformActivity(activityMap);
      }

      // Citas. La RPC v2 solo trae las columnas de la cita; los datos del
      // usuario y del evento se arman aquí con lo que ya está en memoria (antes
      // el servidor los repetía en cada fila: 926 KB en vez de 211 KB).
      if (appointmentsError) {
        console.error('Error loading appointments:', appointmentsError);
      } else {
        const citas = armarCitas(appointmentsRawData || [], usersData || [], eventsList || []);
        setAppointments(citas);
        setTotalAppointments(citas.length);
      }
    } catch (e) {
      console.error('Error cargando datos pesados del admin', e);
    } finally {
      if (!quedoVieja()) setHeavyLoading(false);
    }
  };

  // Solo los eventos. Se usa cuando llega un cambio por realtime: antes eso
  // recargaba el panel entero (otros ~2,9 MB) por cambiar una sola fila.
  const reloadEventsOnly = async () => {
    const { data, error } = await supabase.from('events').select('*').order('date', { ascending: true });
    if (error) { console.error('Error recargando eventos:', error); return; }
    setEvents(data || []);
    setTotalEvents(data?.length || 0);
    setActiveEvents((data || []).filter((e: any) => e.event_status === 'published').length);
    cargarReservasEventos();
  };

  // esperarTodo = true: no devuelve el control hasta que tambien esten las
  // citas y los usuarios. Al arrancar el panel NO se usa (se pinta rapido con
  // los eventos y lo pesado va llegando), pero el boton de Actualizar si lo
  // necesita: si no, dice "listo" cuando todavia no ha llegado casi nada.
  const loadDashboardData = async (esperarTodo = false) => {
    try {
      setLoading(true);

      // ── PASO 1: lo único que se espera para pintar el panel son los eventos.
      // Antes también se esperaban los 2.700 usuarios y las 544 citas, con la
      // pantalla bloqueada hasta que llegara el último pedazo.
      const eventsP = supabase.from('events').select('*').order('date', { ascending: true });
      const { data: eventsData, error: eventsError } = await eventsP;

      if (eventsError) {
        console.error('Error loading events:', eventsError);
        window.alert('Error al cargar eventos: ' + eventsError.message);
      } else {
        setEvents(eventsData || []);
        setTotalEvents(eventsData?.length || 0);
        setActiveEvents((eventsData || []).filter((e: any) => e.event_status === 'published').length);
        cargarReservasEventos();
      }

      // El panel ya es usable: se libera la pantalla aquí, no al final.
      setLoading(false);

      // ── PASO 2: usuarios, citas, calificaciones y actividad, en segundo plano.
      const pesados = loadHeavyAdminData(eventsData || []);
      if (esperarTodo) await pesados;

      // ── Datos SECUNDARIOS (reconciliación / stats): se cargan en SEGUNDO
      // PLANO, sin bloquear la carga inicial. Solo se usan en las pestañas de
      // Reconciliación y Estadísticas, así que no tiene sentido esperarlos para
      // mostrar Eventos. Se disparan en paralelo entre sí.
      void (async () => {
        try {
          const { data: paymentAttemptsData, error: paymentAttemptsError } = await supabase
            .from('payment_attempts')
            .select('*')
            .order('created_at', { ascending: false });
          if (paymentAttemptsError) {
            console.error('Error loading payment_attempts:', paymentAttemptsError);
          } else {
            setPaymentAttempts(paymentAttemptsData || []);
          }
        } catch (e) { console.warn('Error cargando payment_attempts', e); }
      })();

      void (async () => {
        try { await loadDeclinedPayments(); } catch (e) { console.warn('Error cargando pagos declinados', e); }
      })();

    } catch (error) {
      console.error('Failed to load dashboard data:', error);
      window.alert('Error inesperado al cargar datos: ' + String(error));
    } finally {
      setLoading(false);
    }
  };

  // Al entrar a "En vivo" se abre solo el detalle de lo que esta CORRIENDO.
  // Si no hay nada en vivo no se abre nada: antes caia en el evento abierto mas
  // proximo y mostraba una pantalla de ceros -- 0 de 10, sin moderador, lista
  // vacia -- que no dice nada de un evento que es manana.
  useEffect(() => {
    if (currentView !== 'realtime') return;
    if (selectedEventForMonitoring) return;
    const vivos = eventosEnVivo.filter((e: any) => e.estado === 'vivo');
    if (vivos.length === 0) return;
    const primero: any = vivos[0];
    setSelectedEventForMonitoring(primero.id);
    loadEventParticipants(primero.id);
    loadMonitoringAttendees(primero.id);
  }, [currentView, selectedEventForMonitoring, eventosEnVivo]);

  // Recarga TODO el admin sin tener que cerrar y volver a abrir la app
  // (necesario cuando esta instalada en el celular desde Safari). Ademas de
  // los datos del dashboard, refresca la vista que este abierta.
  const handleRefreshAll = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadDashboardData(true);
      if (currentView === 'questions') { try { await loadQuestions(); } catch (_e) {} }
      if (selectedEventForMonitoring) {
        try { await loadEventParticipants(selectedEventForMonitoring); } catch (_e) {}
        try { await loadMonitoringAttendees(selectedEventForMonitoring); } catch (_e) {}
      }
      setLastRefreshAt(new Date());
    } catch (e) {
      console.error('handleRefreshAll error:', e);
    } finally {
      setRefreshing(false);
    }
  };

  const EDITABLE_USER_FIELDS = ['name', 'email', 'phone', 'city', 'country', 'gender', 'interested_in', 'age', 'age_range_min', 'age_range_max', 'birthdate'];

  const handleOpenEditUser = (user: any) => {
    setEditingUserId(user.id);
    const form: Record<string, any> = {};
    EDITABLE_USER_FIELDS.forEach((f) => { form[f] = user[f] ?? ''; });
    setEditUserForm(form);
    setUserEditError(null);
    setShowEditUserModal(true);
  };

  // Borra a una persona igual que si ella misma hubiera tocado "Eliminar
  // cuenta" en su perfil: se usa la MISMA funcion del servidor, para que las
  // dos formas de borrar no se puedan desviar una de la otra con el tiempo.
  const confirmarBorrarUsuario = async () => {
    if (!borrarUsuario || borrando) return;
    setBorrando(true);
    setBorrarError(null);
    try {
      const { data, error } = await supabase.functions.invoke('delete-user-account', {
        body: { user_id: borrarUsuario.id },
      });
      if (error || data?.error) {
        setBorrarError(data?.error || error?.message || 'No se pudo borrar la cuenta.');
        return;
      }
      const resumen = [
        `${data?.mensajes_borrados ?? 0} mensajes`,
        `${data?.eventos_borrados ?? 0} eventos`,
        `${(data?.fotos_perfil_borradas ?? 0) + (data?.archivos_chat_borrados ?? 0)} archivos`,
      ].join(' · ');
      setBorrarUsuario(null);
      setBorrarConfirma('');
      window.alert(`Listo. Se borro la cuenta de ${data?.nombre || 'esa persona'}.\n\n${resumen}\n\nEl intento de pago se conservo sin dueno para que te cuadren las cuentas.`);
      await loadDashboardData();
    } catch (e: any) {
      setBorrarError(e?.message || 'Error inesperado al borrar.');
    } finally {
      setBorrando(false);
    }
  };

  const handleSaveUserEdit = async () => {
    if (!editingUserId) return;
    setSavingUserEdit(true);
    setUserEditError(null);
    try {
      // No enviar campos vacíos: algunos vienen sin cargar (ej. birthdate no
      // viene en la vista de asistentes por evento) y columnas obligatorias
      // como birthdate rechazan '' como fecha inválida, tumbando todo el guardado.
      const cleanUpdates: Record<string, any> = {};
      Object.entries(editUserForm).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) cleanUpdates[k] = v;
      });
      const { data, error } = await supabase.functions.invoke('admin-update-user', {
        body: { userId: editingUserId, updates: cleanUpdates },
      });
      if (error || data?.error) {
        setUserEditError(error?.message || data?.error || 'Error al guardar los cambios');
        return;
      }
      setShowEditUserModal(false);
      setEditingUserId(null);
      await loadDashboardData();
      // Refrescar también las vistas que muestran datos de usuarios en otro
      // formato (no se actualizan solas con loadDashboardData).
      if (selectedEventForAttendees) await handleViewAttendees(selectedEventForAttendees);
    } catch (e: any) {
      setUserEditError(e.message || 'Error inesperado al guardar');
    } finally {
      setSavingUserEdit(false);
    }
  };

  // tipo distingue como entra la persona, y eso cambia dos cosas importantes:
  //   'directo'  -> te pago por fuera de la app. Queda registrado como venta real,
  //                 asi que cuenta en ingresos, LTV y recompra. Si cancela, recibe
  //                 su saldo de vuelta porque si hubo plata.
  //   'cortesia' -> entra gratis (invitado, amigo, relleno de cupo). No cuenta como
  //                 venta, y si cancela NO recibe saldo virtual: sin esto la app le
  //                 devolveria el precio del evento por plata que nunca pago.
  const handleAddExistingUserToEvent = async (userId: string, tipo: 'directo' | 'cortesia') => {
    if (!selectedEventForConfig) return;
    const mensaje = tipo === 'cortesia'
      ? '¿Confirmas que esta persona entra por CORTESÍA?\n\nNo se registra como venta y, si cancela, no se le genera saldo virtual.'
      : '¿Confirmas que esta persona TE PAGÓ DIRECTO (transferencia o link)?\n\nSe registra como una venta real y, si cancela, se le devuelve el saldo.';
    if (!window.confirm(mensaje)) return;
    setAddingUserId(userId);
    setAddUserError(null);
    setAddUserSuccess(null);
    try {
      const { data, error } = await supabase.functions.invoke('admin-add-user-to-event', {
        body: { userId, eventId: selectedEventForConfig.id, tipo },
      });
      if (error || data?.error) {
        setAddUserError(data?.error || error?.message || 'Error al agregar el usuario');
        return;
      }
      setAddUserSuccess(
        `${data.userName} fue agregado al evento ${tipo === 'cortesia' ? 'por cortesía (no cuenta como venta)' : 'como pago directo (registrado como venta)'}.`
      );
      setAddUserSearchQuery('');
      await loadDashboardData();
    } catch (e: any) {
      setAddUserError(e.message || 'Error inesperado al agregar el usuario');
    } finally {
      setAddingUserId(null);
    }
  };

  const handleRunReconcile = async () => {
    setReconciling(true);
    setReconcileMessage(null);
    try {
      const { data, error } = await supabase.functions.invoke('admin-reconcile-payments', { body: {} });
      if (error || data?.error) {
        setReconcileMessage('Error al verificar pagos: ' + (data?.error || error?.message));
        return;
      }
      const fixed = (data.results || []).filter((r: any) => r.appointmentConfirmed).length;
      setReconcileMessage(`Se revisaron ${data.checked} pago(s) pendientes. ${fixed} cita(s) confirmada(s) automáticamente.`);
      await loadDashboardData();
    } catch (e: any) {
      setReconcileMessage('Error inesperado: ' + e.message);
    } finally {
      setReconciling(false);
    }
  };

  const handleAddMissingAppointment = async (userId: string, eventId: string) => {
    const key = `pay_${userId}_${eventId}`;
    setResolvingKey(key);
    try {
      const { data, error } = await supabase.functions.invoke('admin-add-user-to-event', {
        body: { userId, eventId },
      });
      if (error || data?.error) {
        window.alert(data?.error || error?.message || 'Error al agregar la cita');
        return;
      }
      window.alert(`${data.userName} fue agregado al evento correctamente.`);
      await loadDashboardData();
    } catch (e: any) {
      window.alert('Error inesperado: ' + e.message);
    } finally {
      setResolvingKey(null);
    }
  };

  const handleMarkPaymentCompleted = async (appointmentId: string) => {
    const confirmed = window.confirm('¿Confirmas que este usuario sí pagó y quieres marcar el pago como completado?');
    if (!confirmed) return;
    setResolvingKey(`apt_${appointmentId}`);
    try {
      const { error } = await supabase
        .from('appointments')
        .update({ payment_status: 'completed' })
        .eq('id', appointmentId);
      if (error) {
        window.alert('Error al actualizar: ' + error.message);
        return;
      }
      await loadDashboardData();
    } catch (e: any) {
      window.alert('Error inesperado: ' + e.message);
    } finally {
      setResolvingKey(null);
    }
  };

  const handleCancelUnpaidAppointment = async (appointmentId: string) => {
    const confirmed = window.confirm('¿Cancelar esta cita porque el pago nunca se completó?');
    if (!confirmed) return;
    setResolvingKey(`apt_${appointmentId}`);
    try {
      const { error } = await supabase
        .from('appointments')
        .update({ status: 'cancelada' })
        .eq('id', appointmentId);
      if (error) {
        window.alert('Error al cancelar: ' + error.message);
        return;
      }
      await loadDashboardData();
    } catch (e: any) {
      window.alert('Error inesperado: ' + e.message);
    } finally {
      setResolvingKey(null);
    }
  };

const handleDeletePaymentAttempt = async (paymentAttemptId: string) => {
      const confirmed = window.confirm('¿Eliminar este registro de pago? Esta acción no se puede deshacer.');
      if (!confirmed) return;
      setResolvingKey(`delpay_${paymentAttemptId}`);
      try {
              const { error } = await supabase
                .from('payment_attempts')
                .delete()
                .eq('id', paymentAttemptId);
              if (error) {
                        window.alert('Error al eliminar: ' + error.message);
                        return;
              }
              await loadDashboardData();
      } catch (e: any) {
              window.alert('Error inesperado: ' + e.message);
      } finally {
              setResolvingKey(null);
      }
};
  
    const handleDeleteOrphanAppointment = async (appointmentId: string) => {
          const confirmed = window.confirm('¿Eliminar esta cita por completo? Esta acción no se puede deshacer.');
          if (!confirmed) return;
          setResolvingKey(`delapt_${appointmentId}`);
          try {
                  const { error } = await supabase
                    .from('appointments')
                    .delete()
                    .eq('id', appointmentId);
                  if (error) {
                            window.alert('Error al eliminar: ' + error.message);
                            return;
                  }
                  await loadDashboardData();
          } catch (e: any) {
                  window.alert('Error inesperado: ' + e.message);
          } finally {
                  setResolvingKey(null);
          }
    };
  
    // Para el botón de WhatsApp en la tabla general de Usuarios, donde no hay un
  // evento único de contexto: usa la próxima cita confirmada de la persona
  // (o la más reciente, si ya no tiene ninguna futura). Devuelve la cita
  // completa (no solo el evento) para poder marcarla como "WhatsApp enviado".
  const getNextConfirmedAppointmentForUser = (userId: string) => {
    const userApts = appointments.filter(a => a.user_id === userId && a.status === 'confirmada' && a.events?.date);
    if (userApts.length === 0) return null;
    const now = new Date();
    const future = userApts.filter(a => new Date(a.events.date) >= now);
    const sorted = (future.length > 0 ? future : userApts).sort(
      (a, b) => new Date(a.events.date).getTime() - new Date(b.events.date).getTime()
    );
    return sorted[0] || null;
  };

  // Marca en la base de datos (y en el estado local, para no tener que
  // recargar todo) que ya se le mandó el WhatsApp de confirmación de compra
  // a esta cita puntual — así el botón masivo no se lo vuelve a mandar.
  const markPurchaseWhatsAppSent = async (appointmentId: string) => {
    const sentAt = new Date().toISOString();
    // Cualquier carga de citas que venga en camino trae datos de ANTES de esta
    // marca. Se apunta aqui para volver a aplicarla cuando esa carga llegue, y
    // que la persona no reaparezca en la lista de pendientes.
    marcasWhatsAppRef.current.set(appointmentId, sentAt);
    setAppointments(prev => prev.map(a => a.id === appointmentId ? { ...a, purchase_whatsapp_sent_at: sentAt } : a));
    // Supabase no lanza excepcion cuando la base rechaza: el error viene en la
    // respuesta. Antes el try/catch no se enteraba de nada y la pantalla decia
    // "enviado" aunque no se hubiera guardado.
    const { error } = await supabase
      .from('appointments')
      .update({ purchase_whatsapp_sent_at: sentAt })
      .eq('id', appointmentId);
    if (error) {
      console.error('Error marcando WhatsApp enviado:', error);
      marcasWhatsAppRef.current.delete(appointmentId);
      setAppointments(prev => prev.map(a => a.id === appointmentId ? { ...a, purchase_whatsapp_sent_at: null } : a));
      window.alert('No se pudo guardar que ya le mandaste el WhatsApp: ' + error.message + '\nDale otra vez a Enviar para que quede registrado.');
    }
  };

  // ── Edades por genero ──────────────────────────────────────────────────
  // Sirve en Gestion de eventos (para decidir si el grupo encaja antes del
  // evento) y en En vivo (para ver que edades ya estan dentro).

  // Se considera que alguien "tiene con quien" si hay al menos una persona del
  // otro genero dentro de este margen. Cinco anos es lo que en la practica
  // separa una mesa que fluye de una en la que alguien queda descolgado.
  const MARGEN_EDAD = 5;

  // El id y el nombre viajan junto a la edad para que cada burbuja sepa a quien
  // representa. Sin eso la fila es una lista de numeros sueltos y hay que bajar
  // a buscar quien es cada uno en la lista de abajo.
  type PersonaEdad = {
    gender?: string | null;
    age?: number | null;
    appointmentId?: string | null;
    name?: string | null;
  };

  const analizarEdades = (personas: PersonaEdad[]) => {
    const norm = (g?: string | null) => (g === 'hombre' ? 'hombre' : g === 'mujer' ? 'mujer' : 'otro');
    const edades: Record<string, number[]> = { hombre: [], mujer: [], otro: [] };
    const gente: Record<string, PersonaEdad[]> = { hombre: [], mujer: [], otro: [] };

    for (const p of personas) {
      const edad = Number(p.age);
      if (!Number.isFinite(edad) || edad <= 0) continue;
      edades[norm(p.gender)].push(edad);
      gente[norm(p.gender)].push({ ...p, age: edad });
    }
    (Object.keys(edades) as string[]).forEach(k => edades[k].sort((x, y) => x - y));
    // Mismo orden que las edades, para que la burbuja n corresponda a la
    // persona n y el aviso de abajo siga cuadrando con lo que se ve.
    (Object.keys(gente) as string[]).forEach(k =>
      gente[k].sort((x, y) => Number(x.age) - Number(y.age)));

    const promedio = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a2, b) => a2 + b, 0) / xs.length) : null);

    // Quien no tiene a nadie del otro genero a menos de MARGEN_EDAD anos.
    const sinPareja = (propias: number[], otras: number[]) =>
      otras.length === 0
        ? []
        : propias.filter(e => !otras.some(o => Math.abs(o - e) <= MARGEN_EDAD));

    const solosH = sinPareja(edades.hombre, edades.mujer);
    const solosM = sinPareja(edades.mujer, edades.hombre);
    const todas = [...edades.hombre, ...edades.mujer];

    return {
      hombre: edades.hombre,
      mujer: edades.mujer,
      otro: edades.otro,
      promH: promedio(edades.hombre),
      promM: promedio(edades.mujer),
      solosH: new Set(solosH),
      solosM: new Set(solosM),
      totalSolos: solosH.length + solosM.length,
      min: todas.length ? Math.min(...todas) : null,
      max: todas.length ? Math.max(...todas) : null,
      hayAmbos: edades.hombre.length > 0 && edades.mujer.length > 0,
      // Las mismas listas pero con nombre e id, para las burbujas clicables.
      gHombre: gente.hombre,
      gMujer: gente.mujer,
      gOtro: gente.otro,
    };
  };

  // Frase de abajo: dice en una linea que hay que hacer.
  const avisoEdades = (an: ReturnType<typeof analizarEdades>) => {
    if (!an.hayAmbos) {
      const falta = an.hombre.length === 0 ? 'hombres' : 'mujeres';
      return { tono: 'warn' as const, texto: `Todavía no hay ${falta} inscritos.` };
    }
    if (an.totalSolos === 0) {
      return { tono: 'ok' as const, texto: `Todos entre ${an.min} y ${an.max}. Este grupo encaja.` };
    }
    // Cuando el desajuste es de un solo lado se puede decir hacia donde buscar.
    const soloUnLado = an.solosH.size === 0 || an.solosM.size === 0;
    const n = an.totalSolos;
    const quienes = an.solosM.size === 0
      ? (n === 1 ? 'hombre' : 'hombres')
      : an.solosH.size === 0
      ? (n === 1 ? 'mujer' : 'mujeres')
      : 'personas';

    let detalle = '';
    if (soloUnLado) {
      const descolgadas = Array.from(an.solosM.size > 0 ? an.solosM : an.solosH).sort((x, y) => x - y);
      const otros = an.solosM.size > 0 ? an.hombre : an.mujer;
      const etiquetaOtros = an.solosM.size > 0 ? 'Los hombres' : 'Las mujeres';
      const pron = an.solosM.size > 0 ? 'ellas siguen' : 'ellos siguen';
      if (descolgadas[0] > Math.max(...otros)) {
        detalle = ` ${etiquetaOtros} llegan hasta ${Math.max(...otros)} y ${pron} de ${descolgadas[0]} a ${descolgadas[descolgadas.length - 1]}.`;
      }
    }
    return {
      tono: 'warn' as const,
      texto: `${n} ${quienes} sin pareja de edad.${detalle}`,
    };
  };

  // Fila de burbujas de un genero. El borde punteado marca a quien queda fuera
  // del rango del otro genero: sin eso hay que comparar dos listas de numeros
  // en la cabeza, que era justo el punto debil de mostrarlas sueltas.
  const renderFilaEdades = (
    icono: string, etiqueta: string, gente: PersonaEdad[], solos: Set<number>,
    prom: number | null, color: string, fondo: string,
    onPick?: (p: PersonaEdad) => void,
  ) => (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9 }}>
      <Text style={{ width: 74, flexShrink: 0, fontSize: 12.5, fontWeight: '700', color: '#6B7280', paddingTop: 2 }}>
        {icono} {etiqueta}
      </Text>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
        {gente.length === 0 ? (
          <Text style={{ fontSize: 12.5, color: '#9CA3AF', paddingTop: 2 }}>Ninguno</Text>
        ) : gente.map((p, i) => {
          const e = Number(p.age);
          // Solo es clicable si sabemos a quien llevar. En la practica siempre,
          // pero si algun dia se reusa el bloque sin appointmentId la burbuja
          // se sigue viendo igual y simplemente no hace nada.
          const clicable = !!(onPick && p.appointmentId);
          return (
            <TouchableOpacity
              key={`${p.appointmentId || e}-${i}`}
              activeOpacity={clicable ? 0.6 : 1}
              disabled={!clicable}
              onPress={clicable ? () => onPick!(p) : undefined}
              accessibilityLabel={clicable ? `Ver a ${p.name || 'esta persona'}, ${e} anos` : undefined}
              style={{
                backgroundColor: fondo, borderRadius: 20, paddingVertical: 1, paddingHorizontal: 7,
                borderWidth: solos.has(e) ? 1.5 : 0,
                borderColor: '#B45309', borderStyle: 'dashed',
                ...(clicable ? { cursor: 'pointer' } as any : null),
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color }}>{e}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {prom !== null && (
        <Text style={{ flexShrink: 0, fontSize: 11.5, color: '#9CA3AF', paddingTop: 3 }}>prom. {prom}</Text>
      )}
    </View>
  );

  // Bloque completo, tal cual va en Gestion de eventos. Si se le pasa onPick,
  // cada burbuja lleva a esa persona en la lista de abajo.
  const renderResumenEdades = (personas: PersonaEdad[], onPick?: (p: PersonaEdad) => void) => {
    const an = analizarEdades(personas);
    if (an.hombre.length === 0 && an.mujer.length === 0) return null;
    const aviso = avisoEdades(an);

    return (
      <View style={{
        backgroundColor: '#FAFAFA', borderWidth: 1, borderColor: '#EEEEEE',
        borderRadius: 12, padding: 13, gap: 8, marginTop: 10,
      }}>
        {renderFilaEdades('👨', 'Hombres', an.gHombre, an.solosH, an.promH, '#1D6FD0', '#E4EEFB', onPick)}
        {renderFilaEdades('👩', 'Mujeres', an.gMujer, an.solosM, an.promM, '#C2185B', '#FBE4EE', onPick)}
        {an.gOtro.length > 0 &&
          renderFilaEdades('🧑', 'Otros', an.gOtro, new Set<number>(), null, '#6B7280', '#F3F4F6', onPick)}
        <View style={{
          flexDirection: 'row', gap: 7, alignItems: 'flex-start',
          backgroundColor: aviso.tono === 'ok' ? '#E8F6EC' : '#FDF1E3',
          borderRadius: 9, paddingVertical: 8, paddingHorizontal: 10,
        }}>
          <Text style={{ fontSize: 12.5 }}>{aviso.tono === 'ok' ? '✓' : '⚠'}</Text>
          <Text style={{
            flex: 1, fontSize: 12.5, lineHeight: 17,
            color: aviso.tono === 'ok' ? '#15803D' : '#B45309', fontWeight: '600',
          }}>
            {aviso.texto}
          </Text>
        </View>
      </View>
    );
  };

  // Inscritos del evento que se esta monitoreando en "En vivo". Se traen con
  // el mismo RPC que usa Gestion de eventos, porque event_participants solo
  // guarda a quien YA confirmo llegada y aqui hace falta tambien el total
  // inscrito para poder decir cuantos faltan.
  const [monitoringAttendees, setMonitoringAttendees] = useState<any[]>([]);
  const [monitoringLoading, setMonitoringLoading] = useState(false);

  const loadMonitoringAttendees = useCallback(async (eventId: string) => {
    setMonitoringLoading(true);
    try {
      const { data, error } = await supabase
        .rpc('get_event_attendees_for_admin', { p_event_id: eventId });
      if (error) {
        console.error('Error cargando inscritos del evento monitoreado:', error);
        setMonitoringAttendees([]);
        return;
      }
      setMonitoringAttendees(data || []);
    } finally {
      setMonitoringLoading(false);
    }
  }, []);

  // Cuenta por genero: cuantos confirmaron llegada y cuantos faltan.
  // Se considera confirmado quien tiene arrival_status distinto de 'pending'
  // (lo pone tanto el GPS del asistente como el boton del admin) o fecha de
  // check-in. Los cancelados no cuentan como inscritos.
  const resumenAsistencia = useMemo(() => {
    const vacio = { confirmados: 0, enSala: 0, inscritos: 0 };  // las edades se anaden aparte
    const acc: Record<string, { confirmados: number; enSala: number; inscritos: number; edades: number[]; edadesSala: number[] }> = {
      hombre: { ...vacio, edades: [], edadesSala: [] },
      mujer: { ...vacio, edades: [], edadesSala: [] },
      otro: { ...vacio, edades: [], edadesSala: [] },
    };

    for (const a of monitoringAttendees) {
      if (a.status === 'cancelada') continue;
      const g = a.user_gender === 'hombre' ? 'hombre' : a.user_gender === 'mujer' ? 'mujer' : 'otro';
      acc[g].inscritos += 1;
      const llego = !!a.checked_in_at || (a.arrival_status && a.arrival_status !== 'pending');
      // En las videollamadas hay dos escalones. "Confirmar asistencia" solo
      // marca location_confirmed: la persona queda en la sala de espera y NO
      // puede entrar al Meet hasta que alguien acepte ser moderador. El toque
      // de "Ir a Meet" es el que escribe checked_in_at. Por eso la sala se
      // cuenta aparte: si solo mirasemos la llamada, un evento con todo el
      // mundo esperando se ve igual que uno al que no llego nadie.
      const enSala = llego || !!a.location_confirmed;
      const edad = Number(a.user_age);
      if (llego) {
        acc[g].confirmados += 1;
        // Edades de quien YA esta dentro: en vivo eso importa mas que el total.
        if (Number.isFinite(edad) && edad > 0) acc[g].edades.push(edad);
      }
      if (enSala) {
        acc[g].enSala += 1;
        if (Number.isFinite(edad) && edad > 0) acc[g].edadesSala.push(edad);
      }
    }
    (Object.keys(acc) as string[]).forEach(k => {
      acc[k].edades.sort((x, y) => x - y);
      acc[k].edadesSala.sort((x, y) => x - y);
    });

    return {
      hombre: acc.hombre,
      mujer: acc.mujer,
      otro: acc.otro,
      total: {
        confirmados: acc.hombre.confirmados + acc.mujer.confirmados + acc.otro.confirmados,
        enSala: acc.hombre.enSala + acc.mujer.enSala + acc.otro.enSala,
        inscritos: acc.hombre.inscritos + acc.mujer.inscritos + acc.otro.inscritos,
      },
    };
  }, [monitoringAttendees]);

  const loadEventParticipants = async (eventId: string) => {
    try {
      
      const { data, error } = await supabase
        .from('event_participants')
        .select(`
          id,
          event_id,
          user_id,
          confirmed,
          check_in_time,
          is_presented,
          presented_at,
          users (
            id,
            name,
            email,
            phone,
            city,
            country,
            interested_in,
            gender,
            age
          )
        `)
        .eq('event_id', eventId)
        .order('check_in_time', { ascending: false });

      if (error) {
        console.error('Error loading event participants:', error);
        return;
      }

      setEventParticipants(data || []);
    } catch (error) {
      console.error('Failed to load event participants:', error);
    }
  };

  const handleViewAttendees = async (event: Event) => {

    setSelectedEventForAttendees(event);
    setAttendeeSearch(''); // limpiar el buscador al abrir/recargar
    // Siempre se abre en confirmados; los cancelados son su propia solapa.
    setAttendeesTab('confirmados');
    // Sin esto, al pasar de un evento a otro se alcanzan a ver un instante los
    // cancelados del anterior, mientras llega la respuesta del nuevo.
    setEventCancelled([]);
    setLoadingAttendees(true);
    setShowAttendeesModal(true);

    // Los cancelados se piden aparte y viven en su propia lista: nunca se
    // mezclan con los confirmados, que es justo lo que hace util esa pantalla.
    supabase
      .rpc('get_event_attendees_for_admin', { p_event_id: event.id, p_incluir_canceladas: true })
      .then(({ data: cancel, error: cancelError }) => {
        if (cancelError) {
          console.error('Error cargando cancelados:', cancelError);
          setEventCancelled([]);
          return;
        }
        setEventCancelled((cancel || []).map((att: any) => ({
          id: att.id,
          cancelled_at: att.cancelled_at,
          created_at: att.created_at,
          payment_status: att.payment_status,
          users: {
            id: att.user_id,
            name: att.user_name,
            email: att.user_email,
            phone: att.user_phone,
            gender: att.user_gender,
            age: att.user_age,
            age_range_min: att.user_age_range_min,
            age_range_max: att.user_age_range_max,
          },
        })));
      });

    try {
      const { data, error } = await supabase
        .rpc('get_event_attendees_for_admin', { p_event_id: event.id });

      if (error) {
        console.error('❌ Error loading event attendees:', error);
        window.alert('No se pudieron cargar los asistentes: ' + error.message);
        setEventAttendees([]);
      } else {

        // Transform the flat data structure into the nested structure
        const transformedAttendees = data?.map((att: any) => ({
          id: att.id,
          user_id: att.user_id,
          event_id: att.event_id,
          status: att.status,
          payment_status: att.payment_status,
          created_at: att.created_at,
          purchase_whatsapp_sent_at: att.purchase_whatsapp_sent_at,
          // Estado de llegada, para no volver a habilitar "Confirmar llegada"
          // si la persona ya confirmo (en el evento o desde el admin).
          location_confirmed: att.location_confirmed,
          checked_in_at: att.checked_in_at,
          arrival_status: att.arrival_status,
          users: {
            id: att.user_id,
            name: att.user_name,
            email: att.user_email,
            phone: att.user_phone,
            city: att.user_city,
            country: att.user_country,
            interested_in: att.user_interested_in,
            gender: att.user_gender,
            age: att.user_age,
            age_range_min: att.user_age_range_min,
            age_range_max: att.user_age_range_max,
            // Si el grupo no cae en el rango que pidio: 'attend' va igual,
            // 'postpone' prefiere aplazar. Decide si el rango es exigencia o
            // preferencia a la hora de sentar a alguien en una mesa apretada.
            age_range_fallback: att.user_age_range_fallback,
            // El registro de la PERSONA, no el de la inscripcion: la etiqueta
            // de afinidad la usa para no decir "Sin responder" a quien se
            // registro antes de que la pregunta existiera.
            created_at: att.user_created_at,
          },
        })) || [];
        
        setEventAttendees(transformedAttendees);
      }
    } catch (error) {
      console.error('❌ Failed to load attendees:', error);
      window.alert('Error inesperado al cargar asistentes');
      setEventAttendees([]);
    } finally {
      setLoadingAttendees(false);
    }
  };

  const handleOpenMoveAttendeeModal = (attendee: EventAttendee) => {
    setSelectedAttendeeToMove(attendee);
    setTargetEventId('');
    setShowMoveAttendeeModal(true);
  };

  const [confirmingArrivalId, setConfirmingArrivalId] = useState<string | null>(null);

  const handleConfirmArrival = async (eventId: string, userId: string, attendeeKey: string) => {
    if (confirmingArrivalId) return;
    try {
      setConfirmingArrivalId(attendeeKey);
      const { data, error } = await supabase.functions.invoke('admin-confirm-arrival', {
        body: { eventId, userId },
      });
      if (error || (data && data.error)) {
        window.alert('Error al confirmar llegada: ' + (error?.message || data?.error || 'desconocido'));
        return;
      }
      window.alert('✅ Llegada confirmada');
      if (selectedEventForAttendees) await handleViewAttendees(selectedEventForAttendees);
      // Refrescar tambien la pestana "En vivo": antes no se recargaba, asi que
      // la persona confirmada desde Gestion no aparecia alli hasta recargar.
      if (selectedEventForMonitoring === eventId) {
        await loadEventParticipants(eventId);
        await loadMonitoringAttendees(eventId);
      }
    } catch (err: any) {
      window.alert('Error al confirmar llegada: ' + (err?.message || 'desconocido'));
    } finally {
      setConfirmingArrivalId(null);
    }
  };

  const handleMoveAttendee = async () => {
    if (!selectedAttendeeToMove || !targetEventId) {
      window.alert('Por favor selecciona un evento de destino');
      return;
    }

    const targetEvent = events.find(e => e.id === targetEventId);
    if (!targetEvent) {
      window.alert('Evento de destino no encontrado');
      return;
    }

    const confirmed = window.confirm(
      `¿Estás seguro de que quieres mover a ${selectedAttendeeToMove.users.name} al evento "${targetEvent.name || targetEvent.type + ' - ' + targetEvent.city}"?`
    );
    
    if (!confirmed) return;

    try {
      setMovingAttendee(true);

      // Antes esto hacia un update directo de event_id, y fallaba con "Error al
      // mover asistente" siempre que la persona YA hubiera tenido una cita en el
      // evento de destino, aunque estuviera cancelada: hay un indice unico sobre
      // (user_id, event_id). Ese era el caso de quien cancela un evento, se pasa
      // a otro y despues quiere devolverse.
      //
      // La funcion de la base resuelve ese choque reactivando la cita del
      // destino, y ademas conserva el pago original y no crea saldo virtual ni
      // un cobro nuevo — cosas que un update pelado no hacia.
      const { error } = await supabase.rpc('admin_mover_cita', {
        p_appointment_id: selectedAttendeeToMove.id,
        p_evento_destino: targetEventId,
      });

      if (error) {
        console.error('Error moving attendee:', error);
        window.alert('Error al mover asistente: ' + error.message);
        return;
      }

      window.alert(`${selectedAttendeeToMove.users.name} ha sido movido exitosamente al nuevo evento`);
      
      // Close modals and reload data
      setShowMoveAttendeeModal(false);
      setSelectedAttendeeToMove(null);
      setTargetEventId('');
      
      // Reload attendees list for current event
      if (selectedEventForAttendees) {
        handleViewAttendees(selectedEventForAttendees);
      }
      
      // Reload dashboard data
      loadDashboardData();
    } catch (error) {
      console.error('Failed to move attendee:', error);
      window.alert('Error inesperado al mover asistente');
    } finally {
      setMovingAttendee(false);
    }
  };

  const [dateToBeDefined, setDateToBeDefined] = useState(false);
  // Fecha y hora (Colombia) con que se abrio el evento al editarlo. Si al
  // guardar siguen iguales, no se envian: la hora del evento solo cambia
  // cuando alguien la cambia a proposito en el formulario.
  const fechaHoraOriginalRef = useRef<{ date: string; time: string; toBeDefined: boolean } | null>(null);

  const openCreateEventModal = () => {
    fechaHoraOriginalRef.current = null;
    setDateToBeDefined(false);
    setEditingEventId(null);
    setEventForm({
      name: '',
      subtitulo: '',
      name_en: '',
      description_en: '',
      city: '',
      cities: [],
      nacional: false,
      ocultar_ciudad: false,
      description: '',
      aviso_consumo: '',
      aviso_consumo_en: '',
      type: 'bar',
      date: '',
      time: '',
      location_name: '',
      location_address: '',
      maps_link: '',
      meet_link: '',
      require_gps_verification: true,
      registration_closed_men: false,
      registration_closed_women: false,
      max_participants: 6,
      is_location_revealed: false,
      event_status: 'draft',
      price: '',
    });
    setMapsLinkCheck({ status: 'idle' });
    setGpsLink('');
    // Load default questions for new event
    // No precargar preguntas hardcodeadas — saveEventQuestions copiará
    // automáticamente las preguntas globales de la DB al crear el evento.
    setEventQuestions({ divertido: [], sensual: [], atrevido: [] });
    setShowEventQuestionsSection(false);
    setShowEventModal(true);
  };

  const openEditEventModal = async (event: Event) => {
    setDateToBeDefined(!event.date);
    setEditingEventId(event.id);
    
    let dateValue = '';
    let timeValue = '';
    
    if (event.start_time) {
      // FIX: usar componentes de fecha en hora LOCAL (no toISOString, que da
      // la fecha en UTC) — si no, un evento a las 7pm en Bogotá (UTC-5) se
      // guarda como medianoche UTC del día siguiente, y al editar se mostraba
      // un día adelantado aunque la hora sí salía correcta.
      // Siempre en hora Colombia (ver fechaHoraColombia): con getHours() salia
      // la hora del computador, y en otro pais quedaba corrida.
      const enColombia = fechaHoraColombia(event.start_time);
      dateValue = enColombia.fecha;
      timeValue = enColombia.hora;
    } else if (event.date && event.time) {
      dateValue = fechaHoraColombia(event.date).fecha;
      timeValue = event.time;
    }
    fechaHoraOriginalRef.current = { date: dateValue, time: timeValue, toBeDefined: !event.date };
    
    setEventForm({
      name: event.name || '',
      subtitulo: event.subtitulo || '',
      name_en: event.name_en || '',
      description_en: event.description_en || '',
      city: event.city || '',
      // Un evento guardado antes del cambio no tiene `cities`: se arma la
      // lista con su unica ciudad para que al editarlo salga marcada.
      //
      // OJO con los nacionales: su columna vieja `city` dice literalmente
      // "Todo el país", que NO es una ciudad. Si se sembrara la lista desde
      // ahi, al abrir el evento apareceria una ficha "Todo el país" que
      // parece legitima, y si se desmarca la casilla el evento queda con una
      // ciudad inventada que no le aparece a nadie. Por eso los nacionales
      // (y ese texto) nunca siembran la lista.
      cities: (event.cities && event.cities.length > 0)
        ? event.cities.filter((c) => c !== ETIQUETA_NACIONAL)
        : ((event.city && !event.nacional && event.city !== ETIQUETA_NACIONAL) ? [event.city] : []),
      // Un evento viejo puede traer el texto en `city` sin la marca puesta.
      nacional: !!event.nacional || event.city === ETIQUETA_NACIONAL,
      ocultar_ciudad: !!event.ocultar_ciudad,
      description: event.description || '',
      aviso_consumo: (event as any).aviso_consumo || '',
      aviso_consumo_en: (event as any).aviso_consumo_en || '',
      // FIX: la BD guarda 'restaurante' (español) pero el <select> usa
      // 'restaurant' (inglés) como value — sin este mapeo, el dropdown no
      // encontraba coincidencia y mostraba "Bar" aunque el evento fuera restaurante.
      type: event.type === 'restaurante' ? 'restaurant' : (event.type || 'bar'),
      date: dateValue,
      time: timeValue,
      location_name: event.location_name || '',
      location_address: event.location_address || '',
      maps_link: event.maps_link || '',
      meet_link: (event as any).meet_link || '',
      require_gps_verification: event.require_gps_verification ?? true,
      registration_closed_men: event.registration_closed_men ?? false,
      registration_closed_women: event.registration_closed_women ?? false,
      max_participants: event.max_participants || 6,
      is_location_revealed: event.is_location_revealed || false,
      event_status: event.event_status || 'draft',
      price: (event.price === null || event.price === undefined) ? '' : String(event.price),
    });
    // Prefill del "link del computador" y de las coordenadas ya guardadas, para
    // que al reabrir el evento el campo NO quede vacío y no se pierdan al reguardar.
    const savedGps = (event as any).gps_link || '';
    setGpsLink(savedGps);
    const gPrefill = savedGps ? extractGpsFromLink(savedGps) : null;
    const evLat = (event as any).latitude;
    const evLng = (event as any).longitude;
    if (gPrefill && coordsEnColombia(gPrefill.lat, gPrefill.lng)) {
      setMapsLinkCheck({ status: 'ok', lat: gPrefill.lat, lng: gPrefill.lng });
    } else if (typeof evLat === 'number' && typeof evLng === 'number') {
      setMapsLinkCheck({ status: 'ok', lat: evLat, lng: evLng });
    } else {
      setMapsLinkCheck({ status: 'idle' });
    }

    // Load existing questions for this event
    try {
      const { data: existingQuestions, error } = await supabase
        .from('event_questions')
        .select('*')
        .eq('event_id', event.id)
        .order('question_order', { ascending: true });

      if (error) {
        console.error('Error loading event questions:', error);
      } else {
        const questionsByLevel = {
          divertido: existingQuestions?.filter(q => q.level === 'divertido').map(q => ({ id: q.id, text: q.question_text, category: (q.category as QuestionCategory) || 'opinion', is_pinned: q.is_pinned })) || [],
          sensual: existingQuestions?.filter(q => q.level === 'sensual').map(q => ({ id: q.id, text: q.question_text, category: (q.category as QuestionCategory) || 'opinion', is_pinned: q.is_pinned })) || [],
          atrevido: existingQuestions?.filter(q => q.level === 'atrevido').map(q => ({ id: q.id, text: q.question_text, category: (q.category as QuestionCategory) || 'opinion', is_pinned: q.is_pinned })) || [],
        };
        setEventQuestions(questionsByLevel);
      }
    } catch (error) {
      console.error('Failed to load event questions:', error);
    }

    setShowEventQuestionsSection(false);
    setShowEventModal(true);
  };

  // Baraja un array (Fisher-Yates) sin mutar el original. Se usa para que el
  // orden de las preguntas dentro de cada nivel sea aleatorio por evento, en
  // vez de siempre el orden fijo en que se cargaron en el admin. El orden se
  // fija una sola vez al crear/guardar el evento y queda igual para todos los
  // participantes (se guarda en question_order en la base de datos).
  const shuffleArray = <T,>(arr: T[]): T[] => {
    const result = [...arr];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };

  // Cuántas preguntas por nivel recibe cada evento si app_config no tiene el
  // valor (Q): el cupo real se configura en Preguntas Globales y se guarda en
  // app_config (questions_per_level_divertido / _sensual / _atrevido).
  const QUESTIONS_PER_LEVEL_DEFAULT = 8;

  // Lee el cupo por nivel DIRECTO de app_config (no del estado de React):
  // el sorteo se dispara también desde crear evento / borradores automáticos,
  // donde la pestaña Preguntas puede no haberse abierto nunca.
  const fetchQuestionsPerLevel = async (): Promise<Record<string, number>> => {
    const cfg: Record<string, number> = {
      divertido: QUESTIONS_PER_LEVEL_DEFAULT,
      sensual: QUESTIONS_PER_LEVEL_DEFAULT,
      atrevido: QUESTIONS_PER_LEVEL_DEFAULT,
    };
    try {
      const { data } = await supabase
        .from('app_config')
        .select('key, value')
        .in('key', ['questions_per_level_divertido', 'questions_per_level_sensual', 'questions_per_level_atrevido']);
      for (const row of data || []) {
        const n = parseInt(row.value, 10);
        if (!Number.isNaN(n) && n >= 1) cfg[row.key.replace('questions_per_level_', '')] = n;
      }
    } catch (_e) { /* con el default seguimos */ }
    return cfg;
  };

  // Arma las preguntas de un evento tomando un subconjunto ALEATORIO del banco
  // global (event_id = null): el cupo por nivel viene de app_config (Q). Las
  // preguntas FIJADAS (is_pinned + pinned_position dentro del cupo) no entran
  // al sorteo: ocupan su posición exacta en TODOS los eventos; los espacios
  // libres se completan al azar. Se usa al crear un evento nuevo y al crear
  // los borradores automáticos de las próximas semanas.
  // Antes de todo se descartan las preguntas que no aplican al tipo del evento
  // (applies_to): las "solo videollamada" nunca caen en una cena, y las "solo
  // presencial" nunca en una videollamada.
  //
  // mezclarPorCategoria decide CÓMO se llenan los espacios libres:
  //   true  (por defecto) → reparte parejo entre las 4 categorías, para que no
  //          salga una dinámica de "puro debate" ni de "puras anécdotas".
  //   false → azar puro sobre todo el banco del nivel, sin mirar categorías.
  //          Sirve cuando el reparto parejo no es lo que uno quiere: por
  //          ejemplo si el banco tiene muchas de una categoría que encaja mejor
  //          con ese evento y el reparto justamente las está frenando.
  // Las preguntas FIJADAS 📌 se respetan en los dos modos: son una decisión
  // explícita del admin y no tienen nada que ver con el mix por categoría.
  const insertRandomQuestionsFromBank = async (eventId: string, mezclarPorCategoria: boolean = true) => {
    const { data: bankQuestions, error: fetchError } = await supabase
      .from('event_questions')
      .select('level, question_text, is_pinned, pinned_position, category, applies_to')
      .is('event_id', null);

    if (fetchError || !bankQuestions || bankQuestions.length === 0) {
      console.log('insertRandomQuestionsFromBank: no hay preguntas globales');
      return;
    }

    const { data: eventRow } = await supabase.from('events').select('type').eq('id', eventId).maybeSingle();
    const eventKind = eventRow?.type === 'virtual' ? 'virtual' : 'presencial';
    const globalQuestions = bankQuestions.filter((q: any) => {
      const appliesTo = q.applies_to || 'todos';
      return appliesTo === 'todos' || appliesTo === eventKind;
    });

    const perLevel = await fetchQuestionsPerLevel();

    // Borrar preguntas previas del evento (por si es una edición o re-generación)
    await supabase.from('event_questions').delete().eq('event_id', eventId);

    const LEVELS = ['divertido', 'sensual', 'atrevido'];
    const questionsToInsert: any[] = [];
    let order = 0;
    for (const level of LEVELS) {
      const cupo = perLevel[level] || QUESTIONS_PER_LEVEL_DEFAULT;
      const inLevel = globalQuestions.filter((q) => q.level === level);
      // Fijadas válidas: con posición dentro del cupo. Una fijada sin posición
      // (dato viejo) se trata como posición 1 para no perderla. Una fijada con
      // posición MAYOR que el cupo queda por fuera (el admin avisa al bajar el cupo).
      const pinned = inLevel
        .filter((q) => q.is_pinned && (q.pinned_position || 1) <= cupo)
        .map((q) => ({ ...q, _pos: Math.max(q.pinned_position || 1, 1) }));
      // Mix por categoría (⚔️💭📖🎯): en vez de un azar puro sobre todo el
      // resto, se reparte lo más parejo posible entre las 4 categorías (en
      // orden aleatorio en cada vuelta), para que ninguna dinámica salga
      // "puro debate" o "puras anécdotas".
      //
      // Con mezclarPorCategoria = false se salta todo eso y es azar puro: cada
      // pregunta del nivel tiene la misma probabilidad, sin importar su
      // categoría. Una categoría con muchas preguntas sale más, que es
      // justamente lo que el reparto parejo evita.
      const rest = (() => {
        const notPinned = inLevel.filter((q) => !q.is_pinned);
        if (!mezclarPorCategoria) return shuffleArray(notPinned);
        const byCat: Record<string, any[]> = {};
        for (const q of notPinned) {
          const cat = (q as any).category || 'opinion';
          if (!byCat[cat]) byCat[cat] = [];
          byCat[cat].push(q);
        }
        for (const cat of Object.keys(byCat)) byCat[cat] = shuffleArray(byCat[cat]);
        const cats = Object.keys(byCat);
        const mixed: any[] = [];
        let remaining = notPinned.length;
        while (remaining > 0) {
          const order = shuffleArray(cats);
          let took = false;
          for (const cat of order) {
            if (byCat[cat] && byCat[cat].length > 0) {
              mixed.push(byCat[cat].shift());
              remaining--;
              took = true;
            }
          }
          if (!took) break;
        }
        return mixed;
      })();

      // Armar los espacios del cupo: primero las fijadas en su posición (si dos
      // chocan en la misma, la segunda cae al siguiente espacio libre), luego
      // el azar rellena lo que quede.
      const slots: any[] = new Array(cupo).fill(null);
      for (const q of pinned.sort((a, b) => a._pos - b._pos)) {
        let idx = q._pos - 1;
        while (idx < cupo && slots[idx] !== null) idx++;
        if (idx < cupo) slots[idx] = q;
      }
      let restIdx = 0;
      for (let i = 0; i < cupo; i++) {
        if (slots[i] === null && restIdx < rest.length) slots[i] = rest[restIdx++];
      }

      for (const q of slots.filter((s) => s !== null)) {
        questionsToInsert.push({
          event_id: eventId,
          level,
          question_text: q.question_text,
          question_order: order++,
          is_default: true,
          // La copia conserva la marca de fijada (informativo): la POSICIÓN ya
          // quedó codificada en question_order, que es lo que ordena la app.
          is_pinned: !!q.is_pinned,
          category: (q as any).category || 'opinion',
          applies_to: (q as any).applies_to || 'todos',
        });
      }
    }

    if (questionsToInsert.length > 0) {
      const { error: insertError } = await supabase.from('event_questions').insert(questionsToInsert);
      if (insertError) {
        console.error('Error copiando preguntas del banco al evento:', insertError);
      } else {
        console.log(`insertRandomQuestionsFromBank: ${questionsToInsert.length} preguntas (cupo por nivel de app_config, fijadas en su posición + azar) copiadas al evento`);
      }
    }
  };

  const saveEventQuestions = async (eventId: string) => {
    try {
      // Verificar si el admin agregó preguntas custom para este evento
      const hasCustomQuestions = Object.values(eventQuestions).some(
        (list) => list.some((q) => q.text.trim().length > 0)
      );

      if (hasCustomQuestions) {
        // Antes: se borraban y re-insertaban TODAS las preguntas del evento
        // cada vez que se guardaba (aunque solo se editara una), lo que las
        // reordenaba al azar y les perdía la categoría. Ahora: solo se toca
        // lo que realmente cambió, fila por fila, usando el id real.
        const { data: existingRows } = await supabase
          .from('event_questions')
          .select('id')
          .eq('event_id', eventId);
        const existingIds = new Set((existingRows || []).map((r: any) => r.id));

        const keptIds = new Set<string>();
        let orderCounter = 0;
        const toInsert: any[] = [];
        const toUpdate: { id: string; question_text: string; category: string; question_order: number }[] = [];

        for (const [level, list] of Object.entries(eventQuestions)) {
          for (const q of list) {
            if (!q.text.trim()) continue;
            if (q.id) {
              keptIds.add(q.id);
              toUpdate.push({ id: q.id, question_text: q.text.trim(), category: q.category, question_order: orderCounter });
            } else {
              toInsert.push({
                event_id: eventId,
                level,
                question_text: q.text.trim(),
                question_order: orderCounter,
                is_default: false,
                category: q.category,
              });
            }
            orderCounter++;
          }
        }

        // Borrar solo las que el admin QUITÓ de la lista (existían antes y ya no están).
        const idsToDelete = [...existingIds].filter((id) => !keptIds.has(id));
        if (idsToDelete.length > 0) {
          const { error: delError } = await supabase.from('event_questions').delete().in('id', idsToDelete);
          if (delError) console.error('Error eliminando preguntas quitadas del evento:', delError);
        }

        // Actualizar solo texto/categoría/orden de las que ya existían — cada
        // una en su propia fila, sin tocar las que no se editaron.
        for (const u of toUpdate) {
          const { error: updError } = await supabase
            .from('event_questions')
            .update({ question_text: u.question_text, category: u.category, question_order: u.question_order })
            .eq('id', u.id);
          if (updError) console.error('Error actualizando pregunta del evento:', updError);
        }

        if (toInsert.length > 0) {
          const { error: insError } = await supabase.from('event_questions').insert(toInsert);
          if (insError) {
            console.error('Error saving custom event questions:', insError);
            window.alert('Advertencia: No se pudieron guardar las preguntas nuevas del evento');
          }
        }
      } else {
        // No hay preguntas custom — armar el evento con un SUBCONJUNTO ALEATORIO
        // del banco global (event_id = null): cupo por nivel de app_config, y en
        // Divertido la pregunta FIJADA (is_pinned) siempre primera.
        await insertRandomQuestionsFromBank(eventId);
      }
    } catch (error) {
      console.error('Failed to save event questions:', error);
    }
  };

  const handleSaveEvent = async () => {

    try {
      if (!eventForm.name) {
        window.alert('Por favor completa el nombre del evento');
        return;
      }

      // Sin ciudades y sin "Todo el pais", el evento no le aparece a nadie.
      if (!eventForm.nacional && eventForm.cities.length === 0) {
        window.alert('Marca al menos una ciudad, o marca "Todo el país". Si no, el evento no le aparece a nadie.');
        return;
      }

      if (!dateToBeDefined && (!eventForm.date || !eventForm.time)) {
        window.alert('Debes seleccionar fecha y hora válidas antes de guardar el evento.');
        return;
      }

      // Videollamada sin link = el dia del evento el boton de entrar no abre
      // nada. Se exige al guardar PUBLICADA (en borrador puede faltar; publicar
      // un borrador tambien lo exige, ver handlePublishEvent).
      if (eventForm.type === 'virtual' && eventForm.event_status === 'published' && !/^https:\/\/meet\.google\.com\/\S+/i.test((eventForm.meet_link || '').trim())) {
        window.alert('Falta el link de Google Meet.\n\nUna videollamada no se puede publicar sin su link (https://meet.google.com/...). Si todavía no lo tienes, guárdala como borrador. Si no, el día del evento el botón de entrar no abre nada.');
        return;
      }

      // La hora escrita en el formulario es hora Colombia, no la del computador.
      const combinedDate = fechaDesdeHoraColombia(eventForm.date, eventForm.time);

      if (!dateToBeDefined && isNaN(combinedDate.getTime())) {
        window.alert('Fecha u hora inválida.');
        return;
      }

      const isoDate = dateToBeDefined ? null : combinedDate.toISOString();

      // FIX: Map 'restaurant' to 'restaurante' to match database constraint
      const eventData = {
        name: eventForm.name,
        subtitulo: eventForm.subtitulo.trim() || null,
        // El ingles escrito a mano manda sobre el traductor automatico.
        //
        // Las banderas *_manual son las que frenan al trigger: sin ellas,
        // editar el nombre en espanol volvia a traducir y se llevaba por
        // delante un nombre bueno ("Heartbreak Bar" -> "Heartbreak Room
        // (October 22)"). Si el campo se deja vacio se apaga la bandera y el
        // evento vuelve a llenarse solo, que es lo que uno espera al borrar.
        name_en: eventForm.name_en.trim() || null,
        name_en_manual: !!eventForm.name_en.trim(),
        description_en: eventForm.description_en.trim() || null,
        description_en_manual: !!eventForm.description_en.trim(),
        // `city` (columna vieja, un solo texto) se sigue llenando con la
        // primera ciudad para que las apps ya publicadas sigan mostrando algo.
        // Quien decide de verdad a quien le aparece el evento es `cities` /
        // `nacional`.
        city: eventForm.nacional ? ETIQUETA_NACIONAL : (eventForm.cities[0] || ''),
        cities: eventForm.nacional ? [] : eventForm.cities,
        nacional: eventForm.nacional,
        ocultar_ciudad: eventForm.ocultar_ciudad,
        description: eventForm.description,
        aviso_consumo: eventForm.aviso_consumo.trim() || null,
        aviso_consumo_en: eventForm.aviso_consumo_en.trim() || null,
        type: eventForm.type === 'restaurant' ? 'restaurante' : eventForm.type,
        date: isoDate,
        time: dateToBeDefined ? 'Por definir' : eventForm.time,
        location: eventForm.is_location_revealed && eventForm.location_name 
          ? eventForm.location_name 
          : 'Se revelará próximamente',
        location_name: eventForm.location_name,
        location_address: eventForm.location_address,
        maps_link: eventForm.maps_link,
        // El enlace del Meet vive en su propia columna, no en maps_link: ese lo
        // imprimen como texto los correos y los WhatsApp, y el del Meet no puede
        // salir de la app (ver supabase/EVENTO-VIRTUAL.md).
        meet_link: (eventForm.meet_link || '').trim() || null,
        gps_link: gpsLink.trim() ? gpsLink.trim() : null,
        ...(mapsLinkCheck.status === 'ok' && typeof mapsLinkCheck.lat === 'number' && typeof mapsLinkCheck.lng === 'number'
          ? { latitude: mapsLinkCheck.lat, longitude: mapsLinkCheck.lng }
          : {}),
        require_gps_verification: eventForm.require_gps_verification,
        registration_closed_men: eventForm.registration_closed_men,
        registration_closed_women: eventForm.registration_closed_women,
        start_time: isoDate,
        max_participants: eventForm.max_participants || 6,
        current_participants: 0,
        status: 'active',
        is_location_revealed: eventForm.is_location_revealed,
        event_status: eventForm.event_status,
        price: eventForm.price.trim() === '' ? null : (parseInt(eventForm.price, 10) || 0),
      };


      // Editar el nombre, el lugar o la descripcion no puede mover la hora: si
      // la fecha y la hora siguen como se abrieron, ni se mandan.
      const original = fechaHoraOriginalRef.current;
      const horaSinTocar = !!editingEventId && !!original
        && original.date === eventForm.date
        && original.time === eventForm.time
        && original.toBeDefined === dateToBeDefined;
      const { date: _date, time: _time, start_time: _startTime, ...eventDataSinHora } = eventData;
      const payloadUpdate = horaSinTocar ? eventDataSinHora : eventData;

      if (editingEventId) {
        const { data, error } = await supabase
          .from('events')
          .update(payloadUpdate)
          .eq('id', editingEventId)
          .select();

        if (error) {
          console.error('Error updating event:', error);
          window.alert('Error al actualizar evento: ' + error.message);
          return;
        }

        
        // Save event questions
        await saveEventQuestions(editingEventId);
        
        window.alert('Evento actualizado exitosamente');
      } else {
        const { data, error } = await supabase
          .from('events')
          .insert([eventData])
          .select();

        if (error) {
          console.error('Error creating event:', error);
          window.alert('Error al crear evento: ' + error.message);
          return;
        }

        
        // Save event questions for new event
        if (data && data[0]) {
          await saveEventQuestions(data[0].id);
        }
        
        window.alert('Evento creado exitosamente');
      }

      setShowEventModal(false);
      setEditingEventId(null);
      setEventForm({
        name: '',
        subtitulo: '',
        name_en: '',
        description_en: '',
        city: '',
        cities: [],
        nacional: false,
        ocultar_ciudad: false,
        description: '',
        aviso_consumo: '',
        aviso_consumo_en: '',
        type: 'bar',
        date: '',
        time: '',
        location_name: '',
        location_address: '',
        maps_link: '',
        meet_link: '',
        require_gps_verification: true,
        registration_closed_men: false,
        registration_closed_women: false,
        max_participants: 6,
        is_location_revealed: false,
        event_status: 'draft',
        price: '',
      });
      setMapsLinkCheck({ status: 'idle' });
      setGpsLink('');
      setEventQuestions({
        divertido: [],
        sensual: [],
        atrevido: [],
      });
      markSelfEventsMutation();
      loadDashboardData();
    } catch (error) {
      console.error('Unexpected error saving event:', error);
      window.alert('Error inesperado: ' + String(error));
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    const confirmed = window.confirm('¿Estás seguro de que quieres eliminar este evento?');
    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from('events')
        .delete()
        .eq('id', eventId);

      if (error) {
        window.alert('Error al eliminar evento: ' + error.message);
        return;
      }

      window.alert('Evento eliminado exitosamente');
      markSelfEventsMutation();
      loadDashboardData();
    } catch (error) {
      console.error('Failed to delete event:', error);
    }
  };

  const handleDuplicateEvent = async (event: Event) => {
    const confirmed = window.confirm(
      `¿Duplicar el evento "${event.name || event.type + ' - ' + event.city}"? Se copiará toda la info como borrador. Recuerda cambiarle la fecha.`
    );
    if (!confirmed) return;
    try {
      const { data: newEvent, error } = await supabase.from('events').insert({
        name: (event.name ? event.name + ' (copia)' : null),
        subtitulo: event.subtitulo || null,
        city: event.city,
        cities: ciudadesDeEvento(event),
        nacional: esNacional(event),
        description: event.description,
        type: event.type,
        date: event.date,
        start_time: event.start_time,
        time: event.time,
        location_name: event.location_name,
        location_address: event.location_address,
        maps_link: event.maps_link,
        // El link de Meet NO se copia a proposito: cada videollamada tiene el
        // suyo, y heredarlo mandaria a dos grupos distintos a la misma sala.
        meet_link: '',
        require_gps_verification: event.require_gps_verification,
        is_location_revealed: false,
        max_participants: event.max_participants,
        current_participants: 0,
        event_status: 'draft',
        price: event.price,
      }).select('id').single();

      if (error || !newEvent) {
        window.alert('Error al duplicar: ' + (error?.message || 'sin respuesta'));
        return;
      }

      // Preguntas: se sortean de nuevo desde el banco, igual que un evento
      // nuevo. Antes se copiaban las del original revueltas y sin is_pinned ni
      // applies_to: las fijadas perdían su posición (p. ej. los juegos de
      // videollamada caían en cualquier parte) y el duplicado heredaba un
      // sorteo viejo aunque el banco hubiera cambiado.
      await insertRandomQuestionsFromBank(newEvent.id);

      window.alert('✅ Evento duplicado como borrador con sus preguntas. Recuerda cambiarle la fecha.');
      markSelfEventsMutation();
      loadDashboardData();
    } catch (err) {
      window.alert('Error inesperado al duplicar');
    }
  };

  const handleRevealLocation = async (eventId: string) => {
    // Se leen los datos ANTES de confirmar: no tiene sentido preguntar si al
    // final no se va a poder revelar.
    let eventData: any;
    {
      const { data, error: fetchError } = await supabase
        .from('events')
        .select('*')
        .eq('id', eventId)
        .single();

      if (fetchError || !data) {
        window.alert('Error al obtener datos del evento');
        return;
      }
      eventData = data;
    }

    // Revelar dispara los correos y WhatsApps con el lugar. Si falta un dato,
    // esos mensajes salen cojos y no hay forma de recogerlos, asi que se
    // bloquea antes en vez de avisar despues.
    const lleno = (v: any) => typeof v === 'string' && v.trim().length > 0;
    const esVirtual = eventData.type === 'virtual';

    // Un evento virtual no tiene lugar, dirección ni coordenadas: lo único que
    // tiene que estar listo es el link del Meet. Sin esta rama, los cuatro
    // requisitos de abajo lo bloquearían para siempre y los correos y WhatsApps
    // automáticos nunca saldrían.
    if (esVirtual) {
      if (!lleno(eventData.meet_link)) {
        window.alert(
          'No se puede activar el acceso todavía.\n\n' +
          'Falta el link de la videollamada (Google Meet).\n\n' +
          'Activar envía el correo y el WhatsApp avisando que ya se puede entrar, y esos ' +
          'mensajes no se pueden recoger. Complétalo en Editar evento y vuelve a intentarlo.'
        );
        return;
      }
      const ok = window.confirm(
        '¿Activar el acceso a la videollamada?\n\n' +
        'A partir de ahora, a los asistentes les aparece el botón para entrar 15 minutos antes ' +
        'de la hora del evento.\n\n' +
        'Se les enviará el correo y el WhatsApp avisando. El link NO va en esos mensajes: ' +
        'solo se abre desde la app, y ese botón es el que registra la asistencia.'
      );
      if (!ok) return;
    } else {
    const faltantes: string[] = [];
    if (!lleno(eventData.location_name)) faltantes.push('Nombre del lugar');
    if (!lleno(eventData.location_address)) faltantes.push('Dirección del lugar');
    if (!lleno(eventData.gps_link)) faltantes.push('Link del computador (para el GPS)');
    if (!lleno(eventData.maps_link)) faltantes.push('Link para mostrar');

    if (faltantes.length > 0) {
      window.alert(
        'No se puede revelar la ubicación todavía.\n\n' +
        'Falta por llenar:\n' + faltantes.map(f => '  • ' + f).join('\n') +
        '\n\nRevelar envía el correo y el WhatsApp con el lugar, y esos mensajes ya no se pueden recoger. ' +
        'Completa los datos en Editar evento y vuelve a intentarlo.'
      );
      return;
    }

    // El link del GPS puede estar puesto pero sin coordenadas utilizables (si
    // se pego el link corto del celular en vez del largo del computador). Sin
    // coordenadas, el "confirmar llegada" del asistente no funciona.
    if (eventData.latitude == null || eventData.longitude == null) {
      window.alert(
        'No se puede revelar la ubicación todavía.\n\n' +
        'El link del GPS está puesto, pero no se le pudieron sacar las coordenadas. ' +
        'Sin ellas, los asistentes no van a poder confirmar su llegada.\n\n' +
        'Abre el lugar en Google Maps DESDE EL COMPUTADOR y pega la dirección larga ' +
        '(la que lleva @ seguido de dos números).'
      );
      return;
    }

    const confirmed = window.confirm(
      '¿Revelar la ubicación de este evento?\n\n' +
      eventData.location_name + '\n' + eventData.location_address + '\n\n' +
      'Se les enviará el correo y el WhatsApp con el lugar a los asistentes confirmados.'
    );
    if (!confirmed) return;
    }

    try {

      // Build full location string for the app's `location` column
      const fullLocation = esVirtual
        ? 'Videollamada'
        : ([eventData.location_name, eventData.location_address]
            .filter(Boolean).join(' — ') || 'Ubicación revelada');

      const { error } = await supabase
        .from('events')
        .update({ 
          is_location_revealed: true,
          location: fullLocation,
        })
        .eq('id', eventId);

      if (error) {
        window.alert('Error al revelar ubicación: ' + error.message);
        return;
      }

      // Enviar de inmediato el recordatorio a los asistentes confirmados de este evento.
      // Se espera (await) ANTES del alert bloqueante: si se dispara despues de
      // window.alert() y no se espera, el navegador puede cancelar el POST a
      // mitad de camino (solo llega el preflight OPTIONS) si el usuario cierra
      // la pestaña o la app pasa a segundo plano justo al cerrar el dialogo.
      try {
        await supabase.functions.invoke('send-email-reminders', { body: { event_id: eventId } });
      } catch (err) {
        console.error('Error enviando recordatorio inmediato (email):', err);
      }
      try {
        await supabase.functions.invoke('send-push-reminders', { body: { event_id: eventId } });
      } catch (err) {
        console.error('Error enviando recordatorio inmediato (push):', err);
      }

      window.alert('Ubicación revelada exitosamente');

      markSelfEventsMutation();
      loadDashboardData();
    } catch (error) {
      console.error('Failed to reveal location:', error);
    }
  };

  // Al cerrar un evento, crea automaticamente borradores para las proximas
  // semanas (mismo dia de la semana = fecha + N dias), con el nombre
  // actualizado a la nueva fecha y el resto de campos igual que al duplicar.
  // Devuelve un texto para avisarle al admin que paso con cada borrador.
  const MESES_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  const createDraftForOffset = async (event: Event, daysOffset: number): Promise<string> => {
    // La columna date/start_time es un timestamptz: guarda el instante de
    // inicio del evento en UTC. Tomamos ese instante y le sumamos exactamente
    // los dias pedidos. Colombia no tiene horario de verano, asi que sumar
    // dias exactos mantiene la misma hora local y el mismo dia de la semana.
    const baseIso = event.date || event.start_time;
    const base = baseIso ? new Date(baseIso) : null;
    if (!base || isNaN(base.getTime())) {
      return 'No se pudo crear el borrador: el evento no tiene una fecha valida.';
    }
    const MS_POR_DIA = 24 * 60 * 60 * 1000;
    const shiftedIso = new Date(base.getTime() + daysOffset * MS_POR_DIA).toISOString();

    // start_time: mismo corrimiento (si el evento lo tiene).
    let nextStartTime: string | null = null;
    if (event.start_time) {
      const st = new Date(event.start_time);
      if (!isNaN(st.getTime())) {
        nextStartTime = new Date(st.getTime() + daysOffset * MS_POR_DIA).toISOString();
      }
    }

    // Fecha para el NOMBRE: el dia calendario en hora de Colombia (America/
    // Bogota), que es como el admin lee y nombra las fechas — NO el dia en UTC,
    // que para eventos de noche cae un dia despues.
    const localYMD = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(shiftedIso)); // "2026-08-13"
    const [, lmStr, ldStr] = localYMD.split('-');
    const nuevaFechaTexto = `${Number(ldStr)} de ${MESES_ES[Number(lmStr) - 1]}`;

    // Nombre: reemplaza la fecha entre parentesis por la nueva; si no hay
    // parentesis, la agrega al final.
    let nextName: string | null = null;
    if (event.name) {
      nextName = /\([^)]*\)/.test(event.name)
        ? event.name.replace(/\([^)]*\)([^()]*)$/, `(${nuevaFechaTexto})$1`).trim()
        : `${event.name} (${nuevaFechaTexto})`;
    }

    // Anti-duplicado: si ya existe un evento con ese mismo nombre (el nombre ya
    // incluye la fecha local), no creamos otro repetido.
    if (nextName) {
      try {
        const { data: existing } = await supabase
          .from('events').select('id').eq('name', nextName).limit(1);
        if (existing && existing.length > 0) {
          return `Ya existia un evento "${nextName}", no se creo un duplicado.`;
        }
      } catch (e) {
        // Si el chequeo falla, seguimos e intentamos crear igual.
      }
    }

    const { data: newEvent, error } = await supabase.from('events').insert({
      name: nextName,
      subtitulo: event.subtitulo || null,
      city: event.city,
      cities: ciudadesDeEvento(event),
      nacional: esNacional(event),
      description: event.description,
      type: event.type,
      date: shiftedIso,
      start_time: nextStartTime ?? shiftedIso,
      time: event.time,
      // El lugar NO se copia a proposito: los borradores quedan sin lugar,
      // direccion ni link de maps para llenarlos despues.
      location_name: '',
      location_address: '',
      maps_link: '',
      meet_link: '',
      require_gps_verification: event.require_gps_verification,
      is_location_revealed: false,
      max_participants: event.max_participants,
      current_participants: 0,
      event_status: 'draft',
      price: event.price,
    }).select('id').single();

    if (error || !newEvent) {
      return 'El evento se cerro, pero no se pudo crear el borrador siguiente: ' + (error?.message || 'sin respuesta');
    }

    // Preguntas del borrador: en vez de copiar las del evento cerrado, se toma
    // un subconjunto ALEATORIO fresco del banco global (8/nivel + fijada), para
    // que la siguiente semana no repita las mismas preguntas.
    try {
      await insertRandomQuestionsFromBank(newEvent.id);
    } catch (e) {
      console.error('Error asignando preguntas al borrador siguiente:', e);
    }

    const nombreMostrado = nextName || `${event.type} - ${event.city}`;
    return `Se creo el borrador "${nombreMostrado}" para el ${nuevaFechaTexto}. Revisalo y publicalo cuando quieras.`;
  };

  const handleCloseEvent = async (eventId: string) => {
    const confirmed = window.confirm('¿Cerrar este evento? Se crearán automáticamente 2 borradores para las próximas dos semanas (mismo día y hora).');
    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from('events')
        .update({ event_status: 'closed' })
        .eq('id', eventId);

      if (error) {
        window.alert('Error al cerrar evento: ' + error.message);
        return;
      }

      // Marca los no-shows (cupos pagados que no confirmaron asistencia) de
      // este evento. El cron notify-no-show se encarga luego de avisarles.
      try {
        await supabase.rpc('flag_event_no_shows', { p_event_id: eventId });
      } catch (e) {
        console.error('flag_event_no_shows fallo:', e);
      }

      // Crear los borradores de las proximas dos semanas (+7 y +14 dias, mismo
      // dia de la semana) a partir del evento cerrado.
      const closedEvent = events.find(e => e.id === eventId);
      let nextMsg = '';
      if (closedEvent) {
        for (const daysOffset of [7, 14]) {
          nextMsg += '\n\n' + await createDraftForOffset(closedEvent, daysOffset);
        }
      }

      window.alert('Evento cerrado exitosamente.' + nextMsg);
      markSelfEventsMutation();
      loadDashboardData();
    } catch (error) {
      console.error('Failed to close event:', error);
    }
  };

  const handleToggleRegistration = async (eventId: string, closeIt: boolean) => {
    const confirmed = window.confirm(closeIt ? 'Cerrar inscripciones de este evento' : 'Reabrir inscripciones de este evento'); 
    if (!confirmed) return;
    try {
      const { error } = await supabase
      .from('events')
      .update({ is_full: closeIt })
      .eq('id', eventId);
      if (error) {
        window.alert('Error al actualizar inscripciones: ' + error.message);
        return;
      }

      window.alert(closeIt ? 'Inscripciones cerradas' : 'Inscripciones reabiertas');
      markSelfEventsMutation();
      loadDashboardData();
    } catch (error) {
      console.error('Failed to toggle registration:', error);
    }
  };

  const handlePublishEvent = async (eventId: string) => {
    // Los borradores automaticos y los duplicados nacen sin link de Meet (a
    // proposito: cada videollamada tiene el suyo). No se publican sin el.
    const ev = events.find((e: any) => e.id === eventId) as any;
    if (ev?.type === 'virtual' && !(ev.meet_link || '').trim()) {
      window.alert('Esta videollamada no tiene link de Google Meet.\n\nPonlo en Editar evento antes de publicarla.');
      return;
    }
    const confirmed = window.confirm('¿Publicar este evento?');
    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from('events')
        .update({ event_status: 'published' })
        .eq('id', eventId);

      if (error) {
        window.alert('Error al publicar evento: ' + error.message);
        return;
      }

      window.alert('Evento publicado exitosamente');
      markSelfEventsMutation();
      loadDashboardData();
    } catch (error) {
      console.error('Failed to publish event:', error);
    }
  };

  const loadSubscriptions = async (force?: boolean) => {
    // Las coronas premium de todo el panel salen de la misma fuente: si alguien
    // mira Suscripciones es buen momento para traerlas frescas.
    recargarSuscriptoresActivos(!!force);
    if (subscriptionsLoaded && !force) return;
    setSubscriptionsLoading(true);
    try {
      const [subsRes, eventsRes, revenueRes, porMesRes] = await Promise.all([
        supabase.rpc('get_all_subscriptions_for_admin'),
        // No es get_subscription_events_for_admin (obsoleta): esa filtraba por
        // payment_method = 'subscription', asi que la ficha de cada suscriptor
        // escondia todo lo que la persona habia reservado ANTES de suscribirse.
        // Esta trae el historial completo con las banderas con_suscripcion /
        // antes_de_suscripcion y el suscrito_at para poder agrupar.
        supabase.rpc('get_subscription_user_events_for_admin'),
        // Los totales de plata NO se pueden sumar desde la lista de arriba:
        // subscriptions guarda una sola fila por persona con el precio del
        // ciclo actual. Salen de subscription_charges, que es el historial.
        supabase.rpc('get_subscription_revenue_for_admin'),
        // Lo mismo que la tarjeta de renovaciones, pero partido por mes.
        supabase.rpc('get_subscription_renewals_by_month_for_admin'),
      ]);
      if (subsRes.error) {
        console.error('Error loading subscriptions:', subsRes.error);
        window.alert('Error al cargar suscripciones: ' + subsRes.error.message);
      } else {
        setSubscriptions(subsRes.data || []);
      }
      if (eventsRes.error) {
        console.error('Error loading subscription events:', eventsRes.error);
      } else {
        setSubscriptionEvents(eventsRes.data || []);
      }
      if (revenueRes.error) {
        console.error('Error loading subscription revenue:', revenueRes.error);
      } else {
        setSubscriptionRevenue((revenueRes.data || [])[0] || null);
      }
      if (porMesRes.error) {
        console.error('Error loading renewals by month:', porMesRes.error);
      } else {
        setRenovacionesPorMes(porMesRes.data || []);
      }
      setSubscriptionsLoaded(true);
    } catch (error) {
      console.error('Failed to load subscriptions:', error);
    } finally {
      setSubscriptionsLoading(false);
    }
  };

  const loadQuestions = async () => {
    setLoadingQuestions(true);
    try {
      // Se trae TODO el banco de una: el nivel activo se filtra en memoria, y
      // el buscador (R) y el ranking (S) necesitan los 3 niveles a la vez.
      const { data, error } = await supabase
        .from('event_questions')
        .select('*')
        .is('event_id', null)
        .order('level', { ascending: true })
        .order('question_order', { ascending: true });

      if (error) {
        console.error('Error loading questions:', error);
        window.alert('Error al cargar preguntas: ' + error.message);
        return;
      }

      setAllQuestions(data || []);
      setQuestions((data || []).filter((q: any) => q.level === selectedLevel));

      // Métricas de impacto (S): mesas y promedio por texto de pregunta.
      const { data: statsRows } = await supabase.from('question_stats_summary').select('*');
      const statsMap = new Map<string, { mesas: number; avg: number }>();
      for (const s of statsRows || []) {
        statsMap.set(s.question_text, { mesas: s.mesas, avg: s.avg_seconds });
      }
      setQuestionStats(statsMap);

      // Votación 👍/👎 (U): agregados anónimos por pregunta.
      const { data: voteRows } = await supabase.from('question_votes_summary').select('*');
      const votesMap = new Map<string, { up: number; down: number; pct: number }>();
      for (const v of voteRows || []) {
        votesMap.set(v.question_text, { up: v.up, down: v.down, pct: v.pct_up });
      }
      setQuestionVotes(votesMap);

      // Cupo por nivel (Q) desde app_config.
      const { data: cfgRows } = await supabase
        .from('app_config')
        .select('key, value')
        .in('key', ['questions_per_level_divertido', 'questions_per_level_sensual', 'questions_per_level_atrevido']);
      const cfg = { divertido: 8, sensual: 8, atrevido: 8 };
      for (const row of cfgRows || []) {
        const n = parseInt(row.value, 10);
        if (!Number.isNaN(n) && n >= 1) {
          if (row.key === 'questions_per_level_divertido') cfg.divertido = n;
          if (row.key === 'questions_per_level_sensual') cfg.sensual = n;
          if (row.key === 'questions_per_level_atrevido') cfg.atrevido = n;
        }
      }
      setQuestionsPerLevel(cfg);
      setQplDraft({ divertido: String(cfg.divertido), sensual: String(cfg.sensual), atrevido: String(cfg.atrevido) });
    } catch (error) {
      console.error('Failed to load questions:', error);
    } finally {
      setLoadingQuestions(false);
    }
  };

  // Normalización para el buscador y el anti-duplicados: sin tildes ni mayúsculas.
  const normalizeQuestionText = (s: string): string =>
    (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // Anti-duplicados (R2): la más parecida del banco a un texto dado.
  const findSimilarQuestion = (text: string): any | null => {
    const words = normalizeQuestionText(text).split(/\s+/).filter((w) => w.length > 3);
    if (words.length < 2) return null;
    let best: any = null;
    let bestScore = 0;
    for (const q of allQuestions) {
      const target = normalizeQuestionText(q.question_text);
      const score = words.filter((w) => target.includes(w)).length;
      if (score > bestScore) { bestScore = score; best = q; }
    }
    return bestScore >= 3 || (bestScore >= 2 && words.length <= 3) ? best : null;
  };

  // Guardar el cupo de preguntas por evento (Q). Avisa si alguna FIJADA queda
  // por fuera del nuevo cupo de su nivel.
  const handleSaveQuestionsPerLevel = async () => {
    const parsed = {
      divertido: parseInt(qplDraft.divertido, 10),
      sensual: parseInt(qplDraft.sensual, 10),
      atrevido: parseInt(qplDraft.atrevido, 10),
    };
    for (const [lvl, n] of Object.entries(parsed)) {
      if (Number.isNaN(n) || n < 1) {
        window.alert(`El número de ${lvl} no es válido (mínimo 1).`);
        return;
      }
    }
    try {
      for (const [lvl, n] of Object.entries(parsed)) {
        const key = `questions_per_level_${lvl}`;
        const { error } = await supabase
          .from('app_config')
          .upsert({ key, value: String(n), updated_at: new Date().toISOString() }, { onConflict: 'key' });
        if (error) {
          window.alert('Error guardando la configuración: ' + error.message);
          return;
        }
      }
      const fueras = allQuestions.filter(
        (q: any) => q.is_pinned && q.pinned_position && q.pinned_position > (parsed as any)[q.level]
      );
      setQuestionsPerLevel(parsed);
      if (fueras.length > 0) {
        window.alert(
          `✅ Guardado, pero OJO: ${fueras.length} pregunta(s) fijada(s) quedaron en una posición mayor que el nuevo cupo de su nivel y NO saldrán en los eventos. Reubícalas o sube el cupo.`
        );
      } else {
        window.alert(
          `✅ Guardado: ${parsed.divertido} Divertido · ${parsed.sensual} Coqueto · ${parsed.atrevido} Atrevido por evento. ` +
          'Aplica a eventos nuevos de inmediato; para los ya creados usa Sincronizar o el re-sorteo.'
        );
      }
    } catch (e: any) {
      console.error('handleSaveQuestionsPerLevel:', e);
    }
  };

  const handleAddQuestion = async () => {
    if (!newQuestionText.trim()) {
      window.alert('Por favor ingresa el texto de la pregunta');
      return;
    }

    // Anti-duplicados (R2): si ya existe una muy parecida en CUALQUIER nivel,
    // pedir confirmación antes de agregarla.
    const similar = findSimilarQuestion(newQuestionText);
    if (similar) {
      const lvlName = similar.level === 'divertido' ? '😄 Divertido' : similar.level === 'sensual' ? '😘 Coqueto' : '🔥 Atrevido';
      const proceed = window.confirm(
        `⚠️ Ya existe una pregunta muy parecida en ${lvlName}:\n\n"${similar.question_text}"\n\n¿Agregar la nueva de todas formas?`
      );
      if (!proceed) return;
    }

    try {
      const maxOrder = questions.length > 0 ? Math.max(...questions.map(q => q.question_order)) : -1;

      const { error } = await supabase
        .from('event_questions')
        .insert({
          event_id: null,
          level: selectedLevel,
          question_text: newQuestionText.trim(),
          question_order: maxOrder + 1,
          is_default: true,
          category: newQuestionCategory,
        });

      if (error) {
        console.error('Error adding question:', error);
        window.alert('Error al agregar pregunta: ' + error.message);
        return;
      }

      setNewQuestionText('');
      setNewQuestionCategory('opinion');
      loadQuestions();
      window.alert('Pregunta agregada exitosamente');
    } catch (error) {
      console.error('Failed to add question:', error);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    const target = allQuestions.find((q) => q.id === questionId) || questions.find((q) => q.id === questionId);
    const confirmed = window.confirm(
      target?.is_pinned
        ? 'Esta pregunta está FIJADA (sale en todos los eventos). ¿Eliminarla de todas formas?'
        : '¿Eliminar esta pregunta?'
    );
    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from('event_questions')
        .delete()
        .eq('id', questionId);

      if (error) {
        console.error('Error deleting question:', error);
        window.alert('Error al eliminar pregunta: ' + error.message);
        return;
      }

      loadQuestions();
      window.alert('Pregunta eliminada exitosamente');
    } catch (error) {
      console.error('Failed to delete question:', error);
    }
  };

  const handleUpdateQuestion = async (questionId: string, newText: string) => {
    if (!newText.trim()) {
      window.alert('El texto de la pregunta no puede estar vacío');
      return;
    }

    try {
      const { error } = await supabase
        .from('event_questions')
        .update({ question_text: newText.trim(), updated_at: new Date().toISOString() })
        .eq('id', questionId);

      if (error) {
        console.error('Error updating question:', error);
        window.alert('Error al actualizar pregunta: ' + error.message);
        return;
      }

      loadQuestions();
      window.alert('Pregunta actualizada exitosamente');
    } catch (error) {
      console.error('Failed to update question:', error);
    }
  };

  // Fijar / desfijar una pregunta del banco. Al fijar, toma la POSICIÓN donde
  // está dentro de SU NIVEL en ese momento (1..cupo del nivel): esa pregunta
  // saldrá en TODOS los eventos como la pregunta N de su nivel. Al desfijar,
  // vuelve al sorteo normal. Aplica a eventos nuevos de inmediato; los ya
  // creados necesitan el botón de sincronizar (o el re-sorteo puntual).
  // Funciona también desde los resultados del buscador (calcula la posición
  // dentro del nivel de la pregunta, no dentro de la lista filtrada).
  // Tocando el chip de categoría de una pregunta, la rota entre las 4
  // categorías (⚔️ Debate → 💭 Opinión → 📖 Anécdota → 🎯 Grupo → ⚔️...).
  const handleCycleQuestionCategory = async (question: any) => {
    const current: QuestionCategory = (question.category as QuestionCategory) || 'opinion';
    const updated = nextCategory(current);
    setQuestions(questions.map((q) => (q.id === question.id ? { ...q, category: updated } : q)));
    setAllQuestions(allQuestions.map((q) => (q.id === question.id ? { ...q, category: updated } : q)));
    const { error } = await supabase.from('event_questions').update({ category: updated }).eq('id', question.id);
    if (error) {
      console.error('Error actualizando categoría:', error);
      window.alert('Error al cambiar la categoría: ' + error.message);
      // revertir en memoria si falló en la base de datos
      setQuestions(questions.map((q) => (q.id === question.id ? { ...q, category: current } : q)));
      setAllQuestions(allQuestions.map((q) => (q.id === question.id ? { ...q, category: current } : q)));
    }
  };

  // Tocando el chip "Aplica a" de una pregunta del banco, rota entre
  // Todos → Solo videollamada → Solo presencial → Todos.
  const handleCycleQuestionAppliesTo = async (question: any) => {
    const current = question.applies_to || 'todos';
    const updated = current === 'todos' ? 'virtual' : current === 'virtual' ? 'presencial' : 'todos';
    setQuestions(questions.map((q) => (q.id === question.id ? { ...q, applies_to: updated } : q)));
    setAllQuestions(allQuestions.map((q) => (q.id === question.id ? { ...q, applies_to: updated } : q)));
    const { error } = await supabase.from('event_questions').update({ applies_to: updated }).eq('id', question.id);
    if (error) {
      console.error('Error actualizando applies_to:', error);
      window.alert('Error al cambiar a qué eventos aplica: ' + error.message);
      setQuestions(questions.map((q) => (q.id === question.id ? { ...q, applies_to: current } : q)));
      setAllQuestions(allQuestions.map((q) => (q.id === question.id ? { ...q, applies_to: current } : q)));
    }
  };

  const handleTogglePin = async (questionId: string) => {
    const target = allQuestions.find((q) => q.id === questionId);
    if (!target) return;
    const levelList = allQuestions.filter((q) => q.level === target.level);
    const index = levelList.findIndex((q) => q.id === questionId);
    if (index === -1) return;
    const cupo = (questionsPerLevel as any)[target.level] || QUESTIONS_PER_LEVEL_DEFAULT;

    let update: any;
    if (target.is_pinned) {
      update = { is_pinned: false, pinned_position: null };
    } else {
      const position = index + 1;
      if (position > cupo) {
        window.alert(
          `Solo se pueden fijar preguntas en las posiciones 1 a ${cupo} (cada evento recibe ${cupo} en este nivel). ` +
          'Arrastra la pregunta más arriba, a la posición donde quieres que salga, y vuelve a fijarla.'
        );
        return;
      }
      // Dos fijadas chocan solo si pueden caer en el MISMO evento: una "solo
      // videollamada" y una "solo presencial" sí pueden compartir posición.
      const targetAppliesTo = target.applies_to || 'todos';
      const conflict = levelList.find((q) => {
        if (!q.is_pinned || q.pinned_position !== position || q.id === questionId) return false;
        const other = q.applies_to || 'todos';
        return other === 'todos' || targetAppliesTo === 'todos' || other === targetAppliesTo;
      });
      if (conflict) {
        window.alert(`Ya hay una pregunta fijada en la posición ${position}. Desfíjala primero o mueve esta a otra posición.`);
        return;
      }
      update = { is_pinned: true, pinned_position: position };
    }

    try {
      const { error } = await supabase
        .from('event_questions')
        .update({ ...update, updated_at: new Date().toISOString() })
        .eq('id', questionId);
      if (error) {
        window.alert('Error al fijar/desfijar: ' + error.message);
        return;
      }
      loadQuestions();
    } catch (error) {
      console.error('Failed to toggle pin:', error);
    }
  };


  const handleDragStart = (questionId: string) => {
    setDraggedQuestionId(questionId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (targetQuestionId: string) => {
    if (!draggedQuestionId || draggedQuestionId === targetQuestionId) {
      setDraggedQuestionId(null);
      return;
    }

    const draggedIndex = questions.findIndex(q => q.id === draggedQuestionId);
    const targetIndex = questions.findIndex(q => q.id === targetQuestionId);

    if (draggedIndex === -1 || targetIndex === -1) {
      setDraggedQuestionId(null);
      return;
    }

    // Reorder questions array
    const newQuestions = [...questions];
    const [draggedQuestion] = newQuestions.splice(draggedIndex, 1);
    newQuestions.splice(targetIndex, 0, draggedQuestion);

    // Update question_order for all questions
    const updates = newQuestions.map((q, index) => ({
      id: q.id,
      question_order: index,
    }));

    // Optimistically update UI (también allQuestions, que alimenta buscador,
    // ranking y el cálculo de posiciones al fijar).
    setQuestions(newQuestions);
    const orderById = new Map(updates.map((u) => [u.id, u.question_order]));
    setAllQuestions(allQuestions.map((q) => (orderById.has(q.id) ? { ...q, question_order: orderById.get(q.id) } : q))
      .sort((a, b) => (a.level === b.level ? a.question_order - b.question_order : a.level.localeCompare(b.level))));
    setDraggedQuestionId(null);

    // Update database
    try {
      for (const update of updates) {
        const { error } = await supabase
          .from('event_questions')
          .update({ question_order: update.question_order, updated_at: new Date().toISOString() })
          .eq('id', update.id);

        if (error) {
          console.error('Error updating question order:', error);
          window.alert('Error al reordenar preguntas: ' + error.message);
          loadQuestions(); // Reload to revert
          return;
        }
      }

    } catch (error) {
      console.error('Failed to reorder questions:', error);
      window.alert('Error inesperado al reordenar preguntas');
      loadQuestions(); // Reload to revert
    }
  };

  // Sacar a alguien de un evento. Hay TRES caminos, y el que decide es una
  // persona mirando el caso, no el reloj:
  //
  //   'saldo'     -> canceló a tiempo. Recupera en saldo virtual lo que pagó y
  //                  le llega su correo de cancelación.
  //   'silencio'  -> pidió salirse tarde pero con un motivo que aceptas. Sale y
  //                  ya: sin saldo, sin correo y SIN falta.
  //   'amonestar' -> pidió salirse tarde y sin motivo que valga. Sin saldo y con
  //                  la falta de siempre: correo + push y la escalera de
  //                  castigos (1a aviso, 2a 15 dias sin reservar, 3a 60 dias).
  //
  // Antes esto era un "delete" de la cita: la persona perdia cupo y plata, no se
  // enteraba de nada, y se borraba el registro de cuanto habia pagado (ese dato
  // vive en la misma fila). Ahora la cita queda como 'cancelada': el cupo se
  // libera igual, desaparece de esta lista, y el historial de la venta se
  // conserva. Todo lo decide la funcion admin_sacar_del_evento en la base, para
  // que el saldo y el aviso no dependan de que la pantalla haga bien su parte.
  const handleSacarAsistente = async (
    attendeeId: string,
    attendeeName: string,
    modo: 'saldo' | 'silencio' | 'amonestar',
  ) => {
    const mensaje =
      modo === 'saldo'
        ? `¿Sacar a ${attendeeName} del evento y DEVOLVERLE el saldo?\n\nRecupera en saldo lo que pagó y recibe el correo de cancelación.`
        : modo === 'silencio'
        ? `¿Sacar a ${attendeeName} del evento SIN saldo y SIN avisarle?\n\nNo se le devuelve nada, no recibe ningún correo y no le queda falta.\n\nEs para quien pide salirse tarde pero con un motivo que aceptas.`
        : `¿Sacar a ${attendeeName} y AMONESTARLO?\n\nNo se le devuelve saldo y se le registra una falta: le llega el correo y la notificación, y si ya tenía una falta activa la cuenta le queda suspendida para reservar (2a vez 15 días, 3a 60).\n\nEs para quien cancela tarde sin un motivo que valga.`;
    if (!window.confirm(mensaje)) return;

    try {
      const { data, error } = await supabase.rpc('admin_sacar_del_evento_modo', {
        p_appointment_id: attendeeId,
        p_modo: modo,
      });

      if (error) {
        console.error('Error al sacar del evento:', error);
        window.alert('Error al sacar del evento: ' + error.message);
        return;
      }

      const monto = Number((data as any)?.monto || 0);
      if ((data as any)?.ya_estaba_cancelada) {
        window.alert(`${attendeeName} ya estaba fuera del evento.`);
      } else if ((data as any)?.con_saldo) {
        window.alert(
          `${attendeeName} salió del evento.\n\nSe le abonaron $${monto.toLocaleString('es-CO')} de saldo y se le avisó por correo.`
        );
      } else if ((data as any)?.sin_saldo_que_devolver) {
        window.alert(
          `${attendeeName} salió del evento.\n\nNo había saldo que devolver (suscripción, cortesía o gratis), así que salió en silencio.`
        );
      } else if ((data as any)?.modo === 'amonestar') {
        window.alert(
          `${attendeeName} salió del evento.\n\nSin saldo y con la falta registrada: le llega el correo y la notificación.`
        );
      } else {
        window.alert(`${attendeeName} salió del evento.\n\nSin saldo y sin avisarle.`);
      }

      if (selectedEventForAttendees) {
        handleViewAttendees(selectedEventForAttendees);
      }
    } catch (error) {
      console.error('Failed to remove attendee:', error);
      window.alert('Error inesperado al sacar del evento');
    }
  };

  const loadEventMatchesAndRatings = async (eventId: string) => {
    setLoadingMatches(true);
    try {
      // Load matches
      const { data: matchesData, error: matchesError } = await supabase
        .from('event_matches')
        .select(`
          *,
          user1:users!event_matches_user1_id_fkey(id, name, email),
          user2:users!event_matches_user2_id_fkey(id, name, email)
        `)
        .eq('event_id', eventId)
        .order('level', { ascending: true })
        .order('created_at', { ascending: true });

      if (matchesError) {
        console.error('Error loading matches:', matchesError);
      } else {
        setEventMatches(matchesData || []);
      }

      // Load ratings
      const { data: ratingsData, error: ratingsError } = await supabase
        .from('event_ratings')
        .select(`
          *,
          rater:users!event_ratings_rater_user_id_fkey(id, name),
          rated:users!event_ratings_rated_user_id_fkey(id, name)
        `)
        .eq('event_id', eventId)
        .order('created_at', { ascending: false });

      if (ratingsError) {
        console.error('Error loading ratings:', ratingsError);
      } else {
        setEventRatings(ratingsData || []);
      }
    } catch (error) {
      console.error('Failed to load matches and ratings:', error);
    } finally {
      setLoadingMatches(false);
    }
  };

  // NEW: Open configuration modal
  const handleOpenConfigModal = (event: Event) => {
    setSelectedEventForConfig(event);
    setShowConfigModal(true);
    // Reset del visor de preguntas: evita mostrar por un instante los datos
    // del evento anterior mientras carga el nuevo.
    setShowEventQuestionsViewer(false);
    setEventAssignedQuestions([]);
  };

  // Re-sortea (reemplaza) las preguntas de TODOS los eventos abiertos de hoy en
  // adelante usando el banco global ACTUAL: cupo por nivel de app_config al azar por
  // nivel, con la pregunta fijada de primera en Divertido. Es la misma lógica
  // que se aplica al crear un evento (insertRandomQuestionsFromBank).
  const handleSyncQuestionsToAllEvents = async (mezclarPorCategoria: boolean = true) => {
    const comoReparte = mezclarPorCategoria
      ? 'Reparte PAREJO entre las 4 categorías (⚔️ debate, 💭 opinión, 📖 anécdota, 🎯 juego), para que no salga una dinámica de puro debate ni de puras anécdotas.'
      : 'AZAR PURO, sin mirar categorías: cada pregunta del nivel tiene la misma probabilidad. Si el banco tiene muchas de una categoría, van a salir más.';
    const confirmed = window.confirm(
      'Esto RE-SORTEA las preguntas de TODOS los eventos abiertos (publicados y en borrador) de HOY en adelante, ' +
      'usando el banco actual: 8 por nivel, con las preguntas FIJADAS 📌 en su posición exacta.\n\n' +
      comoReparte + '\n\n' +
      'Se REEMPLAZAN las preguntas que tengan ahora. ¿Continuar?'
    );
    if (!confirmed) return;

    setLoadingQuestions(true);
    try {
      const { data: allEvents, error: eventsError } = await supabase
        .from('events')
        .select('id, date, event_status')
        .in('event_status', ['published', 'draft']);

      if (eventsError || !allEvents) {
        window.alert('No se pudieron cargar los eventos: ' + (eventsError?.message || ''));
        return;
      }

      // Solo eventos de HOY en adelante (fecha local de Bogotá >= hoy).
      const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' });
      const hoy = fmt.format(new Date());
      const targets = allEvents.filter((e: any) => e.date && fmt.format(new Date(e.date)) >= hoy);

      if (targets.length === 0) {
        window.alert('No hay eventos abiertos de hoy en adelante para sincronizar.');
        return;
      }

      let ok = 0;
      for (const ev of targets) {
        try {
          await insertRandomQuestionsFromBank(ev.id, mezclarPorCategoria);
          ok++;
        } catch (e) {
          console.error('Error re-sorteando evento', ev.id, e);
        }
      }

      window.alert(
        `✅ Listo. Se re-sortearon las preguntas de ${ok} evento(s) abierto(s), del banco actual.\n\n` +
        (mezclarPorCategoria ? 'Modo: equilibrado por categoría.' : 'Modo: al azar, sin mirar categorías.')
      );
      loadQuestions();
    } catch (err: any) {
      console.error('handleSyncQuestionsToAllEvents error:', err);
      window.alert('Error inesperado: ' + err.message);
    } finally {
      setLoadingQuestions(false);
    }
  };

  // Re-sortea las preguntas de UN solo evento (botón dentro de la config del
  // evento). Mismo criterio: 8 por nivel, fijadas en su posición + azar.
  // mezclarPorCategoria: igual que en el sorteo global, decide si el resto se
  // reparte parejo entre categorías o si es azar puro sobre todo el banco.
  const handleReshuffleEventQuestions = async (eventId: string, eventName?: string, mezclarPorCategoria: boolean = true) => {
    const comoReparte = mezclarPorCategoria
      ? 'Reparte PAREJO entre las 4 categorías (⚔️ debate, 💭 opinión, 📖 anécdota, 🎯 juego).'
      : 'AZAR PURO, sin mirar categorías: si el banco tiene muchas de una, van a salir más.';
    const confirmed = window.confirm(
      `¿Re-sortear las preguntas de "${eventName || 'este evento'}"?\n\n` +
      comoReparte + '\n\n' +
      'Se reemplazan por 8 nuevas por nivel. Las fijadas 📌 quedan en su posición en los dos modos.'
    );
    if (!confirmed) return;
    try {
      await insertRandomQuestionsFromBank(eventId, mezclarPorCategoria);
      window.alert(
        '✅ Preguntas re-sorteadas para este evento.\n\n' +
        (mezclarPorCategoria ? 'Modo: equilibrado por categoría.' : 'Modo: al azar, sin mirar categorías.')
      );
      // Si el visor de preguntas del evento está abierto, refrescarlo para
      // que muestre el mix nuevo sin que el admin tenga que cerrarlo y abrirlo.
      if (showEventQuestionsViewer) loadEventAssignedQuestions(eventId);
    } catch (e: any) {
      console.error('handleReshuffleEventQuestions error:', e);
      window.alert('Error al re-sortear: ' + (e?.message || ''));
    }
  };

  // Trae las preguntas REALES ya guardadas para un evento específico
  // (event_questions.event_id = eventId), con su categoría — para el visor
  // de solo lectura junto al botón de re-sortear.
  const loadEventAssignedQuestions = async (eventId: string) => {
    setLoadingEventAssignedQuestions(true);
    try {
      const { data, error } = await supabase
        .from('event_questions')
        .select('*')
        .eq('event_id', eventId)
        .order('level', { ascending: true })
        .order('question_order', { ascending: true });
      if (error) {
        console.error('Error cargando preguntas del evento:', error);
        window.alert('Error al cargar las preguntas de este evento: ' + error.message);
        setEventAssignedQuestions([]);
      } else {
        setEventAssignedQuestions(data || []);
      }
    } finally {
      setLoadingEventAssignedQuestions(false);
    }
  };

  const toggleEventQuestionsViewer = () => {
    const opening = !showEventQuestionsViewer;
    setShowEventQuestionsViewer(opening);
    if (opening && selectedEventForConfig) {
      loadEventAssignedQuestions(selectedEventForConfig.id);
    }
  };

  // Eliminar desde el ranking. Se busca por TEXTO porque el ranking agrupa por
  // texto: la misma pregunta vive como fila del banco y como copia en cada
  // evento. Los eventos CERRADOS no se tocan — ahi es historial de lo que se
  // jugo de verdad, y borrarlo falsearia las estadisticas de este ranking.
  const eliminarDelRanking = async (r: any) => {
    const ok = window.confirm(
      `¿Eliminar esta pregunta?\n\n"${r.question_text}"\n\n` +
      `Se quita del banco global y de los eventos abiertos, así que deja de salir. ` +
      `Los eventos ya cerrados no se tocan.`
    );
    if (!ok) return;

    const { data, error } = await supabase.rpc('admin_delete_question_by_text', {
      p_question_text: r.question_text,
    });
    if (error) {
      window.alert('No se pudo eliminar: ' + error.message);
      return;
    }

    const res: any = data || {};
    if (res.estaba_fijada) {
      window.alert('Ojo: esa pregunta estaba FIJADA. Ya no saldrá al abrir la dinámica.');
    }

    // Sigue en la lista (por estadistica), pero marcada como ya eliminada.
    setRanking(prev => prev.map(x => x.question_text === r.question_text ? { ...x, en_banco: false } : x));
    loadQuestions();

    const enEventos = res.eventos_abiertos || 0;
    window.alert(
      'Pregunta eliminada.' +
      (enEventos > 0 ? ` También se quitó de ${enEventos} evento${enEventos === 1 ? '' : 's'} abierto${enEventos === 1 ? '' : 's'}.` : '')
    );
  };

  // ── Detalle de la dinamica ─────────────────────────────────────────────
  const NIVEL_COLOR: Record<string, [string, string]> = {
    divertido: ['Divertido', '#075985'],
    sensual:   ['Coqueto',   '#5E35B1'],
    atrevido:  ['Atrevido',  '#9A3412'],
  };
  const mmss = (seg: number) => `${Math.floor(seg / 60)}:${String(Math.round(seg % 60)).padStart(2, '0')}`;

  // Detecta donde el grupo dejo de jugar: a partir de ahi TODAS las preguntas
  // restantes duran menos de 20 s. Con menos de 4 seguidas no se marca, para no
  // confundirlo con un par de preguntas flojas. Sin esto, las preguntas de la
  // cola quedarian castigadas por una noche en que nadie las jugo.
  const puntoDeAbandono = (filas: any[]) => {
    let corte = filas.length;
    for (let i = filas.length - 1; i >= 0; i--) {
      if (filas[i].seconds < 20) corte = i; else break;
    }
    return (filas.length - corte) >= 4 ? corte : -1;
  };

  const renderVotos = (up: number, down: number) => (
    <Text style={{ fontSize: 11.5, width: 54, textAlign: 'right' }}>
      {up === 0 && down === 0
        ? <Text style={{ color: '#9CA3AF' }}>—</Text>
        : <>
            {up > 0 && <Text style={{ color: '#15803D', fontWeight: '700' }}>👍{up} </Text>}
            {down > 0 && <Text style={{ color: '#B4442C', fontWeight: '700' }}>👎{down}</Text>}
          </>}
    </Text>
  );

  const renderKpi = (n: string, l: string, color?: string) => (
    <View key={l} style={{ backgroundColor: '#FAFAFA', borderWidth: 1, borderColor: '#E5E7EB',
                           borderRadius: 11, paddingVertical: 10, paddingHorizontal: 13, minWidth: 108 }}>
      <Text style={{ fontSize: 19, fontWeight: '800', color: color || '#1f2937' }}>{n}</Text>
      <Text style={{ fontSize: 11, color: '#6B7280', marginTop: 2 }}>{l}</Text>
    </View>
  );

  // Fila de una pregunta, con su barra de tiempo por persona.
  const filaTiempo = (
    key: string, izquierda: React.ReactNode, seg: number, porPersona: number,
    up: number, down: number, maxPP: number, tono: 'top' | 'low' | '' , apagada: boolean,
  ) => (
    <View key={key} style={{
      flexDirection: 'row', alignItems: 'center', gap: 9,
      paddingVertical: 7, paddingHorizontal: 9, borderRadius: 9,
      backgroundColor: '#FAFAFA', marginBottom: 4, opacity: apagada ? 0.55 : 1,
    }}>
      <View style={{ flex: 1, minWidth: 0 }}>{izquierda}</View>
      {renderVotos(up, down)}
      <View style={{ width: 168, flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <View style={{ flex: 1, height: 7, backgroundColor: '#EFE7EB', borderRadius: 4, overflow: 'hidden' }}>
          <View style={{
            width: `${Math.max(2, Math.round(Math.min(porPersona / maxPP, 1) * 100))}%`, height: 7,
            backgroundColor: tono === 'top' ? '#15803D' : tono === 'low' ? '#B4442C' : '#B03A6E',
            borderRadius: 4,
          }} />
        </View>
        <Text style={{ fontSize: 11.5, color: '#6B7280', minWidth: 74 }}>
          <Text style={{ color: '#1f2937', fontWeight: '700' }}>{mmss(seg)}</Text> · {porPersona} c/u
        </Text>
      </View>
    </View>
  );

  // Vista "Por evento": la noche completa, pregunta por pregunta.
  const renderDetalleEvento = () => {
    const ev = eventosDinamica.find(e => e.event_id === eventoDetalleId);
    const filas = eventoDetalle;
    const corte = puntoDeAbandono(filas);
    const vivas = corte === -1 ? filas : filas.slice(0, corte);
    const pps = vivas.map(f => Number(f.seg_por_persona) || 0);
    const maxPP = Math.max(0.1, ...pps);
    const mejor = Math.max(...pps, 0), peor = Math.min(...pps, Infinity);
    const up = filas.reduce((t, f) => t + f.up, 0);
    const down = filas.reduce((t, f) => t + f.down, 0);

    let nivelActual: string | null = null;

    return (
      <View style={{ gap: 12 }}>
        <select
          style={{ backgroundColor: '#FAFAFA', border: '1px solid #E5E7EB', borderRadius: 9,
                   padding: '7px 10px', fontSize: 12.5, maxWidth: 340 }}
          value={eventoDetalleId}
          onChange={(e) => { setEventoDetalleId(e.target.value); loadEventoDetalle(e.target.value); }}
        >
          {eventosDinamica.map(e => (
            <option key={e.event_id} value={e.event_id}>{e.nombre} · {e.fecha}</option>
          ))}
        </select>

        {ev && (
          <View style={{ flexDirection: 'row', gap: 9, flexWrap: 'wrap' }}>
            {(() => {
              const grabadas = filas.length;
              const esperadas = filas.reduce((acc: any, f: any) => {
                acc[f.level] = f.preguntas_del_nivel || 0; return acc;
              }, {} as Record<string, number>);
              const totalEsperadas = Object.values(esperadas).reduce((a: number, b: any) => a + b, 0) as number;
              const incompleto = totalEsperadas > grabadas;
              return renderKpi(
                (incompleto ? '+' : '') + mmss(ev.total_seconds),
                incompleto ? `duró al menos (faltan ${totalEsperadas - grabadas})` : 'duró la dinámica',
                incompleto ? '#9A6B18' : undefined,
              );
            })()}
            {renderKpi(String(ev.personas), 'personas confirmadas')}
            {renderKpi(`${up} / ${down}`, '👍 y 👎 esa noche')}
            {renderKpi(
              ev.dinamica ? Number(ev.dinamica).toFixed(2) : '—',
              ev.respondieron > 0 ? `calificaron la dinámica (${ev.respondieron})` : 'sin evaluación',
              ev.dinamica == null ? '#9CA3AF' : Number(ev.dinamica) < 2.2 ? '#B4442C' : Number(ev.dinamica) > 2.6 ? '#15803D' : undefined,
            )}
          </View>
        )}

        {detalleCargando ? (
          <ActivityIndicator size="large" color="#880E4F" />
        ) : filas.length === 0 ? (
          <Text style={{ padding: 26, textAlign: 'center', color: '#9CA3AF', fontSize: 13 }}>
            Este evento no tiene datos de la dinámica.
          </Text>
        ) : (
          <View>
            {filas.map((f, i) => {
              const bloques: React.ReactNode[] = [];
              if (f.level !== nivelActual) {
                nivelActual = f.level;
                const [nom, color] = NIVEL_COLOR[f.level] || [f.level, '#6B7280'];
                const sub = filas.filter(x => x.level === f.level).reduce((t, x) => t + x.seconds, 0);
                const grabadas = filas.filter(x => x.level === f.level).length;
                const esperadas = f.preguntas_del_nivel || 0;
                const faltan = Math.max(0, esperadas - grabadas);
                bloques.push(
                  <View key={`lvl-${f.level}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: i === 0 ? 0 : 10, marginBottom: 4, flexWrap: 'wrap' }}>
                    <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color, textTransform: 'uppercase' }}>{nom}</Text>
                    <View style={{ flex: 1, height: 1, backgroundColor: color, opacity: 0.3, minWidth: 20 }} />
                    {faltan > 0 && (
                      // Sin este aviso, el subtotal se lee como si fuera la
                      // duracion real del nivel, y no lo es.
                      <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#9A6B18',
                                     backgroundColor: '#FBF3E2', borderRadius: 999,
                                     paddingVertical: 2, paddingHorizontal: 7 }}>
                        falta el tiempo de {faltan} de {esperadas}
                      </Text>
                    )}
                    <Text style={{ fontSize: 11.5, color: faltan > 0 ? '#9A6B18' : '#6B7280', fontWeight: '600' }}>
                      {faltan > 0 ? '+' : ''}{mmss(sub)}
                    </Text>
                  </View>
                );
              }
              if (i === corte) {
                bloques.push(
                  <View key="corte" style={{ flexDirection: 'row', gap: 9, alignItems: 'center',
                        backgroundColor: '#FBF3E2', borderRadius: 9, paddingVertical: 8, paddingHorizontal: 11, marginBottom: 5 }}>
                    <Text style={{ fontSize: 13 }}>⚠</Text>
                    <Text style={{ flex: 1, fontSize: 12, color: '#9A6B18', fontWeight: '600', lineHeight: 17 }}>
                      Aquí el grupo dejó de jugar — las {filas.length - corte} preguntas siguientes
                      se pasaron en menos de 20 segundos
                    </Text>
                  </View>
                );
              }
              const pp = Number(f.seg_por_persona) || 0;
              const apagada = corte !== -1 && i >= corte;
              const tono = apagada ? 'low' : pp === mejor ? 'top' : pp === peor ? 'low' : '';
              bloques.push(filaTiempo(
                `q-${i}`,
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={{ fontSize: 11, color: '#9CA3AF', width: 15 }}>{f.orden}</Text>
                  <Text style={{ flex: 1, fontSize: 12.5, color: '#1f2937', lineHeight: 17 }}>{f.question_text}</Text>
                </View>,
                f.seconds, pp, f.up, f.down, maxPP, tono as any, apagada,
              ));
              return bloques;
            })}
          </View>
        )}

        <Text style={{ fontSize: 11.5, color: '#9CA3AF', lineHeight: 17 }}>
          «c/u» son segundos por persona confirmada. En verde la pregunta que más conversación
          generó esa noche; en rojo la que menos. Los votos son los de ESE evento, no el acumulado.
        </Text>

        {/* Cierre de la noche, en dos medidas SEPARADAS porque miden cosas
            distintas y tienen fiabilidad distinta:
              - la dinamica: de la primera pregunta a la ultima
              - el GPS: hasta cuando se vio a alguien en el sitio (un PISO) */}
        {(() => {
          const c = detalleCierre;
          // Basta con tener una de las dos. Si se exigiera la presencia, la
          // duracion no se veria en ningun evento pasado: el GPS empieza a
          // reportar desde el primer evento tras el build.
          if (!c || (!c.ultima_presencia && !(c.inicio_dinamica && c.fin_dinamica))) return null;
          const hm = (t: string) => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' });
          const extraMin = c.fin_dinamica && c.ultima_presencia
            ? Math.round((new Date(c.ultima_presencia).getTime() - new Date(c.fin_dinamica).getTime()) / 60000)
            : null;
          const durDin = c.inicio_dinamica && c.fin_dinamica ? duracionLarga(c.inicio_dinamica, c.fin_dinamica) : null;
          const aproxDin = !c.inicio_exacto || !c.fin_exacto;

          const Fila = ({ etiqueta, children }: { etiqueta: string; children: any }) => (
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#6B21A8', width: 150 }}>{etiqueta}</Text>
              <View style={{ flex: 1, minWidth: 220 }}>{children}</View>
            </View>
          );

          return (
            <View style={{ marginTop: 10, backgroundColor: '#F7F3F5', borderRadius: 10, padding: 14, gap: 9 }}>
              {!!c.primer_ingreso && (
                <Fila etiqueta="PRIMER INGRESO">
                  <Text style={{ fontSize: 14, color: '#1f2937' }}>{hm(c.primer_ingreso)}</Text>
                </Fila>
              )}

              {!!durDin && (
                <Fila etiqueta="DURACIÓN DINÁMICA">
                  <Text style={{ fontSize: 14, color: '#1f2937' }}>
                    <Text style={{ fontWeight: '700' }}>{durDin}</Text>
                    {'  '}{hm(c.inicio_dinamica!)} a {hm(c.fin_dinamica!)}
                    {c.preguntas ? ` · ${c.preguntas} preguntas` : ''}
                    {aproxDin ? <Text style={{ color: '#9CA3AF' }}> · aprox.</Text> : null}
                  </Text>
                </Fila>
              )}

              {c.ultima_presencia ? (
                <Fila etiqueta="DURACIÓN SEGÚN GPS">
                  <Text style={{ fontSize: 14, color: '#1f2937' }}>
                    {/* Del primer ingreso a la ultima senal: la noche entera,
                        no solo las preguntas. Va en paralelo a la duracion de
                        la dinamica para poder compararlas de un vistazo. */}
                    {(() => {
                      const desde = c.primer_ingreso || c.inicio_dinamica;
                      const d = desde ? duracionLarga(desde, c.ultima_presencia!) : null;
                      return d ? (
                        <>
                          <Text style={{ fontWeight: '700' }}>{d}</Text>
                          {'  '}{hm(desde!)} a {hm(c.ultima_presencia!)}
                        </>
                      ) : (
                        <Text style={{ fontWeight: '700' }}>hasta las {hm(c.ultima_presencia!)}</Text>
                      );
                    })()}
                    <Text style={{ color: '#9CA3AF' }}> · como mínimo</Text>
                  </Text>
                  {extraMin !== null && extraMin > 0 && (
                    <Text style={{ fontSize: 13, color: '#1f2937', marginTop: 2 }}>
                      Se quedaron <Text style={{ fontWeight: '700' }}>{extraMin} min</Text> después de la última pregunta.
                    </Text>
                  )}
                  <Text style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>
                    {c.reportaron} de {c.total} reportaron ubicación. Es un mínimo: solo cuenta
                    mientras tengan la app abierta, así que si guardan el celular y siguen
                    conversando se queda corto — nunca se pasa.
                  </Text>
                </Fila>
              ) : (
                <Fila etiqueta="DURACIÓN SEGÚN GPS">
                  <Text style={{ fontSize: 13, color: '#9CA3AF' }}>
                    Sin datos. Empieza a registrarse desde el primer evento tras la próxima versión de la app.
                  </Text>
                </Fila>
              )}
            </View>
          );
        })()}
      </View>
    );
  };

  // Vista "Por pregunta": la misma pregunta, mesa por mesa.
  const renderHistorialPregunta = () => {
    const filas = preguntaHistorial;
    const pps = filas.map(f => Number(f.seg_por_persona) || 0);
    const maxPP = Math.max(0.1, ...pps);
    const media = pps.length ? pps.reduce((a, b) => a + b, 0) / pps.length : 0;
    const up = filas.reduce((t, f) => t + f.up, 0);
    const down = filas.reduce((t, f) => t + f.down, 0);
    const conDatos = ranking.filter(r => r.mesas > 0);

    return (
      <View style={{ gap: 12 }}>
        <select
          style={{ backgroundColor: '#FAFAFA', border: '1px solid #E5E7EB', borderRadius: 9,
                   padding: '7px 10px', fontSize: 12.5, width: '100%' }}
          value={preguntaHistorialTexto}
          onChange={(e) => { setPreguntaHistorialTexto(e.target.value); loadPreguntaHistorial(e.target.value); }}
        >
          <option value="">— Elige una pregunta —</option>
          {conDatos.map((r, i) => (
            <option key={i} value={r.question_text}>
              {r.question_text.length > 90 ? r.question_text.slice(0, 90) + '…' : r.question_text} ({r.mesas} mesas)
            </option>
          ))}
        </select>

        {filas.length > 0 && (
          <View style={{ flexDirection: 'row', gap: 9, flexWrap: 'wrap' }}>
            {renderKpi(String(filas.length), 'mesas donde se jugó')}
            {renderKpi(media.toFixed(1), 'segundos por persona')}
            {renderKpi(`${up} / ${down}`, '👍 y 👎 en total')}
            {renderKpi(
              `${mmss(Math.max(...filas.map(f => f.seconds)))} – ${mmss(Math.min(...filas.map(f => f.seconds)))}`,
              'de su mejor a su peor noche',
            )}
          </View>
        )}

        {detalleCargando ? (
          <ActivityIndicator size="large" color="#880E4F" />
        ) : !preguntaHistorialTexto ? (
          <Text style={{ padding: 26, textAlign: 'center', color: '#9CA3AF', fontSize: 13 }}>
            Elige una pregunta para ver cómo le fue en cada mesa.
          </Text>
        ) : filas.length === 0 ? (
          <Text style={{ padding: 26, textAlign: 'center', color: '#9CA3AF', fontSize: 13 }}>
            Esta pregunta no se ha jugado en ningún evento cerrado.
          </Text>
        ) : (
          <View>
            {filas.map((f, i) => {
              const pp = Number(f.seg_por_persona) || 0;
              const tono = pp === Math.max(...pps) ? 'top' : pp === Math.min(...pps) ? 'low' : '';
              return filaTiempo(
                `h-${i}`,
                <Text style={{ fontSize: 12.5, color: '#1f2937' }}>
                  <Text style={{ fontWeight: '700' }}>{f.nombre}</Text>
                  <Text style={{ color: '#9CA3AF' }}>  ·  {f.personas} personas</Text>
                </Text>,
                f.seconds, pp, f.up, f.down, maxPP, tono as any, false,
              );
            })}
          </View>
        )}

        <Text style={{ fontSize: 11.5, color: '#9CA3AF', lineHeight: 17 }}>
          La misma pregunta rinde muy distinto según el grupo, y los votos tampoco coinciden entre
          mesas. Por eso el ranking usa el promedio por persona y no el bruto.
        </Text>
      </View>
    );
  };

  // Ranking de preguntas: cruza los votos 👍/👎 con los segundos de conversacion
  // y las veces jugada. El puntaje y el veredicto los calcula el servidor
  // (admin_get_question_ranking), para que la formula viva en un solo sitio.
  const renderRanking = () => {
    const NIVEL_META: Record<string, [string, string, string]> = {
      divertido: ['Divertido', '#E0F2FE', '#075985'],
      sensual:   ['Coqueto',   '#EDE7F6', '#5E35B1'],
      atrevido:  ['Atrevido',  '#FFEDD5', '#9A3412'],
    };
    const VEREDICTO_META: Record<string, [string, string, string]> = {
      dejar:    ['Dejar',    '#E8F6EC', '#15803D'],
      eliminar: ['Eliminar', '#FBEDE8', '#B4442C'],
      observar: ['Observar', '#FBF3E2', '#9A6B18'],
      sin_datos:['Sin datos','#F3F4F6', '#9CA3AF'],
    };

    let lista = ranking.filter(r => !rankNivel || r.level === rankNivel);
    if (rankSoloSolidas) {
      lista = lista.filter(r => r.veredicto !== 'sin_datos');
    }
    // La barra mide el tiempo POR PERSONA, que es lo que usa el puntaje: con
    // mas gente en la mesa cada pregunta dura mas, y sin dividir una mesa de 15
    // le ganaria a una de 6 solo por ser grande.
    const maxSeg = Math.max(1, ...ranking.map(r => Number(r.seg_por_persona) || 0));

    const orden: Record<string, (a: any, b: any) => number> = {
      combinado: (a, b) => b.puntaje - a.puntaje,
      mejor: (a, b) => (b.up - b.down) - (a.up - a.down) || b.puntaje - a.puntaje,
      peor:  (a, b) => (a.up - a.down) - (b.up - b.down) || a.puntaje - b.puntaje,
      mas:   (a, b) => b.avg_seconds - a.avg_seconds,
      menos: (a, b) => a.avg_seconds - b.avg_seconds,
      mesas: (a, b) => b.mesas - a.mesas,
    };
    lista = [...lista].sort(orden[rankOrden]);

    // Las ya eliminadas no cuentan: el conteo es de lo que falta por decidir.
    const conteo = (v: string) => ranking.filter(r => r.veredicto === v && r.en_banco !== false).length;

    return (
      <View style={{ marginBottom: 16 }}>
        {/* Tres formas de mirar los mismos datos: el ranking del banco, una
            noche concreta, o el historial de una pregunta. */}
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 14,
                       paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#F0F0F2' }}>
          {([
            ['resumen', 'Resumen'],
            ['evento', '🗓️ Por evento'],
            ['pregunta', '❓ Por pregunta'],
          ] as const).map(([k, label]) => {
            const on = rankVista === k;
            return (
              <TouchableOpacity
                key={k}
                onPress={() => {
                  setRankVista(k as any);
                  if (k === 'evento') {
                    if (eventosDinamica.length === 0) loadEventosDinamica();
                    else if (eventoDetalleId && eventoDetalle.length === 0) loadEventoDetalle(eventoDetalleId);
                  }
                }}
                style={{
                  borderWidth: 1, borderColor: on ? '#1f2937' : '#E5E7EB',
                  backgroundColor: on ? '#1f2937' : '#FAFAFA',
                  borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: on ? '#FFFFFF' : '#6B7280' }}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {rankVista === 'evento' && renderDetalleEvento()}
        {rankVista === 'pregunta' && renderHistorialPregunta()}
        {rankVista === 'resumen' && (
        <>
        {/* Resumen arriba: cuantas hay de cada veredicto */}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          {(['dejar', 'observar', 'eliminar', 'sin_datos'] as const).map(v => {
            const [label, bg, color] = VEREDICTO_META[v];
            return (
              <View key={v} style={{ backgroundColor: bg, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 13, minWidth: 92 }}>
                <Text style={{ fontSize: 19, fontWeight: '800', color }}>{conteo(v)}</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color }}>{label}</Text>
              </View>
            );
          })}
        </View>

        {/* Controles */}
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
          <select
            style={{ backgroundColor: '#FAFAFA', border: '1px solid #E5E7EB', borderRadius: 9, padding: '7px 10px', fontSize: 12.5 }}
            value={rankOrden}
            onChange={(e) => setRankOrden(e.target.value as any)}
          >
            <option value="combinado">⭐ Puntaje combinado</option>
            <option value="mejor">Mejor valoradas</option>
            <option value="peor">Peor valoradas</option>
            <option value="mas">Más conversación</option>
            <option value="menos">Menos conversación</option>
            <option value="mesas">Más jugadas</option>
          </select>
          <select
            style={{ backgroundColor: '#FAFAFA', border: '1px solid #E5E7EB', borderRadius: 9, padding: '7px 10px', fontSize: 12.5 }}
            value={rankNivel}
            onChange={(e) => setRankNivel(e.target.value)}
          >
            <option value="">Todos los niveles</option>
            <option value="divertido">Divertido</option>
            <option value="sensual">Coqueto</option>
            <option value="atrevido">Atrevido</option>
          </select>
          <TouchableOpacity
            onPress={() => setRankSoloSolidas(v => !v)}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 7,
              backgroundColor: '#FAFAFA', borderWidth: 1, borderColor: '#E5E7EB',
              borderRadius: 9, paddingVertical: 7, paddingHorizontal: 10,
            }}
          >
            <View style={{
              width: 16, height: 16, borderRadius: 4, borderWidth: 2,
              borderColor: rankSoloSolidas ? '#880E4F' : '#CBD5E1',
              backgroundColor: rankSoloSolidas ? '#880E4F' : 'transparent',
              alignItems: 'center', justifyContent: 'center',
            }}>
              {rankSoloSolidas && <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>✓</Text>}
            </View>
            <Text style={{ fontSize: 12.5, color: '#374151' }}>Solo con evidencia suficiente</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={loadRanking} style={{ paddingVertical: 7, paddingHorizontal: 11, borderRadius: 9, backgroundColor: '#F3F4F6' }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#374151' }}>↻ Actualizar</Text>
          </TouchableOpacity>
          <Text style={{ marginLeft: 'auto', fontSize: 12, color: '#9CA3AF' }}>
            {lista.length} {lista.length === 1 ? 'pregunta' : 'preguntas'}
          </Text>
        </View>

        {rankingLoading ? (
          <View style={{ padding: 30, alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#880E4F" />
          </View>
        ) : lista.length === 0 ? (
          <Text style={{ padding: 26, textAlign: 'center', color: '#9CA3AF', fontSize: 13 }}>
            Nada con esos filtros.
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {lista.map((r, i) => {
              const [vLabel, vBg, vColor] = VEREDICTO_META[r.veredicto] || VEREDICTO_META.sin_datos;
              const [nLabel, nBg, nColor] = NIVEL_META[r.level] || ['Sin nivel', '#F3F4F6', '#9CA3AF'];
              const porPersona = Number(r.seg_por_persona) || 0;
              const pct = Math.max(2, Math.round((porPersona / maxSeg) * 100));
              const lento = porPersona > 0 && porPersona < 6;
              // Ya no esta en el banco: se muestra por estadistica, en gris y
              // sin boton, para que se vea que no hay nada que hacer con ella.
              const eliminada = r.en_banco === false;
              return (
                <View
                  key={r.question_text + i}
                  style={{
                    borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 11,
                    borderLeftWidth: 3, borderLeftColor: eliminada ? '#D1D5DB' : vColor,
                    padding: 11, backgroundColor: eliminada ? '#F9FAFB' : '#FFFFFF', gap: 8,
                    opacity: eliminada ? 0.75 : 1,
                  }}
                >
                  <View style={{ flexDirection: 'row', gap: 9, alignItems: 'flex-start' }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#9CA3AF', width: 20, paddingTop: 2 }}>{i + 1}</Text>
                    <Text style={{ flex: 1, fontSize: 13.5, color: eliminada ? '#6B7280' : '#1f2937', lineHeight: 19, textDecorationLine: eliminada ? 'line-through' : 'none' }}>{r.question_text}</Text>
                    <View style={{ backgroundColor: nBg, borderRadius: 999, paddingVertical: 2, paddingHorizontal: 7, marginTop: 2 }}>
                      <Text style={{ fontSize: 9.5, fontWeight: '800', color: nColor }}>{nLabel}</Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 13, alignItems: 'center', flexWrap: 'wrap', paddingLeft: 29 }}>
                    <Text style={{ fontSize: 12 }}>
                      {r.up + r.down > 0
                        ? <><Text style={{ color: '#15803D', fontWeight: '700' }}>👍 {r.up}</Text>
                            <Text style={{ color: '#B4442C', fontWeight: '700' }}>  👎 {r.down}</Text></>
                        : <Text style={{ color: '#9CA3AF' }}>sin votos</Text>}
                    </Text>
                    <Text style={{ fontSize: 12, color: '#6B7280' }}>
                      <Text style={{ color: '#1f2937', fontWeight: '700' }}>{r.mesas}</Text> mesas
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1, minWidth: 110 }}>
                      <View style={{ flex: 1, height: 6, backgroundColor: '#EFE7EB', borderRadius: 3, overflow: 'hidden', minWidth: 50 }}>
                        <View style={{ width: `${pct}%`, height: 6, backgroundColor: lento ? '#B4442C' : '#B03A6E' }} />
                      </View>
                      <Text style={{ fontSize: 12, color: '#6B7280' }}>
                        <Text style={{ color: '#1f2937', fontWeight: '700' }}>{r.avg_seconds}</Text>s
                        {porPersona > 0 && (
                          <Text style={{ color: '#9CA3AF' }}> · {porPersona} c/u</Text>
                        )}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: '#880E4F', minWidth: 24, textAlign: 'right' }}>
                      {r.puntaje}
                    </Text>
                    {eliminada ? (
                      <View style={{ backgroundColor: '#F3F4F6', borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 999, paddingVertical: 2, paddingHorizontal: 8 }}>
                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#6B7280' }}>✓ Ya eliminada</Text>
                      </View>
                    ) : r.veredicto === 'eliminar' ? (
                      // El veredicto "Eliminar" es ademas el boton que la borra.
                      <TouchableOpacity
                        onPress={() => eliminarDelRanking(r)}
                        style={{
                          flexDirection: 'row', alignItems: 'center', gap: 4,
                          backgroundColor: vBg, borderWidth: 1, borderColor: vColor,
                          borderRadius: 999, paddingVertical: 3, paddingHorizontal: 9,
                        }}
                      >
                        <Text style={{ fontSize: 10.5 }}>🗑️</Text>
                        <Text style={{ fontSize: 10, fontWeight: '800', color: vColor }}>Eliminar</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={{ backgroundColor: vBg, borderRadius: 999, paddingVertical: 2, paddingHorizontal: 8 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: vColor }}>{vLabel}</Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <Text style={{ fontSize: 11.5, color: '#9CA3AF', marginTop: 12, lineHeight: 17 }}>
          El puntaje cruza el voto, la conversación y las veces jugada. El tiempo se mide
          <Text style={{ fontWeight: '700' }}> por persona</Text> («c/u»), porque con más gente
          en la mesa cada pregunta dura más. Las mesas cuentan como confianza, no como calidad:
          una pregunta con pocas mesas ve su puntaje atenuado hasta que acumule evidencia.
          {'\n'}Solo cuentan los eventos cerrados: los de prueba se borran, nunca se cierran.
        </Text>
        </>
        )}
      </View>
    );
  };

  const renderQuestions = () => {
    const searching = questionSearch.trim().length > 0;
    const searchNorm = normalizeQuestionText(questionSearch.trim());

    // Posición de una pregunta DENTRO de su nivel (para el buscador y ranking).
    const levelPosition = (q: any): number =>
      allQuestions.filter((x) => x.level === q.level).findIndex((x) => x.id === q.id) + 1;

    const levelChip = (lvl: string) => {
      const map: any = {
        divertido: ['😄 Div', '#E0F2FE', '#075985'],
        sensual: ['😘 Coq', '#FCE7F3', '#9D174D'],
        atrevido: ['🔥 Atr', '#FFEDD5', '#9A3412'],
      };
      const [label, bg, color] = map[lvl] || ['?', '#f3f4f6', '#374151'];
      return (
        <Text style={{ fontSize: 10, fontWeight: '800', backgroundColor: bg, color, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>
          {label}
        </Text>
      );
    };

    // Badge de impacto (S + U): mesas, tiempo promedio y % de 👍. Verde =
    // genera conversación; rojo = la pasan rápido; gris = poca muestra (<5 mesas).
    const statsBadge = (q: any) => {
      const s = questionStats.get(q.question_text);
      const v = questionVotes.get(q.question_text);
      const voteText = v ? ` · 👍 ${v.pct}% (${v.up + v.down})` : '';
      if (!s) {
        if (!v) return null;
        return (
          <Text style={{ fontSize: 10, fontWeight: '700', color: '#374151', backgroundColor: '#F3F4F6', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>
            👍 {v.pct}% ({v.up + v.down} votos)
          </Text>
        );
      }
      const mins = Math.floor(s.avg / 60);
      const secs = String(s.avg % 60).padStart(2, '0');
      const timeText = `${mins}:${secs}`;
      if (s.mesas < 5) {
        return (
          <Text style={{ fontSize: 10, fontWeight: '600', color: '#9CA3AF', backgroundColor: '#F3F4F6', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>
            📊 {s.mesas} mesas · ⏱️ {timeText}{voteText} (poca muestra)
          </Text>
        );
      }
      const good = s.avg >= 160;
      const bad = s.avg < 80;
      return (
        <Text style={{ fontSize: 10, fontWeight: '800', color: good ? '#166534' : bad ? '#991B1B' : '#374151', backgroundColor: good ? '#DCFCE7' : bad ? '#FEE2E2' : '#F3F4F6', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>
          📊 {s.mesas} mesas · ⏱️ prom. {timeText}{voteText}
        </Text>
      );
    };

    // Fila reutilizada por los 3 modos (nivel / búsqueda / ranking).
    const questionRow = (question: any, index: number, mode: 'level' | 'search' | 'ranking') => {
      const inner = (
        <View style={[styles.questionItem, question.is_pinned && { backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 10, paddingHorizontal: 8 }]}>
          {mode === 'level' && <Text style={styles.dragHandle}>⋮⋮</Text>}
          {mode !== 'level' && levelChip(question.level)}
          <Text style={styles.questionNumber}>{mode === 'ranking' ? `${index + 1}°` : `#${mode === 'search' ? levelPosition(question) : index + 1}`}</Text>
          <TouchableOpacity onPress={() => handleCycleQuestionCategory(question)}>
            <Text style={{ fontSize: 10, fontWeight: '800', backgroundColor: CATEGORY_META[(question.category as QuestionCategory) || 'opinion'].bg, color: CATEGORY_META[(question.category as QuestionCategory) || 'opinion'].fg, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>
              {CATEGORY_META[(question.category as QuestionCategory) || 'opinion'].short}
            </Text>
          </TouchableOpacity>
          <TextInput
            style={[styles.input, { flex: 1, marginBottom: 0 }]}
            value={question.question_text}
            onChangeText={(text) => {
              setQuestions(questions.map((q) => (q.id === question.id ? { ...q, question_text: text } : q)));
              setAllQuestions(allQuestions.map((q) => (q.id === question.id ? { ...q, question_text: text } : q)));
            }}
            onBlur={() => handleUpdateQuestion(question.id, question.question_text)}
          />
          <TouchableOpacity onPress={() => handleCycleQuestionAppliesTo(question)}>
            <Text
              style={{
                fontSize: 11,
                fontWeight: '800',
                borderRadius: 999,
                paddingVertical: 3,
                paddingHorizontal: 8,
                ...((question.applies_to || 'todos') === 'virtual'
                  ? { color: '#6B21A8', backgroundColor: '#F3E8FF' }
                  : (question.applies_to || 'todos') === 'presencial'
                    ? { color: '#1f2937', backgroundColor: '#E5E7EB' }
                    : { color: '#6B7280', backgroundColor: '#F9FAFB', borderWidth: 1, borderColor: '#E5E7EB' }),
              }}
            >
              {(question.applies_to || 'todos') === 'virtual'
                ? '🎥 Solo videollamada'
                : (question.applies_to || 'todos') === 'presencial'
                  ? '🍽️ Solo presencial'
                  : '🌐 Todos'}
            </Text>
          </TouchableOpacity>
          {question.is_pinned ? (
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#92400E', backgroundColor: 'rgba(245,158,11,0.25)', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8 }}>
              📌 FIJA · pos. {question.pinned_position || levelPosition(question)}
            </Text>
          ) : (
            <Text style={{ fontSize: 11, fontWeight: '600', color: '#6B7280', backgroundColor: '#F3F4F6', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8 }}>
              🎲 sorteo
            </Text>
          )}
          {statsBadge(question)}
          <TouchableOpacity
            style={[styles.deleteQuestionButton, question.is_pinned && { backgroundColor: '#F59E0B', borderRadius: 8 }]}
            onPress={() => handleTogglePin(question.id)}
          >
            <Text style={styles.deleteQuestionButtonText}>📌</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.deleteQuestionButton}
            onPress={() => handleDeleteQuestion(question.id)}
          >
            <Text style={styles.deleteQuestionButtonText}>🗑️</Text>
          </TouchableOpacity>
        </View>
      );

      if (mode !== 'level') {
        return <div key={question.id}>{inner}</div>;
      }
      return (
        <div
          key={question.id}
          draggable
          onDragStart={() => handleDragStart(question.id)}
          onDragOver={handleDragOver}
          onDrop={() => handleDrop(question.id)}
          style={{ cursor: 'grab', opacity: draggedQuestionId === question.id ? 0.5 : 1 }}
        >
          {inner}
        </div>
      );
    };

    const searchResults = searching
      ? allQuestions.filter((q) => normalizeQuestionText(q.question_text).includes(searchNorm))
      : [];
    const rankingResults = rankingMode && !searching
      ? allQuestions
          .filter((q) => (questionStats.get(q.question_text)?.mesas || 0) >= 5)
          .sort((a, b) => (questionStats.get(a.question_text)?.avg || 0) - (questionStats.get(b.question_text)?.avg || 0))
      : [];

    const liveSimilar = newQuestionText.trim().length >= 8 ? findSimilarQuestion(newQuestionText) : null;

    return (
      <View style={styles.listContainer}>
        <Text style={styles.sectionTitle}>Preguntas Globales</Text>
        <Text style={{ fontSize: 15, color: '#6B7280', marginBottom: 16 }}>
          Estas preguntas son el banco. En cada evento se eligen {questionsPerLevel.divertido}/{questionsPerLevel.sensual}/{questionsPerLevel.atrevido} al azar (Divertido/Coqueto/Atrevido). Las fijadas 📌 no entran al sorteo: salen en TODOS los eventos, en la posición exacta donde las fijaste. Arrastra ⋮⋮ una pregunta a la posición que quieras y tócale el 📌.
        </Text>

        {/* Buscador (R): filtra en los 3 niveles a la vez, sin tildes/mayúsculas. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: nospiColors.purpleDark, backgroundColor: '#FDF2F8', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14, marginBottom: 6 }}>
          <Text style={{ fontSize: 15 }}>🔎</Text>
          <TextInput
            style={{ flex: 1, fontSize: 14, color: '#111', borderWidth: 0 }}
            placeholder="Buscar una pregunta en TODOS los niveles… (ignora tildes y mayúsculas)"
            value={questionSearch}
            onChangeText={setQuestionSearch}
          />
          {searching && (
            <TouchableOpacity onPress={() => setQuestionSearch('')}>
              <Text style={{ fontSize: 14, color: '#6B7280', fontWeight: '800' }}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
        {searching && (
          <Text style={{ fontSize: 12, color: '#831843', fontWeight: '700', marginBottom: 12 }}>
            {searchResults.length} resultado(s) en todo el banco
          </Text>
        )}

        {/* Cupo por evento (Q): configurable por nivel, sin límite. */}
        <View style={{ borderWidth: 1.5, borderColor: nospiColors.purpleDark, backgroundColor: '#FDF2F8', borderRadius: 14, padding: 14, marginBottom: 16 }}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: '#831843', marginBottom: 2 }}>🎯 Preguntas por evento</Text>
          <Text style={{ fontSize: 12, color: '#9D5A78', marginBottom: 10 }}>
            Cuántas recibe cada evento por nivel. Aplica a eventos nuevos de inmediato; los ya creados necesitan Sincronizar o su re-sorteo.
          </Text>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <View>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#6B7280', marginBottom: 3 }}>😄 Divertido</Text>
              <TextInput style={[styles.input, { width: 90, marginBottom: 0, textAlign: 'center', fontWeight: '800' }]} value={qplDraft.divertido} keyboardType="numeric" onChangeText={(t) => setQplDraft({ ...qplDraft, divertido: t })} />
            </View>
            <View>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#6B7280', marginBottom: 3 }}>😘 Coqueto</Text>
              <TextInput style={[styles.input, { width: 90, marginBottom: 0, textAlign: 'center', fontWeight: '800' }]} value={qplDraft.sensual} keyboardType="numeric" onChangeText={(t) => setQplDraft({ ...qplDraft, sensual: t })} />
            </View>
            <View>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#6B7280', marginBottom: 3 }}>🔥 Atrevido</Text>
              <TextInput style={[styles.input, { width: 90, marginBottom: 0, textAlign: 'center', fontWeight: '800' }]} value={qplDraft.atrevido} keyboardType="numeric" onChangeText={(t) => setQplDraft({ ...qplDraft, atrevido: t })} />
            </View>
            <TouchableOpacity style={{ backgroundColor: nospiColors.purpleDark, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 18 }} onPress={handleSaveQuestionsPerLevel}>
              <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>Guardar</Text>
            </TouchableOpacity>
          </View>
          <Text style={{ fontSize: 12, color: '#831843', fontWeight: '700', marginTop: 8 }}>
            Total por dinámica: {(parseInt(qplDraft.divertido, 10) || 0) + (parseInt(qplDraft.sensual, 10) || 0) + (parseInt(qplDraft.atrevido, 10) || 0)} preguntas
          </Text>
        </View>

        <View style={styles.levelSelector}>
          <TouchableOpacity
            style={[styles.levelButton, selectedLevel === 'divertido' && styles.levelButtonActive]}
            onPress={() => { setShowRanking(false); setSelectedLevel('divertido'); setQuestions(allQuestions.filter((q) => q.level === 'divertido')); }}
          >
            <Text style={[styles.levelButtonText, selectedLevel === 'divertido' && styles.levelButtonTextActive]}>
              😄 Divertido
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.levelButton, selectedLevel === 'sensual' && styles.levelButtonActive]}
            onPress={() => { setShowRanking(false); setSelectedLevel('sensual'); setQuestions(allQuestions.filter((q) => q.level === 'sensual')); }}
          >
            <Text style={[styles.levelButtonText, selectedLevel === 'sensual' && styles.levelButtonTextActive]}>
              😘 Coqueto
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.levelButton, selectedLevel === 'atrevido' && styles.levelButtonActive]}
            onPress={() => { setShowRanking(false); setSelectedLevel('atrevido'); setQuestions(allQuestions.filter((q) => q.level === 'atrevido')); }}
          >
            <Text style={[styles.levelButtonText, selectedLevel === 'atrevido' && styles.levelButtonTextActive]}>
              🔥 Atrevido
            </Text>
          </TouchableOpacity>
          {/* Ranking: no es un nivel, es otra forma de mirar el mismo banco. */}
          <TouchableOpacity
            style={[styles.levelButton, showRanking && styles.levelButtonActive]}
            onPress={() => {
              setShowRanking(true);
              if (ranking.length === 0) loadRanking();
              if (eventosDinamica.length === 0) loadEventosDinamica();
            }}
          >
            <Text style={[styles.levelButtonText, showRanking && styles.levelButtonTextActive]}>
              📊 Ranking
            </Text>
          </TouchableOpacity>
        </View>

        {showRanking && renderRanking()}

        {!showRanking && (
        <>
        {/* Filtro por categoría temática (⚔️💭📖🎯): combinable con el nivel y el buscador. */}
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          <TouchableOpacity
            style={{ borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: categoryFilter === 'all' ? '#374151' : '#fff', borderWidth: 1.5, borderColor: categoryFilter === 'all' ? '#374151' : '#E5E7EB' }}
            onPress={() => setCategoryFilter('all')}
          >
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: categoryFilter === 'all' ? '#fff' : '#6B7280' }}>Todas</Text>
          </TouchableOpacity>
          {QUESTION_CATEGORIES.map((cat) => {
            const meta = CATEGORY_META[cat];
            const active = categoryFilter === cat;
            return (
              <TouchableOpacity
                key={cat}
                style={{ borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: active ? meta.fg : '#fff', borderWidth: 1.5, borderColor: active ? meta.fg : '#E5E7EB' }}
                onPress={() => setCategoryFilter(cat)}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: active ? '#fff' : '#6B7280' }}>{meta.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.addQuestionSection}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="Nueva pregunta..."
            value={newQuestionText}
            onChangeText={setNewQuestionText}
            onSubmitEditing={handleAddQuestion}
          />
          <TouchableOpacity style={styles.addButton} onPress={handleAddQuestion}>
            <Text style={styles.addButtonText}>+ Agregar</Text>
          </TouchableOpacity>
        </View>

        {/* Categoría de la pregunta nueva (⚔️💭📖🎯): a qué tema pertenece, independiente del nivel. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 14, marginTop: -6 }}>
          <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#6B7280' }}>Categoría:</Text>
          {QUESTION_CATEGORIES.map((cat) => {
            const meta = CATEGORY_META[cat];
            const active = newQuestionCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                style={{ borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: active ? meta.bg : '#fff', borderWidth: 1.5, borderColor: active ? meta.fg : '#E5E7EB' }}
                onPress={() => setNewQuestionCategory(cat)}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: active ? meta.fg : '#6B7280' }}>{meta.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Anti-duplicados (R2): aviso en vivo mientras escribe la nueva pregunta. */}
        {liveSimilar && (
          <View style={{ backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 10, padding: 10, marginBottom: 12 }}>
            <Text style={{ fontSize: 12, color: '#92400E', lineHeight: 18 }}>
              ⚠️ <Text style={{ fontWeight: '800' }}>Ojo: ya existe una muy parecida</Text> en {liveSimilar.level === 'divertido' ? '😄 Divertido' : liveSimilar.level === 'sensual' ? '😘 Coqueto' : '🔥 Atrevido'}: “{liveSimilar.question_text}”. Puedes agregarla igual si de verdad es distinta.
            </Text>
          </View>
        )}

        <View style={styles.bulkActionsSection}>
          {/* Los dos sorteos, uno al lado del otro. Se diferencian por el nombre
              y por el color: verde = equilibrado (el de siempre), ámbar = azar
              puro. Los dos respetan las preguntas fijadas 📌. */}
          <TouchableOpacity
            style={[styles.bulkActionButton, { backgroundColor: '#D1FAE5', borderWidth: 1, borderColor: '#059669' }]}
            onPress={() => handleSyncQuestionsToAllEvents(true)}
          >
            <Text style={[styles.bulkActionButtonText, { color: '#065F46' }]}>
              🎚️ Todos los eventos · EQUILIBRADO por categoría
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bulkActionButton, { backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#D97706' }]}
            onPress={() => handleSyncQuestionsToAllEvents(false)}
          >
            <Text style={[styles.bulkActionButtonText, { color: '#92400E' }]}>
              🎲 Todos los eventos · AL AZAR, sin mirar categorías
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bulkActionButton, { backgroundColor: rankingMode ? nospiColors.purpleDark : '#fff', borderWidth: 1.5, borderColor: nospiColors.purpleDark }]}
            onPress={() => setRankingMode(!rankingMode)}
          >
            <Text style={[styles.bulkActionButtonText, { color: rankingMode ? '#fff' : nospiColors.purpleDark }]}>
              📊 Ranking por tiempo promedio
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bulkActionButton, { backgroundColor: showMetricsHelp ? '#E0F2FE' : '#fff', borderWidth: 1.5, borderColor: '#0284C7' }]}
            onPress={() => setShowMetricsHelp(!showMetricsHelp)}
          >
            <Text style={[styles.bulkActionButtonText, { color: '#075985' }]}>
              ℹ️ Cómo leer las métricas
            </Text>
          </TouchableOpacity>
        </View>

        {/* Guía de lectura de las métricas (S + U): badge y los 4 cuadrantes. */}
        {showMetricsHelp && (
          <View style={{ borderWidth: 1.5, borderColor: '#0284C7', backgroundColor: '#F0F9FF', borderRadius: 14, padding: 14, marginBottom: 14 }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: '#075985', marginBottom: 6 }}>El badge de cada pregunta cruza dos señales:</Text>
            <Text style={{ fontSize: 12, color: '#0C4A6E', lineHeight: 19, marginBottom: 10 }}>
              ⏱️ <Text style={{ fontWeight: '700' }}>Tiempo promedio</Text> que las mesas dejaron la pregunta en pantalla (verde = generó conversación, rojo = la pasaron rápido; con menos de 5 mesas es dato provisional). {'\n'}
              👍 <Text style={{ fontWeight: '700' }}>% de aprobación</Text> de los asistentes que votaron si la pregunta se queda (entre paréntesis, cuántos votaron). El voto no sufre el corrimiento del moderador que adelanta preguntas: es la señal limpia.
            </Text>
            <Text style={{ fontSize: 13, fontWeight: '800', color: '#075985', marginBottom: 6 }}>Los 4 cuadrantes para decidir:</Text>
            <View style={{ backgroundColor: '#DCFCE7', borderRadius: 10, padding: 9, marginBottom: 6 }}>
              <Text style={{ fontSize: 12, color: '#14532D', lineHeight: 18 }}><Text style={{ fontWeight: '800' }}>⏱️ alto + 👍 alto = JOYA.</Text> Genera conversación Y gusta → protégela o fíjala.</Text>
            </View>
            <View style={{ backgroundColor: '#FEE2E2', borderRadius: 10, padding: 9, marginBottom: 6 }}>
              <Text style={{ fontSize: 12, color: '#7F1D1D', lineHeight: 18 }}><Text style={{ fontWeight: '800' }}>⏱️ bajo + 👎 alto = ELIMINAR.</Text> Aburrida y rechazada, sin duda.</Text>
            </View>
            <View style={{ backgroundColor: '#FEF3C7', borderRadius: 10, padding: 9, marginBottom: 6 }}>
              <Text style={{ fontSize: 12, color: '#78350F', lineHeight: 18 }}><Text style={{ fontWeight: '800' }}>⏱️ alto + 👎 alto = INCÓMODA.</Text> Dio de qué hablar pero no gustó → re-redactar o mover de nivel.</Text>
            </View>
            <View style={{ backgroundColor: '#E0F2FE', borderRadius: 10, padding: 9, marginBottom: 6 }}>
              <Text style={{ fontSize: 12, color: '#0C4A6E', lineHeight: 18 }}><Text style={{ fontWeight: '800' }}>⏱️ bajo + 👍 alto = REVISAR.</Text> Gustó pero pasó rápido: quizás mala posición o moderador acelerado — el voto la salva.</Text>
            </View>

            <Text style={{ fontSize: 13, fontWeight: '800', color: '#075985', marginTop: 8, marginBottom: 6 }}>Las 4 categorías temáticas (⚔️💭📖🎯):</Text>
            <Text style={{ fontSize: 12, color: '#0C4A6E', lineHeight: 20 }}>
              Clasifican de qué TRATA la pregunta — es independiente del nivel Divertido/Coqueto/Atrevido, que mide qué tan subida de tono es.{'\n\n'}
              {QUESTION_CATEGORIES.map((cat) => `${CATEGORY_META[cat].label}: ${CATEGORY_META[cat].desc}`).join('\n')}
              {'\n\n'}Toca el chip de categoría en cualquier pregunta para cambiarla. En el sorteo de cada evento, los espacios libres (los que no están fijados con 📌) se reparten lo más parejo posible entre las 4 categorías.
            </Text>
          </View>
        )}
        {rankingMode && !searching && (
          <Text style={{ fontSize: 12, color: '#831843', fontWeight: '700', marginBottom: 12 }}>
            Ranking de PEOR a MEJOR tiempo, en los 3 niveles (solo preguntas con 5+ mesas) — las de arriba son candidatas a eliminar. Los datos se acumulan con cada evento real.
          </Text>
        )}

        {loadingQuestions ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={nospiColors.purpleDark} />
            <Text style={styles.loadingText}>Cargando preguntas...</Text>
          </View>
        ) : searching ? (
          searchResults.length === 0 ? (
            <View style={{ padding: 40, alignItems: 'center' }}>
              <Text style={{ fontSize: 15, color: '#9CA3AF', textAlign: 'center' }}>
                No hay ninguna pregunta con ese texto — no está en el banco. ✅ Puedes agregarla sin miedo a duplicar.
              </Text>
            </View>
          ) : (
            <View>{searchResults.map((q, i) => questionRow(q, i, 'search'))}</View>
          )
        ) : rankingMode ? (
          rankingResults.length === 0 ? (
            <View style={{ padding: 40, alignItems: 'center' }}>
              <Text style={{ fontSize: 15, color: '#9CA3AF', textAlign: 'center' }}>
                Aún no hay preguntas con 5+ mesas medidas. Los tiempos se registran automáticamente en cada evento real de aquí en adelante.
              </Text>
            </View>
          ) : (
            <View>{rankingResults.map((q, i) => questionRow(q, i, 'ranking'))}</View>
          )
        ) : (() => {
          const filtered = categoryFilter === 'all' ? questions : questions.filter((q) => ((q.category as QuestionCategory) || 'opinion') === categoryFilter);
          if (filtered.length === 0) {
            return (
              <View style={{ padding: 40, alignItems: 'center' }}>
                <Text style={{ fontSize: 16, color: '#9CA3AF' }}>
                  {questions.length === 0
                    ? 'No hay preguntas para este nivel. Agrega una o restaura las predeterminadas.'
                    : `No hay preguntas de ${CATEGORY_META[categoryFilter as QuestionCategory]?.label || 'esta categoría'} en este nivel.`}
                </Text>
              </View>
            );
          }
          return <View>{filtered.map((q, i) => questionRow(q, i, 'level'))}</View>;
        })()}
        </>
        )}
      </View>
    );
  };

  const renderReconciliation = () => {
    const orphanPayments = paymentAttempts.filter((pa: any) => {
      if (pa.status !== 'APPROVED' || !pa.user_id || !pa.event_id) return false;
      return !appointments.some(
        (a) =>
          a.user_id === pa.user_id &&
          a.event_id === pa.event_id &&
          // Cuenta como resuelta tanto una cita completada como una cancelada
          // y reembolsada: si el usuario canceló su asistencia (y recibió su
          // saldo virtual de vuelta), ya no falta nada por hacer con ese pago,
          // aunque nunca haya quedado con payment_status = 'completed'.
          (a.payment_status === 'completed' || (a.status === 'cancelada' && a.payment_status === 'refunded'))
      );
    });

    const orphanAppointments = appointments.filter(
      (a) => a.status === 'confirmada' && a.payment_status !== 'completed'
    );

    const pendingCount = paymentAttempts.filter(
      (pa: any) => !['APPROVED', 'DECLINED', 'VOIDED', 'ERROR'].includes(pa.status)
    ).length;

    return (
      <View style={styles.listContainer}>
        <Text style={styles.sectionTitle}>🔄 Reconciliación de Pagos</Text>
        <Text style={{ fontSize: 15, color: '#6B7280', marginBottom: 20 }}>
          Compara los pagos aprobados en Wompi contra las citas confirmadas en la app, para detectar usuarios que pagaron sin quedar inscritos, o inscripciones sin pago aprobado detrás.
        </Text>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 28, flexWrap: 'wrap' }}>
          <button
            onClick={handleRunReconcile}
            disabled={reconciling}
            style={{
              backgroundColor: nospiColors.purpleDark, color: 'white', border: 'none',
              borderRadius: 10, padding: '12px 20px', fontSize: 14, fontWeight: 700,
              cursor: reconciling ? 'default' : 'pointer', opacity: reconciling ? 0.6 : 1,
            }}
          >
            {reconciling ? 'Verificando...' : '🔄 Verificar pagos pendientes en Wompi'}
          </button>
          {pendingCount > 0 && (
            <span style={{ fontSize: 13, color: '#9CA3AF' }}>{pendingCount} pago(s) todavía sin confirmar por Wompi (pendientes)</span>
          )}
          {reconcileMessage && (
            <span style={{ fontSize: 13, color: '#6B21A8', fontWeight: 600 }}>{reconcileMessage}</span>
          )}
        </div>

        <div style={{ backgroundColor: 'white', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.08)', marginBottom: 24, borderLeft: '4px solid #EF4444' }}>
          <Text style={styles.subsectionTitle}>💳 Pagos aprobados sin cita confirmada ({orphanPayments.length})</Text>
          <Text style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 16 }}>
            Wompi aprobó el pago pero no hay una cita con payment_status = completed para ese usuario y evento.
          </Text>
          {orphanPayments.length === 0 ? (
            <Text style={{ fontSize: 14, color: '#10B981', fontWeight: 600 }}>✅ No hay pagos huérfanos por ahora.</Text>
          ) : (
            orphanPayments.map((pa: any) => {
              const u = users.find((x) => x.id === pa.user_id);
              const ev = events.find((x) => x.id === pa.event_id);
              const key = `pay_${pa.user_id}_${pa.event_id}`;
              return (
                <div key={pa.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderTop: '1px solid #F3F4F6', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#1F2937' }}>{u?.name || pa.user_id}</div>
                    <div style={{ fontSize: 12, color: '#6B7280' }}>{u?.phone || ''} · {ev?.name || pa.event_id} · {ev?.date || ''}</div>
                    <div style={{ fontSize: 11, color: '#9CA3AF' }}>Transacción {pa.transaction_id} · {pa.payment_method} · ${Number(pa.amount || 0).toLocaleString('es-CO')} COP</div>
                  </div>
                  <button
                    onClick={() => handleAddMissingAppointment(pa.user_id, pa.event_id)}
                    disabled={resolvingKey === key}
                    style={{
                      backgroundColor: '#10B981', color: 'white', border: 'none', borderRadius: 8,
                      padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                      opacity: resolvingKey === key ? 0.6 : 1,
                    }}
                  >
                    {resolvingKey === key ? 'Agregando...' : '✅ Agregar cita'}
                  </button>
                                <button
                                                  onClick={() => handleDeletePaymentAttempt(pa.id)}
                                                  disabled={resolvingKey === `delpay_${pa.id}`}
                                                  style={{
                                                                      backgroundColor: '#EF4444', color: 'white', border: 'none', borderRadius: 8,
                                                                      padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                                                                      opacity: resolvingKey === `delpay_${pa.id}` ? 0.6 : 1,
                                                  }}
                                                >
                                  {resolvingKey === `delpay_${pa.id}` ? 'Eliminando...' : '🗑️ Eliminar'}
                                </button>
                </div>
              );
            })
          )}
        </div>

        <div style={{ backgroundColor: 'white', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.08)', borderLeft: '4px solid #F59E0B' }}>
          <Text style={styles.subsectionTitle}>📝 Citas confirmadas sin pago aprobado ({orphanAppointments.length})</Text>
          <Text style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 16 }}>
            El usuario quedó inscrito al evento, pero no hay un pago con payment_status = completed detrás.
          </Text>
          {orphanAppointments.length === 0 ? (
            <Text style={{ fontSize: 14, color: '#10B981', fontWeight: 600 }}>✅ No hay inscripciones sin pago por ahora.</Text>
          ) : (
            orphanAppointments.map((a) => {
              const key = `apt_${a.id}`;
              return (
                <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderTop: '1px solid #F3F4F6', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#1F2937' }}>{a.users?.name}<CoronaPremium userId={a.user_id} /></div>
                    <div style={{ fontSize: 12, color: '#6B7280' }}>{a.users?.phone} · {a.events?.name} · {a.events?.date}</div>
                    <div style={{ fontSize: 11, color: '#9CA3AF' }}>Estado de pago: {a.payment_status} · Inscrito: {new Date(a.created_at).toLocaleDateString('es-CO')}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => handleMarkPaymentCompleted(a.id)}
                      disabled={resolvingKey === key}
                      style={{ backgroundColor: '#10B981', color: 'white', border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: resolvingKey === key ? 0.6 : 1 }}
                    >
                      Marcar pago completado
                    </button>
                    <button
                      onClick={() => handleCancelUnpaidAppointment(a.id)}
                      disabled={resolvingKey === key}
                      style={{ backgroundColor: '#EF4444', color: 'white', border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: resolvingKey === key ? 0.6 : 1 }}
                    >
                      Cancelar cita
                    </button>
                                  <button
                                                    onClick={() => handleDeleteOrphanAppointment(a.id)}
                                                    disabled={resolvingKey === `delapt_${a.id}`}
                                                    style={{ backgroundColor: '#7C2D12', color: 'white', border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: resolvingKey === `delapt_${a.id}` ? 0.6 : 1 }}
                                                  >
                                    {resolvingKey === `delapt_${a.id}` ? 'Eliminando...' : '🗑️ Eliminar'}
                                  </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </View>
    );
  };

  const SUBSCRIPTION_STATUS_LABEL: Record<string, string> = {
    active: 'Activa',
    cancelled: 'Cancelada',
    expired: 'Vencida',
    canceled: 'Cancelada',
  };
  const SUBSCRIPTION_STATUS_COLOR: Record<string, string> = {
    active: '#059669',
    cancelled: '#EF4444',
    canceled: '#EF4444',
    expired: '#9CA3AF',
  };

  // Planes de suscripcion. Los precios NO se leen de aca: cada fila trae el
  // precio que esa persona pago de verdad (subscriptions.price se congela al
  // suscribirse), asi que si manana se cambia el precio en Configuracion, el
  // admin sigue mostrando lo que cada quien pago, no el precio nuevo.
  const PLAN_LABEL: Record<string, string> = {
    '1_month': 'Mensual',
    '3_months': '3 meses',
    '6_months': '6 meses',
  };
  const PLAN_COLOR: Record<string, string> = {
    '1_month': '#6B7280',
    '3_months': '#7C3AED',
    '6_months': '#BE185D',
  };
  const PLAN_MONTHS: Record<string, number> = {
    '1_month': 1,
    '3_months': 3,
    '6_months': 6,
  };

  // Con que se pago cada reserva. Sirve para que en la ficha del suscriptor se
  // vea de una si el evento lo cubrio la suscripcion o lo pago aparte, y con
  // que. 'banc' y 'bancolombia' son el mismo medio escrito de dos formas segun
  // la epoca del registro. null son reservas viejas sin medio guardado.
  const METODO_PAGO_LABEL: Record<string, string> = {
    subscription: 'Suscripción',
    pse: 'PSE',
    nequi: 'Nequi',
    bancolombia: 'Bancolombia',
    banc: 'Bancolombia',
    card: 'Tarjeta',
    virtual_balance: 'Saldo virtual',
    cortesia: 'Cortesía',
    free: 'Gratis',
    directo: 'Pago directo',
  };
  const metodoPagoLabel = (m?: string | null) => (m ? (METODO_PAGO_LABEL[m] || m) : 'Sin registro');
  const fmtCOP = (v: any) => {
    const n = Number(v || 0);
    return '$' + Math.round(n).toLocaleString('es-CO');
  };

  const renderSubscriptions = () => {
    const now = Date.now();
    const soonThreshold = now + 7 * 24 * 60 * 60 * 1000;

    // Las cuentas del equipo y las de prueba salen de TODOS los contadores:
    // fueron pruebas de que el cobro funcionara, no clientes. Siguen
    // apareciendo en la tabla de abajo, marcadas, para poder revisarlas.
    const realSubs = subscriptions.filter((s) => !s.is_internal);

    const activeSubs = realSubs.filter((s) => s.status === 'active');
    const cancelledSubs = realSubs.filter((s) => s.status === 'cancelled' || s.status === 'canceled');
    const expiredSubs = realSubs.filter((s) => s.status === 'expired');
    // MRR: solo cuentan las suscripciones que VAN A RENOVAR (auto_renew).
    // Las activas con renovacion cancelada estan terminando su periodo pagado
    // y no generan ingreso el mes entrante: contarlas inflaba el numero.
    //
    // Cada fila se divide entre los meses de su plan. subscriptions.price
    // guarda el TOTAL del plan, no el precio por mes: sumarlo crudo metia los
    // $59.000 de un plan de 3 meses como si entraran los tres meses. Con 6
    // planes trimestrales eso inflaba el MRR en $236.000 (un 24%), y encima
    // el numero no se movia el mes que esa persona renovaba de verdad.
    const suscripcionesQueRenuevan = activeSubs.filter((s) => s.auto_renew);
    const mrr = Math.round(
      suscripcionesQueRenuevan.reduce(
        (sum, s) => sum + Number(s.price || 0) / (PLAN_MONTHS[s.plan_type] || 1),
        0,
      ),
    );
    // Lo que de verdad se cobra cada mes salta segun quien renueve; el MRR es
    // el promedio parejo. Vale la pena decir de donde sale para que el numero
    // no parezca que "no cuadra" con la plata que entro ese mes.
    const trimestralesOMas = suscripcionesQueRenuevan.filter((s) => (PLAN_MONTHS[s.plan_type] || 1) > 1).length;
    const notaMrr = trimestralesOMas > 0
      ? `${suscripcionesQueRenuevan.length} renovaran · ${trimestralesOMas} de plan largo, contadas por mes`
      : `${suscripcionesQueRenuevan.length} renovaran`;
    const renewingSoon = activeSubs.filter((s) => s.auto_renew && s.next_charge_date && new Date(s.next_charge_date).getTime() <= soonThreshold);
    const withFailedCharges = realSubs.filter((s) => Number(s.failed_charge_count || 0) > 0);

    const q = subscriptionSearchQuery.trim().toLowerCase();
    const filtered = subscriptions.filter((s) => {
      if (subscriptionStatusFilter !== 'all' && s.status !== subscriptionStatusFilter) return false;
      if (!q) return true;
      return (
        (s.user_name || '').toLowerCase().includes(q) ||
        (s.user_email || '').toLowerCase().includes(q) ||
        (s.user_phone || '').toLowerCase().includes(q)
      );
    });

    const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
    // Con hora: para una suscripcion comprada hoy, saber si fue antes o despues
    // de una reserva del mismo dia es justo lo que decide en que grupo cae.
    const fmtDateTime = (d: string | null) => d ? new Date(d).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

    // Plata recaudada. Viene de subscription_charges (el historial), no de la
    // lista de suscripciones: esa guarda una fila por persona con el precio del
    // ciclo actual, asi que sumarla daria el valor de un mes y no el acumulado.
    const rev = subscriptionRevenue;
    const totalRecaudado = Number(rev?.total_recaudado || 0);
    const totalRenovaciones = Number(rev?.total_renovaciones || 0);
    const cobrosRenovacion = Number(rev?.cobros_renovacion || 0);
    const personasQueRenovaron = Number(rev?.personas_con_renovacion || 0);
    // Parte del historial se reconstruyo al crear la tabla, deduciendola de las
    // fechas: no son cobros leidos de Wompi. Vale la pena decirlo en vez de
    // presentar un numero estimado como si fuera exacto.
    const hayEstimados = Number(rev?.total_estimado || 0) > 0;
    const internasFuera = Number(rev?.total_internas || 0);
    const notaEstimado = [
      hayEstimados ? 'incluye histórico reconstruido' : null,
      internasFuera > 0 ? `sin $ ${internasFuera.toLocaleString('es-CO')} de cuentas de prueba` : null,
    ].filter(Boolean).join(' · ') || undefined;

    // Renovaciones de un mes puntual. El mes se cuenta en hora Colombia, igual
    // que la RPC, para que un cobro del 30 a las 9 p.m. no caiga en el mes siguiente.
    const mesActual = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
    const mesElegido = mesRenovacionSel || mesActual;
    const nombreMes = (m: string) => {
      const [y, mm] = m.split('-').map(Number);
      const t = new Date(Date.UTC(y, mm - 1, 15)).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      return t.charAt(0).toUpperCase() + t.slice(1);
    };
    const mesesDisponibles = Array.from(new Set([mesActual, ...renovacionesPorMes.map((r: any) => String(r.mes))])).sort().reverse();
    const filaMes = renovacionesPorMes.find((r: any) => String(r.mes) === mesElegido);
    const renovMesTotal = Number(filaMes?.total_renovaciones || 0);
    const renovMesCobros = Number(filaMes?.cobros || 0);
    const renovMesPersonas = Number(filaMes?.personas || 0);

    const summaryCards: { label: string; value: string; color: string; sub?: string; extra?: React.ReactNode }[] = [
      { label: 'Suscriptores activos', value: String(activeSubs.length), color: '#059669' },
      { label: 'Cancelados / vencidos', value: String(cancelledSubs.length + expiredSubs.length), color: '#EF4444' },
      { label: 'Ingreso mensual estimado (MRR)', value: `$ ${mrr.toLocaleString('es-CO')} COP`, color: '#6B21A8', sub: notaMrr },
      {
        label: 'Recaudado en suscripciones',
        value: `$ ${totalRecaudado.toLocaleString('es-CO')} COP`,
        color: '#0F766E',
        sub: notaEstimado,
      },
      {
        label: 'Recaudado en renovaciones',
        value: `$ ${totalRenovaciones.toLocaleString('es-CO')} COP`,
        color: '#047857',
        // Sin la primera compra de cada persona. Es la plata que llega sin
        // volver a gastar en publicidad, que es lo que hace rentable el modelo.
        sub: `${cobrosRenovacion} cobro${cobrosRenovacion === 1 ? '' : 's'} · ${personasQueRenovaron} persona${personasQueRenovaron === 1 ? '' : 's'}`,
      },
      {
        label: mesElegido === mesActual ? 'Renovaciones este mes' : 'Renovaciones del mes',
        value: `$ ${renovMesTotal.toLocaleString('es-CO')} COP`,
        color: '#065F46',
        sub: `${renovMesCobros} cobro${renovMesCobros === 1 ? '' : 's'} · ${renovMesPersonas} persona${renovMesPersonas === 1 ? '' : 's'}`,
        extra: (
          <select
            value={mesElegido}
            onChange={(e) => setMesRenovacionSel(e.target.value === mesActual ? '' : e.target.value)}
            style={{ marginTop: 8, fontSize: 12, padding: '4px 6px', borderRadius: 6, border: '1px solid #D1D5DB', color: '#374151', backgroundColor: 'white' }}
          >
            {mesesDisponibles.map((m) => (
              <option key={m} value={m}>{nombreMes(m)}</option>
            ))}
          </select>
        ),
      },
      { label: 'Renuevan en 7 días', value: String(renewingSoon.length), color: '#D97706' },
      { label: 'Con fallos de cobro', value: String(withFailedCharges.length), color: '#DC2626' },
    ];

    return (
      <View style={styles.listContainer}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 8 }}>
          <Text style={styles.sectionTitle}>👑 Suscripciones mensuales</Text>
          <button
            onClick={() => loadSubscriptions(true)}
            disabled={subscriptionsLoading}
            style={{
              backgroundColor: nospiColors.purpleDark, color: 'white', border: 'none',
              borderRadius: 10, padding: '10px 16px', fontSize: 13, fontWeight: 700,
              cursor: subscriptionsLoading ? 'default' : 'pointer', opacity: subscriptionsLoading ? 0.6 : 1,
            }}
          >
            {subscriptionsLoading ? 'Actualizando...' : '🔄 Actualizar'}
          </button>
        </div>
        <Text style={{ fontSize: 15, color: '#6B7280', marginBottom: 20 }}>
          Quién está suscrito, quién canceló (y por qué), y a cuántos eventos ha ido cada suscriptor usando su membresía.
        </Text>

        {subscriptionsLoading && subscriptions.length === 0 ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator size="large" color={nospiColors.purpleDark} />
          </View>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
              {summaryCards.map((c) => (
                <div key={c.label} style={{ backgroundColor: 'white', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.08)', borderLeft: `4px solid ${c.color}` }}>
                  <div style={{ fontSize: 12, color: '#9CA3AF', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: 6 }}>{c.label}</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: c.color }}>{c.value}</div>
                  {c.sub && <div style={{ fontSize: 11, color: '#9CA3AF', marginTop: 4 }}>{c.sub}</div>}
                  {c.extra}
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                placeholder="Buscar por nombre, email o teléfono..."
                value={subscriptionSearchQuery}
                onChange={(e) => setSubscriptionSearchQuery(e.target.value)}
                style={{
                  flex: '1 1 260px', padding: '10px 14px', borderRadius: 10, border: '1.5px solid #E5E7EB',
                  fontSize: 14, outline: 'none',
                }}
              />
              {[
                { key: 'all', label: `Todas (${subscriptions.length})` },
                { key: 'active', label: `Activas (${activeSubs.length})` },
                { key: 'cancelled', label: `Canceladas (${cancelledSubs.length})` },
                { key: 'expired', label: `Vencidas (${expiredSubs.length})` },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setSubscriptionStatusFilter(f.key)}
                  style={{
                    padding: '9px 14px', borderRadius: 10, border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                    backgroundColor: subscriptionStatusFilter === f.key ? nospiColors.purpleDark : '#F3F4F6',
                    color: subscriptionStatusFilter === f.key ? 'white' : '#4B5563',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filtered.length === 0 ? (
              <Text style={{ fontSize: 14, color: '#9CA3AF' }}>No hay suscripciones que coincidan con el filtro.</Text>
            ) : (
              <div style={{ backgroundColor: 'white', borderRadius: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.08)', overflow: 'hidden' }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #F3E8FF', backgroundColor: '#FAF5FF' }}>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Suscriptor</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Plan / Pagó</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Estado</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Cancelada el</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Inicio</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Próx. cobro / Fin</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Auto-renovación</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Renovaciones</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Último cobro</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}>Eventos</th>
                        <th style={{ textAlign: 'left', padding: '12px 14px', color: '#6B21A8' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((s) => {
                        const isOpen = expandedSubscriptionId === s.id;
                        const events = subscriptionEvents.filter((e) => e.user_id === s.user_id);
                        // Las dos banderas NO son opuestas: alguien ya suscrito puede pagar un
                        // evento con saldo virtual o tarjeta. Por eso son tres grupos y no dos.
                        const conSub = events.filter((e) => e.con_suscripcion);
                        const sinSub = events.filter((e) => !e.con_suscripcion);
                        const antesSub = sinSub.filter((e) => e.antes_de_suscripcion);
                        const sinSubDespues = sinSub.filter((e) => !e.antes_de_suscripcion);
                        const suscritoAt = events.find((e) => e.suscrito_at)?.suscrito_at || s.first_subscribed_at || s.start_date;
                        const statusColor = SUBSCRIPTION_STATUS_COLOR[s.status] || '#9CA3AF';
                        return (
                          <React.Fragment key={s.id}>
                            <tr
                              style={{ borderBottom: '1px solid #F3F4F6', cursor: 'pointer' }}
                              onClick={() => setExpandedSubscriptionId(isOpen ? null : s.id)}
                            >
                              <td style={{ padding: '12px 14px' }}>
                                <div style={{ fontWeight: 700, color: '#1F2937' }}>
                                  {s.user_name || '—'}
                                  {/* Sin esta marca, quien cancela y vuelve meses despues es
                                      indistinguible de un suscriptor nuevo: la compra pisa la fila
                                      vieja y start_date arranca de cero. */}
                                  {s.is_returning && (
                                    <span style={{ marginLeft: 8, backgroundColor: '#FEF3C7', color: '#92400E', padding: '2px 8px', borderRadius: 8, fontWeight: 700, fontSize: 11 }}>
                                      ↩︎ volvió
                                    </span>
                                  )}
                                  {/* Sigue en la lista para poder revisarla, pero no suma en
                                      ninguna estadistica. Sin la marca, verla aca y no verla en
                                      los totales parece un error de cuentas. */}
                                  {s.is_internal && (
                                    <span style={{ marginLeft: 8, backgroundColor: '#E5E7EB', color: '#4B5563', padding: '2px 8px', borderRadius: 8, fontWeight: 700, fontSize: 11 }}>
                                      🧪 prueba · no cuenta
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: 12, color: '#9CA3AF' }}>{s.user_email}{s.user_phone ? ` · ${s.user_phone}` : ''}</div>
                              </td>
                              <td style={{ padding: '12px 14px' }}>
                                <span style={{ backgroundColor: `${PLAN_COLOR[s.plan_type] || '#6B7280'}1A`, color: PLAN_COLOR[s.plan_type] || '#6B7280', padding: '4px 10px', borderRadius: 8, fontWeight: 700, fontSize: 12 }}>
                                  {PLAN_LABEL[s.plan_type] || s.plan_type || '—'}
                                </span>
                                <div style={{ fontWeight: 700, color: '#1F2937', marginTop: 4 }}>{fmtCOP(s.price)}</div>
                                {/* El precio por mes deja ver de una el descuento real de los planes
                                    largos, sin tener que hacer la division mentalmente. */}
                                {PLAN_MONTHS[s.plan_type] > 1 && (
                                  <div style={{ fontSize: 11, color: '#9CA3AF' }}>
                                    {fmtCOP(Number(s.price || 0) / PLAN_MONTHS[s.plan_type])} / mes
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '12px 14px' }}>
                                <span style={{ backgroundColor: `${statusColor}1A`, color: statusColor, padding: '4px 10px', borderRadius: 8, fontWeight: 700, fontSize: 12 }}>
                                  {SUBSCRIPTION_STATUS_LABEL[s.status] || s.status}
                                </span>
                                {Number(s.failed_charge_count || 0) > 0 && (
                                  <div style={{ fontSize: 11, color: '#DC2626', marginTop: 4 }}>⚠️ {s.failed_charge_count} cobro(s) fallido(s)</div>
                                )}
                              </td>
                              <td style={{ padding: '12px 14px', color: s.cancellation_reason ? '#1F2937' : '#D1D5DB', fontWeight: s.cancellation_reason ? 600 : 400 }}>
                                {/* Antes se mostraba updated_at, que es la ultima
                                    vez que se toco la fila por CUALQUIER motivo: el
                                    relleno del 7 de septiembre y el cron de cobros
                                    (cada 6 h) la pisaban, y 8 de 12 fechas estaban
                                    mal. Ahora se usa cancelled_at, y cuando no hay
                                    dato se dice que no lo hay en vez de inventarlo. */}
                                {!s.cancellation_reason ? '—' : s.cancelled_at ? (
                                  <>
                                    {fmtDate(s.cancelled_at)}
                                    {s.cancelled_at_reconstruido && (
                                      <Text style={{ color: '#9CA3AF', fontSize: 11, fontWeight: '400' }}>
                                        {'\n'}aproximada
                                      </Text>
                                    )}
                                  </>
                                ) : (
                                  <Text style={{ color: '#9CA3AF', fontSize: 12, fontWeight: '400' }}>
                                    sin registro
                                  </Text>
                                )}
                              </td>
                              <td style={{ padding: '12px 14px', color: '#4B5563' }}>
                                {fmtDate(s.start_date)}
                                {/* start_date es el inicio del ciclo ACTUAL. Para quien volvio, la
                                    fecha que importa es la primera vez que se suscribio. */}
                                {s.is_returning && s.first_subscribed_at && (
                                  <div style={{ fontSize: 11, color: '#9CA3AF' }}>desde {fmtDate(s.first_subscribed_at)}</div>
                                )}
                              </td>
                              <td style={{ padding: '12px 14px', color: '#4B5563' }}>
                                {s.status === 'active' ? fmtDate(s.next_charge_date) : fmtDate(s.end_date)}
                              </td>
                              <td style={{ padding: '12px 14px', color: '#4B5563' }}>{s.auto_renew ? '✅ Sí' : '❌ No'}</td>
                              {/* Sale de subscription_charges, no de esta fila. `subscriptions`
                                  guarda una sola fila por persona y la sobrescribe en cada cobro,
                                  asi que por si sola no sabe cuantas veces se renovo. */}
                              <td style={{ padding: '12px 14px' }}>
                                {Number(s.renewals_count || 0) > 0 ? (
                                  <span style={{ backgroundColor: '#ECFDF5', color: '#047857', padding: '4px 10px', borderRadius: 8, fontWeight: 700, fontSize: 12 }}>
                                    🔁 {s.renewals_count}
                                  </span>
                                ) : (
                                  <span style={{ color: '#D1D5DB' }}>—</span>
                                )}
                                {Number(s.total_charged || 0) > 0 && (
                                  <div style={{ fontSize: 11, color: '#9CA3AF', marginTop: 4 }}>{fmtCOP(s.total_charged)} en total</div>
                                )}
                              </td>
                              <td style={{ padding: '12px 14px', color: '#4B5563' }}>{s.last_charge_status || '—'}</td>
                              <td style={{ padding: '12px 14px', color: '#4B5563' }}>
                                {/* events_attended solo cuenta lo que cubrio la suscripcion. El
                                    renglon de abajo deja ver lo que la persona pago por fuera,
                                    que antes no aparecia en ningun lado del panel. */}
                                {s.events_attended} con suscripción{Number(s.events_cancelled) > 0 ? ` · ${s.events_cancelled} cancelados` : ''}
                                {sinSub.length > 0 && (
                                  <div style={{ fontSize: 11, color: '#9CA3AF', marginTop: 3 }}>
                                    + {sinSub.length} sin suscripción{antesSub.length > 0 ? ` (${antesSub.length} antes de suscribirse)` : ''}
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '12px 14px', color: '#9CA3AF', textAlign: 'right' }}>{isOpen ? '▲' : '▼'}</td>
                            </tr>
                            {isOpen && (
                              <tr>
                                <td colSpan={11} style={{ padding: '0 14px 18px 14px', backgroundColor: '#FAFAFA' }}>
                                  {s.cancellation_reason && (
                                    <div style={{ margin: '10px 0', padding: '10px 14px', backgroundColor: '#FEF2F2', borderRadius: 10, fontSize: 13, color: '#991B1B' }}>
                                      <strong>Motivo de cancelación:</strong> {s.cancellation_reason}
                                    </div>
                                  )}
                                  {/* Se suscribio el ... : es la linea de corte de todo lo de
                                      abajo, asi que va arriba y no escondida en una columna. */}
                                  <div style={{ margin: '12px 0 10px', padding: '9px 14px', backgroundColor: '#F5F3FF', borderRadius: 10, fontSize: 13, color: '#5B21B6' }}>
                                    👑 <strong>Se suscribió el {fmtDateTime(suscritoAt)}</strong>
                                    {s.is_returning && s.first_subscribed_at && (
                                      <span style={{ color: '#7C6AAE' }}> · ciclo actual desde {fmtDate(s.start_date)}</span>
                                    )}
                                  </div>

                                  {events.length === 0 ? (
                                    <Text style={{ fontSize: 13, color: '#9CA3AF' }}>Esta persona no tiene ninguna reserva registrada.</Text>
                                  ) : (
                                    [
                                      {
                                        key: 'con',
                                        titulo: `Con la suscripción (${conSub.length})`,
                                        color: '#6B21A8',
                                        vacio: 'Todavía no ha usado la suscripción para ningún evento.',
                                        filas: conSub,
                                      },
                                      {
                                        key: 'antes',
                                        titulo: `Antes de suscribirse (${antesSub.length})`,
                                        color: '#B45309',
                                        vacio: null,
                                        filas: antesSub,
                                      },
                                      {
                                        key: 'aparte',
                                        titulo: `Pagados aparte, ya suscrita (${sinSubDespues.length})`,
                                        color: '#B45309',
                                        vacio: null,
                                        filas: sinSubDespues,
                                      },
                                    ].map((grupo) => {
                                      // Los dos grupos de "sin suscripcion" solo se dibujan si
                                      // tienen algo: para la mayoria de suscriptores estan vacios
                                      // y meterian dos titulos muertos en cada ficha.
                                      if (grupo.filas.length === 0 && !grupo.vacio) return null;
                                      return (
                                        <div key={grupo.key} style={{ marginBottom: 14 }}>
                                          <div style={{ fontSize: 13, fontWeight: 700, color: grupo.color, margin: '10px 0 6px' }}>
                                            {grupo.titulo}
                                          </div>
                                          {grupo.filas.length === 0 ? (
                                            <Text style={{ fontSize: 13, color: '#9CA3AF' }}>{grupo.vacio}</Text>
                                          ) : (
                                            grupo.filas.map((e: any) => (
                                              <div key={e.appointment_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid #F3F4F6', fontSize: 13 }}>
                                                <span style={{ color: '#1F2937', fontWeight: 600, flex: '1 1 auto', minWidth: 140 }}>{e.event_name}</span>
                                                <span style={{ color: '#6B7280', flex: '0 0 120px' }}>{fmtDate(e.event_date)}</span>
                                                {/* Con que se pago: es justo el dato que faltaba para
                                                    poder llevar el control de la suscripcion. */}
                                                <span style={{ flex: '0 0 120px' }}>
                                                  <span style={{
                                                    backgroundColor: e.con_suscripcion ? '#F3E8FF' : '#FEF3C7',
                                                    color: e.con_suscripcion ? '#6B21A8' : '#92400E',
                                                    padding: '2px 8px', borderRadius: 8, fontWeight: 700, fontSize: 11,
                                                  }}>
                                                    {metodoPagoLabel(e.payment_method)}
                                                  </span>
                                                </span>
                                                <span style={{ color: '#9CA3AF', flex: '0 0 80px', textAlign: 'right' }}>
                                                  {e.con_suscripcion ? '' : Number(e.amount_paid_cop || 0) > 0 ? fmtCOP(e.amount_paid_cop) : ''}
                                                </span>
                                                <span style={{ color: e.status === 'cancelada' ? '#EF4444' : '#059669', fontWeight: 700, flex: '0 0 90px', textAlign: 'right' }}>
                                                  {e.status === 'cancelada' ? 'Cancelada' : e.status === 'anterior' ? 'Asistió' : 'Confirmada'}
                                                </span>
                                              </div>
                                            ))
                                          )}
                                        </div>
                                      );
                                    })
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </View>
    );
  };

  // Render de la sub-pestana "Matches" de Comunicacion: correspondidos y las
  // selecciones que NO fueron correspondidas. Info confidencial, solo lectura.
  // (Nombre distinto de renderMatches, que es la vista antigua por evento.)
  const renderMatchesOverview = () => {
    const totalSelecciones = unmatched.length + allMatches.length * 2;
    const tasa = totalSelecciones > 0 ? Math.round((allMatches.length * 2 / totalSelecciones) * 100) : 0;
    return (
      <View style={{ padding: 4 }}>
        {/* Selector de vista */}
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
          <TouchableOpacity
            onPress={() => setMatchesView('mutuos')}
            style={{
              paddingVertical: 8, paddingHorizontal: 15, borderRadius: 20,
              backgroundColor: matchesView === 'mutuos' ? '#15803d' : '#f1f1f4',
            }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: '700', color: matchesView === 'mutuos' ? '#fff' : '#374151' }}>
              💚 Correspondidos ({allMatches.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => { setMatchesView('unilaterales'); if (unmatched.length === 0) loadUnmatched(); }}
            style={{
              paddingVertical: 8, paddingHorizontal: 15, borderRadius: 20,
              backgroundColor: matchesView === 'unilaterales' ? '#b45309' : '#f1f1f4',
            }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: '700', color: matchesView === 'unilaterales' ? '#fff' : '#374151' }}>
              💔 Sin corresponder ({unmatched.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Resumen */}
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
          {[
            { v: String(totalSelecciones), l: 'Selecciones totales', c: '#1f2937' },
            { v: String(allMatches.length), l: 'Matches formados', c: '#15803d' },
            { v: String(unmatched.length), l: 'Sin corresponder', c: '#b45309' },
            { v: `${tasa}%`, l: 'Tasa de correspondencia', c: tasa >= 30 ? '#15803d' : '#b45309' },
          ].map(k => (
            <View key={k.l} style={{ flex: 1, minWidth: 120, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, padding: 11, backgroundColor: '#FAFAFA' }}>
              <Text style={{ fontSize: 20, fontWeight: '800', color: k.c, textAlign: 'center' }}>{k.v}</Text>
              <Text style={{ fontSize: 11, color: '#6b7280', textAlign: 'center', marginTop: 3 }}>{k.l}</Text>
            </View>
          ))}
        </View>

        {matchesView === 'mutuos' ? (
          allMatchesLoading ? (
            <Text style={{ fontSize: 13, color: '#6b7280', padding: 16 }}>Cargando matches…</Text>
          ) : allMatches.length === 0 ? (
            <Text style={{ fontSize: 13, color: '#6b7280', padding: 16 }}>Aún no hay matches de afinidad.</Text>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 520 }}>
                <thead><tr>
                  {['Match', 'Evento', 'Fecha'].map(h => (
                    <th key={h} style={{ textAlign: 'left', padding: '9px 10px', borderBottom: '1px solid #E5E7EB', fontSize: 11, textTransform: 'uppercase', color: '#6b7280' }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {allMatches.map((m: any) => (
                    <tr key={m.match_id}>
                      <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', fontWeight: 700 }}>
                        💚 {m.user_a_name || '?'} ↔ {m.user_b_name || '?'}
                      </td>
                      <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB' }}>{m.event_name || 'Evento'}</td>
                      <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', color: '#6b7280' }}>
                        {new Date(m.created_at).toLocaleDateString('es-CO')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          unmatchedLoading ? (
            <Text style={{ fontSize: 13, color: '#6b7280', padding: 16 }}>Cargando…</Text>
          ) : unmatched.length === 0 ? (
            <Text style={{ fontSize: 13, color: '#6b7280', padding: 16 }}>No hay selecciones sin corresponder.</Text>
          ) : (
            <>
              <View style={{ backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 10, padding: 11, marginBottom: 12 }}>
                <Text style={{ fontSize: 12, color: '#92400E', lineHeight: 17 }}>
                  🔒 <Text style={{ fontWeight: '700' }}>Información confidencial.</Text> Las personas no saben a quién eligieron los demás: la app solo avisa cuando el interés es mutuo. Úsalo para entender el negocio, no lo compartas.
                </Text>
              </View>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 620 }}>
                  <thead><tr>
                    {['Eligió a', 'Evento', 'Fecha', 'Estado'].map(h => (
                      <th key={h} style={{ textAlign: 'left', padding: '9px 10px', borderBottom: '1px solid #E5E7EB', fontSize: 11, textTransform: 'uppercase', color: '#6b7280' }}>{h}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {unmatched.map((u: any, i: number) => (
                      <tr key={`${u.rater_id}-${u.liked_id}-${i}`}>
                        <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB' }}>
                          <Text style={{ fontWeight: '700', fontSize: 13 }}>{u.rater_name || '?'}</Text>
                          <Text style={{ color: '#6b7280', fontSize: 12 }}> → {u.liked_name || '?'}</Text>
                        </td>
                        <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB' }}>{u.event_name}</td>
                        <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', color: '#6b7280' }}>
                          {u.created_at ? new Date(u.created_at).toLocaleDateString('es-CO') : ''}
                        </td>
                        <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB' }}>
                          <span style={{
                            fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 20,
                            backgroundColor: u.liked_ya_evaluo ? '#FEE2E2' : '#F3F4F6',
                            color: u.liked_ya_evaluo ? '#b91c1c' : '#6b7280',
                          }}>
                            {u.liked_ya_evaluo ? 'No correspondió' : 'Aún no evalúa'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        )}
      </View>
    );
  };

  // Render de la sub-pestana "Canales": el canal global y los de cada evento,
  // con el interruptor de respuestas. El equipo de Nospi siempre puede escribir.
  // Tarjeta de una encuesta dentro del hilo: la pregunta, los resultados en
  // vivo y los controles para cerrarla o ver quien respondio.
  const renderPollCard = (pollId: string, _mine: boolean) => {
    const r = pollResults[pollId];
    if (!r) {
      return <Text style={{ fontSize: 12, color: '#E1BEE7' }}>Cargando encuesta…</Text>;
    }
    const counts: Record<string, number> = r.counts || {};
    const total: number = r.total || 0;
    const isRating = r.kind === 'rating';
    const voters: any[] | null = r.voters || null;
    const showVoters = pollVotersOpen === pollId;

    return (
      <View style={{ backgroundColor: '#FFFFFF', borderRadius: 11, padding: 11, minWidth: 260 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1f2937', flex: 1 }}>
            {isRating ? '⭐' : '📊'} {r.question}
          </Text>
          <View style={{
            backgroundColor: r.closed ? '#F3F4F6' : '#DCFCE7', borderRadius: 10,
            paddingVertical: 1, paddingHorizontal: 6,
          }}>
            <Text style={{ fontSize: 9.5, fontWeight: '800', color: r.closed ? '#6b7280' : '#15803d' }}>
              {r.closed ? 'Cerrada' : 'Abierta'}
            </Text>
          </View>
        </View>

        {isRating ? (
          <View>
            <Text style={{ fontSize: 20, fontWeight: '800', color: '#880E4F' }}>
              {r.average != null ? `${Number(r.average).toFixed(2)} / 5` : 'Sin respuestas'}
            </Text>
            {[5, 4, 3, 2, 1].map(star => {
              const n = counts[String(star)] || 0;
              const pct = total > 0 ? Math.round((n / total) * 100) : 0;
              return (
                <View key={star} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4 }}>
                  <Text style={{ fontSize: 11, width: 34, color: '#6b7280' }}>{'★'.repeat(star)}</Text>
                  <View style={{ flex: 1, height: 7, backgroundColor: '#F1F1F4', borderRadius: 4, overflow: 'hidden' }}>
                    <View style={{ width: `${pct}%`, height: 7, backgroundColor: '#F59E0B' }} />
                  </View>
                  <Text style={{ fontSize: 10.5, width: 46, color: '#6b7280', textAlign: 'right' }}>{n} · {pct}%</Text>
                </View>
              );
            })}
          </View>
        ) : (
          <View>
            {(r.options || []).map((opt: string, i: number) => {
              const n = counts[String(i)] || 0;
              const pct = total > 0 ? Math.round((n / total) * 100) : 0;
              return (
                <View key={i} style={{ marginBottom: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                    <Text style={{ fontSize: 11.5, color: '#1f2937', flex: 1 }} numberOfLines={2}>{opt}</Text>
                    <Text style={{ fontSize: 10.5, color: '#6b7280', marginLeft: 8 }}>{n} · {pct}%</Text>
                  </View>
                  <View style={{ height: 7, backgroundColor: '#F1F1F4', borderRadius: 4, overflow: 'hidden' }}>
                    <View style={{ width: `${pct}%`, height: 7, backgroundColor: '#880E4F' }} />
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
          <Text style={{ fontSize: 10.5, color: '#6b7280' }}>
            {total} {total === 1 ? 'respuesta' : 'respuestas'}{r.anonymous ? ' · anónima' : ''}
          </Text>
          <TouchableOpacity onPress={() => setPollClosed(pollId, !r.closed)}>
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#880E4F' }}>
              {r.closed ? 'Reabrir' : 'Cerrar'}
            </Text>
          </TouchableOpacity>
          {!r.anonymous && total > 0 && (
            <TouchableOpacity onPress={() => setPollVotersOpen(showVoters ? null : pollId)}>
              <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#880E4F' }}>
                {showVoters ? 'Ocultar quién respondió' : 'Ver quién respondió'}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={async () => {
            const { data } = await supabase.rpc('get_poll_results', { p_poll_id: pollId });
            if (data) setPollResults(prev => ({ ...prev, [pollId]: data }));
          }}>
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#6b7280' }}>↻ Actualizar</Text>
          </TouchableOpacity>
        </View>

        {showVoters && (
          <View style={{ marginTop: 8, borderTopWidth: 1, borderTopColor: '#F0F0F2', paddingTop: 7 }}>
            {(voters || []).map((v: any) => (
              <View key={v.user_id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
                <Text style={{ fontSize: 11, color: '#1f2937' }}>{v.name}<CoronaPremium userId={v.user_id} /></Text>
                <Text style={{ fontSize: 11, color: '#6b7280' }}>
                  {isRating ? `${'★'.repeat(v.rating || 0)}` : (r.options || [])[v.option_index]}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  };

  const renderChannels = () => {
    const active = channels.find(c => c.conversation_id === activeChannelId);
    const eventosSinCanal = (events || []).filter(
      (e: any) => e.event_status !== 'closed' && !channels.some(c => c.event_id === e.id)
    );
    return (
      <View style={{ padding: 4 }}>
        {/* Crear canales */}
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
          {!channels.some(c => c.kind === 'channel_global') && (
            <TouchableOpacity
              onPress={() => createChannel()}
              style={{ backgroundColor: '#880E4F', borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14 }}
            >
              <Text style={{ color: '#fff', fontSize: 12.5, fontWeight: '700' }}>📢 Crear canal global</Text>
            </TouchableOpacity>
          )}
          <select
            style={{
              minWidth: 240, backgroundColor: '#F5F5F5', border: '1px solid #E0E0E0',
              borderRadius: 10, padding: '9px 12px', fontSize: 12.5,
            }}
            value={channelEventPicker}
            onChange={(e) => {
              const id = e.target.value;
              setChannelEventPicker('');
              if (id) createChannel(id);
            }}
          >
            <option value="">➕ Crear canal de avisos para un evento…</option>
            {eventosSinCanal.map((e: any) => (
              <option key={e.id} value={e.id}>{e.name || `${e.type} · ${e.city}`}</option>
            ))}
          </select>
        </View>

        <View style={{ flexDirection: chatAngosto ? 'column' : 'row', gap: 14, minHeight: 400 }}>
          {/* Lista de canales. En pantalla angosta se esconde cuando ya hay uno
              abierto: no caben los dos al tiempo. */}
          {!(chatAngosto && active) && (
          <View style={{ width: chatAngosto ? '100%' : 260, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, overflow: 'hidden' }}>
            <View style={{ backgroundColor: '#FAFAFA', paddingVertical: 9, paddingHorizontal: 12 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#6b7280', letterSpacing: 0.5 }}>CANALES</Text>
            </View>
            <ScrollView style={{ maxHeight: 440 }}>
              {channelsLoading ? (
                <Text style={{ padding: 14, fontSize: 12.5, color: '#6b7280' }}>Cargando…</Text>
              ) : channels.length === 0 ? (
                <Text style={{ padding: 14, fontSize: 12.5, color: '#6b7280' }}>
                  Todavía no hay canales. Crea el global para avisos generales.
                </Text>
              ) : channels.map(ch => {
                const on = ch.conversation_id === activeChannelId;
                const global = ch.kind === 'channel_global';
                return (
                  <TouchableOpacity
                    key={ch.conversation_id}
                    onPress={() => { setActiveChannelId(ch.conversation_id); loadChannelMessages(ch.conversation_id); }}
                    style={{
                      paddingVertical: 10, paddingHorizontal: 12,
                      borderBottomWidth: 1, borderBottomColor: '#F0F0F2',
                      backgroundColor: on ? '#FCE4EC' : 'transparent',
                      borderLeftWidth: on ? 3 : 0, borderLeftColor: '#880E4F',
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#1f2937', flex: 1 }} numberOfLines={1}>
                        {global ? '📢' : '📣'} {ch.title}
                      </Text>
                      <View style={{
                        backgroundColor: ch.replies_open ? '#DCFCE7' : '#EDE7F6',
                        borderRadius: 10, paddingVertical: 1, paddingHorizontal: 6,
                      }}>
                        <Text style={{ fontSize: 9.5, fontWeight: '800', color: ch.replies_open ? '#15803d' : '#880E4F' }}>
                          {ch.replies_open ? '💬' : '🔒'}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }} numberOfLines={1}>
                      {ch.last_message || 'Sin mensajes todavía'}
                    </Text>
                    <Text style={{ fontSize: 10, color: '#9CA3AF', marginTop: 2 }}>
                      {global ? 'Global · ' : 'Por evento · '}{ch.participants} personas
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
          )}

          {/* Canal seleccionado */}
          {!(chatAngosto && !active) && (
          <View style={{ flex: 1, minWidth: 0, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, overflow: 'hidden' }}>
            {chatAngosto && active && (
              <TouchableOpacity
                onPress={() => setActiveChannelId(null)}
                style={{ paddingVertical: 10, paddingHorizontal: 13, backgroundColor: '#F3F4F6', borderBottomWidth: 1, borderBottomColor: '#E5E7EB' }}
              >
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#880E4F' }}>← Volver a la lista de canales</Text>
              </TouchableOpacity>
            )}
            {!active ? (
              <View style={{ padding: 30, alignItems: 'center' }}>
                <Text style={{ fontSize: 13, color: '#6b7280' }}>Selecciona un canal para escribir en él.</Text>
              </View>
            ) : (
              <>
                <View style={{
                  backgroundColor: '#FAFAFA', paddingVertical: 10, paddingHorizontal: 13,
                  borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8,
                }}>
                  <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1f2937' }}>
                    {active.kind === 'channel_global' ? '📢' : '📣'} {active.title} · {active.participants} personas
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <TouchableOpacity
                    onPress={() => { resetPollForm(); setPollModalOpen(true); }}
                    style={{
                      backgroundColor: '#F3E5F5', borderWidth: 1, borderColor: '#CE93D8',
                      borderRadius: 20, paddingVertical: 6, paddingHorizontal: 12,
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#6A1B9A' }}>📊 Crear encuesta</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => toggleChannelReplies(active.conversation_id, !active.replies_open)}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 7,
                      backgroundColor: active.replies_open ? '#DCFCE7' : '#F3F4F6',
                      borderWidth: 1, borderColor: active.replies_open ? '#86efac' : '#E5E7EB',
                      borderRadius: 20, paddingVertical: 6, paddingHorizontal: 11,
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: active.replies_open ? '#166534' : '#6b7280' }}>
                      {active.replies_open ? '💬 Respuestas abiertas' : '🔒 Solo lectura'}
                    </Text>
                    <View style={{
                      width: 34, height: 19, borderRadius: 10,
                      backgroundColor: active.replies_open ? '#15803d' : '#cbd5e1',
                      justifyContent: 'center',
                    }}>
                      <View style={{
                        width: 15, height: 15, borderRadius: 8, backgroundColor: '#fff',
                        marginLeft: active.replies_open ? 17 : 2,
                      }} />
                    </View>
                  </TouchableOpacity>
                  </View>
                </View>
                <ScrollView
                  ref={refChatCanal}
                  onContentSizeChange={() => irAlFinal(refChatCanal)}
                  style={{ flex: 1, backgroundColor: '#FAF8F9', padding: 12, maxHeight: 320 }}>
                  {channelMessages.length === 0 ? (
                    <Text style={{ fontSize: 12.5, color: '#9CA3AF', textAlign: 'center', paddingVertical: 20 }}>
                      Sin mensajes todavía. Publica el primero.
                    </Text>
                  ) : channelMessages.map(m => {
                    const mine = m.sender_id === adminUserId;
                    return (
                      <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: m.poll_id ? '92%' : '78%', minWidth: m.poll_id ? 280 : undefined, marginBottom: 8 }}>
                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={() => abrirMenuMensaje(m, usersById[m.sender_id]?.name || (m.is_system ? 'Equipo Nospi' : 'Participante'))}
                          style={{
                            backgroundColor: mine ? '#880E4F' : '#FFFFFF',
                            borderWidth: 1, borderColor: m.hidden_at ? '#F59E0B' : (mine ? '#880E4F' : '#E5E7EB'),
                            borderRadius: 13, paddingVertical: 8, paddingHorizontal: 11,
                          }}>
                          {!mine && (
                            <Text style={{ fontSize: 10, fontWeight: '800', color: '#AD1457', marginBottom: 2 }}>
                              {usersById[m.sender_id]?.name || 'Participante'}
                            </Text>
                          )}
                          {m.poll_id ? renderPollCard(m.poll_id, mine) : (
                            <>
                              {renderChatMedia(m as AdminChatMessage)}
                              {!!(m.content || '').trim() && (
                                <Text style={{ fontSize: 12.5, color: mine ? '#FFFFFF' : '#1f2937', lineHeight: 17 }}>
                                  {m.content}
                                </Text>
                              )}
                            </>
                          )}
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10, marginTop: 3 }}>
                            <TouchableOpacity onPress={() => abrirVistos(m.id, m.content || '')}>
                              <Text style={{ fontSize: 9.5, fontWeight: '700', color: mine ? 'rgba(255,255,255,0.85)' : '#880E4F' }}>👁 Ver quién lo vio</Text>
                            </TouchableOpacity>
                            <Text style={{ fontSize: 9, color: mine ? 'rgba(255,255,255,0.6)' : '#9CA3AF', textAlign: 'right' }}>
                              {new Date(m.created_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </ScrollView>
                {/* Caja de varias lineas. Antes era un input de una sola linea
                    con onSubmitEditing: borraba los saltos de linea y Enter
                    enviaba. Los anuncios del canal van por parrafos (fecha,
                    precio, cupos, cada uno en su renglon), asi que el 25 de
                    noviembre de 2026 el del Escape Room hubo que meterlo por
                    SQL para no mandarlo como un solo bloque. Ahora Enter es un
                    salto de linea y se envia con el boton o con Ctrl/Cmd+Enter. */}
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: '#E5E7EB', backgroundColor: '#FFFFFF' }}>
                  <View style={{ flex: 1 }}>
                    <TextInput
                      multiline
                      style={{ backgroundColor: '#F5F5F5', borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 14, paddingVertical: 8, paddingHorizontal: 13, fontSize: 12.5, lineHeight: 18, minHeight: 36, height: Math.min(220, Math.max(36, 18 * (channelDraft.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 70)), 0) + 1))), textAlignVertical: 'top' } as any}
                      placeholder="Escribe como Equipo Nospi…"
                      value={channelDraft}
                      onChangeText={setChannelDraft}
                      onKeyPress={(e: any) => {
                        const ne = e?.nativeEvent || {};
                        if (ne.key === 'Enter' && (ne.metaKey || ne.ctrlKey)) {
                          e.preventDefault?.();
                          sendChannelMessage();
                        }
                      }}
                    />
                    <Text style={{ fontSize: 10, color: '#9CA3AF', marginTop: 3, marginLeft: 6 }}>
                      Enter = nueva línea · Ctrl/⌘ + Enter = enviar
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={sendChannelMessage}
                    disabled={sendingChannel || !channelDraft.trim()}
                    style={{ backgroundColor: '#880E4F', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 16, marginBottom: 17, opacity: sendingChannel || !channelDraft.trim() ? 0.5 : 1 }}
                  >
                    <Text style={{ color: '#fff', fontSize: 12.5, fontWeight: '700' }}>
                      {sendingChannel ? '…' : 'Enviar'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
          )}
        </View>

        {/* Crear encuesta o calificacion */}
        <Modal visible={pollModalOpen} transparent animationType="fade" onRequestClose={() => setPollModalOpen(false)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, width: '100%', maxWidth: 460 }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: '#1f2937', marginBottom: 3 }}>Nueva encuesta</Text>
              <Text style={{ fontSize: 12, color: '#6b7280', marginBottom: 14 }}>
                Se publica en el canal y se puede responder aunque esté en solo lectura.
              </Text>

              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                {([['choice', '📊 Opciones'], ['rating', '⭐ Calificación 1-5']] as const).map(([k, label]) => (
                  <TouchableOpacity
                    key={k}
                    onPress={() => setPollKind(k as 'choice' | 'rating')}
                    style={{
                      flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10,
                      backgroundColor: pollKind === k ? '#880E4F' : '#F3F4F6',
                    }}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: pollKind === k ? '#FFFFFF' : '#374151' }}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#374151', marginBottom: 5 }}>Pregunta</Text>
              <TextInput
                style={{ backgroundColor: '#F5F5F5', borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, padding: 10, fontSize: 13, marginBottom: 14 }}
                placeholder={pollKind === 'rating' ? '¿Cómo te pareció el evento?' : '¿Qué plan prefieres para el próximo evento?'}
                value={pollQuestion}
                onChangeText={setPollQuestion}
                maxLength={300}
              />

              {pollKind === 'choice' && (
                <View style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#374151', marginBottom: 5 }}>Opciones</Text>
                  {pollOptions.map((opt, i) => (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 7 }}>
                      <TextInput
                        style={{ flex: 1, backgroundColor: '#F5F5F5', borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, padding: 9, fontSize: 12.5 }}
                        placeholder={`Opción ${i + 1}`}
                        value={opt}
                        onChangeText={(t) => setPollOptions(prev => prev.map((o, j) => (j === i ? t : o)))}
                        maxLength={120}
                      />
                      {pollOptions.length > 2 && (
                        <TouchableOpacity onPress={() => setPollOptions(prev => prev.filter((_, j) => j !== i))}>
                          <Text style={{ fontSize: 15, color: '#9CA3AF' }}>✕</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}
                  {pollOptions.length < 8 && (
                    <TouchableOpacity onPress={() => setPollOptions(prev => [...prev, ''])}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#880E4F' }}>＋ Agregar opción</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              <TouchableOpacity
                onPress={() => setPollAnonymous(v => !v)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 18 }}
              >
                <View style={{
                  width: 19, height: 19, borderRadius: 5, borderWidth: 2,
                  borderColor: pollAnonymous ? '#880E4F' : '#CBD5E1',
                  backgroundColor: pollAnonymous ? '#880E4F' : 'transparent',
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  {pollAnonymous && <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>✓</Text>}
                </View>
                <Text style={{ fontSize: 12.5, color: '#374151', flex: 1 }}>
                  Anónima — verás los totales, pero no quién respondió qué.
                </Text>
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', gap: 9, justifyContent: 'flex-end' }}>
                <TouchableOpacity
                  onPress={() => setPollModalOpen(false)}
                  style={{ paddingVertical: 10, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#F3F4F6' }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#374151' }}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={createPoll}
                  disabled={pollSaving}
                  style={{ paddingVertical: 10, paddingHorizontal: 18, borderRadius: 10, backgroundColor: '#880E4F', opacity: pollSaving ? 0.6 : 1 }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#FFFFFF' }}>
                    {pollSaving ? 'Publicando…' : 'Publicar'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

      </View>
    );
  };

  // Render de la sub-pestana "Grupos": todos los chats de evento en un solo
  // lugar, con la conversacion a la derecha y la caja para escribir como Nospi.
  const renderGroupChats = () => {
    const active = groupChats.find(g => g.conversation_id === activeGroupChatId);
    return (
      <View style={{ flexDirection: chatAngosto ? 'column' : 'row', gap: 14, flex: 1, minHeight: 420 }}>
        {/* Lista de chats. En celular desaparece al abrir uno: no caben los dos. */}
        {!(chatAngosto && active) && (
        <View style={{ width: chatAngosto ? '100%' : 260, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, overflow: 'hidden' }}>
          <View style={{ backgroundColor: '#FAFAFA', paddingVertical: 9, paddingHorizontal: 12 }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#6b7280', letterSpacing: 0.5 }}>CHAT DE CADA EVENTO</Text>
          </View>
          <ScrollView style={{ maxHeight: 460 }}>
            {groupChatsLoading ? (
              <Text style={{ padding: 14, fontSize: 12.5, color: '#6b7280' }}>Cargando…</Text>
            ) : groupChats.length === 0 ? (
              <Text style={{ padding: 14, fontSize: 12.5, color: '#6b7280' }}>No hay chats de evento todavía.</Text>
            ) : groupChats.map(g => {
              const on = g.conversation_id === activeGroupChatId;
              const emoji = g.event_type === 'virtual' ? '🎥' : g.event_type === 'bar' ? '🍸' : g.event_type === 'caminata' ? '🚶'
                : g.event_type === 'cafe' ? '☕' : g.event_type === 'bolos' ? '🎳' : g.event_type === 'baile' ? '💃' : g.event_type === 'karaoke' ? '🎤' : g.event_type === 'rooftop' ? '🌃' : g.event_type === 'escape' ? '🔐' : '🍽️';
              return (
                <TouchableOpacity
                  key={g.conversation_id}
                  onPress={() => { setActiveGroupChatId(g.conversation_id); loadGroupChatMessages(g.conversation_id); }}
                  style={{
                    paddingVertical: 10, paddingHorizontal: 12,
                    borderBottomWidth: 1, borderBottomColor: '#F0F0F2',
                    backgroundColor: on ? '#FCE4EC' : 'transparent',
                    borderLeftWidth: on ? 3 : 0, borderLeftColor: '#880E4F',
                  }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#1f2937' }} numberOfLines={1}>
                    {emoji} {g.event_name}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }} numberOfLines={1}>
                    {g.last_message || 'Sin mensajes todavía'}
                  </Text>
                  <Text style={{ fontSize: 10, color: '#9CA3AF', marginTop: 2 }}>
                    {g.participants} inscritos · {g.messages} mensajes
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
        )}

        {/* Conversacion */}
        {!(chatAngosto && !active) && (
        <View style={{ flex: 1, minWidth: 0, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, overflow: 'hidden' }}>
          {chatAngosto && active && (
            <TouchableOpacity
              onPress={() => setActiveGroupChatId(null)}
              style={{ paddingVertical: 10, paddingHorizontal: 13, backgroundColor: '#F3F4F6', borderBottomWidth: 1, borderBottomColor: '#E5E7EB' }}
            >
              <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#880E4F' }}>← Volver a la lista de eventos</Text>
            </TouchableOpacity>
          )}
          {!active ? (
            <View style={{ padding: 30, alignItems: 'center' }}>
              <Text style={{ fontSize: 13, color: '#6b7280' }}>Selecciona un evento para ver su chat y escribir.</Text>
            </View>
          ) : (
            <>
              <View style={{
                backgroundColor: '#FAFAFA', paddingVertical: 10, paddingHorizontal: 13,
                borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
                flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
              }}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1f2937' }}>
                  {active.event_name} · {active.participants} inscritos
                </Text>
              </View>
              <ScrollView
                ref={refChatGrupo}
                onContentSizeChange={() => irAlFinal(refChatGrupo)}
                style={{ flex: 1, backgroundColor: '#FAF8F9', padding: 12, maxHeight: 340 }}>
                {groupChatMessages.length === 0 ? (
                  <Text style={{ fontSize: 12.5, color: '#9CA3AF', textAlign: 'center', paddingVertical: 20 }}>
                    Sin mensajes todavía. Sé el primero en escribir.
                  </Text>
                ) : groupChatMessages.map(m => {
                  const mine = m.sender_id === adminUserId;
                  return (
                    <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '78%', marginBottom: 8 }}>
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => abrirMenuMensaje(m, usersById[m.sender_id]?.name || (m.is_system ? 'Equipo Nospi' : 'Participante'))}
                        style={{
                          backgroundColor: mine ? '#880E4F' : '#FFFFFF',
                          borderWidth: 1, borderColor: m.hidden_at ? '#F59E0B' : (mine ? '#880E4F' : '#E5E7EB'),
                          borderRadius: 13, paddingVertical: 8, paddingHorizontal: 11,
                        }}>
                        {!mine && (
                          <Text style={{ fontSize: 10, fontWeight: '800', color: '#AD1457', marginBottom: 2 }}>
                            {usersById[m.sender_id]?.name || (m.is_system ? 'Equipo Nospi' : 'Participante')}
                          </Text>
                        )}
                        {renderChatMedia(m as AdminChatMessage)}
                        {!!(m.content || '').trim() && (
                          <Text style={{ fontSize: 12.5, color: mine ? '#FFFFFF' : '#1f2937', lineHeight: 17 }}>
                            {m.content}
                          </Text>
                        )}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10, marginTop: 3, flexWrap: 'wrap' }}>
                          <TouchableOpacity onPress={() => abrirVistos(m.id, m.content || '')}>
                            <Text style={{ fontSize: 9.5, fontWeight: '700', color: mine ? 'rgba(255,255,255,0.85)' : '#880E4F' }}>👁 Ver quién lo vio</Text>
                          </TouchableOpacity>
                          <Text style={{ fontSize: 9, color: mine ? 'rgba(255,255,255,0.6)' : '#9CA3AF', textAlign: 'right' }}>
                            {new Date(m.created_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: '#E5E7EB', backgroundColor: '#FFFFFF' }}>
                <TextInput
                  style={{ flex: 1, backgroundColor: '#F5F5F5', borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 13, fontSize: 12.5 }}
                  placeholder="Escribe como Equipo Nospi…"
                  value={groupChatDraft}
                  onChangeText={setGroupChatDraft}
                  onSubmitEditing={sendGroupChatMessage}
                />
                <TouchableOpacity
                  onPress={sendGroupChatMessage}
                  disabled={sendingGroupChat || !groupChatDraft.trim()}
                  style={{ backgroundColor: '#880E4F', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 16, opacity: sendingGroupChat || !groupChatDraft.trim() ? 0.5 : 1 }}
                >
                  <Text style={{ color: '#fff', fontSize: 12.5, fontWeight: '700' }}>
                    {sendingGroupChat ? '…' : 'Enviar'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
        )}
      </View>
    );
  };

  // Render de la sub-pestana "Evaluaciones": promedios, comparativa por evento,
  // motivos de baja calificacion y detalle por persona (segun el filtro).
  // Mensajes que el filtro retuvo y nadie del grupo esta viendo todavia.
  // Quien los escribio los ve normales, como si se hubieran publicado.
  const renderRetenidos = () => (
    <View style={{ padding: 14 }}>
      <Text style={{ fontSize: 12.5, color: '#6b7280', marginBottom: 12 }}>
        Estos mensajes no los ve nadie del grupo. Su autor sí los ve, como si se hubieran publicado.
        Al publicar, el mensaje queda con su fecha y hora originales. Ocultar al grupo lo deja así
        para siempre y lo saca de esta lista.
      </Text>

      {retenidosCargando ? (
        <Text style={{ fontSize: 12.5, color: '#9CA3AF' }}>Cargando…</Text>
      ) : retenidos.length === 0 ? (
        <Text style={{ fontSize: 13, color: '#9CA3AF', paddingVertical: 20, textAlign: 'center' }}>
          Nada pendiente. Todo lo que se escribió pasó el filtro. ✅
        </Text>
      ) : (
        retenidos.map((r) => (
          <View
            key={r.id}
            style={{
              backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FCD34D',
              borderRadius: 14, padding: 14, marginBottom: 12,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#B45309' }}>
              {r.autor_nombre} · {r.conv_titulo}
            </Text>
            <Text style={{ fontSize: 10.5, color: '#9CA3AF', marginTop: 2 }}>
              {fechaCorta(r.created_at)}
              {r.edited_at ? '  ·  ✏️ editado' : ''}
              {'  ·  se activó por: '}{r.motivo}
            </Text>

            <Text style={{ fontSize: 14, color: '#1f2937', marginTop: 9, lineHeight: 20 }}>
              {r.contenido}
            </Text>

            {!!r.contenido_original && r.contenido_original !== r.contenido && (
              <Text style={{ fontSize: 11.5, color: '#9CA3AF', marginTop: 7, fontStyle: 'italic' }}>
                Antes decía: “{r.contenido_original}”
              </Text>
            )}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 13, flexWrap: 'wrap' }}>
              <TouchableOpacity
                onPress={() => resolverRetenido(r.id, true)}
                style={{ backgroundColor: '#047857', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 15 }}
              >
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#fff' }}>✓ Publicar al grupo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => ocultarRetenido(r.id)}
                style={{ backgroundColor: '#FEF3C7', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 15 }}
              >
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#92400E' }}>🙈 Ocultar al grupo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => copiarAlPortapapeles(r.contenido || '', 'retenido')}
                style={{ backgroundColor: '#F3F4F6', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 15 }}
              >
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#374151' }}>
                  {copiado === 'retenido' ? '✅ Copiado' : '📋 Copiar'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => eliminarRetenido(r.id, r.autor_nombre)}
                style={{ backgroundColor: '#FEE2E2', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 15 }}
              >
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#B91C1C' }}>🗑 Eliminar</Text>
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 11, color: '#9CA3AF', marginTop: 9 }}>
              Si no haces nada, se queda retenido: solo lo ve quien lo escribió, pero la ficha sigue
              aquí. «Ocultar al grupo» deja eso mismo como decisión tomada y la saca de la lista;
              se puede deshacer desde el menú del mensaje, dentro del chat.
            </Text>
          </View>
        ))
      )}
    </View>
  );

  const renderFeedback = () => {
    const filtered = feedbackEventFilter === 'all'
      ? feedbackRows
      : feedbackRows.filter(r => r.event_id === feedbackEventFilter);

    const avg = (key: string) => {
      const vals = filtered.map(r => r[key]).filter((v: any) => typeof v === 'number');
      if (vals.length === 0) return null;
      return vals.reduce((a: number, b: number) => a + b, 0) / vals.length;
    };
    const volverias = filtered.filter(r => r.volveria);
    const pctSi = volverias.length > 0
      ? Math.round((volverias.filter(r => r.volveria === 'si').length / volverias.length) * 100)
      : null;

    // Eventos disponibles en el filtro (con su numero de evaluaciones)
    const eventos: { id: string; name: string; date: string; count: number; location: string | null }[] = [];
    for (const r of feedbackRows) {
      const found = eventos.find(e => e.id === r.event_id);
      if (found) found.count++;
      else eventos.push({ id: r.event_id, name: r.event_name, date: r.event_date, count: 1, location: r.location_name || null });
    }

    // Ranking de lugares: agrupa las evaluaciones por sitio (no por evento) para
    // saber a cuales conviene volver. Un lugar con pocas evaluaciones se marca
    // como "pocos datos" para no sacar conclusiones de una sola opinion.
    const MIN_CONFIABLE = 5;
    const lugares: { name: string; eventIds: Set<string>; rows: any[] }[] = [];
    for (const r of feedbackRows) {
      const nombre = r.location_name || 'Sin lugar registrado';
      let l = lugares.find(x => x.name === nombre);
      if (!l) { l = { name: nombre, eventIds: new Set(), rows: [] }; lugares.push(l); }
      l.eventIds.add(r.event_id);
      l.rows.push(r);
    }
    const rankingLugares = lugares.map(l => {
      const prom = (k: string) => {
        const v = l.rows.map(r => r[k]).filter((x: any) => typeof x === 'number');
        return v.length ? v.reduce((p: number, c: number) => p + c, 0) / v.length : null;
      };
      const vs = l.rows.filter(r => r.volveria);
      return {
        name: l.name,
        eventos: l.eventIds.size,
        personas: l.rows.length,
        lugar: prom('lugar'),
        comida: prom('comida'),
        volveria: vs.length ? Math.round((vs.filter(r => r.volveria === 'si').length / vs.length) * 100) : null,
        confiable: l.rows.length >= MIN_CONFIABLE,
      };
    }).sort((a, b) => (b.lugar ?? -1) - (a.lugar ?? -1));

    // Motivos de baja calificacion, contados (todas las categorias)
    const motivoCount: Record<string, number> = {};
    for (const r of filtered) {
      for (const campo of ['motivos_dinamica', 'motivos_lugar', 'motivos_comida', 'motivos_grupo', 'motivos_videollamada']) {
        for (const m of (r[campo] || [])) {
          if (!m) continue;
          motivoCount[m] = (motivoCount[m] || 0) + 1;
        }
      }
    }
    const motivos = Object.entries(motivoCount).sort((a, b) => b[1] - a[1]);

    const color = (v: number | null) => v === null ? '#9CA3AF' : v >= 2.5 ? '#15803d' : v >= 2 ? '#b45309' : '#b91c1c';
    const fmt = (v: number | null) => v === null ? '—' : v.toFixed(2);

    // La videollamada solo se califica en eventos virtuales: su barra aparece
    // unicamente cuando hay alguna, para no dejar un KPI vacio en los reportes
    // de cenas, cafes y bolos.
    const hayVideollamada = filtered.some((r: any) => typeof r.videollamada === 'number');

    const kpis = [
      { label: 'Volvería a usar Nospi', value: pctSi === null ? '—' : `${pctSi}%`, pct: pctSi ?? 0, col: pctSi !== null && pctSi >= 70 ? '#15803d' : '#b45309' },
      { label: 'Lugar', value: fmt(avg('lugar')), pct: ((avg('lugar') ?? 0) / 3) * 100, col: color(avg('lugar')) },
      { label: 'Grupo', value: fmt(avg('grupo')), pct: ((avg('grupo') ?? 0) / 3) * 100, col: color(avg('grupo')) },
      { label: 'Comida', value: fmt(avg('comida')), pct: ((avg('comida') ?? 0) / 3) * 100, col: color(avg('comida')) },
      { label: 'Dinámica', value: fmt(avg('dinamica')), pct: ((avg('dinamica') ?? 0) / 3) * 100, col: color(avg('dinamica')) },
      ...(hayVideollamada
        ? [{ label: '🎥 Videollamada', value: fmt(avg('videollamada')), pct: ((avg('videollamada') ?? 0) / 3) * 100, col: color(avg('videollamada')) }]
        : []),
    ];

    const exportFeedbackExcel = () => {
      const rows = filtered.map(r => ({
        Evento: r.event_name,
        Fecha: r.event_date ? new Date(r.event_date).toLocaleDateString('es-CO') : '',
        Lugar: r.location_name || '',
        Persona: r.user_name,
        Correo: r.user_email,
        Dinamica: r.dinamica ?? '',
        'Puntaje lugar': r.lugar ?? '',
        Comida: r.comida ?? '',
        Grupo: r.grupo ?? '',
        Videollamada: r.videollamada ?? '',
        Volveria: r.volveria === 'si' ? 'Sí' : r.volveria === 'no' ? 'No' : '',
        'Motivos dinámica': (r.motivos_dinamica || []).join(', '),
        'Motivos lugar': (r.motivos_lugar || []).join(', '),
        'Motivos comida': (r.motivos_comida || []).join(', '),
        'Motivos grupo': (r.motivos_grupo || []).join(', '),
        'Motivos videollamada': (r.motivos_videollamada || []).join(', '),
        'Comentario dinámica': r.comentario_dinamica || '',
        'Comentario general': r.comentario_general || '',
      }));
      if (rows.length === 0) { window.alert('No hay evaluaciones para exportar'); return; }
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Evaluaciones');
      XLSX.writeFile(wb, `evaluaciones_nospi_${new Date().toISOString().slice(0, 10)}.xlsx`);
    };

    return (
      <View style={{ padding: 4 }}>
        {/* Filtro por evento + exportar */}
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#6b7280' }}>Evento:</Text>
          <select
            style={{
              flex: 1, minWidth: 230, backgroundColor: '#F5F5F5', border: '1px solid #E0E0E0',
              borderRadius: 10, padding: '9px 12px', fontSize: 13.5, fontWeight: 700,
            }}
            value={feedbackEventFilter}
            onChange={(e) => setFeedbackEventFilter(e.target.value)}
          >
            <option value="all">📊 Todos los eventos — {feedbackRows.length} evaluaciones</option>
            {eventos.map(ev => (
              <option key={ev.id} value={ev.id}>{ev.name} — {ev.count} evaluacion{ev.count === 1 ? '' : 'es'}</option>
            ))}
          </select>
          <TouchableOpacity
            onPress={exportFeedbackExcel}
            style={{ backgroundColor: '#DCFCE7', borderWidth: 1, borderColor: '#86efac', borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14 }}
          >
            <Text style={{ color: '#166534', fontSize: 12.5, fontWeight: '700' }}>📥 Excel</Text>
          </TouchableOpacity>
        </View>

        {feedbackLoading ? (
          <Text style={{ color: '#6b7280', fontSize: 13, padding: 20 }}>Cargando evaluaciones…</Text>
        ) : feedbackRows.length === 0 ? (
          <Text style={{ color: '#6b7280', fontSize: 13, padding: 20 }}>
            Todavía no hay evaluaciones. Aparecen cuando la gente completa la encuesta al final de la dinámica.
          </Text>
        ) : (
          <>
            {/* Indicadores */}
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
              {kpis.map(k => (
                <View key={k.label} style={{ flex: 1, minWidth: 120, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 12, padding: 11, backgroundColor: '#FAFAFA' }}>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: k.col, textAlign: 'center' }}>{k.value}</Text>
                  <Text style={{ fontSize: 11, color: '#6b7280', textAlign: 'center', marginTop: 3 }}>{k.label}</Text>
                  <View style={{ height: 5, borderRadius: 3, backgroundColor: '#E5E7EB', marginTop: 7, overflow: 'hidden' }}>
                    <View style={{ width: `${Math.max(0, Math.min(100, k.pct))}%`, height: '100%', backgroundColor: k.col }} />
                  </View>
                </View>
              ))}
            </View>
            <Text style={{ fontSize: 11.5, color: '#6b7280', textAlign: 'center', marginBottom: 16 }}>
              {filtered.length} evaluacion{filtered.length === 1 ? '' : 'es'} · escala de 1 a 3
            </Text>

            {/* Ranking de lugares (solo en "Todos"): a que sitios conviene volver */}
            {feedbackEventFilter === 'all' && rankingLugares.length > 0 && (
              <>
                <Text style={styles.sectionSubtitle}>🏆 RANKING DE LUGARES</Text>
                <div style={{ overflowX: 'auto', marginBottom: 8 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 600 }}>
                    <thead>
                      <tr>
                        {['Lugar', 'Eventos', 'Personas', '📍 Lugar', '🍽️ Comida', 'Volvería'].map(h => (
                          <th key={h} style={{ textAlign: h === 'Lugar' ? 'left' : 'center', padding: '9px 10px', borderBottom: '1px solid #E5E7EB', fontSize: 11, textTransform: 'uppercase', color: '#6b7280', whiteSpace: 'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rankingLugares.map((l, idx) => (
                        <tr key={l.name}>
                          <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB' }}>
                            <Text style={{ fontWeight: '700', fontSize: 13 }}>
                              {idx === 0 && l.confiable ? '🥇 ' : ''}{l.name}
                            </Text>
                            {!l.confiable && (
                              <Text style={{ fontSize: 10.5, color: '#b45309', fontWeight: '700' }}>
                                ⚠️ Pocos datos — {l.personas} evaluación{l.personas === 1 ? '' : 'es'}
                              </Text>
                            )}
                          </td>
                          <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', fontWeight: 700 }}>{l.eventos}</td>
                          <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', fontWeight: 700 }}>{l.personas}</td>
                          <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', fontWeight: 700, fontSize: 15, color: l.confiable ? color(l.lugar) : '#9CA3AF' }}>{fmt(l.lugar)}</td>
                          <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', fontWeight: 700, color: l.confiable ? color(l.comida) : '#9CA3AF' }}>{fmt(l.comida)}</td>
                          <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', fontWeight: 700, color: l.volveria !== null && l.volveria >= 70 ? '#15803d' : '#b45309' }}>{l.volveria === null ? '—' : `${l.volveria}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Text style={{ fontSize: 11.5, color: '#6b7280', marginBottom: 4 }}>
                  Ordenado por puntaje del lugar. Los marcados con ⚠️ tienen menos de 5 evaluaciones: tómalos con cautela.
                </Text>
              </>
            )}

            {/* Comparativa por evento (solo en "Todos") */}
            {feedbackEventFilter === 'all' && (
              <>
                <Text style={styles.sectionSubtitle}>COMPARATIVA POR EVENTO</Text>
                <div style={{ overflowX: 'auto', marginBottom: 8 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 620 }}>
                    <thead>
                      <tr>
                        {['Evento', 'Lugar', 'Personas', 'Dinámica', '📍 Lugar', 'Comida', 'Grupo', 'Volvería'].map(h => (
                          <th key={h} style={{ textAlign: (h === 'Evento' || h === 'Lugar') ? 'left' : 'center', padding: '9px 10px', borderBottom: '1px solid #E5E7EB', fontSize: 11, textTransform: 'uppercase', color: '#6b7280', whiteSpace: 'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {eventos.map(ev => {
                        const rs = feedbackRows.filter(r => r.event_id === ev.id);
                        const a = (k: string) => {
                          const v = rs.map(r => r[k]).filter((x: any) => typeof x === 'number');
                          return v.length ? v.reduce((p: number, c: number) => p + c, 0) / v.length : null;
                        };
                        const vs = rs.filter(r => r.volveria);
                        const pct = vs.length ? Math.round((vs.filter(r => r.volveria === 'si').length / vs.length) * 100) : null;
                        return (
                          <tr key={ev.id} style={{ cursor: 'pointer' }} onClick={() => setFeedbackEventFilter(ev.id)}>
                            <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', fontWeight: 700 }}>{ev.name}</td>
                            <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', fontSize: 12, color: ev.location ? '#374151' : '#9CA3AF' }}>{ev.location || '—'}</td>
                            <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', fontWeight: 700 }}>{rs.length}</td>
                            {['dinamica', 'lugar', 'comida', 'grupo'].map(k => (
                              <td key={k} style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', fontWeight: 700, color: color(a(k)) }}>{fmt(a(k))}</td>
                            ))}
                            <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', fontWeight: 700, color: pct !== null && pct >= 70 ? '#15803d' : '#b45309' }}>{pct === null ? '—' : `${pct}%`}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* Motivos de baja calificacion */}
            {motivos.length > 0 && (
              <>
                <Text style={styles.sectionSubtitle}>MOTIVOS DE BAJA CALIFICACIÓN</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {motivos.map(([m, c]) => (
                    <View key={m} style={{ backgroundColor: '#FEE2E2', borderRadius: 20, paddingVertical: 3, paddingHorizontal: 10 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#b91c1c' }}>{m} · {c}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            {/* Detalle por persona */}
            <Text style={styles.sectionSubtitle}>QUIÉN OPINÓ QUÉ · {filtered.length} PERSONA{filtered.length === 1 ? '' : 'S'}</Text>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 700 }}>
                <thead>
                  <tr>
                    {['Persona', 'Dinámica', 'Lugar', 'Comida', 'Grupo', 'Volvería', 'Motivos y comentarios'].map(h => (
                      <th key={h} style={{ textAlign: ['Persona', 'Motivos y comentarios'].includes(h) ? 'left' : 'center', padding: '9px 10px', borderBottom: '1px solid #E5E7EB', fontSize: 11, textTransform: 'uppercase', color: '#6b7280', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r, i) => {
                    const sc = (v: number | null) => v === null ? '#9CA3AF' : v === 3 ? '#15803d' : v === 2 ? '#b45309' : '#b91c1c';
                    const todosMotivos = [
                      ...(r.motivos_dinamica || []).map((m: string) => ({ m, cat: 'Dinámica' })),
                      ...(r.motivos_lugar || []).map((m: string) => ({ m, cat: 'Lugar' })),
                      ...(r.motivos_comida || []).map((m: string) => ({ m, cat: 'Comida' })),
                      ...(r.motivos_grupo || []).map((m: string) => ({ m, cat: 'Grupo' })),
                    ].filter(x => x.m);
                    const sinNada = todosMotivos.length === 0 && !r.comentario_dinamica && !r.comentario_general && !r.volveria_motivo;
                    return (
                      <tr key={`${r.event_id}-${r.user_id}-${i}`}>
                        <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', verticalAlign: 'top' }}>
                          <Text style={{ fontWeight: '700', fontSize: 13 }}>{r.user_name}<CoronaPremium userId={r.user_id} /></Text>
                          {feedbackEventFilter === 'all' && (
                            <Text style={{ fontSize: 11, color: '#6b7280' }}>{r.event_name}</Text>
                          )}
                        </td>
                        {[r.dinamica, r.lugar, r.comida, r.grupo].map((v, idx) => (
                          <td key={idx} style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', fontWeight: 700, color: sc(v), verticalAlign: 'top' }}>{v ?? '—'}</td>
                        ))}
                        <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', textAlign: 'center', verticalAlign: 'top' }}>
                          {r.volveria ? (
                            <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 20, backgroundColor: r.volveria === 'si' ? '#DCFCE7' : '#FEE2E2', color: r.volveria === 'si' ? '#15803d' : '#b91c1c' }}>
                              {r.volveria === 'si' ? 'Sí' : 'No'}
                            </span>
                          ) : '—'}
                        </td>
                        <td style={{ padding: '9px 10px', borderBottom: '1px solid #E5E7EB', verticalAlign: 'top' }}>
                          {sinNada ? <Text style={{ color: '#9CA3AF', fontSize: 12 }}>—</Text> : (
                            <>
                              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                                {todosMotivos.map((x, k) => (
                                  <View key={k} style={{ backgroundColor: '#FEE2E2', borderRadius: 20, paddingVertical: 2, paddingHorizontal: 8 }}>
                                    <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#b91c1c' }}>{x.cat}: {x.m}</Text>
                                  </View>
                                ))}
                              </View>
                              {!!r.comentario_dinamica && (
                                <Text style={{ fontSize: 12, color: '#4b5563', fontStyle: 'italic', marginTop: 4, lineHeight: 17 }}>💬 "{r.comentario_dinamica}"</Text>
                              )}
                              {!!r.comentario_general && (
                                <Text style={{ fontSize: 12, color: '#4b5563', fontStyle: 'italic', marginTop: 4, lineHeight: 17 }}>💬 "{r.comentario_general}"</Text>
                              )}
                              {!!r.volveria_motivo && (
                                <Text style={{ fontSize: 12, color: '#b91c1c', fontStyle: 'italic', marginTop: 4, lineHeight: 17 }}>⚠️ No volvería: "{r.volveria_motivo}"</Text>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </View>
    );
  };

  const renderModeration = () => (
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 22, fontWeight: '800', color: '#1f2937', marginBottom: 4 }}>💬 Comunicación</Text>
      <Text style={{ color: '#6b7280', fontSize: 13, marginBottom: 14 }}>
        Escribe en los chats de grupo y modera la comunidad. Los chats privados y los matches son de solo lectura.
      </Text>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <TouchableOpacity
          onPress={() => { setModerationTab('grupos'); setActiveModConvId(null); if (groupChats.length === 0) loadGroupChats(); }}
          style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: moderationTab === 'grupos' ? '#880E4F' : '#f1f1f4' }}
        >
          <Text style={{ fontWeight: '700', fontSize: 13, color: moderationTab === 'grupos' ? '#fff' : '#374151' }}>👥 Grupos ({groupChats.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => { setModerationTab('canales'); setActiveModConvId(null); loadChannels(); }}
          style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: moderationTab === 'canales' ? '#880E4F' : '#f1f1f4' }}
        >
          <Text style={{ fontWeight: '700', fontSize: 13, color: moderationTab === 'canales' ? '#fff' : '#374151' }}>📢 Canales ({channels.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => { setModerationTab('chats'); setActiveModConvId(null); }}
          style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: moderationTab === 'chats' ? '#880E4F' : '#f1f1f4' }}
        >
          <Text style={{ fontWeight: '700', fontSize: 13, color: moderationTab === 'chats' ? '#fff' : '#374151' }}>💬 Chats privados ({allDirectConvos.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => { setModerationTab('matches'); setActiveModConvId(null); if (unmatched.length === 0) loadUnmatched(); }}
          style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: moderationTab === 'matches' ? '#880E4F' : '#f1f1f4' }}
        >
          <Text style={{ fontWeight: '700', fontSize: 13, color: moderationTab === 'matches' ? '#fff' : '#374151' }}>💘 Matches ({allMatches.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => { setModerationTab('feedback'); setActiveModConvId(null); if (feedbackRows.length === 0) loadFeedback(); }}
          style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: moderationTab === 'feedback' ? '#880E4F' : '#f1f1f4' }}
        >
          <Text style={{ fontWeight: '700', fontSize: 13, color: moderationTab === 'feedback' ? '#fff' : '#374151' }}>⭐ Evaluaciones ({feedbackRows.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => { setModerationTab('retenidos'); setActiveModConvId(null); cargarRetenidos(); }}
          style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: moderationTab === 'retenidos' ? '#B45309' : (retenidos.length > 0 ? '#FEF3C7' : '#f1f1f4') }}
        >
          <Text style={{ fontWeight: '700', fontSize: 13, color: moderationTab === 'retenidos' ? '#fff' : (retenidos.length > 0 ? '#B45309' : '#374151') }}>
            🛡 Pendientes de aprobación{retenidos.length > 0 ? ` (${retenidos.length})` : ''}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => { setModerationTab('whatsapp'); setActiveModConvId(null); }}
          style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: moderationTab === 'whatsapp' ? '#16a34a' : '#f1f1f4' }}
        >
          <Text style={{ fontWeight: '700', fontSize: 13, color: moderationTab === 'whatsapp' ? '#fff' : '#374151' }}>🟢 WhatsApp avisos</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => { loadGroupChats(); loadChannels(); loadAllDirectConversations(); loadAllMatches(); loadUnmatched(); loadFeedback(); cargarRetenidos(); }}
          style={{ paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#e5e7eb' }}
        >
          <Text style={{ fontWeight: '700', fontSize: 13, color: '#374151' }}>↻ Actualizar</Text>
        </TouchableOpacity>
      </View>

      {moderationTab === 'grupos' ? (
        <ScrollView style={{ flex: 1 }}>{renderGroupChats()}</ScrollView>
      ) : moderationTab === 'canales' ? (
        <ScrollView style={{ flex: 1 }}>{renderChannels()}</ScrollView>
      ) : moderationTab === 'matches' ? (
        <ScrollView style={{ flex: 1 }}>{renderMatchesOverview()}</ScrollView>
      ) : moderationTab === 'feedback' ? (
        <ScrollView style={{ flex: 1 }}>{renderFeedback()}</ScrollView>
      ) : moderationTab === 'retenidos' ? (
        <ScrollView style={{ flex: 1 }}>{renderRetenidos()}</ScrollView>
      ) : moderationTab === 'whatsapp' ? (
        <WhatsAppAvisos />
      ) : (
      <View style={[styles.eventChatBody, chatAngosto && styles.eventChatBodyAngosto]}>
        {!(chatAngosto && activeModConvId) && (
        <ScrollView style={[styles.eventChatConvList, chatAngosto && styles.eventChatConvListAngosta]}>
          {moderationTab === 'chats' ? (
            allDirectConvosLoading ? (
              <Text style={styles.eventChatEmptyText}>Cargando chats…</Text>
            ) : allDirectConvos.length === 0 ? (
              <Text style={styles.eventChatEmptyText}>Sin chats privados todavía</Text>
            ) : (
              allDirectConvos.map((conv) => (
                <TouchableOpacity
                  key={conv.conversation_id}
                  style={[styles.eventChatConvRow, activeModConvId === conv.conversation_id && styles.eventChatConvRowActive]}
                  onPress={() => setActiveModConvId(conv.conversation_id)}
                >
                  <Text style={styles.eventChatConvIcon}>💬</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventChatConvLabel} numberOfLines={1}>{(conv.person_a_name || '?')} ↔ {(conv.person_b_name || '?')}</Text>
                    {conv.event_name ? <Text style={{ fontSize: 10, color: '#880E4F', fontWeight: '700' }} numberOfLines={1}>📍 {conv.event_name}</Text> : null}
                    <Text style={styles.eventChatConvPreview} numberOfLines={1}>{conv.last_message || `${conv.message_count} mensajes`}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 11, color: '#6b7280', fontWeight: '700' }}>
                      {conv.last_message_at ? new Date(conv.last_message_at).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Sin mensajes'}
                    </Text>
                    <Text style={{ fontSize: 11, color: '#9ca3af', fontWeight: '700' }}>{conv.message_count}</Text>
                  </View>
                </TouchableOpacity>
              ))
            )
          ) : (
            allMatchesLoading ? (
              <Text style={styles.eventChatEmptyText}>Cargando matches…</Text>
            ) : allMatches.length === 0 ? (
              <Text style={styles.eventChatEmptyText}>Aún no hay matches de afinidad</Text>
            ) : (
              allMatches.map((m) => (
                <TouchableOpacity
                  key={m.match_id}
                  style={[styles.eventChatConvRow, activeModConvId === m.conversation_id && styles.eventChatConvRowActive]}
                  onPress={() => { if (m.conversation_id) setActiveModConvId(m.conversation_id); }}
                >
                  <Text style={styles.eventChatConvIcon}>💘</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eventChatConvLabel} numberOfLines={1}>{(m.user_a_name || '?')} ↔ {(m.user_b_name || '?')}</Text>
                    <Text style={styles.eventChatConvPreview} numberOfLines={1}>{(m.event_name || 'Evento')} · {new Date(m.created_at).toLocaleDateString('es-CO')}</Text>
                  </View>
                </TouchableOpacity>
              ))
            )
          )}
        </ScrollView>

        )}
        {!(chatAngosto && !activeModConvId) && (
        <View style={[styles.eventChatThread, chatAngosto && styles.eventChatThreadAngosto]}>
          <View style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
            paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#F3F4F6',
            borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
          }}>
            {chatAngosto && !!activeModConvId ? (
              <TouchableOpacity onPress={() => setActiveModConvId(null)}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#880E4F' }}>← Volver a la lista</Text>
              </TouchableOpacity>
            ) : <View />}
          </View>
          <ScrollView
            ref={refChatMod}
            onContentSizeChange={() => irAlFinal(refChatMod)}
            style={styles.eventChatMessagesScroll}>
            {!activeModConvId ? (
              <Text style={styles.eventChatEmptyText}>Selecciona una conversación para leerla</Text>
            ) : modMessagesLoading ? (
              <Text style={styles.eventChatEmptyText}>Cargando mensajes…</Text>
            ) : modMessages.length === 0 ? (
              <Text style={styles.eventChatEmptyText}>Sin mensajes en esta conversación</Text>
            ) : (
              modMessages.map((msg) => {
                const isAdmin = msg.sender_id === '00000000-0000-0000-0000-000000000099';
                return (
                  <View key={msg.id} style={styles.eventChatMsgRow}>
                    {msg.sender_photo ? (
                      <TouchableOpacity onPress={() => setZoomedPhoto(msg.sender_photo)}><FotoLiviana url={msg.sender_photo} style={styles.eventChatMsgAvatar as any} /></TouchableOpacity>
                    ) : (
                      <View style={[styles.eventChatMsgAvatar, styles.eventChatMsgAvatarPlaceholder]}>
                        <Text style={{ fontSize: 12 }}>{isAdmin ? '📣' : '👤'}</Text>
                      </View>
                    )}
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => abrirMenuMensaje(msg, isAdmin ? 'Equipo Nospi' : (msg.sender_name || 'Participante'))}
                      style={[styles.eventChatMsgBubble, isAdmin && styles.eventChatMsgBubbleAdmin, msg.hidden_at ? { borderWidth: 1, borderColor: '#F59E0B' } : null]}>
                      <Text style={styles.eventChatMsgSender}>{isAdmin ? 'Equipo Nospi' : msg.sender_name}</Text>
                      {renderChatMedia(msg)}
                      {!!(msg.content || '').trim() && (
                        <Text style={styles.eventChatMsgContent}>{msg.content}</Text>
                      )}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 3, flexWrap: 'wrap' }}>
                        <Text style={{ fontSize: 10, color: '#9ca3af' }}>{new Date(msg.created_at).toLocaleString('es-CO')}</Text>
                        {/* Sirve para cualquier mensaje, no solo los del equipo:
                            saber quien leyo lo que escribio otra persona es lo
                            que dice si el grupo esta vivo o hablando solo. */}
                        <TouchableOpacity onPress={() => abrirVistos(msg.id, msg.content || '')}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: '#880E4F' }}>👁 Ver quién lo vio</Text>
                        </TouchableOpacity>
                      </View>
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </ScrollView>
          <Text style={{ color: '#9ca3af', fontSize: 11, padding: 8, textAlign: 'center' }}>Modo lectura — moderación. No se envían mensajes desde aquí.</Text>
        </View>
        )}
      </View>
      )}
    </View>
  );

  const renderConfig = () => {
    const toastColor = configSaved === 'success' ? '#10B981' : '#EF4444';
    return (
      <View style={styles.listContainer}>
        <Text style={styles.sectionTitle}>⚙️ Configuración de la App</Text>
        <Text style={{ fontSize: 15, color: '#6B7280', marginBottom: 28 }}>
          Estos valores se aplican globalmente en la app. Los cambios se reflejan en tiempo real para todos los usuarios.
        </Text>

        {configSaved && (
          <div style={{
            backgroundColor: toastColor, color: 'white', borderRadius: 12,
            padding: '14px 20px', marginBottom: 20, fontSize: 15, fontWeight: 700,
            display: 'flex', alignItems: 'center', gap: 10,
          }}>
            {configSaved === 'success' ? '✅ Configuración guardada correctamente' : '❌ Error al guardar, intenta de nuevo'}
          </div>
        )}

        <Categoria
          titulo="💳 Precios y planes"
          descripcion="Lo que paga la gente por un evento y por la suscripción."
          resumen={[configOcultarPagoEvento ? 'pago por evento oculto a nuevos' : (configEventPrice && `evento $${Number(configEventPrice).toLocaleString('es-CO')}`), configSubscriptionPrice && `mes $${Number(configSubscriptionPrice).toLocaleString('es-CO')}`].filter(Boolean).join(' · ') || undefined}
          abierta={!!seccionesAbiertas.precios}
          onToggle={() => alternarSeccion("precios")}
        >
          <RejillaDeAjustes>
            <Ajuste titulo="🎟️ Pago por evento" color={configOcultarPagoEvento ? '#B45309' : '#6B21A8'} borde={`4px solid ${configOcultarPagoEvento ? '#F59E0B' : '#6B21A8'}`}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 20 }}>
                Al ocultarlo, quien nunca ha pagado un evento suelto ya no ve esa opción: para reservar solo le aparecen los planes de suscripción. Quien ya compró por evento antes lo sigue viendo igual.
              </div>
              <div
                onClick={() => setConfigOcultarPagoEvento(!configOcultarPagoEvento)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 16, cursor: 'pointer',
                  backgroundColor: configOcultarPagoEvento ? '#FEF3C7' : '#F5F3FF',
                  borderRadius: 12, padding: '14px 18px',
                  border: `2px solid ${configOcultarPagoEvento ? '#F59E0B' : '#DDD6FE'}`,
                  transition: 'all 0.2s', userSelect: 'none',
                }}
              >
                <div style={{
                  width: 52, height: 28, borderRadius: 14, position: 'relative', flexShrink: 0,
                  backgroundColor: configOcultarPagoEvento ? '#F59E0B' : '#7C3AED',
                  transition: 'background 0.2s',
                }}>
                  <div style={{
                    position: 'absolute', top: 3, left: configOcultarPagoEvento ? 3 : 27,
                    width: 22, height: 22, borderRadius: '50%', backgroundColor: 'white',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.2)', transition: 'left 0.2s',
                  }} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: configOcultarPagoEvento ? '#B45309' : '#6B21A8' }}>
                    {configOcultarPagoEvento ? '🙈 Oculto para usuarios nuevos' : '👁️ Visible para todos'}
                  </div>
                  <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 2 }}>
                    {configOcultarPagoEvento ? 'Los nuevos solo pueden reservar con suscripción' : 'Todos pueden pagar un evento suelto o suscribirse'}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 14, lineHeight: 1.5 }}>
                Se aplica al guardar y la gente lo ve la próxima vez que abra la app. También lo sigue viendo quien tenga saldo a favor, para poder usarlo.
              </div>
            </Ajuste>
            <Ajuste titulo="💰 Precio del Evento" color={'#6B21A8'} borde={'4px solid #6B21A8'}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 14 }}>
                Valor en pesos colombianos (COP), sin puntos ni comas
              </div>
              <input
                type="number"
                value={configEventPrice}
                onChange={(e) => setConfigEventPrice(e.target.value)}
                placeholder="30000"
                style={{
                  width: '100%', backgroundColor: '#F5F3FF', border: '2px solid #DDD6FE',
                  borderRadius: 10, padding: '12px 14px', fontSize: 18, fontWeight: 700,
                  color: '#6B21A8', outline: 'none', boxSizing: 'border-box',
                }}
              />
              <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 8 }}>
                Actualmente: <strong>$ {Number(configEventPrice || 0).toLocaleString('es-CO')} COP</strong>
              </div>
            </Ajuste>
            <Ajuste titulo="👑 Precio de Suscripción Mensual" color={'#059669'} borde={'4px solid #059669'}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 14 }}>
                Valor mensual en COP para acceso ilimitado a todos los eventos
              </div>
              <input
                type="number"
                value={configSubscriptionPrice}
                onChange={(e) => setConfigSubscriptionPrice(e.target.value)}
                placeholder="39900"
                style={{
                  width: '100%', backgroundColor: '#ECFDF5', border: '2px solid #A7F3D0',
                  borderRadius: 10, padding: '12px 14px', fontSize: 18, fontWeight: 700,
                  color: '#059669', outline: 'none', boxSizing: 'border-box',
                }}
              />
              <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 8 }}>
                Actualmente: <strong>$ {Number(configSubscriptionPrice || 0).toLocaleString('es-CO')} COP/mes</strong>
              </div>
            </Ajuste>
            <Ajuste titulo="💚 Planes de 3 y 6 meses" color={'#065F46'} borde={'4px solid #10B981'}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 16 }}>
                Precio TOTAL del plan, no el mensual. Sin puntos ni comas.
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#6B7280', marginBottom: 6 }}>3 meses</div>
              <input
                value={configSubPrice3m}
                onChange={(e) => setConfigSubPrice3m(e.target.value.replace(/\D/g, ''))}
                style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '2px solid #A7F3D0', fontSize: 18, fontWeight: 700, color: '#065F46', boxSizing: 'border-box' }}
              />
              <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 6, marginBottom: 16 }}>
                {configSubPrice3m ? `$ ${Number(configSubPrice3m).toLocaleString('es-CO')} COP · equivale a $ ${Math.round(Number(configSubPrice3m) / 3).toLocaleString('es-CO')} al mes` : ''}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#6B7280', marginBottom: 6 }}>6 meses</div>
              <input
                value={configSubPrice6m}
                onChange={(e) => setConfigSubPrice6m(e.target.value.replace(/\D/g, ''))}
                style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '2px solid #A7F3D0', fontSize: 18, fontWeight: 700, color: '#065F46', boxSizing: 'border-box' }}
              />
              <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 6 }}>
                {configSubPrice6m ? `$ ${Number(configSubPrice6m).toLocaleString('es-CO')} COP · equivale a $ ${Math.round(Number(configSubPrice6m) / 6).toLocaleString('es-CO')} al mes` : ''}
              </div>
              <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 14, lineHeight: 1.5 }}>
                Cambiar esto NO afecta a quien ya se suscribió: cada suscripción guarda el precio que aceptó y se renueva con ese.
              </div>
            </Ajuste>
          </RejillaDeAjustes>
        </Categoria>

        <Categoria
          titulo="🧪 Pruebas y accesos"
          descripcion="Interruptores para probar cambios con un grupo de personas."
          resumen={`solo suscripción ${configPuerta2 ? 'activado' : 'apagado'}`}
          abierta={!!seccionesAbiertas.pruebas}
          onToggle={() => alternarSeccion("pruebas")}
        >
          <RejillaDeAjustes>
            <Ajuste titulo="🚪 Prueba: solo suscripción" color={configPuerta2 ? '#5B21B6' : '#6B7280'} borde={`4px solid ${configPuerta2 ? '#7C3AED' : '#9CA3AF'}`}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 20 }}>
                A quien llegue por el link de la campaña de prueba se le oculta el pago por evento y solo ve los planes. A todos los demás no les cambia nada.
              </div>
              <div
                onClick={() => setConfigPuerta2(!configPuerta2)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 16, cursor: 'pointer',
                  backgroundColor: configPuerta2 ? '#EDE9FE' : '#F3F4F6',
                  borderRadius: 12, padding: '14px 18px',
                  border: `2px solid ${configPuerta2 ? '#7C3AED' : '#E5E7EB'}`,
                  transition: 'all 0.2s', userSelect: 'none',
                }}
              >
                <div style={{
                  width: 52, height: 28, borderRadius: 14, position: 'relative', flexShrink: 0,
                  backgroundColor: configPuerta2 ? '#7C3AED' : '#D1D5DB',
                  transition: 'background 0.2s',
                }}>
                  <div style={{
                    position: 'absolute', top: 3, left: configPuerta2 ? 27 : 3,
                    width: 22, height: 22, borderRadius: '50%', backgroundColor: 'white',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.2)', transition: 'left 0.2s',
                  }} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: configPuerta2 ? '#5B21B6' : '#6B7280' }}>
                    {configPuerta2 ? '✅ Prueba corriendo' : '⛔ Prueba apagada'}
                  </div>
                  <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 2 }}>
                    {configPuerta2 ? 'Quien entró por el link no ve el pago por evento' : 'Todos ven la app igual, aunque tengan el link'}
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 14, lineHeight: 1.5 }}>
                Este es el botón de emergencia: apagarlo devuelve todo a la normalidad al instante, sin publicar código. Ojo que la marca se pone al REGISTRARSE — una cuenta que ya existía no cambia aunque abra el link.
              </div>
            </Ajuste>
          </RejillaDeAjustes>
        </Categoria>

        <Categoria
          titulo="🌐 Traducción automática al inglés"
          descripcion="Qué contenido se traduce solo al guardarlo. Apagar algo no borra lo ya traducido."
          resumen={`comunidad ${configTraducirComunidad ? 'prendida' : 'apagada'} · canales ${configTraducirCanales ? 'prendidos' : 'apagados'}${usoTraduccion ? ` · ${Math.round((usoTraduccion.usados / Math.max(usoTraduccion.tope, 1)) * 100)}% del saldo usado` : ''}`}
          abierta={!!seccionesAbiertas.traduccion}
          onToggle={() => { alternarSeccion("traduccion"); if (!usoTraduccion) cargarUsoTraduccion(); }}
        >
          <RejillaDeAjustes>
            <Ajuste titulo="💳 Saldo de DeepL" color="#1F2937" borde="4px solid #6B7280">
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 14 }}>
                El plan Developer regala 1 millón de caracteres una sola vez. Después cobra por consumo.
              </div>
              {usoTraduccion ? (
                <>
                  <div style={{ height: 10, borderRadius: 6, backgroundColor: '#F3F4F6', overflow: 'hidden' }}>
                    <div style={{
                      height: '100%',
                      width: `${Math.min(100, Math.round((usoTraduccion.usados / Math.max(usoTraduccion.tope, 1)) * 100))}%`,
                      backgroundColor: usoTraduccion.usados / Math.max(usoTraduccion.tope, 1) > 0.8 ? '#DC2626' : '#7C3AED',
                      transition: 'width 0.3s',
                    }} />
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#1F2937', marginTop: 10 }}>
                    {usoTraduccion.usados.toLocaleString('es-CO')} de {usoTraduccion.tope.toLocaleString('es-CO')} caracteres
                  </div>
                  <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 2 }}>
                    Quedan {(usoTraduccion.tope - usoTraduccion.usados).toLocaleString('es-CO')}.
                  </div>
                </>
              ) : (
                <>
                  <div
                    onClick={cargandoUso ? undefined : cargarUsoTraduccion}
                    style={{ fontSize: 14, color: cargandoUso ? '#9CA3AF' : '#7C3AED', cursor: cargandoUso ? 'default' : 'pointer', fontWeight: 600, userSelect: 'none' }}
                  >
                    {cargandoUso ? 'Consultando…' : 'Ver cuánto se ha usado →'}
                  </div>
                  {usoTraduccionError && (
                    <div style={{ fontSize: 12.5, color: '#DC2626', marginTop: 8, lineHeight: 1.5 }}>
                      {usoTraduccionError}
                    </div>
                  )}
                </>
              )}
            </Ajuste>

            {([
              {
                clave: 'comunidad' as const,
                titulo: '💬 Comunidad Nospi',
                ayuda: 'Los mensajes que escribe la gente en el chat de la comunidad. Es lo que más gasta: unos 62.000 caracteres al mes. Préndelo cuando ya tengas usuarios con la app en inglés.',
                valor: configTraducirComunidad,
                set: setConfigTraducirComunidad,
                color: '#0E7490',
              },
              {
                clave: 'canales' as const,
                titulo: '📣 Canales de avisos',
                ayuda: 'Lo que el equipo de Nospi manda por los canales, incluidas las encuestas. Unos 10.000 caracteres al mes.',
                valor: configTraducirCanales,
                set: setConfigTraducirCanales,
                color: '#0E7490',
              },
              {
                clave: 'eventos' as const,
                titulo: '📅 Eventos',
                ayuda: 'Nombre y descripción de cada evento. Unos 2.000 caracteres al mes. Si apagas esto, el nombre en inglés igual se arma solo con el tipo y la fecha ("Dinner · Wed, Oct 28").',
                valor: configTraducirEventos,
                set: setConfigTraducirEventos,
                color: '#0E7490',
              },
              {
                clave: 'preguntas' as const,
                titulo: '🎲 Preguntas de la dinámica',
                ayuda: 'Las preguntas nuevas que agregues al banco. Las 315 que ya existían están traducidas.',
                valor: configTraducirPreguntas,
                set: setConfigTraducirPreguntas,
                color: '#0E7490',
              },
              {
                clave: 'bios' as const,
                titulo: '🙋 Descripción de los perfiles',
                ayuda: 'La frase que cada persona escribe sobre sí misma. Se traduce al guardarla y se muestra en la ficha que ven los demás; en su propio perfil cada quien sigue viendo lo que escribió. Hoy son 5 bios, unos 600 caracteres.',
                valor: configTraducirBios,
                set: setConfigTraducirBios,
                color: '#0E7490',
              },
            ]).map((o) => (
              <Ajuste
                key={o.clave}
                titulo={o.titulo}
                color={o.valor ? o.color : '#6B7280'}
                borde={`4px solid ${o.valor ? o.color : '#9CA3AF'}`}
              >
                <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 20 }}>{o.ayuda}</div>
                <div
                  onClick={() => o.set(!o.valor)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 16, cursor: 'pointer',
                    backgroundColor: o.valor ? '#ECFEFF' : '#F3F4F6',
                    borderRadius: 12, padding: '14px 18px',
                    border: `2px solid ${o.valor ? '#06B6D4' : '#E5E7EB'}`,
                    transition: 'all 0.2s', userSelect: 'none',
                  }}
                >
                  <div style={{
                    width: 52, height: 28, borderRadius: 14, position: 'relative', flexShrink: 0,
                    backgroundColor: o.valor ? '#06B6D4' : '#D1D5DB', transition: 'background 0.2s',
                  }}>
                    <div style={{
                      position: 'absolute', top: 3, left: o.valor ? 27 : 3,
                      width: 22, height: 22, borderRadius: '50%', backgroundColor: 'white',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.2)', transition: 'left 0.2s',
                    }} />
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: o.valor ? o.color : '#6B7280' }}>
                    {o.valor ? 'Se traduce solo' : 'No se traduce'}
                  </div>
                </div>
              </Ajuste>
            ))}
          </RejillaDeAjustes>
        </Categoria>

        <Categoria
          titulo="🆘 Soporte"
          descripcion="Por dónde escribe la gente cuando algo no funciona."
          resumen={[configSupportEmail, configSupportWhatsapp].filter(Boolean).join(' · ') || undefined}
          abierta={!!seccionesAbiertas.soporte}
          onToggle={() => alternarSeccion("soporte")}
        >
          <RejillaDeAjustes>
            <Ajuste titulo="✉️ Email de Soporte" color={'#1D4ED8'} borde={'4px solid #3B82F6'}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 14 }}>
                Dirección de correo que verán los usuarios en la pestaña Perfil
              </div>
              <input
                type="email"
                value={configSupportEmail}
                onChange={(e) => setConfigSupportEmail(e.target.value)}
                placeholder="soporte@nospi.app"
                style={{
                  width: '100%', backgroundColor: '#EFF6FF', border: '2px solid #BFDBFE',
                  borderRadius: 10, padding: '12px 14px', fontSize: 15,
                  color: '#1D4ED8', outline: 'none', boxSizing: 'border-box',
                }}
              />
            </Ajuste>
            <Ajuste titulo="💬 WhatsApp de Soporte" color={'#065F46'} borde={'4px solid #10B981'}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 14 }}>
                Número con código de país, sin + ni espacios. Ej: 573001234567
              </div>
              <input
                type="tel"
                value={configSupportWhatsapp}
                onChange={(e) => setConfigSupportWhatsapp(e.target.value)}
                placeholder="573001234567"
                style={{
                  width: '100%', backgroundColor: '#ECFDF5', border: '2px solid #A7F3D0',
                  borderRadius: 10, padding: '12px 14px', fontSize: 15,
                  color: '#065F46', outline: 'none', boxSizing: 'border-box',
                }}
              />
              <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 8 }}>
                Link generado: <strong>wa.me/{configSupportWhatsapp}</strong>
              </div>
            </Ajuste>
          </RejillaDeAjustes>
        </Categoria>

        <Categoria
          titulo="📱 La app"
          descripcion="Desde qué versión se puede seguir usando."
          resumen={configMinAppVersion ? `mínima ${configMinAppVersion}` : undefined}
          abierta={!!seccionesAbiertas.app}
          onToggle={() => alternarSeccion("app")}
        >
          <RejillaDeAjustes>
            <Ajuste titulo="📲 Actualización Obligatoria" color={'#880E4F'} borde={'4px solid #880E4F'}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 16 }}>
                Versión mínima que deben tener los usuarios. Si su app es más vieja, se les bloquea con una pantalla que los obliga a actualizar desde la tienda.
              </div>
              <input
                type="text"
                value={configMinAppVersion}
                onChange={(e) => setConfigMinAppVersion(e.target.value)}
                placeholder="0.0.0"
                style={{
                  width: '100%', boxSizing: 'border-box', padding: '12px 14px',
                  fontSize: 16, borderRadius: 10, border: '2px solid #E5E7EB',
                  outline: 'none', fontWeight: 600, color: '#111827',
                }}
              />
              <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 10, lineHeight: 1.5 }}>
                Deja <strong>0.0.0</strong> para NO obligar a nadie. Para forzar: primero publica la build nueva en las tiendas y, cuando ya esté disponible, pon aquí ESA versión (ej. <strong>1.0.16</strong>). Nunca pongas una versión mayor a la que ya está publicada o dejarías a todos bloqueados. Solo aplica a quien ya tenga una build que traiga este control.
              </div>
            </Ajuste>
          </RejillaDeAjustes>
        </Categoria>

        <Categoria
          titulo="📹 Videollamadas"
          descripcion="Las salas de Meet que se reparten entre los eventos virtuales."
          resumen={`${salas.length} ${salas.length === 1 ? 'sala' : 'salas'}`}
          abierta={!!seccionesAbiertas.videollamadas}
          onToggle={() => alternarSeccion("videollamadas")}
        >
          <RejillaDeAjustes>
            <Ajuste titulo="📹 Salas de videollamada" color={'#B1185B'} borde={'4px solid #B1185B'}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 16, lineHeight: 1.5 }}>
                Al dividir una videollamada, cada grupo toma una de estas salas, sin repetir.
                Si una se usó mucho, cámbiala: con el link viejo se entra sin pagar.
              </div>

              {salas.map((s, i) => {
                const usada = s.veces_usada || 0;
                const gastada = usada >= 6;
                return (
                  <div key={s.id || `nueva-${i}`} style={{ display: 'flex', gap: 10, alignItems: 'center',
                                                           marginBottom: 10, flexWrap: 'wrap' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#6B7280', minWidth: 58 }}>
                      Sala {i + 1}
                    </div>
                    <input
                      value={s.url}
                      onChange={(e) => setSalas((p) => p.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
                      placeholder="https://meet.google.com/abc-defg-hij"
                      style={{
                        flex: 1, minWidth: 240, boxSizing: 'border-box', padding: '10px 12px',
                        fontSize: 14, borderRadius: 10, border: '2px solid #E5E7EB',
                        outline: 'none', fontWeight: 600, color: '#111827',
                      }}
                    />
                    <div style={{ fontSize: 12, fontWeight: 700, minWidth: 150,
                                  color: gastada ? '#B45309' : '#9CA3AF' }}>
                      {usada === 0 ? 'sin usar aún' : `usada ${usada} ${usada === 1 ? 'vez' : 'veces'}`}
                      {gastada ? ' · cámbiala' : ''}
                    </div>
                    <button
                      onClick={() => setSalas((p) => p.filter((_, j) => j !== i))}
                      style={{ background: '#FEE2E2', color: '#991B1B', border: 'none', borderRadius: 8,
                               padding: '8px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Quitar
                    </button>
                  </div>
                );
              })}

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
                <button
                  onClick={() => setSalas((p) => [...p, { url: '' }])}
                  style={{ background: '#F3F4F6', color: '#111827', border: 'none', borderRadius: 10,
                           padding: '10px 16px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
                >
                  + Agregar sala
                </button>
                <button
                  onClick={guardarSalas}
                  disabled={salasGuardando}
                  style={{ background: salasGuardando ? '#9CA3AF' : '#B1185B', color: 'white', border: 'none',
                           borderRadius: 10, padding: '10px 20px', fontSize: 14, fontWeight: 700,
                           cursor: salasGuardando ? 'not-allowed' : 'pointer' }}
                >
                  {salasGuardando ? 'Guardando…' : 'Guardar salas'}
                </button>
                {!!salasMsg && (
                  <span style={{ fontSize: 13, fontWeight: 700, color: salasMsg.startsWith('Guardado') ? '#059669' : '#B91C1C' }}>
                    {salasMsg}
                  </span>
                )}
              </div>
            </Ajuste>
          </RejillaDeAjustes>
        </Categoria>

        <Categoria
          titulo="💬 Chat"
          descripcion="Los stickers que puede mandar la gente."
          resumen={stickersTotal ? `${stickersTotal} stickers en ${packs.length} ${packs.length === 1 ? 'paquete' : 'paquetes'}` : undefined}
          abierta={!!seccionesAbiertas.chat}
          onToggle={() => alternarSeccion("chat")}
        >
          <RejillaDeAjustes>
            <Ajuste titulo="🙂 Stickers del chat" color={'#7C3AED'} borde={'4px solid #7C3AED'}>
              <div style={{ fontSize: 13, color: '#9CA3AF', marginBottom: 16, lineHeight: 1.5 }}>
                Aparecen en el chat apenas los subes: no hace falta build ni que nadie actualice la app.
                Tienen que ser <strong>PNG o WebP con fondo transparente</strong>, cuadrados, máximo 512 KB.
                Sin transparencia se ven como una foto con marco encima de la conversación.
              </div>

              {/* Los paquetes. Lo que se sube, se ordena o se quita va SIEMPRE al
                  que esté elegido aquí: con 70 stickers una sola lista es un
                  scroll largo, y en el chat cada paquete es su pestaña. */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
                {packs.map((pk) => {
                  const elegido = pk.id === packId;
                  return (
                    <button
                      key={pk.id}
                      onClick={() => cargarStickers(pk.id)}
                      style={{ background: elegido ? '#7C3AED' : 'white', color: elegido ? 'white' : '#6B7280',
                               border: `1px solid ${elegido ? '#7C3AED' : '#E5E7EB'}`, borderRadius: 999,
                               padding: '7px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                    >
                      {pk.nombre}
                    </button>
                  );
                })}
                <span style={{ width: 1, height: 22, background: '#E5E7EB', margin: '0 4px' }} />
                <input
                  value={packNuevo}
                  onChange={(e) => setPackNuevo(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') crearPaquete(); }}
                  placeholder="Nombre de un paquete nuevo"
                  style={{ border: '1px solid #E5E7EB', borderRadius: 10, padding: '7px 12px',
                           fontSize: 13, width: 210 }}
                />
                <button
                  onClick={crearPaquete}
                  disabled={!packNuevo.trim()}
                  style={{ background: packNuevo.trim() ? '#B1185B' : '#E5E7EB',
                           color: packNuevo.trim() ? 'white' : '#9CA3AF', border: 'none', borderRadius: 10,
                           padding: '8px 16px', fontSize: 13, fontWeight: 700,
                           cursor: packNuevo.trim() ? 'pointer' : 'default' }}
                >
                  Crear paquete
                </button>
              </div>

              {/* Tope de alto con scroll propio: abierta, la rejilla tampoco debe
                  empujar el boton de guardar fuera de la pantalla. */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))',
                            gap: 12, maxHeight: 360, overflowY: 'auto', paddingRight: 4 }}>
                {stickersAdmin.map((s, i) => (
                  <div key={s.id} style={{ position: 'relative' }}>
                    <div style={{ aspectRatio: '1', background: '#F3F4F6', borderRadius: 12, padding: 8,
                                  display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <img src={s.url} alt={s.etiqueta || 'sticker'}
                           style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                    </div>
                    <button
                      onClick={() => quitarSticker(s)}
                      title="Quitar"
                      style={{ position: 'absolute', top: -7, right: -7, width: 22, height: 22, borderRadius: 11,
                               background: '#DC2626', color: '#fff', border: 'none', fontSize: 12,
                               cursor: 'pointer', lineHeight: 1 }}
                    >✕</button>
                    <div style={{ display: 'flex', gap: 4, justifyContent: 'center', marginTop: 5 }}>
                      <button onClick={() => moverSticker(i, -1)} disabled={i === 0}
                              style={{ border: 'none', background: '#F3F4F6', borderRadius: 6, padding: '2px 7px',
                                       cursor: i === 0 ? 'default' : 'pointer', opacity: i === 0 ? 0.3 : 1 }}>←</button>
                      <button onClick={() => moverSticker(i, 1)} disabled={i === stickersAdmin.length - 1}
                              style={{ border: 'none', background: '#F3F4F6', borderRadius: 6, padding: '2px 7px',
                                       cursor: i === stickersAdmin.length - 1 ? 'default' : 'pointer',
                                       opacity: i === stickersAdmin.length - 1 ? 0.3 : 1 }}>→</button>
                    </div>
                  </div>
                ))}

                <label style={{ aspectRatio: '1', border: '2px dashed #D1D5DB', borderRadius: 12,
                                display: 'flex', flexDirection: 'column', alignItems: 'center',
                                justifyContent: 'center', gap: 2, cursor: 'pointer', color: '#9CA3AF' }}>
                  <span style={{ fontSize: 22 }}>＋</span>
                  <span style={{ fontSize: 11.5, fontWeight: 600 }}>{stickerSubiendo ? 'Subiendo…' : 'Subir'}</span>
                  <input
                    type="file" accept="image/png,image/webp" multiple hidden
                    disabled={stickerSubiendo}
                    onChange={(e) => { subirStickers(e.target.files); e.currentTarget.value = ''; }}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, color: '#6B7280' }}>
                  {stickersAdmin.length === 0
                    ? 'Todavía no hay ninguno. La pestaña del chat sale vacía hasta que subas el primero.'
                    : `${stickersAdmin.length} ${stickersAdmin.length === 1 ? 'sticker' : 'stickers'} en «${packs.find((pk) => pk.id === packId)?.nombre ?? '—'}» · las flechas cambian el orden en que los ve la gente`}
                </span>
                {!!stickerMsg && (
                  <span style={{ fontSize: 12.5, fontWeight: 700,
                                 color: /^(Subidos|Paquete)/.test(stickerMsg) ? '#059669' : '#B91C1C' }}>
                    {stickerMsg}
                  </span>
                )}
              </div>
            </Ajuste>
          </RejillaDeAjustes>
        </Categoria>


        {/* La barra de guardar, separada y diciendo QUE guarda.
            Antes era un boton suelto pegado a la ultima tarjeta, y no se
            entendia su alcance: las salas tienen su propio "Guardar salas" y
            los stickers se guardan solos al subirlos. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
                      background: '#FFFFFF', border: '1px solid #F1EAF4', borderRadius: 18,
                      padding: '18px 22px', margin: '22px 0 34px',
                      boxShadow: '0 2px 10px rgba(17,12,26,0.05)' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#6B0F3A' }}>
              Guardar los cambios
            </div>
            <div style={{ fontSize: 13, color: '#9CA3AF', marginTop: 3 }}>
              Precios, pruebas, soporte y versión mínima. Las salas y los stickers se guardan por su cuenta.
            </div>
          </div>
          <button
            onClick={handleSaveConfig}
            disabled={savingConfig}
            style={{
              marginLeft: 'auto',
              backgroundColor: savingConfig ? '#9CA3AF' : '#6B21A8',
              color: 'white', border: 'none', borderRadius: 12,
              padding: '14px 28px', fontSize: 15, fontWeight: 700,
              cursor: savingConfig ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', gap: 10,
              transition: 'background 0.2s',
            }}
          >
            {savingConfig ? '⏳ Guardando...' : '💾 Guardar configuración'}
          </button>
        </div>

        <Categoria
          titulo="🔔 Notificaciones"
          descripcion="Manda una push a todos o a los asistentes de un evento. Solo llega a quien tenga la app y las haya aceptado."
          abierta={!!seccionesAbiertas.notificaciones}
          onToggle={() => alternarSeccion("notificaciones")}
        >

          {broadcastResult && (
            <div style={{
              backgroundColor: broadcastResult.ok ? '#10B981' : '#EF4444',
              color: 'white', borderRadius: 12, padding: '12px 18px',
              marginBottom: 20, fontSize: 14, fontWeight: 700,
            }}>
              {broadcastResult.message}
            </div>
          )}

          <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
            <button
              onClick={() => setBroadcastAudience('all')}
              style={{
                flex: 1, padding: '12px 16px', borderRadius: 10,
                border: broadcastAudience === 'all' ? '2px solid #6B0F3A' : '2px solid #FBCFE8',
                backgroundColor: broadcastAudience === 'all' ? '#6B0F3A' : 'white',
                color: broadcastAudience === 'all' ? 'white' : '#6B0F3A',
                fontWeight: 700, fontSize: 14, cursor: 'pointer',
              }}
              type="button"
            >
              Todos los usuarios
            </button>
            <button
              onClick={() => setBroadcastAudience('event')}
              style={{
                flex: 1, padding: '12px 16px', borderRadius: 10,
                border: broadcastAudience === 'event' ? '2px solid #6B0F3A' : '2px solid #FBCFE8',
                backgroundColor: broadcastAudience === 'event' ? '#6B0F3A' : 'white',
                color: broadcastAudience === 'event' ? 'white' : '#6B0F3A',
                fontWeight: 700, fontSize: 14, cursor: 'pointer',
              }}
              type="button"
            >
              Asistentes de un evento
            </button>
          </div>

          {/* Que tipo de aviso es. Cada uno mira su propio interruptor en el
              perfil: quien apago las promociones no recibe las promociones,
              pero sigue enterandose de los eventos nuevos -- que es lo que
              llena las mesas. */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#6B21A8', marginBottom: 8 }}>
              ¿Qué tipo de aviso es?
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              {([
                ['novedades', '📣 Novedad', 'Eventos nuevos, cupos, cambios'],
                ['promociones', '🏷️ Promoción', 'Descuentos y campañas'],
              ] as const).map(([key, label, ayuda]) => (
                <button
                  key={key}
                  onClick={() => setBroadcastCategoria(key)}
                  style={{
                    flex: 1, padding: '10px 14px', borderRadius: 10, textAlign: 'left',
                    border: broadcastCategoria === key ? '2px solid #6B0F3A' : '2px solid #FBCFE8',
                    backgroundColor: broadcastCategoria === key ? '#6B0F3A' : 'white',
                    color: broadcastCategoria === key ? 'white' : '#6B0F3A',
                    fontWeight: 700, fontSize: 14, cursor: 'pointer',
                  }}
                  type="button"
                >
                  {label}
                  <div style={{ fontSize: 11, fontWeight: 400, marginTop: 2, opacity: 0.85 }}>{ayuda}</div>
                </button>
              ))}
            </div>
            {!broadcastCategoria && (
              <div style={{ fontSize: 12, color: '#B45309', marginTop: 7 }}>
                Elige uno para poder enviar. Quien haya apagado ese tipo de aviso no lo recibirá.
              </div>
            )}
          </div>

          {broadcastAudience === 'event' && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#6B0F3A', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
                Evento
              </div>
              <select
                value={broadcastEventId}
                onChange={(e) => setBroadcastEventId(e.target.value)}
                style={{
                  width: '100%', backgroundColor: 'white', border: '2px solid #FBCFE8',
                  borderRadius: 10, padding: '11px 14px', fontSize: 15, color: '#6B0F3A',
                }}
              >
                <option value="">Selecciona un evento...</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.name || 'Sin nombre'} - {new Date(ev.date).toLocaleDateString('es-CO')}</option>
                ))}
              </select>
            </div>
          )}

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#6B0F3A', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
              Titulo
            </div>
            <input
              type="text"
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              placeholder="Ej: Nuevo evento este miercoles"
              style={{
                width: '100%', backgroundColor: 'white', border: '2px solid #FBCFE8',
                borderRadius: 10, padding: '11px 14px', fontSize: 15, color: '#6B0F3A', outline: 'none', boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#6B0F3A', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
              Mensaje
            </div>
            <textarea
              value={broadcastBody}
              onChange={(e) => setBroadcastBody(e.target.value)}
              placeholder="Escribe el mensaje que va a recibir la gente..."
              rows={3}
              style={{
                width: '100%', backgroundColor: 'white', border: '2px solid #FBCFE8',
                borderRadius: 10, padding: '11px 14px', fontSize: 15, color: '#6B0F3A', outline: 'none', boxSizing: 'border-box', resize: 'vertical', fontFamily: 'inherit',
              }}
            />
          </div>

          <button
            onClick={handleSendBroadcast}
            disabled={sendingBroadcast || !broadcastCategoria || !broadcastTitle.trim() || !broadcastBody.trim() || (broadcastAudience === 'event' && !broadcastEventId)}
            style={{
              backgroundColor: (sendingBroadcast || !broadcastCategoria || !broadcastTitle.trim() || !broadcastBody.trim() || (broadcastAudience === 'event' && !broadcastEventId)) ? '#9CA3AF' : '#6B0F3A',
              color: 'white', border: 'none', borderRadius: 14,
              padding: '14px 36px', fontSize: 16, fontWeight: 700,
              cursor: (sendingBroadcast || !broadcastCategoria || !broadcastTitle.trim() || !broadcastBody.trim() || (broadcastAudience === 'event' && !broadcastEventId)) ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', gap: 10,
              transition: 'background 0.2s',
            }}
          >
            {sendingBroadcast ? 'Enviando...' : 'Enviar Notificacion'}
          </button>
        </Categoria>

        <Categoria
          titulo="🔐 Seguridad"
          descripcion="La contraseña con la que entras a este panel. Mínimo 8 caracteres."
          abierta={!!seccionesAbiertas.seguridad}
          onToggle={() => alternarSeccion("seguridad")}
        >

          {adminPasswordSaved && (
            <div style={{
              backgroundColor: adminPasswordSaved === 'success' ? '#10B981' : '#EF4444',
              color: 'white', borderRadius: 12, padding: '12px 18px',
              marginBottom: 20, fontSize: 14, fontWeight: 700,
            }}>
              {adminPasswordSaved === 'success' && '✅ Contraseña actualizada correctamente'}
              {adminPasswordSaved === 'mismatch' && '❌ Las contraseñas no coinciden'}
              {adminPasswordSaved === 'error' && '❌ Error al guardar, intenta de nuevo'}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, marginBottom: 20 }}>
            {/* Nueva contraseña */}
            <div style={{ backgroundColor: 'white', borderRadius: 14, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.08)', borderLeft: '4px solid #6B0F3A' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#6B0F3A', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
                Nueva contraseña
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={newAdminPassword}
                  onChange={(e) => setNewAdminPassword(e.target.value)}
                  placeholder="Escribe la nueva contraseña"
                  style={{
                    width: '100%', backgroundColor: '#FDF2F8', border: '2px solid #FBCFE8',
                    borderRadius: 10, padding: '11px 44px 11px 14px', fontSize: 15,
                    color: '#6B0F3A', outline: 'none', boxSizing: 'border-box',
                  }}
                />
                <button
                  onClick={() => setShowNewPassword(p => !p)}
                  style={{
                    position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', cursor: 'pointer',
                    fontSize: 17, color: '#9CA3AF', padding: 2, lineHeight: 1,
                  }}
                  type="button"
                >
                  {showNewPassword ? '🙈' : '👁️'}
                </button>
              </div>
            </div>

            {/* Confirmar contraseña */}
            <div style={{ backgroundColor: 'white', borderRadius: 14, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.08)', borderLeft: '4px solid #6B0F3A' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#6B0F3A', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
                Confirmar contraseña
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmAdminPassword}
                  onChange={(e) => setConfirmAdminPassword(e.target.value)}
                  placeholder="Repite la nueva contraseña"
                  style={{
                    width: '100%', backgroundColor: '#FDF2F8', border: '2px solid #FBCFE8',
                    borderRadius: 10, padding: '11px 44px 11px 14px', fontSize: 15,
                    color: '#6B0F3A', outline: 'none', boxSizing: 'border-box',
                  }}
                />
                <button
                  onClick={() => setShowConfirmPassword(p => !p)}
                  style={{
                    position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', cursor: 'pointer',
                    fontSize: 17, color: '#9CA3AF', padding: 2, lineHeight: 1,
                  }}
                  type="button"
                >
                  {showConfirmPassword ? '🙈' : '👁️'}
                </button>
              </div>
            </div>
          </div>

          <button
            onClick={handleChangeAdminPassword}
            disabled={savingAdminPassword || !newAdminPassword}
            style={{
              backgroundColor: (savingAdminPassword || !newAdminPassword) ? '#9CA3AF' : '#6B0F3A',
              color: 'white', border: 'none', borderRadius: 14,
              padding: '14px 36px', fontSize: 16, fontWeight: 700,
              cursor: (savingAdminPassword || !newAdminPassword) ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', gap: 10,
              transition: 'background 0.2s',
            }}
          >
            {savingAdminPassword ? '⏳ Guardando...' : '🔑 Actualizar Contraseña'}
          </button>
        </Categoria>

      </View>
    );
  };

  const renderDashboard = () => {
    const statsData = [
      { label: 'Total Eventos', value: totalEvents, color: nospiColors.purpleDark },
      { label: 'Eventos Publicados', value: activeEvents, color: nospiColors.purpleMid },
      { label: 'Total Usuarios', value: totalUsers, color: nospiColors.purpleLight },
      { label: 'Total Citas', value: totalAppointments, color: '#8B5CF6' },
    ];

    return (
      <View style={styles.dashboardContainer}>
        <Text style={styles.sectionTitle}>Panel de Control</Text>
        <View style={styles.statsGrid}>
          {statsData.map((stat, index) => (
            <View key={index} style={[styles.statCard, { borderLeftColor: stat.color }]}>
              <Text style={styles.statValue}>{stat.value}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.quickActions}>
          <Text style={styles.quickActionsTitle}>Acciones Rápidas</Text>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={openCreateEventModal}
          >
            <Text style={styles.actionButtonText}>+ Crear Nuevo Evento</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionButton, styles.actionButtonSecondary]}
            onPress={() => setCurrentView('events')}
          >
            <Text style={styles.actionButtonTextSecondary}>Ver Todos los Eventos</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionButton, styles.actionButtonSecondary]}
            onPress={() => setCurrentView('realtime')}
          >
            <Text style={styles.actionButtonTextSecondary}>Monitoreo en Tiempo Real</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: '#059669' }]}
            onPress={exportAllParticipantsToExcel}
            disabled={exportingAll}
          >
            <Text style={styles.actionButtonText}>
              {exportingAll ? '⏳ Generando Excel...' : '📥 Descargar todos los participantes (Excel)'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderEvents = () => {
    // Un evento nacional se ve en todas las ciudades, asi que sale siempre,
    // se filtre la ciudad que se filtre.
    const eventoEnCiudades = (event: Event, ciudades: string[]) => {
      if (ciudades.length === 0) return true;
      if (esNacional(event)) return true;
      return ciudadesDeEvento(event).some((c) => ciudades.some((sel) => mismaCiudad(c, sel)));
    };

    // Los originales ya divididos se esconden de todas las pestañas. Siguen en
    // la base --no se pueden borrar: tienen pagos colgando-- pero ya no son un
    // evento de verdad: no tienen a nadie y nadie los ve en la app.
    const divididos = events.filter(e => !!e.dividido_at).length;
    const filteredEvents = events
      .filter(event => verDivididos || !event.dividido_at)
      .filter(event => eventoEnCiudades(event, eventCityFilter))
      .filter(event => eventStatusFilter === 'all' || event.event_status === eventStatusFilter)
      .filter(event => eventTypeFilter === 'all' || event.type === eventTypeFilter)
      .filter(event => {
        const term = eventSearch.trim().toLowerCase();
        if (!term) return true;
        return (event.name || '').toLowerCase().includes(term)
          || (event.location_name || '').toLowerCase().includes(term)
          || (event.location_address || '').toLowerCase().includes(term);
      })
      .sort((a, b) => {
        if (!a.date) return b.date ? -1 : 0;
        if (!b.date) return 1;
        const da = new Date(a.start_time || a.date).getTime();
        const db = new Date(b.start_time || b.date).getTime();
        return eventSortDesc ? (db - da) : (da - db);
      });
    return (
      <View style={styles.listContainer}>
                <View style={[styles.listHeader, isMobile && { flexDirection: 'column', alignItems: 'stretch', gap: 12 }]}>
                    <Text style={[styles.sectionTitle, isMobile && { fontSize: 22, marginBottom: 0 }]}>Gestión de Eventos</Text>
                    <View style={{ flexDirection: isMobile ? 'column' : 'row', gap: 10 }}>
            <TouchableOpacity
                            style={[styles.createButton, { backgroundColor: '#25D366' }, isMobile && { width: '100%' }]}
              onPress={() => {
                const pending = appointments.filter(
                  a => a.status === 'confirmada' && a.users?.phone && !a.purchase_whatsapp_sent_at
                );
                if (pending.length === 0) {
                  window.alert('No hay nadie pendiente por recibir el WhatsApp de confirmación — ya se le mandó a todos.');
                  return;
                }
                if (!window.confirm(`Se van a abrir ${pending.length} pestañas de WhatsApp (una por persona pendiente, de todos los eventos). Tendrás que darle "Enviar" en cada una. ¿Continuar?`)) return;
setBulkWhatsAppPending(pending);
              }}
            >
              <Text style={styles.createButtonText}>💬 Enviar Confirmación a Todos (pendientes)</Text>
            </TouchableOpacity>
            <TouchableOpacity
                            style={[styles.createButton, isMobile && { width: '100%' }]}
              onPress={openCreateEventModal}
            >
              <Text style={styles.createButtonText}>+ Crear Evento</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* CIUDAD primero: es el filtro principal. Los botones de arriba
            (WhatsApp y Crear Evento) son generales y no dependen de este
            filtro: sirven para cualquier ciudad. */}
        <div style={{ position: 'relative', zIndex: 30, marginBottom: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#880E4F', letterSpacing: 0.5, width: 58 }}>CIUDAD</span>
            <button
              type="button"
              onClick={() => { setCityFilterSearch(''); setCityFilterOpen((v) => !v); }}
              style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 250, border: `1px solid ${eventCityFilter.length > 0 ? '#880E4F' : '#D1D5DB'}`, background: '#FFF', borderRadius: 999, padding: '9px 16px', cursor: 'pointer' }}
            >
              <span style={{ flex: 1, textAlign: 'left', fontSize: 13.5, fontWeight: 700, color: '#111827' }}>
                {eventCityFilter.length === 0
                  ? 'Todas las ciudades'
                  : eventCityFilter.length === 1
                    ? eventCityFilter[0]
                    : `${eventCityFilter.length} ciudades marcadas`}
              </span>
              <span style={{ fontSize: 12, color: '#6B7280' }}>⌄</span>
            </button>

            {eventCityFilter.map((c) => (
              <span key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#FCE4EC', border: '1px solid #F8BBD9', borderRadius: 999, padding: '5px 6px 5px 12px', fontSize: 13, fontWeight: 700, color: '#880E4F' }}>
                {c}
                <button
                  type="button"
                  onClick={() => setEventCityFilter(eventCityFilter.filter((x) => x !== c))}
                  aria-label={`Quitar ${c} del filtro`}
                  style={{ width: 18, height: 18, border: 0, borderRadius: 999, background: '#F8BBD9', color: '#880E4F', cursor: 'pointer', fontSize: 12, lineHeight: '18px', padding: 0 }}
                >
                  ×
                </button>
              </span>
            ))}

            {eventCityFilter.length > 0 && (
              <button
                type="button"
                onClick={() => setEventCityFilter([])}
                style={{ border: 0, background: 'transparent', fontSize: 13, fontWeight: 600, color: '#6B7280', cursor: 'pointer', textDecoration: 'underline' }}
              >
                Ver todas
              </button>
            )}
          </div>

          {cityFilterOpen && (
            <div style={{ position: 'absolute', left: 68, top: 46, width: 340, zIndex: 40, background: '#FFF', border: '1px solid #D1D5DB', borderRadius: 12, boxShadow: '0 16px 40px rgba(0,0,0,0.26)', overflow: 'hidden' }}>
              <div style={{ padding: '10px 12px', borderBottom: '1px solid #F3F4F6' }}>
                <input
                  value={cityFilterSearch}
                  onChange={(e) => setCityFilterSearch(e.target.value)}
                  placeholder="Busca ciudad o municipio"
                  style={{ width: '100%', border: 0, outline: 'none', fontSize: 14, color: '#111827', background: 'transparent', boxSizing: 'border-box' }}
                />
              </div>
              <button
                type="button"
                onClick={() => setEventCityFilter([])}
                style={{ width: '100%', display: 'flex', alignItems: 'center', border: 0, borderBottom: '1px solid #F3F4F6', background: eventCityFilter.length === 0 ? '#FCE4EC' : '#FFF', padding: '11px 13px', cursor: 'pointer', textAlign: 'left' }}
              >
                <span style={{ flex: 1, fontSize: 14.5, fontWeight: 700, color: '#111827' }}>Todas las ciudades</span>
              </button>
              <div style={{ maxHeight: 260, overflowY: 'auto', padding: 5 }}>
                {buscarCiudades(cityFilterSearch).map(({ ciudad, via }) => {
                  const marcada = eventCityFilter.includes(ciudad.nombre);
                  const cuantos = events
                    .filter(e => eventStatusFilter === 'all' || e.event_status === eventStatusFilter)
                    .filter(e => esNacional(e) || ciudadesDeEvento(e).some(c => mismaCiudad(c, ciudad.nombre)))
                    .length;
                  return (
                    <label
                      key={ciudad.nombre}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8, cursor: 'pointer', background: marcada ? '#FCE4EC' : '#FFF' }}
                    >
                      <input
                        type="checkbox"
                        checked={marcada}
                        onChange={() => setEventCityFilter(
                          marcada
                            ? eventCityFilter.filter((x) => x !== ciudad.nombre)
                            : [...eventCityFilter, ciudad.nombre]
                        )}
                        style={{ width: 17, height: 17, accentColor: '#880E4F', cursor: 'pointer' }}
                      />
                      <span style={{ flex: 1, fontSize: 14, fontWeight: marcada ? 700 : 500, color: '#111827' }}>{ciudad.nombre}</span>
                      <span style={{ fontSize: 12, color: cuantos === 0 ? '#D1D5DB' : '#6B7280' }}>{via ? `Incluye ${via}` : (cuantos === 0 ? '—' : cuantos)}</span>
                    </label>
                  );
                })}
              </div>
              <div style={{ display: 'flex', padding: '9px 12px', borderTop: '1px solid #F3F4F6', background: '#F9FAFB' }}>
                <span style={{ flex: 1 }} />
                <button
                  type="button"
                  onClick={() => setCityFilterOpen(false)}
                  style={{ border: 0, background: '#880E4F', borderRadius: 8, padding: '8px 18px', fontSize: 13, fontWeight: 700, color: '#FFF', cursor: 'pointer' }}
                >
                  Listo
                </button>
              </div>
            </div>
          )}
        </div>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
          {([
            { key: 'published', label: 'Publicado' },
            { key: 'draft', label: 'Borrador' },
            { key: 'closed', label: 'Cerrado' },
            { key: 'all', label: 'Todos' },
          ] as { key: 'published' | 'draft' | 'closed' | 'all'; label: string }[]).map(tab => (
            <TouchableOpacity
              key={tab.key}
              onPress={() => {
                setEventStatusFilter(tab.key);
                // Publicados: por defecto los más próximos primero (ascendente).
                // Resto de pestañas: el más reciente primero (descendente).
                setEventSortDesc(tab.key !== 'published');
              }}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 8,
                borderRadius: 20,
                backgroundColor: eventStatusFilter === tab.key ? nospiColors.purpleDark : '#F3F4F6',
              }}
            >
              <Text style={{
                fontSize: 13,
                fontWeight: '600',
                color: eventStatusFilter === tab.key ? 'white' : '#6B7280',
              }}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
          {/* Los divididos están escondidos; esto es la puerta de atrás por si
              alguna vez hay que entrar a uno. */}
          {divididos > 0 && (
            <TouchableOpacity
              onPress={() => setVerDivididos(v => !v)}
              style={{
                paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20,
                backgroundColor: verDivididos ? '#B1185B' : 'transparent',
                borderWidth: 1, borderColor: verDivididos ? '#B1185B' : '#D1D5DB',
              }}
            >
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: verDivididos ? 'white' : '#9CA3AF' }}>
                {verDivididos ? `Ocultar divididos (${divididos})` : `Ver divididos (${divididos})`}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 18 }}>
          <div style={{ flex: 1, minWidth: 220, position: 'relative' }}>
            <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', opacity: 0.5 }}>🔎</span>
            <input
              value={eventSearch}
              onChange={(e) => setEventSearch(e.target.value)}
              placeholder="Buscar por nombre del evento o lugar…"
              style={{ width: '100%', padding: '11px 14px 11px 38px', borderRadius: 12, border: '1px solid #e5e7eb', fontSize: 14, background: '#fff', boxSizing: 'border-box' }}
            />
          </div>
          <select
            value={eventTypeFilter}
            onChange={(e) => setEventTypeFilter(e.target.value as any)}
            style={{ padding: '11px 14px', borderRadius: 12, border: '1px solid #e5e7eb', fontSize: 14, background: '#fff', cursor: 'pointer' }}
          >
            <option value="all">Todos los tipos</option>
            <option value="restaurante">Restaurante</option>
            <option value="cafe">Café</option>
            <option value="caminata">Caminata</option>
            <option value="bolos">Bolos</option>
            <option value="bar">Bar</option>
            <option value="baile">Baile</option>
            <option value="karaoke">Karaoke</option><option value="rooftop">Rooftop</option><option value="escape">Escape Room</option>
          </select>
          <button
            onClick={() => setEventSortDesc((v) => !v)}
            style={{ padding: '11px 14px', borderRadius: 12, border: '1px solid #e5e7eb', background: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
          >
            {eventStatusFilter === 'published'
              ? (eventSortDesc ? '↓ Más lejanos primero' : '↑ Más próximos primero')
              : (eventSortDesc ? '↓ Más recientes primero' : '↑ Más antiguos primero')}
          </button>
        </div>

        {filteredEvents.map((event) => {
          const eventTypeText = event.type === 'baile' ? 'Baile' : event.type === 'karaoke' ? 'Karaoke' : event.type === 'rooftop' ? 'Rooftop' : event.type === 'escape' ? 'Escape Room' : event.type === 'bar' ? 'Bar' : event.type === 'caminata' ? 'Caminata' : event.type === 'cafe' ? 'Café' : event.type === 'bolos' ? 'Bolos' : event.type === 'virtual' ? 'Videollamada' : 'Restaurante';
          const statusText = event.event_status === 'published' ? 'Publicado' : event.event_status === 'draft' ? 'Borrador' : 'Cerrado';
          const statusColor = event.event_status === 'published' ? '#10B981' : event.event_status === 'draft' ? '#F59E0B' : '#EF4444';
          
          const eventAppointments = appointments.filter(a => a.event_id === event.id && a.status !== 'cancelada');
          const eventAppointmentsCount = eventAppointments.length;
          const menCount = eventAppointments.filter(a => (a.users?.gender || '').toLowerCase() === 'hombre').length;
          const womenCount = eventAppointments.filter(a => (a.users?.gender || '').toLowerCase() === 'mujer').length;

          return (
            <View key={event.id} style={styles.listItemCompact}>
              <View style={styles.listItemHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.listItemTitle}>{event.name || `${eventTypeText} - ${event.city}`}</Text>
                  {!!event.subtitulo && (
                    <Text style={styles.listItemTitle}>{event.subtitulo}</Text>
                  )}
                </View>
                <View style={[styles.statusBadge, { backgroundColor: statusColor }]}>
                  <Text style={styles.statusBadgeText}>{statusText}</Text>
                </View>
              </View>
              <View style={styles.compactInfoRow}>
                <Text style={[styles.compactInfoText, esNacional(event) ? { color: '#3730A3', fontWeight: '700' } : null]}>📍 {textoCiudadesEvento(event)}</Text>
                <Text style={styles.compactInfoText}>📅 {event.start_time ? new Date(event.start_time).toLocaleDateString('es-CO', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' }) : (event.date || 'Fecha sin definir')}</Text>
                <Text style={styles.compactInfoText}>🕐 {formatTimeAmPm(event.time)}</Text>
              </View>
              <View style={styles.compactInfoRow}>
                <Text style={styles.compactInfoText}>👥 {eventAppointmentsCount} registrados (👨 {menCount} · 👩 {womenCount})</Text>
              </View>
              {(event.registration_closed_men || event.registration_closed_women) && (
                <View style={styles.compactInfoRow}>
                  {event.registration_closed_men && (
                    <Text style={[styles.compactInfoText, { color: '#EF4444', fontWeight: '700' }]}>🚫 Oculto para hombres</Text>
                  )}
                  {event.registration_closed_women && (
                    <Text style={[styles.compactInfoText, { color: '#EF4444', fontWeight: '700' }]}>🚫 Oculto para mujeres</Text>
                  )}
                </View>
              )}

              {/* Estado de la reserva del lugar (pestana Negocios). Solo en
                  eventos que vienen y que se hacen en un local. */}
              {(() => {
                if (event.type === 'virtual' || event.type === 'caminata') return null;
                if (!event.date || new Date(event.date).getTime() < Date.now() - 86400000) return null;
                const rv = reservaPorEvento[event.id];
                const est = !rv ? { t: '❗ Lugar sin reservar', c: '#B91C1C', bg: '#FEE2E2' }
                  : rv.estado === 'confirmado' ? { t: `✅ Reservado en ${rv.negocio}`, c: '#065F46', bg: '#D1FAE5' }
                  : rv.estado === 'contactado' ? { t: `📞 Esperando respuesta de ${rv.negocio}`, c: '#1E40AF', bg: '#DBEAFE' }
                  : { t: `⏳ Por contactar: ${rv.negocio}`, c: '#92400E', bg: '#FEF3C7' };
                const lat = (event as any).latitude; const lng = (event as any).longitude;
                return (
                  <View style={[styles.compactInfoRow, { backgroundColor: est.bg, borderRadius: 8, padding: 8, marginTop: 4 }]}>
                    <Text style={[styles.compactInfoText, { color: est.c, fontWeight: '700', flex: 1 }]}>{est.t}</Text>
                    {rv?.estado === 'confirmado' && lat != null && lng != null ? (
                      <Text style={[styles.compactInfoText, { color: est.c }]}>🧭 {Number(lat).toFixed(5)}, {Number(lng).toFixed(5)}</Text>
                    ) : null}
                  </View>
                );
              })()}

              {/* Location — always visible in admin */}
              {(event.location_name || event.location_address) && (
                <View style={[styles.compactInfoRow, { backgroundColor: event.is_location_revealed ? '#ECFDF5' : '#FFF7ED', borderRadius: 8, padding: 8, marginTop: 4 }]}>
                  <Text style={[styles.compactInfoText, { color: event.is_location_revealed ? '#065F46' : '#92400E', fontWeight: '700', flex: 1 }]}>
                    📍 {event.location_name || ''}{event.location_name && event.location_address ? ' — ' : ''}{event.location_address || ''}
                    {!event.is_location_revealed ? '  🔒' : '  ✅'}
                  </Text>
                  {event.maps_link ? (
                    <Text
                      style={[styles.compactInfoText, { color: '#3B82F6', textDecorationLine: 'underline' }]}
                      onPress={() => window.open(event.maps_link, '_blank')}
                    >
                      🗺️ Ver mapa
                    </Text>
                  ) : null}
                </View>
              )}

              <View style={styles.accionesEvento}>
                <TouchableOpacity
                  style={[styles.configButton, { flex: 1, marginTop: 0 }]}
                  onPress={() => handleOpenConfigModal(event)}
                >
                  <Text style={styles.configButtonText}>⚙️ Configurar</Text>
                </TouchableOpacity>
                {/* Dividir solo tiene sentido con gente inscrita y en un evento
                    que no sea ya una mesa ni un original archivado. */}
                {eventAppointmentsCount >= 2 && !event.dividido_at && !event.dividido_de && (
                  <TouchableOpacity
                    style={styles.dividirButton}
                    onPress={() => router.push(`/admin/dividir/${event.id}` as any)}
                  >
                    <Text style={styles.configButtonText}>✂️ Dividir en grupos</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })}
        {filteredEvents.length === 0 && (
          <Text style={{ textAlign: 'center', color: '#9ca3af', padding: 24 }}>No hay eventos que coincidan con la búsqueda.</Text>
        )}
      </View>
    );
  };

  const [exportingAll, setExportingAll] = useState(false);

  const exportAllParticipantsToExcel = async () => {
    setExportingAll(true);
    try {
      // Traer todas las citas con info de usuario y evento usando el RPC
      // get_all_participants_export_for_admin (SECURITY DEFINER). No se puede
      // usar un select directo con join a "users" porque las políticas RLS de
      // esa tabla solo dejan a cada usuario ver su propia fila: un join normal
      // (users!inner) descartaría silenciosamente las filas de todos los demás
      // usuarios y el admin terminaría exportando solo su propio registro.
      const { data, error } = await supabase.rpc('get_all_participants_export_for_admin');

      if (error) { window.alert('Error al cargar datos: ' + error.message); return; }
      if (!data || data.length === 0) { window.alert('No hay participantes registrados.'); return; }

      // Traer todas las calificaciones de una vez
      const { data: ratingsData } = await supabase
        .from('event_ratings')
        .select('rated_user_id, event_id, rating');

      // Construir mapa de calificaciones: key = userId_eventId
      const ratingsMap: Record<string, { sum: number; count: number }> = {};
      for (const r of (ratingsData || [])) {
        const key = `${r.rated_user_id}_${r.event_id}`;
        if (!ratingsMap[key]) ratingsMap[key] = { sum: 0, count: 0 };
        ratingsMap[key].sum += r.rating;
        ratingsMap[key].count += 1;
      }

      const statusLabel = (s: string) =>
        s === 'confirmada' ? 'Confirmada' : s === 'cancelada' ? 'Cancelada' : s === 'anterior' ? 'Anterior' : s;

      const eventStatusLabel = (s: string) =>
        s === 'published' ? 'Publicado' : s === 'closed' ? 'Cerrado' : 'Borrador';

      const rows = data.map((apt: any, i: number) => {
        const rKey = `${apt.user_id}_${apt.event_id}`;
        const rData = ratingsMap[rKey];
        const avgRating = rData ? (rData.sum / rData.count).toFixed(1) : '';
        const ratingStr = rData ? `${avgRating}/5 (${rData.count} votos)` : 'Sin calificación';

        const eventDate = apt.event_start_time
          ? new Date(apt.event_start_time).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })
          : apt.event_date || '';

        const eventName = apt.event_name || `${apt.event_type} - ${apt.event_city}`;

        return {
          '#': i + 1,
          'Evento': eventName,
          'Fecha evento': eventDate,
          'Estado evento': eventStatusLabel(apt.event_status),
          'Estado participante': statusLabel(apt.status),
          'Nombre': apt.user_name || '',
          'Email': apt.user_email || '',
          'Teléfono': apt.user_phone || '',
          'Ciudad': apt.user_city || '',
          'País': apt.user_country || '',
          'Género': apt.user_gender === 'hombre' ? 'Hombre' : apt.user_gender === 'mujer' ? 'Mujer' : 'No especificado',
          'Interesado en': apt.user_interested_in === 'hombres' ? 'Hombres' : apt.user_interested_in === 'mujeres' ? 'Mujeres' : apt.user_interested_in === 'ambos' ? 'Ambos' : 'No especificado',
          'Edad': apt.user_age || '',
          'Rango edad mín': apt.user_age_range_min || 18,
          'Rango edad máx': apt.user_age_range_max || 99,
          'Calificación recibida': ratingStr,
        };
      });

      const ws = XLSX.utils.json_to_sheet(rows);
      // Ajustar anchos de columna
      ws['!cols'] = [
        { wch: 5 },  // #
        { wch: 28 }, // Evento
        { wch: 16 }, // Fecha evento
        { wch: 14 }, // Estado evento
        { wch: 18 }, // Estado participante
        { wch: 22 }, // Nombre
        { wch: 28 }, // Email
        { wch: 14 }, // Teléfono
        { wch: 14 }, // Ciudad
        { wch: 12 }, // País
        { wch: 12 }, // Género
        { wch: 14 }, // Interesado en
        { wch: 8  }, // Edad
        { wch: 14 }, // Rango mín
        { wch: 14 }, // Rango máx
        { wch: 22 }, // Calificación
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Todos los participantes');
      XLSX.writeFile(wb, `todos_participantes_nospi_${new Date().toISOString().split('T')[0]}.xlsx`);
    } catch (err: any) {
      console.error('exportAllParticipants error:', err);
      window.alert('Error al exportar: ' + err.message);
    } finally {
      setExportingAll(false);
    }
  };

  const exportUsersToExcel = () => {
    if (users.length === 0) { window.alert('No hay usuarios para exportar'); return; }
    const data = users.map((u, i) => ({
      '#': i + 1,
      'Nombre': u.name || '',
      'Fecha registro': (u as any).created_at ? new Date((u as any).created_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '',
      'Email': u.email || '',
      'Teléfono': u.phone || '',
      'Ciudad': u.city || '',
      'País': u.country || '',
      'Género': u.gender === 'hombre' ? 'Hombre' : u.gender === 'mujer' ? 'Mujer' : 'No especificado',
      'Interesado en': u.interested_in === 'hombres' ? 'Hombres' : u.interested_in === 'mujeres' ? 'Mujeres' : u.interested_in === 'ambos' ? 'Ambos' : 'No especificado',
      'Edad': u.age || '',
      'Rango edad mín': u.age_range_min || 18,
      'Rango edad máx': u.age_range_max || 99,
      'Calificación promedio': userRatingAverages[u.id] ? `${userRatingAverages[u.id].avg.toFixed(1)}/5 (${userRatingAverages[u.id].count} votos)` : 'Sin votos',
      'Plataforma': u.registered_from === 'ios' ? 'iOS' : u.registered_from === 'android' ? 'Android' : u.registered_from === 'web' ? 'Web' : 'Desconocido',
      'Origen': u.utm_source || 'sin dato',
      'Reservas': appointments.filter(a => a.user_id === u.id).length,
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Usuarios');
    XLSX.writeFile(wb, `usuarios_nospi_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const loadDeclinedPayments = async () => {
    setLoadingDeclinedPayments(true);
    try {
      const { data, error } = await supabase.rpc('get_declined_payments_global');
      if (error) {
        console.error('Error cargando pagos declinados:', error);
        setDeclinedPayments([]);
        return;
      }
      setDeclinedPayments(data || []);
    } catch (e) {
      console.error('Error cargando pagos declinados:', e);
      setDeclinedPayments([]);
    } finally {
      setLoadingDeclinedPayments(false);
    }
  };

  const markDeclinedWhatsAppSent = async (userId: string, eventId: string) => {
    const sentAt = new Date().toISOString();
    setDeclinedPayments(prev => prev.map(p =>
      p.user_id === userId && p.event_id === eventId ? { ...p, declined_whatsapp_sent_at: sentAt } : p
    ));
    try {
      const { data: latest } = await supabase
        .from('payment_attempts')
        .select('id')
        .eq('user_id', userId)
        .eq('event_id', eventId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latest?.id) {
        await supabase.from('payment_attempts').update({ declined_whatsapp_sent_at: sentAt }).eq('id', latest.id);
      }
    } catch (e) { console.error('Error marcando WhatsApp declinado enviado:', e); }
  };

  const TABLE_HEADERS_USERS = ['#', 'Nombre', 'Registro', 'Email', 'Teléfono', 'Ciudad', 'País', 'Género', 'Interesado en', 'Edad', 'Rango edad', 'Calificación promedio', 'Plataforma'];

  // Sort helper
  const makeSort = (
    setSortCol: (c: string) => void,
    setSortAsc: (a: boolean) => void,
    currentCol: string,
    currentAsc: boolean
  ) => (col: string) => {
    if (col === currentCol) setSortAsc(!currentAsc);
    else { setSortCol(col); setSortAsc(true); }
  };

  const applySort = (arr: any[], col: string, asc: boolean) => {
    if (!col) return arr;
    // Columna "Uso actual": no vive en el objeto usuario sino en userPlatformActivity.
    // Se ordena por la fecha de ULTIMO uso en la APP (iOS/Android). Quienes SI han
    // usado la app quedan siempre agrupados arriba; el toggle asc/desc ordena
    // entre ellos de mas antiguo a mas reciente. Quienes nunca usaron la app van al final.
    if (col === '_platform_activity') {
      const appLastSeen = (item: any) => {
        const acts = userPlatformActivity[item.id] || [];
        const appActs = acts.filter(a => a.platform === 'ios' || a.platform === 'android');
        if (appActs.length === 0) return '';
        return appActs.reduce((max, a) => (a.last_seen_at > max ? a.last_seen_at : max), '');
      };
      return [...arr].sort((a, b) => {
        const ka = appLastSeen(a);
        const kb = appLastSeen(b);
        const aHas = ka !== '';
        const bHas = kb !== '';
        if (aHas !== bHas) return aHas ? -1 : 1; // usuarios de la app siempre arriba
        const n = ka.localeCompare(kb, undefined, { numeric: true });
        return asc ? n : -n;
      });
    }
    return [...arr].sort((a, b) => {
      const va = (a[col] ?? '').toString().toLowerCase();
      const vb = (b[col] ?? '').toString().toLowerCase();
      const n = va.localeCompare(vb, undefined, { numeric: true });
      return asc ? n : -n;
    });
  };

  // Per-column filter (uses Set<string> — empty Set means no filter)
  const applyColFilters = (arr: any[], filters: Record<string, Set<string>>) => {
    return arr.filter(item =>
      Object.entries(filters).every(([col, selected]) => {
        if (!selected || selected.size === 0) return true;
        let v = item[col] ?? '';
        if (v === '' || v === null || v === undefined) {
          return selected.has('(Vacío)');
        }
        const str = String(v);
        // Normalize timestamps to date-only for comparison
        const display = str.includes('T') && str.includes(':')
          ? new Date(str).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })
          : str;
        return selected.has(display);
      })
    );
  };



  const cellStyle: any = {
    padding: '10px 14px', fontSize: 13, color: '#374151', borderBottom: '1px solid #F3F4F6',
    whiteSpace: 'nowrap', verticalAlign: 'middle',
  };
  const headerCellStyle: any = {
    padding: '12px 14px', fontSize: 12, fontWeight: 700, color: '#6B21A8',
    backgroundColor: '#F5F3FF', textTransform: 'uppercase', letterSpacing: '0.05em',
    whiteSpace: 'nowrap', borderBottom: '2px solid #DDD6FE', position: 'sticky', top: 0,
  };
  const rowEvenStyle: any = { backgroundColor: '#FAFAFA' };
  const rowOddStyle: any = { backgroundColor: '#FFFFFF' };

  const editInputStyle: any = {
    width: '100%', border: '1.5px solid #E5E7EB', borderRadius: 10,
    padding: '10px 12px', fontSize: 14, backgroundColor: '#FAFAFA', color: '#111',
    marginBottom: 4, boxSizing: 'border-box',
  };

  const renderUsers = () => {
    const loadRecurringCustomers = async () => {
      setLoadingRecurring(true);
      try {
        // Usamos el RPC get_all_appointments_for_admin (SECURITY DEFINER) en vez
        // de un select directo con join a "users"/"events": las políticas RLS de
        // "users" solo dejan a cada usuario ver su propia fila, así que un join
        // normal (users(...)) devolvía "users: null" para todos los demás y el
        // filtro `if (!apt.users) return;` descartaba casi todas las citas.
        const { data, error } = await supabase.rpc('get_all_appointments_for_admin');
        if (error) { console.error('Error loading recurring customers:', error); return; }
        const completed = (data || []).filter((apt: any) => apt.payment_status === 'completed');
        const byUser: Record<string, any> = {};
        completed.forEach((apt: any) => {
          if (!apt.user_id || apt.status === 'cancelada') return;
          if (!byUser[apt.user_id]) {
            byUser[apt.user_id] = {
              user_id: apt.user_id,
              user: { name: apt.user_name, email: apt.user_email, phone: apt.user_phone },
              eventsMap: new Map(),
            };
          }
          byUser[apt.user_id].eventsMap.set(apt.event_id, apt);
        });
        const result = Object.values(byUser)
        .map((u: any) => ({
          user_id: u.user_id,
          name: u.user.name,
          email: u.user.email,
          phone: u.user.phone,
          totalEventos: u.eventsMap.size,
          eventos: Array.from(u.eventsMap.values()).map((a: any) => ({
            nombre: a.event_name || 'Evento',
            fecha: a.event_date,
            asistio: a.status === 'anterior',
          })),
        }))
        .filter((u: any) => u.totalEventos > 1)
        .sort((a: any, b: any) => b.totalEventos - a.totalEventos);
        setRecurringCustomers(result);
      } catch (e) {
        console.error('Failed to load recurring customers:', e);
      } finally {
        setLoadingRecurring(false);
      }
    };
    
    const onSortUsers = makeSort(setUserSortCol, setUserSortAsc, userSortCol, userSortAsc);
    const searchedUsers = userSearchQuery.trim()
      ? users.filter((u: any) => {
          const q = userSearchQuery.trim().toLowerCase();
          return (
            (u.name || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q) ||
            (u.phone || '').toLowerCase().includes(q)
          );
        })
      : users;
    const sortedUsers = applySort(applyColFilters(searchedUsers, userColFilters), userSortCol, userSortAsc);
    const activeFilters = Object.values(userColFilters).filter((v: any) => v && v.size > 0).length;
    // Paginación: pintar las ~2.700 filas de golpe son unas 55.000 celdas y el
    // navegador se queda pegado varios segundos al abrir esta pestaña.
    const USERS_PER_PAGE = 100;
    const totalUserPages = Math.max(1, Math.ceil(sortedUsers.length / USERS_PER_PAGE));
    const currentUserPage = Math.min(Math.max(1, usersPage), totalUserPages);
    const pageOffset = (currentUserPage - 1) * USERS_PER_PAGE;
    const pagedUsers = sortedUsers.slice(pageOffset, pageOffset + USERS_PER_PAGE);
    const cols: { label: string; key: string; w?: number }[] = [
      { label: 'Nombre', key: 'name', w: 130 }, { label: 'Registro', key: 'created_at', w: 150 },
      { label: 'Email', key: 'email', w: 170 },
      { label: 'Teléfono', key: 'phone', w: 130 }, { label: 'Ciudad', key: 'city', w: 100 },
      { label: 'País', key: 'country', w: 90 }, { label: 'Género', key: 'gender', w: 80 },
      { label: 'Interesado en', key: 'interested_in', w: 110 }, { label: 'Edad', key: 'age', w: 65 },
      { label: 'Rango edad', key: 'age_range_min', w: 100 },
      { label: 'Si no hay afines', key: '_afines', w: 130 },
      { label: 'Calificación', key: '_rating', w: 110 },
      { label: 'Plataforma', key: 'registered_from', w: 100 },
      { label: 'Origen', key: 'utm_source', w: 110 },
      { label: 'Reservas', key: '_reservas', w: 95 },
      { label: 'Uso actual', key: '_platform_activity', w: 170 },
      { label: 'Editar', key: '_edit', w: 90 },
      { label: 'WhatsApp', key: '_whatsapp', w: 100 },
      { label: 'Declinados', key: '_declinado', w: 110 },
      { label: 'Eliminar', key: '_borrar', w: 100 },
    ];
    return (
      <View style={styles.listContainer}>
        <div style={{ backgroundColor: '#F5F3FF', borderRadius: 16, padding: 20, marginBottom: 24, border: '1px solid #DDD6FE' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div>
            <Text style={{ fontSize: 16, fontWeight: '700', color: '#6B21A8' }}>Clientes recurrentes</Text>
            <Text style={{ fontSize: 13, color: '#6B7280', marginTop: 2 }}>
            Personas con mas de una compra completada en eventos distintos (excluye canceladas o reembolsadas).
            </Text>
            </div>
          <TouchableOpacity
            style={{ backgroundColor: '#6B21A8', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16 }}
            onPress={() => { setShowRecurringPanel(!showRecurringPanel); if (!showRecurringPanel) loadRecurringCustomers(); }}
            >
          <Text style={{ color: 'white', fontWeight: '700', fontSize: 13 }}>
            {showRecurringPanel ? 'Ocultar' : 'Ver clientes recurrentes'}
          </Text>
          </TouchableOpacity>
          </div>
          {showRecurringPanel && (
        <div style={{ marginTop: 16 }}>
          {loadingRecurring ? (
          <Text style={{ color: '#6B7280' }}>Cargando...</Text>
          ) : recurringCustomers.length === 0 ? (
          <Text style={{ color: '#6B7280' }}>No hay clientes recurrentes todavia.</Text>
          ) : (
          <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
          <tr style={{ borderBottom: '2px solid #DDD6FE' }}>
          <th style={{ textAlign: 'left', padding: '8px 10px', color: '#6B21A8' }}>Cliente</th>
          <th style={{ textAlign: 'left', padding: '8px 10px', color: '#6B21A8' }}>Contacto</th>
          <th style={{ textAlign: 'center', padding: '8px 10px', color: '#6B21A8' }}>Compras</th>
          <th style={{ textAlign: 'left', padding: '8px 10px', color: '#6B21A8' }}>Eventos</th>
          </tr>
          </thead>
          <tbody>
            {recurringCustomers.map((c: any, idx: number) => (
            <tr key={idx} style={{ borderBottom: '1px solid #EDE9FE' }}>
            <td style={{ padding: '8px 10px', fontWeight: '600' }}>{c.name}<CoronaPremium userId={c.user_id} /></td>
            <td style={{ padding: '8px 10px', color: '#6B7280' }}>{c.email}<br />{c.phone}</td>
            <td style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '700' }}>{c.totalEventos}</td>
            <td style={{ padding: '8px 10px' }}>
              {c.eventos.map((e: any, i: number) => (
              <div key={i} style={{ color: e.asistio ? '#059669' : '#9CA3AF' }}>
                {e.nombre}{e.fecha ? ` - ${new Date(e.fecha).toLocaleDateString('es-CO')}` : ''}{e.asistio ? ' (asistio)' : ' (pendiente)'}
              </div>
              ))}
            </td>
            </tr>
            ))}
          </tbody>
          </table>
          </div>
        )}
        </div>
        )}
        </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Text style={styles.sectionTitle}>Usuarios Registrados ({sortedUsers.length}{(activeFilters > 0 || userSearchQuery.trim()) ? ` de ${users.length}` : ''}){heavyLoading ? ' · cargando…' : ''}</Text>
            {!!usersLoadError && (
              <span style={{ background: '#FEE2E2', color: '#B91C1C', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 700 }}>
                No se pudieron cargar los usuarios ({usersLoadError}). Toca refrescar para reintentar.
              </span>
            )}
            <input
              type="text"
              value={userSearchQuery}
              onChange={(e) => setUserSearchQuery(e.target.value)}
              placeholder="🔍 Buscar por nombre, correo o celular..."
              style={{
                border: '2px solid #E5E7EB', borderRadius: 10, padding: '10px 14px',
                fontSize: 14, color: '#1F2937', outline: 'none', minWidth: 260,
                boxSizing: 'border-box',
              }}
            />
            {userSearchQuery.trim() !== '' && (
              <button
                onClick={() => setUserSearchQuery('')}
                style={{ background: '#F3F4F6', color: '#6B7280', border: 'none', borderRadius: 8, padding: '8px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                ✕ Limpiar búsqueda
              </button>
            )}
            {activeFilters > 0 && (
              <button onClick={() => setUserColFilters({})} style={{ background: '#FEE2E2', color: '#DC2626', border: 'none', borderRadius: 8, padding: '4px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                ✕ Limpiar filtros ({activeFilters})
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {declinedPayments.filter((p: any) => p.user_phone && !p.declined_whatsapp_sent_at).length > 0 && (
              <button
                onClick={() => {
                  const pending = declinedPayments.filter((p: any) => p.user_phone && !p.declined_whatsapp_sent_at);
                  setBulkDeclinedPending(pending);
                }}
                style={{ backgroundColor: '#25D366', color: 'white', border: 'none', borderRadius: 10, padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
              >
                💬 Enviar a Declinados ({declinedPayments.filter((p: any) => p.user_phone && !p.declined_whatsapp_sent_at).length})
              </button>
            )}
            <button onClick={exportUsersToExcel} style={{ backgroundColor: '#059669', color: 'white', border: 'none', borderRadius: 10, padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
              📥 Descargar Excel
            </button>
          </div>
        </div>

        <HorizontalScrollSync minWidth={1100}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1100 }}>
            <thead>
              <tr>
                <th style={{ ...headerCellStyle, width: 40 }}>#</th>
                  {cols.map(c => <ExcelFilterTh key={c.key} colKey={c.key} label={c.label} sortCol={userSortCol} sortAsc={userSortAsc} onSort={onSortUsers} filters={userColFilters} setFilters={setUserColFilters} allRows={users} width={c.w} />)}
              </tr>
            </thead>
            <tbody>
              {sortedUsers.length === 0 ? (
                <tr><td colSpan={20} style={{ ...cellStyle, textAlign: 'center', color: '#9CA3AF', padding: 40 }}>{userSearchQuery.trim() ? `Sin resultados para "${userSearchQuery.trim()}"` : activeFilters > 0 ? 'Sin resultados para los filtros aplicados' : 'No hay usuarios registrados'}</td></tr>
              ) : pagedUsers.map((user: any, i: number) => {
                const gender = user.gender === 'hombre' ? 'Hombre' : user.gender === 'mujer' ? 'Mujer' : '—';
                const interest = user.interested_in === 'hombres' ? 'Hombres' : user.interested_in === 'mujeres' ? 'Mujeres' : user.interested_in === 'ambos' ? 'Ambos' : '—';
                const ageRange = `${user.age_range_min || 18} – ${user.age_range_max || 99}`;
                const uRating = userRatingAverages[user.id];
                const createdAt = user.created_at
                  ? new Date(user.created_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                  : (() => {
                      // Fallback: earliest appointment date for this user
                      const userApts = appointments.filter(a => a.user_id === user.id);
                      if (userApts.length === 0) return '—';
                      const earliest = userApts.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())[0];
                      return new Date(earliest.created_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' *';
                    })();
                const row = i % 2 === 0 ? rowEvenStyle : rowOddStyle;
                return (
                  <tr key={user.id} style={row}>
                    <td style={{ ...cellStyle, color: '#9CA3AF', textAlign: 'center', width: 40 }}>{pageOffset + i + 1}</td>
                    <td style={{ ...cellStyle, fontWeight: 600, color: '#6B21A8' }}>{user.name}<CoronaPremium userId={user.id} /></td>
                    <td style={{ ...cellStyle, textAlign: 'center', color: '#6B7280', whiteSpace: 'nowrap' }}>{createdAt}</td>
                    <td style={cellStyle}>{user.email}</td>
                    <td style={cellStyle}>{user.phone}</td>
                    <td style={cellStyle}>{user.city}</td>
                    <td style={cellStyle}>{user.country}</td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600, backgroundColor: user.gender === 'hombre' ? '#DBEAFE' : '#FCE7F3', color: user.gender === 'hombre' ? '#1D4ED8' : '#BE185D' }}>{gender}</span>
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>{interest}</td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>{user.age || '—'}</td>
                    <td style={{ ...cellStyle, textAlign: 'center', color: '#6B7280' }}>{ageRange}</td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      {user._afines === 'Asiste igual' ? (
                        <span style={{ backgroundColor: '#D1FAE5', color: '#047857', fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 20, whiteSpace: 'nowrap' }}>Asiste igual</span>
                      ) : user._afines === 'Aplaza' ? (
                        <span style={{ backgroundColor: '#FEF3C7', color: '#B45309', fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 20, whiteSpace: 'nowrap' }}>Aplaza</span>
                      ) : user._afines === 'Sin responder' ? (
                        <span style={{ backgroundColor: '#F3F4F6', color: '#6B7280', fontSize: 12, fontWeight: 600, padding: '3px 9px', borderRadius: 20, whiteSpace: 'nowrap' }}>Sin responder</span>
                      ) : (
                        // Se registro antes de que la pregunta existiera.
                        <span style={{ color: '#D1D5DB' }}>—</span>
                      )}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      {uRating ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                          <span style={{ fontSize: 14 }}>{'⭐'.repeat(Math.round(uRating.avg))}{'☆'.repeat(5 - Math.round(uRating.avg))}</span>
                          <span style={{ fontSize: 11, color: '#6B7280' }}>{uRating.avg.toFixed(1)}/5 · {uRating.count}v</span>
                        </div>
                      ) : <span style={{ fontSize: 12, color: '#D1D5DB' }}>Sin votos</span>}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      {user.registered_from === 'ios' ? (
                        <span title="iOS" style={{ fontSize: 18 }}>🍎</span>
                      ) : user.registered_from === 'android' ? (
                        <span title="Android" style={{ fontSize: 18 }}>🤖</span>
                      ) : user.registered_from === 'web' ? (
                        <span title="Web" style={{ fontSize: 18 }}>🌐</span>
                      ) : (
                        <span style={{ fontSize: 12, color: '#D1D5DB' }}>—</span>
                      )}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      {(() => {
                        // Canal por el que llego el usuario. Se captura en la
                        // primera visita web; los registros previos al 18 ago
                        // 2026 y los hechos desde la app nativa no lo traen.
                        const bruto = (user.utm_source || '').toLowerCase();
                        if (!bruto) return <span style={{ fontSize: 12, color: '#D1D5DB' }}>—</span>;
                        // Meta manda 'fb'/'ig' en {{site_source_name}}: se normaliza.
                        const ALIAS: Record<string, string> = { fb: 'facebook', ig: 'instagram', msg: 'messenger', an: 'audience network' };
                        const src = ALIAS[bruto] || bruto;
                        // Pago se deduce del medio real o del click id del anuncio,
                        // no de una lista fija: Instagram puede ser pauta o bio.
                        const med = (user.utm_medium || '').toLowerCase();
                        const pago = med.indexOf('cpc') > -1 || med.indexOf('paid') > -1 || med.indexOf('ppc') > -1 || !!user.click_id;
                        const COLORES: Record<string, string> = {
                          tiktok: '#000000', facebook: '#1877F2', instagram: '#C13584',
                          google: '#EA4335', whatsapp: '#25D366', referido: '#6B7280', directo: '#9CA3AF',
                        };
                        const bg = COLORES[src] || '#6B21A8';
                        return (
                          <span
                            title={(pago ? 'Pago' : 'Organico') + (user.utm_campaign ? ' - campana: ' + user.utm_campaign : '')}
                            style={{
                              display: 'inline-block', fontSize: 11, fontWeight: 700,
                              padding: '3px 9px', borderRadius: 99, color: '#fff',
                              backgroundColor: bg, textTransform: 'capitalize',
                            }}
                          >
                            {src}{pago ? ' $' : ''}
                          </span>
                        );
                      })()}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      {(() => {
                        // Cuantos eventos ha reservado este usuario. Responde de
                        // un vistazo si el registro se convirtio en asistencia.
                        const n = appointments.filter(a => a.user_id === user.id).length;
                        if (n === 0) return <span style={{ fontSize: 12, color: '#D1D5DB' }}>—</span>;
                        return (
                          <span style={{
                            display: 'inline-block', fontSize: 12, fontWeight: 700,
                            minWidth: 24, padding: '3px 8px', borderRadius: 99,
                            color: '#065F46', backgroundColor: '#D1FAE5',
                          }}>
                            {n}
                          </span>
                        );
                      })()}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      {(() => {
                        const acts = userPlatformActivity[user.id] || [];
                        if (acts.length === 0) return <span style={{ fontSize: 12, color: '#D1D5DB' }}>Sin datos</span>;
                        const web = acts.find(a => a.platform === 'web');
                        const appActs = acts.filter(a => a.platform === 'ios' || a.platform === 'android');
                        const startedWebThenApp = !!web && appActs.length > 0 && appActs.every(a => new Date(web.first_seen_at).getTime() < new Date(a.first_seen_at).getTime());
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center' }}>
                            {startedWebThenApp && (
                              <span title="Empezó en la web y luego instaló la app" style={{ fontSize: 10, fontWeight: 700, color: '#065F46', background: '#D1FAE5', borderRadius: 8, padding: '1px 6px' }}>🌐→📱 Empezó en web</span>
                            )}
                            {[...acts]
                              .sort((a, b) => new Date(b.last_seen_at).getTime() - new Date(a.last_seen_at).getTime())
                              .map((pa) => (
                                <span key={pa.platform} title={`Última vez: ${new Date(pa.last_seen_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}  ·  Primera vez: ${new Date(pa.first_seen_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}`} style={{ fontSize: 11, color: '#6B7280', cursor: 'help' }}>
                                  {pa.platform === 'ios' ? '🍎' : pa.platform === 'android' ? '🤖' : '🌐'} {formatPlatformRecency(pa.last_seen_at)}
                                </span>
                              ))}
                          </div>
                        );
                      })()}
                    </td>

                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      <button
                        onClick={() => handleOpenEditUser(user)}
                        style={{
                          backgroundColor: '#EDE9FE', color: '#6B21A8', border: 'none',
                          borderRadius: 20, padding: '5px 12px', fontSize: 12, fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        ✏️ Editar
                      </button>
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      {user.phone && (() => {
                        const nextAppt = getNextConfirmedAppointmentForUser(user.id);
                        const alreadySent = !!nextAppt?.purchase_whatsapp_sent_at;
                        return (
                          <a
                            href={buildWhatsAppLink(user.phone, user.name, nombreLargoEvento(nextAppt?.events), nextAppt?.events?.date, nextAppt?.events?.time, nextAppt?.events?.type)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => { if (nextAppt) markPurchaseWhatsAppSent(nextAppt.id); }}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                              backgroundColor: alreadySent ? '#9CA3AF' : '#25D366', color: 'white', textDecoration: 'none',
                              padding: '5px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700,
                            }}
                          >
                            {alreadySent ? '✅ Enviado' : '💬 Enviar'}
                          </a>
                        );
                      })()}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      {(() => {
                        const declined = declinedPayments.find((p: any) => p.user_id === user.id);
                        if (!declined || !declined.user_phone) return <span style={{ fontSize: 12, color: '#D1D5DB' }}>—</span>;
                        const alreadySent = !!declined.declined_whatsapp_sent_at;
                        return (
                          <a
                            href={buildDeclinedPaymentWhatsAppLink(declined.user_phone, declined.user_name, declined.event_name, declined.event_date, declined.event_time)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => markDeclinedWhatsAppSent(declined.user_id, declined.event_id)}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                              backgroundColor: alreadySent ? '#9CA3AF' : '#DC2626', color: 'white', textDecoration: 'none',
                              padding: '5px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700,
                            }}
                          >
                            {alreadySent ? '✅ Enviado' : '💬 Enviar'}
                          </a>
                        );
                      })()}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      <button
                        onClick={() => { setBorrarUsuario(user); setBorrarConfirma(''); setBorrarError(null); }}
                        title="Borra la cuenta por completo, igual que si la persona la borrara desde su perfil"
                        style={{
                          backgroundColor: '#FEE2E2', color: '#B91C1C', border: 'none',
                          borderRadius: 20, padding: '5px 12px', fontSize: 12, fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        🗑 Eliminar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </HorizontalScrollSync>

        {totalUserPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 16, flexWrap: 'wrap' }}>
            <button
              onClick={() => setUsersPage(1)}
              disabled={currentUserPage === 1}
              style={{ background: currentUserPage === 1 ? '#F3F4F6' : '#EDE9FE', color: currentUserPage === 1 ? '#9CA3AF' : '#6B21A8', border: 'none', borderRadius: 8, padding: '8px 12px', fontSize: 13, fontWeight: 700, cursor: currentUserPage === 1 ? 'default' : 'pointer' }}
            >
              « Primera
            </button>
            <button
              onClick={() => setUsersPage(currentUserPage - 1)}
              disabled={currentUserPage === 1}
              style={{ background: currentUserPage === 1 ? '#F3F4F6' : '#EDE9FE', color: currentUserPage === 1 ? '#9CA3AF' : '#6B21A8', border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: currentUserPage === 1 ? 'default' : 'pointer' }}
            >
              ‹ Anterior
            </button>
            <span style={{ fontSize: 13, color: '#6B7280', fontWeight: 600 }}>
              Página {currentUserPage} de {totalUserPages} · mostrando {pageOffset + 1}–{Math.min(pageOffset + USERS_PER_PAGE, sortedUsers.length)} de {sortedUsers.length}
            </span>
            <button
              onClick={() => setUsersPage(currentUserPage + 1)}
              disabled={currentUserPage === totalUserPages}
              style={{ background: currentUserPage === totalUserPages ? '#F3F4F6' : '#EDE9FE', color: currentUserPage === totalUserPages ? '#9CA3AF' : '#6B21A8', border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: currentUserPage === totalUserPages ? 'default' : 'pointer' }}
            >
              Siguiente ›
            </button>
            <button
              onClick={() => setUsersPage(totalUserPages)}
              disabled={currentUserPage === totalUserPages}
              style={{ background: currentUserPage === totalUserPages ? '#F3F4F6' : '#EDE9FE', color: currentUserPage === totalUserPages ? '#9CA3AF' : '#6B21A8', border: 'none', borderRadius: 8, padding: '8px 12px', fontSize: 13, fontWeight: 700, cursor: currentUserPage === totalUserPages ? 'default' : 'pointer' }}
            >
              Última »
            </button>
          </div>
        )}
      </View>
    );
  };

  const renderRealtime = () => {
    // En Vivo responde dos preguntas: que esta corriendo AHORA y que viene en
    // las proximas 24 horas. La RPC marca cada fila con una u otra.
    //
    // "Ahora" llega hasta que el evento se CIERRA (cron de las 12:05 a.m. o a
    // mano desde el admin), no hasta 3 horas despues de empezar como antes:
    // entre esas dos cosas habia un hueco de horas en el que el evento no
    // aparecia en ninguna parte, y es justo cuando hay que corregir la
    // asistencia antes de que el cierre marque las inasistencias.
    const vivos = eventosEnVivo.filter((e: any) => e.estado === 'vivo');
    const proximos = eventosEnVivo.filter((e: any) => e.estado !== 'vivo');
    const cerrados = events.filter(e => e.event_status === 'closed');
    const faltaTexto = (min: number) => {
      if (min <= 0) return 'empieza ya';
      if (min < 60) return `en ${min} min`;
      const h = Math.floor(min / 60);
      const m = min % 60;
      if (h < 24) return m > 0 ? `en ${h} h ${m} min` : `en ${h} h`;
      return `en ${Math.round(min / 60)} h`;
    };
    return (
      <View style={styles.listContainer}>
        <Text style={styles.sectionTitle}>Monitoreo en Tiempo Real</Text>
        
        {/* Muro de eventos en vivo. Reemplaza al desplegable como forma de
            entrar: cuando hay varios eventos a la misma hora, ver cual arranco
            y cual sigue trabado no deberia costar tres clics. La ventana de
            "en vivo" (desde 45 min antes hasta que el evento se cierre) vive en
            la RPC, no aqui. Los mas recientes salen primero, que es lo que de
            verdad esta corriendo. */}
        {vivos.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#16A34A' }} />
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#1f2937' }}>
                En vivo ahora · {vivos.length} {vivos.length === 1 ? 'evento' : 'eventos'}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {vivos.map((ev: any) => {
                const abierto = selectedEventForMonitoring === ev.id;
                const inscritos = Number(ev.inscritos) || 0;
                const enSala = Number(ev.en_sala) || 0;
                const enLlamada = Number(ev.en_llamada) || 0;
                const hayMod = !!ev.moderator_id;
                const esVirtual = ev.type === 'virtual';
                // En presencial el check-in escribe los dos campos a la vez, asi
                // que sala y llegada son el mismo numero y mostrar dos confunde.
                const presentes = esVirtual ? enSala : enLlamada;
                const tono: 'ok' | 'warn' | 'idle' =
                  enLlamada > 0 ? 'ok' : enSala > 0 ? 'warn' : 'idle';
                const RAYA = { ok: '#16A34A', warn: '#F59E0B', idle: '#D1D5DB' };
                const FONDO = { ok: '#F0FDF4', warn: '#FFFBEB', idle: '#F9FAFB' };
                const LINEA = { ok: '#BBF7D0', warn: '#FDE68A', idle: '#E5E7EB' };
                const TINTA = { ok: '#15803D', warn: '#B45309', idle: '#6B7280' };
                const etiqueta = enLlamada > 0
                  ? (esVirtual ? 'En la videollamada' : 'En el sitio')
                  : enSala > 0
                    ? (esVirtual ? (hayMod ? 'Entrando al Meet' : 'Esperando moderador') : 'Llegando')
                    : 'Todavía no llega nadie';
                const pct = inscritos > 0 ? Math.round((presentes / inscritos) * 100) : 0;
                const trabado = esVirtual && enSala > 0 && !hayMod;

                return (
                  <TouchableOpacity
                    key={ev.id}
                    activeOpacity={0.85}
                    onPress={() => {
                      setSelectedEventForMonitoring(ev.id);
                      loadEventParticipants(ev.id);
                      loadMonitoringAttendees(ev.id);
                    }}
                    style={{
                      flexGrow: 1, flexBasis: 250, minWidth: 0, maxWidth: '100%',
                      backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14,
                      borderWidth: 1, borderColor: abierto ? '#AD1457' : '#E5E7EB',
                      borderLeftWidth: 4, borderLeftColor: RAYA[tono],
                      gap: 10,
                    }}
                  >
                    <View>
                      <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#1f2937' }} numberOfLines={2}>
                        {ev.name || 'Evento'}
                      </Text>
                      <Text style={{ fontSize: 12, color: '#9CA3AF', fontWeight: '600', marginTop: 2 }}>
                        {ev.time || ''}{ev.subtitulo ? ` · ${ev.subtitulo}` : ''}
                      </Text>
                    </View>

                    <View style={{ flexDirection: 'row' }}>
                      <Text style={{
                        fontSize: 11.5, fontWeight: '700', color: TINTA[tono],
                        backgroundColor: FONDO[tono], borderWidth: 1, borderColor: LINEA[tono],
                        borderRadius: 999, paddingVertical: 4, paddingHorizontal: 9,
                      }}>
                        {etiqueta}
                      </Text>
                    </View>

                    <Text style={{ fontSize: 12, color: '#6B7280' }}>
                      {hayMod
                        ? <>Modera <Text style={{ fontWeight: '800', color: '#374151' }}>{ev.moderator_name || 'Alguien'}</Text></>
                        : 'Sin moderador'}
                    </Text>

                    <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
                      {esVirtual ? (
                        <>
                          <View>
                            <Text style={{ fontSize: 21, fontWeight: '800', color: '#1f2937' }}>
                              {enSala}<Text style={{ fontSize: 12.5, fontWeight: '600', color: '#9CA3AF' }}> / {inscritos}</Text>
                            </Text>
                            <Text style={{ fontSize: 11, color: '#6B7280', fontWeight: '600' }}>En la sala</Text>
                          </View>
                          <View>
                            <Text style={{ fontSize: 21, fontWeight: '800', color: '#1f2937' }}>
                              {enLlamada}<Text style={{ fontSize: 12.5, fontWeight: '600', color: '#9CA3AF' }}> / {inscritos}</Text>
                            </Text>
                            <Text style={{ fontSize: 11, color: '#6B7280', fontWeight: '600' }}>En la videollamada</Text>
                          </View>
                        </>
                      ) : (
                        <View>
                          <Text style={{ fontSize: 21, fontWeight: '800', color: '#1f2937' }}>
                            {enLlamada}<Text style={{ fontSize: 12.5, fontWeight: '600', color: '#9CA3AF' }}> / {inscritos}</Text>
                          </Text>
                          <Text style={{ fontSize: 11, color: '#6B7280', fontWeight: '600' }}>Ya llegaron</Text>
                        </View>
                      )}
                    </View>

                    <View>
                      <View style={{ height: 5, backgroundColor: '#F1F1F4', borderRadius: 3, overflow: 'hidden' }}>
                        <View style={{ width: `${pct}%`, height: 5, backgroundColor: pct === 100 ? '#16A34A' : '#AD1457' }} />
                      </View>
                      <Text style={{ fontSize: 11.5, color: '#6B7280', marginTop: 6 }}>
                        {esVirtual
                          ? `Sala: ${ev.sala_hombres}H · ${ev.sala_mujeres}M   |   Llamada: ${ev.llamada_hombres}H · ${ev.llamada_mujeres}M`
                          : `${ev.llamada_hombres}H · ${ev.llamada_mujeres}M`}
                      </Text>
                    </View>

                    {trabado && (
                      <View style={{ backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', borderRadius: 9, padding: 9 }}>
                        <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#92400E', marginBottom: 2 }}>
                          ⏳ No ha arrancado
                        </Text>
                        <Text style={{ fontSize: 11.5, color: '#92400E', lineHeight: 16 }}>
                          {enSala === 1 ? '1 persona esperando' : `${enSala} personas esperando`} y nadie acepta ser moderador. El botón de Meet no les aparece. La app sortea uno a los 5 minutos de la hora de inicio.
                        </Text>
                      </View>
                    )}

                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: abierto ? '#AD1457' : '#9CA3AF' }}>
                      {abierto ? 'Viendo el detalle abajo' : 'Toca para ver el detalle'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Lo que viene en 24 h. Aqui la asistencia todavia no existe, asi que
            se muestra lo que decide si el evento va a salir bien: cuanta gente
            lleva contra el cupo y como va el balance. Esto reemplaza al viejo
            desplegable de eventos futuros, que solo sabia mostrar ceros. */}
        {proximos.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#9CA3AF' }} />
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#1f2937' }}>
                Lo que viene · próximas 24 horas
              </Text>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {proximos.map((ev: any) => {
                const abierto = selectedEventForMonitoring === ev.id;
                const inscritos = Number(ev.inscritos) || 0;
                const h = Number(ev.inscritos_hombres) || 0;
                const m = Number(ev.inscritos_mujeres) || 0;
                const cupo = Number(ev.max_participants) || 0;
                const sobra = cupo > 0 && inscritos > cupo;
                // Desbalance: un genero se lleva mas de dos tercios de la mesa.
                const desbalance = inscritos >= 4 && (h > inscritos * 0.67 || m > inscritos * 0.67);
                const aviso = sobra
                  ? `${inscritos} inscritos para ${cupo} cupos — hay que partirlo en mesas`
                  : inscritos === 0
                    ? 'Todavía no se ha inscrito nadie'
                    : desbalance
                      ? 'Desbalanceado — conviene invitar del género que falta'
                      : null;

                return (
                  <TouchableOpacity
                    key={ev.id}
                    activeOpacity={0.85}
                    onPress={() => {
                      setSelectedEventForMonitoring(ev.id);
                      loadEventParticipants(ev.id);
                      loadMonitoringAttendees(ev.id);
                    }}
                    style={{
                      flexGrow: 1, flexBasis: 250, minWidth: 0, maxWidth: '100%',
                      backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14,
                      borderWidth: 1, borderColor: abierto ? '#AD1457' : '#E5E7EB',
                      borderLeftWidth: 4, borderLeftColor: aviso ? '#F59E0B' : '#D1D5DB',
                      gap: 8,
                    }}
                  >
                    <View>
                      <Text style={{ fontSize: 14, fontWeight: '800', color: '#1f2937' }} numberOfLines={2}>
                        {ev.name || 'Evento'}
                      </Text>
                      <Text style={{ fontSize: 12, color: '#9CA3AF', fontWeight: '600', marginTop: 2 }}>
                        {ev.time || ''}{ev.subtitulo ? ` · ${ev.subtitulo}` : ''} · {faltaTexto(Number(ev.minutos_para_empezar) || 0)}
                      </Text>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={{ fontSize: 21, fontWeight: '800', color: '#1f2937' }}>
                        {inscritos}
                        {cupo > 0 && (
                          <Text style={{ fontSize: 12.5, fontWeight: '600', color: '#9CA3AF' }}> / {cupo} cupos</Text>
                        )}
                      </Text>
                      <Text style={{ fontSize: 12, color: '#6B7280', fontWeight: '600' }}>{h}H · {m}M</Text>
                    </View>

                    {aviso && (
                      <Text style={{ fontSize: 11.5, color: '#B45309', fontWeight: '700', lineHeight: 16 }}>
                        {aviso}
                      </Text>
                    )}

                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: abierto ? '#AD1457' : '#9CA3AF' }}>
                      {abierto ? 'Viendo los inscritos abajo' : 'Toca para ver los inscritos'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {eventosEnVivo.length === 0 && (
          <View style={styles.realtimeInfo}>
            <Text style={styles.realtimeInfoText}>
              No hay eventos hoy ni en las próximas 24 horas. Busca uno pasado abajo.
            </Text>
          </View>
        )}

        {/* El selector se queda solo para lo que YA paso: a que hora llego cada
            quien, quien falto. Para los futuros no servia -- ahi no hay nada que
            monitorear -- y por eso desaparecio la pestana de abiertos. */}
        {(() => {
          const puedePlegar = eventosEnVivo.length > 0;
          const visible = !puedePlegar || buscadorAbierto;
          return (
            <View style={{
              backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1,
              borderColor: '#E5E7EB', marginBottom: 16, overflow: 'hidden',
            }}>
              <TouchableOpacity
                disabled={!puedePlegar}
                activeOpacity={0.7}
                onPress={() => setBuscadorAbierto(v => !v)}
                style={{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                  paddingVertical: 13, paddingHorizontal: 14,
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#374151' }}>
                  🔒 Ver un evento pasado ({cerrados.length})
                </Text>
                {puedePlegar && (
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#9CA3AF' }}>
                    {visible ? 'Ocultar ▲' : 'Abrir ▼'}
                  </Text>
                )}
              </TouchableOpacity>

              {visible && (
                <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
                  <Text style={styles.inputLabel}>Seleccionar Evento:</Text>
                  <select
                    style={{
                      backgroundColor: '#F5F5F5',
                      borderWidth: 1,
                      borderColor: '#E0E0E0',
                      borderRadius: 12,
                      padding: 12,
                      fontSize: 16,
                      width: '100%',
                    }}
                    value={selectedEventForMonitoring || ''}
                    onChange={(e) => {
                      const eventId = e.target.value;
                      setSelectedEventForMonitoring(eventId);
                      if (eventId) {
                        loadEventParticipants(eventId);
                        loadMonitoringAttendees(eventId);
                      } else {
                        setMonitoringAttendees([]);
                      }
                    }}
                  >
                    <option value="">-- Selecciona un evento --</option>
                    {[...cerrados]
                      // El mas reciente primero: los de hoy y ayer arriba.
                      .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())
                      .map((event) => (
                        <option key={event.id} value={event.id}>
                          {event.name || `${event.type} - ${event.city}`} - {event.date}
                        </option>
                      ))}
                  </select>
                </View>
              )}
            </View>
          );
        })()}

        {/* En que pregunta va la mesa AHORA. Va encima de la asistencia porque
            durante el evento es el dato que se mira de reojo cada rato. */}
        {selectedEventForMonitoring && dinamicaViva && (() => {
          // El nivel del medio se llama 'sensual' por dentro desde siempre;
          // hacia afuera siempre se dice "Coqueto".
          const NIVELES: Record<string, string> = {
            divertido: 'Divertido', sensual: 'Coqueto', atrevido: 'Atrevido',
          };
          const FASES: Record<string, { texto: string; color: string }> = {
            intro: { texto: 'Aún no empiezan', color: '#9CA3AF' },
            ready: { texto: 'Listos para empezar', color: '#3B82F6' },
            rules: { texto: 'Explicando las reglas', color: '#3B82F6' },
            questions: { texto: 'En preguntas', color: '#10B981' },
            question_active: { texto: 'En preguntas', color: '#10B981' },
            level_transition: { texto: 'Cambiando de nivel', color: '#F59E0B' },
            closing_intro: { texto: 'Cerrando', color: '#F59E0B' },
            free_phase: { texto: 'Charla libre', color: '#8B5CF6' },
            finished: { texto: 'Terminó', color: '#6B7280' },
          };
          const d = dinamicaViva;
          const fase = (d.game_phase && FASES[d.game_phase]) || { texto: d.game_phase || 'Sin empezar', color: '#9CA3AF' };
          const nivel = d.current_level ? (NIVELES[d.current_level] || d.current_level) : null;
          let llevan: string | null = null;
          if (d.current_question_started_at) {
            const min = Math.floor((Date.now() - new Date(d.current_question_started_at).getTime()) / 60000);
            llevan = min < 1 ? 'menos de un minuto' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
          }

          // Moderador. `moderadores` viene del mas reciente al mas viejo, y el
          // turno sin `hasta` es el que tiene el microfono ahora.
          const turnoAbierto = moderadores.find((t) => !t.hasta) || null;
          const turnosCerrados = moderadores.filter((t) => !!t.hasta);
          const cambios = Math.max(0, moderadores.length - 1);
          // Eventos anteriores a que existiera el historial: tienen moderador
          // pero ninguna fila. Se muestra el nombre y se dice que no hay horas,
          // en vez de dejar un hueco que parezca un error.
          const modSinHistorial = !turnoAbierto && d.moderator_id
            ? ((monitoringAttendees.find((a: any) => a.user_id === d.moderator_id) as any)?.user_name || 'Alguien')
            : null;
          const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', {
            hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota',
          });
          const haceDe = (iso: string) => {
            const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
            if (min < 1) return 'hace menos de un minuto';
            if (min < 60) return `hace ${min} min`;
            return `hace ${Math.floor(min / 60)} h ${min % 60} min`;
          };
          return (
            <View style={{
              backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, marginBottom: 16,
              borderWidth: 1, borderColor: '#E5E7EB',
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#1f2937' }}>Dinámica</Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF', backgroundColor: fase.color, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8 }}>
                  {fase.texto}
                </Text>
              </View>

              {/* Quien tiene el microfono. Verde cuando hay uno estable, ambar
                  cuando el rol viene rotando: tres cambios en una noche casi
                  siempre quieren decir que algo paso (se fue, se quedo sin
                  bateria, nadie quiere el papel). El color es la senal; el
                  detalle de quien iba antes va debajo. */}
              {(() => {
                const roto = cambios >= 1;
                const hayModerador = !!turnoAbierto || !!modSinHistorial;
                const fondo = hayModerador
                  ? (roto
                      ? { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }
                      : { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' })
                  : { backgroundColor: '#F9FAFB', borderColor: '#E5E7EB' };
                return (
                  <View style={{
                    flexDirection: 'row', alignItems: 'flex-start', gap: 9,
                    paddingVertical: 10, paddingHorizontal: 12,
                    borderRadius: 10, marginBottom: 10, borderWidth: 1, ...fondo,
                  }}>
                    <Text style={{ fontSize: 15 }}>🎤</Text>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      {turnoAbierto ? (
                        <>
                          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                            <Text style={{ fontSize: 14, color: '#1f2937' }}>
                              Modera <Text style={{ fontWeight: '800' }}>{turnoAbierto.nombre}<CoronaPremium userId={turnoAbierto.user_id} /></Text>
                            </Text>
                            {roto && (
                              <Text style={{
                                fontSize: 11, fontWeight: '700', color: '#92400E',
                                backgroundColor: '#FEF3C7', borderRadius: 6,
                                paddingHorizontal: 7, paddingVertical: 1,
                              }}>
                                cambió {cambios} {cambios === 1 ? 'vez' : 'veces'}
                              </Text>
                            )}
                          </View>
                          <Text style={{ fontSize: 12, color: '#6B7280', marginTop: 3 }}>
                            Desde las {hhmm(turnoAbierto.desde)} · {haceDe(turnoAbierto.desde)}
                          </Text>
                          {turnosCerrados.length > 0 && (
                            <Text style={{
                              fontSize: 12, color: '#6B7280', lineHeight: 18,
                              marginTop: 6, paddingTop: 6,
                              borderTopWidth: 1, borderTopColor: '#FDE68A',
                            }}>
                              Antes: {turnosCerrados.slice(0, 3).map((t, i) => (
                                <Text key={`${t.user_id}-${t.desde}`}>
                                  {i > 0 ? ' · ' : ''}
                                  <Text style={{ fontWeight: '700', color: '#78350F' }}>{t.nombre}<CoronaPremium userId={t.user_id} /></Text>
                                  {` ${hhmm(t.desde)}–${hhmm(t.hasta as string)}`}
                                </Text>
                              ))}
                              {turnosCerrados.length > 3 ? ` · y ${turnosCerrados.length - 3} más` : ''}
                            </Text>
                          )}
                        </>
                      ) : modSinHistorial ? (
                        <>
                          <Text style={{ fontSize: 14, color: '#1f2937' }}>
                            Modera <Text style={{ fontWeight: '800' }}>{modSinHistorial}</Text>
                          </Text>
                          <Text style={{ fontSize: 12, color: '#6B7280', marginTop: 3 }}>
                            Sin horas ni cambios: es anterior a este registro
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text style={{ fontSize: 14, color: '#6B7280' }}>
                            {turnosCerrados.length > 0
                              ? 'La mesa se quedó sin moderador'
                              : 'Nadie se ha postulado como moderador'}
                          </Text>
                          {turnosCerrados.length > 0 && (
                            <Text style={{ fontSize: 12, color: '#6B7280', marginTop: 3 }}>
                              El último fue {turnosCerrados[0].nombre}, hasta las {hhmm(turnosCerrados[0].hasta as string)}
                            </Text>
                          )}
                        </>
                      )}
                    </View>
                  </View>
                );
              })()}

              {d.current_question ? (
                <View style={{ backgroundColor: '#FAF5F8', borderRadius: 10, padding: 12, borderLeftWidth: 3, borderLeftColor: '#880E4F' }}>
                  <Text style={{ color: '#880E4F', fontSize: 11, fontWeight: '800', letterSpacing: 0.4 }}>
                    PREGUNTA {(d.current_question_index ?? 0) + 1}{nivel ? ` · ${nivel.toUpperCase()}` : ''}
                  </Text>
                  <Text style={{ color: '#1f2937', fontSize: 15, marginTop: 4, lineHeight: 21 }}>{d.current_question}</Text>
                  {!!llevan && <Text style={{ color: '#6B7280', fontSize: 12, marginTop: 6 }}>Llevan {llevan} en esta</Text>}
                </View>
              ) : (
                <Text style={{ color: '#6B7280', fontSize: 13 }}>Todavía no hay ninguna pregunta en curso.</Text>
              )}
              {/* Hora en que se acabaron las preguntas.
                  Solo se muestra cuando la mesa YA paso de las preguntas: hasta
                  entonces fin_dinamica es la ultima pregunta registrada, no un
                  final, y llamarlo "termino" seria mentir. */}
              {(() => {
                const acabo = ['closing_intro', 'finished', 'free_phase'].includes(d.game_phase || '');
                const fin = cierreVivo?.fin_dinamica;
                if (!acabo || !fin) return null;
                const hace = Math.round((Date.now() - new Date(fin).getTime()) / 60000);
                return (
                  <Text style={{ color: '#1f2937', fontSize: 13, marginTop: 10 }}>
                    Las preguntas terminaron a las{' '}
                    <Text style={{ fontWeight: '700' }}>
                      {new Date(fin).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' })}
                    </Text>
                    {/* El "hace" solo sirve mientras el evento esta pasando:
                        saber que acabaron hace 12 min dice algo, que acabaron
                        hace 432 h no dice nada. Se corta a las 6 horas. */}
                    {hace >= 1 && hace < 360
                      ? ` · hace ${hace < 60 ? `${hace} min` : `${Math.floor(hace / 60)} h ${hace % 60} min`}`
                      : ''}
                    {/* Los eventos anteriores al disparador no tienen la hora
                        real: se estima con la ultima pregunta y se queda entre
                        1 y 5 min corta. Se dice, en vez de darla por buena. */}
                    {cierreVivo?.fin_exacto === false && (
                      <Text style={{ color: '#9CA3AF', fontSize: 12, fontWeight: '400' }}> (aproximada)</Text>
                    )}
                    {(() => {
                      const ini = cierreVivo?.inicio_dinamica;
                      if (!ini) return null;
                      const dur = duracionLarga(ini, fin);
                      if (!dur) return null;
                      return (
                        <Text>
                          {'\n'}Duración dinámica: <Text style={{ fontWeight: '700' }}>{dur}</Text>
                          {cierreVivo?.preguntas ? ` · ${cierreVivo.preguntas} preguntas` : ''}
                        </Text>
                      );
                    })()}
                    {/* Duracion segun GPS: la noche entera, del primer ingreso a
                        la ultima senal. Se muestra siempre -- tambien cuando no
                        hay datos -- para que se sepa por que falta en vez de
                        parecer que la seccion se rompio. */}
                    {(() => {
                      const c = cierreVivo;
                      if (!c) return null;
                      const desde = c.primer_ingreso || c.inicio_dinamica;
                      if (c.ultima_presencia && desde) {
                        const d = duracionLarga(desde, c.ultima_presencia);
                        if (d) {
                          return (
                            <Text>
                              {'\n'}Duración según GPS: <Text style={{ fontWeight: '700' }}>{d}</Text>
                              <Text style={{ color: '#9CA3AF' }}> · como mínimo ({c.reportaron} de {c.total})</Text>
                            </Text>
                          );
                        }
                      }
                      return (
                        <Text style={{ color: '#9CA3AF' }}>
                          {'\n'}Duración según GPS: sin datos — empieza a registrarse tras la próxima versión de la app.
                        </Text>
                      );
                    })()}
                  </Text>
                );
              })()}
              <Text style={{ color: '#9CA3AF', fontSize: 11, marginTop: 10 }}>Se actualiza solo cada 10 segundos.</Text>
            </View>
          );
        })()}

        {/* Resumen de asistencia por genero: cuantos llegaron y cuantos faltan.
            Lo importante en vivo es saber si falta un genero, no solo el total.
            En videollamada se muestran los dos escalones por separado — sala de
            espera y llamada — porque el boton de Meet no aparece hasta que haya
            moderador, y sin esa distincion un grupo entero esperando se ve en el
            panel igual que un grupo al que no llego nadie. */}
        {selectedEventForMonitoring && resumenAsistencia.total.inscritos > 0 && (() => {
          const eventoVivo = events.find(e => e.id === selectedEventForMonitoring);
          const esVirtual = eventoVivo?.type === 'virtual';
          const filas: {
            icono: string; etiqueta: string; listos: string;
            datos: { confirmados: number; enSala: number; inscritos: number; edades: number[]; edadesSala: number[] };
          }[] = [
            { icono: '\u{1F468}', etiqueta: 'Hombres', listos: 'Todos confirmados', datos: resumenAsistencia.hombre },
            { icono: '\u{1F469}', etiqueta: 'Mujeres', listos: 'Todas confirmadas', datos: resumenAsistencia.mujer },
          ];
          if (resumenAsistencia.otro.inscritos > 0) {
            filas.push({ icono: '\u{1F9D1}', etiqueta: 'Otros', listos: 'Todos confirmados', datos: resumenAsistencia.otro });
          }
          const t = resumenAsistencia.total;
          // En virtual el numero que dice "llego la gente" es la sala, no la
          // llamada. En presencial los dos son lo mismo (el check-in escribe
          // location_confirmed y checked_in_at a la vez).
          const presentes = esVirtual ? t.enSala : t.confirmados;
          const faltanTotal = t.inscritos - presentes;
          const sinModerador = esVirtual && !dinamicaViva?.moderator_id;

          return (
            <View style={{
              backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16, marginBottom: 16,
              borderWidth: 1, borderColor: '#E5E7EB',
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#1f2937' }}>
                  {esVirtual ? 'Asistencia en vivo' : 'Asistencia confirmada'}
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: faltanTotal === 0 ? '#15803d' : '#B45309' }}>
                  {presentes} de {t.inscritos}
                  {faltanTotal > 0 ? ` \u00b7 faltan ${faltanTotal}` : ' \u00b7 todos llegaron \u{1F389}'}
                </Text>
              </View>

              {esVirtual && (
                <View style={{
                  flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 12,
                  backgroundColor: '#FAFAFA', borderRadius: 10, padding: 10,
                  borderWidth: 1, borderColor: '#EEEEEE',
                }}>
                  <Text style={{ fontSize: 13, color: '#4B5563' }}>
                    {'\u{1F7E1}'} En la sala de espera{' '}
                    <Text style={{ fontWeight: '800', color: '#B45309' }}>{t.enSala}</Text>
                  </Text>
                  <Text style={{ fontSize: 13, color: '#4B5563' }}>
                    {'\u{1F7E2}'} Ya en la videollamada{' '}
                    <Text style={{ fontWeight: '800', color: '#047857' }}>{t.confirmados}</Text>
                  </Text>
                </View>
              )}

              {esVirtual && sinModerador && t.enSala > 0 && (
                <View style={{
                  backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A',
                  borderRadius: 10, padding: 12, marginBottom: 12,
                }}>
                  <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#92400E', marginBottom: 4 }}>
                    {'\u23F3'} La videollamada no ha arrancado
                  </Text>
                  <Text style={{ fontSize: 12.5, color: '#92400E', lineHeight: 18 }}>
                    {t.enSala === 1
                      ? 'Hay 1 persona esperando en la sala'
                      : `Hay ${t.enSala} personas esperando en la sala`}
                    {' y todav\u00eda nadie acept\u00f3 ser moderador. El bot\u00f3n "Ir a Meet" no les aparece hasta que alguien acepte. Si nadie se postula, la app sortea un moderador a los 5 minutos de la hora de inicio.'}
                  </Text>
                </View>
              )}

              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                {filas.map(f => {
                  const aqui = esVirtual ? f.datos.enSala : f.datos.confirmados;
                  const edadesAqui = esVirtual ? f.datos.edadesSala : f.datos.edades;
                  const faltan = f.datos.inscritos - aqui;
                  const pct = f.datos.inscritos > 0
                    ? Math.round((aqui / f.datos.inscritos) * 100)
                    : 0;
                  const completo = f.datos.inscritos > 0 && faltan === 0;
                  return (
                    <View key={f.etiqueta} style={{
                      flex: 1, minWidth: 150,
                      backgroundColor: completo ? '#F0FDF4' : '#FAFAFA',
                      borderWidth: 1, borderColor: completo ? '#BBF7D0' : '#EEEEEE',
                      borderRadius: 12, padding: 12,
                    }}>
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#6B7280', marginBottom: 6 }}>
                        {f.icono} {f.etiqueta}
                      </Text>
                      <Text style={{ fontSize: 22, fontWeight: '800', color: '#1f2937' }}>
                        {aqui}
                        <Text style={{ fontSize: 14, fontWeight: '600', color: '#9CA3AF' }}> / {f.datos.inscritos}</Text>
                      </Text>
                      <View style={{ height: 6, backgroundColor: '#F1F1F4', borderRadius: 3, overflow: 'hidden', marginTop: 8 }}>
                        <View style={{ width: `${pct}%`, height: 6, backgroundColor: completo ? '#16A34A' : '#AD1457' }} />
                      </View>
                      <Text style={{ fontSize: 11.5, color: faltan > 0 ? '#B45309' : '#15803d', marginTop: 6, fontWeight: '600' }}>
                        {f.datos.inscritos === 0
                          ? 'Sin inscritos'
                          : faltan > 0
                          ? `Faltan ${faltan} por ${esVirtual ? 'entrar' : 'confirmar'}`
                          : f.listos}
                      </Text>
                      {esVirtual && (
                        <Text style={{ fontSize: 11.5, color: '#6B7280', marginTop: 3 }}>
                          {f.datos.confirmados} en la videollamada
                        </Text>
                      )}
                      {edadesAqui.length > 0 && (
                        <Text style={{ fontSize: 11.5, color: '#6B7280', marginTop: 3 }}>
                          Aqu\u00ed: {edadesAqui.join(' \u00b7 ')}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>

              {monitoringLoading && (
                <Text style={{ fontSize: 11.5, color: '#9CA3AF', marginTop: 10 }}>Actualizando\u2026</Text>
              )}
            </View>
          );
        })()}

        {/* La lista de gente. Se arma con monitoringAttendees -- los INSCRITOS --
            y no con event_participants, que solo tiene a quien ya entro. Por eso
            antes no habia forma de ver quien faltaba: los que no llegan no estan
            en esa tabla. Los cancelados quedan fuera a proposito: cancelar a
            tiempo no es lo mismo que no aparecer. */}
        {selectedEventForMonitoring && (() => {
          const evSel = events.find(e => e.id === selectedEventForMonitoring);
          const esVirtualLista = evSel?.type === 'virtual';
          const cerrado = evSel?.event_status === 'closed';
          const inscritos = monitoringAttendees.filter((a: any) => a.status !== 'cancelada');
          const llego = (a: any) => !!a.checked_in_at || (!!a.arrival_status && a.arrival_status !== 'pending');
          const entraron = inscritos.filter(llego);
          const faltan = inscritos.filter((a: any) => !llego(a));

          // La hora de entrada a la sala vive en event_participants; la de la
          // llamada, en la cita. Se juntan aqui para mostrar una sola linea.
          const horaSala: Record<string, string> = {};
          eventParticipants.forEach((p: any) => { if (p.check_in_time) horaSala[p.user_id] = p.check_in_time; });

          const hhmm = (v: string) => new Date(v).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' });

          const fila = (a: any, idx: number, vino: boolean) => {
            const visto = presencia[a.user_id]?.last_seen_at || null;
            const vistoMin = visto ? (Date.now() - new Date(visto).getTime()) / 60000 : null;
            const sigueAhi = vistoMin !== null && vistoMin <= 12;
            const enSala = !!horaSala[a.user_id];
            const sello = vino
              ? (esVirtualLista ? '🟢 En la videollamada' : '✅ Llegó')
              : enSala
                ? '🟡 En sala de espera'
                : cerrado ? '🚫 No llegó' : '⏳ Falta';
            const colorSello = vino ? '#10B981' : enSala ? '#F59E0B' : cerrado ? '#B91C1C' : '#9CA3AF';
            return (
              <View key={a.id || a.user_id} style={styles.participantItem}>
                <View style={styles.participantHeader}>
                  <Text style={styles.participantNumber}>#{idx + 1}</Text>
                  <Text style={styles.participantName}>{a.user_name || 'Usuario'}<CoronaPremium userId={a.user_id} /></Text>
                  <View style={[styles.statusBadge, { backgroundColor: colorSello }]}>
                    <Text style={styles.statusBadgeText}>{sello}</Text>
                  </View>
                  {!!visto && (
                    <Text style={{ fontSize: 12, color: sigueAhi ? '#047857' : '#9CA3AF', marginLeft: 8, fontWeight: sigueAhi ? '700' : '400' }}>
                      {sigueAhi ? `en el sitio · ${hhmm(visto)}` : `visto por última vez ${hhmm(visto)}`}
                    </Text>
                  )}
                </View>
                <Text style={styles.participantDetail}>
                  {a.user_gender === 'hombre' ? '👨' : a.user_gender === 'mujer' ? '👩' : '🧑'} {a.user_age || '—'} años
                </Text>
                {!!a.user_email && <Text style={styles.participantDetail}>📧 {a.user_email}</Text>}
                {!!a.user_phone && <Text style={styles.participantDetail}>📱 {a.user_phone}</Text>}
                {ciudadNoCoincide(evSel, a.user_city) ? (
                  <Text style={[styles.participantDetail, { color: '#B91C1C', fontWeight: '700' }]}>
                    ⚠️ {a.user_city} — no es la ciudad de este evento
                  </Text>
                ) : (
                  !!a.user_city && <Text style={styles.participantDetail}>📍 {a.user_city}</Text>
                )}
                {!!a.user_phone && (
                  <a
                    href={buildWhatsAppLink(a.user_phone, a.user_name, nombreLargoEvento(evSel), evSel?.date, evSel?.time, evSel?.type)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      backgroundColor: '#25D366', color: 'white', textDecoration: 'none',
                      padding: '6px 14px', borderRadius: 20, fontSize: 13, fontWeight: 700,
                      marginTop: 8,
                    }}
                  >
                    💬 Enviar WhatsApp
                  </a>
                )}
                {enSala && (
                  <Text style={styles.participantDetail}>
                    🕐 {esVirtualLista ? 'Entró a la sala' : 'Check-in'}: {hhmm(horaSala[a.user_id])}
                  </Text>
                )}
                {vino && !!a.checked_in_at && esVirtualLista && (
                  <Text style={styles.participantDetail}>
                    🎥 Entró a la videollamada: {hhmm(a.checked_in_at)}
                  </Text>
                )}
              </View>
            );
          };

          return (
            <View style={styles.participantsContainer}>
              {/* Los que faltan van ARRIBA: son los accionables, a esos se les
                  escribe. Con el evento cerrado dejan de ser "falta" y pasan a
                  ser "no llego", que es el dato que queda para revisar despues. */}
              {faltan.length > 0 && (
                <>
                  <Text style={[styles.participantsTitle, { color: cerrado ? '#B91C1C' : '#B45309' }]}>
                    {cerrado ? `🚫 No llegaron (${faltan.length})` : `⏳ Faltan por entrar (${faltan.length})`}
                  </Text>
                  {faltan.map((a: any, i: number) => fila(a, i, false))}
                </>
              )}

              <Text style={[styles.participantsTitle, faltan.length > 0 ? { marginTop: 18 } : null]}>
                {esVirtualLista ? `🟢 Entraron (${entraron.length})` : `✅ Llegaron (${entraron.length})`}
              </Text>
              {/* Cuantos siguen en el sitio ahora mismo. Solo aparece cuando hay
                  al menos un reporte: antes del primero no habria nada que decir
                  y un "0 en el sitio" seria enganoso. */}
              {(() => {
                const marcas = Object.values(presencia).map(p => p.last_seen_at).filter(Boolean) as string[];
                if (marcas.length === 0) return null;
                const dentro = marcas.filter(v => (Date.now() - new Date(v).getTime()) / 60000 <= 12).length;
                const fuera = marcas.length - dentro;
                const ultima = marcas.map(v => new Date(v).getTime()).sort((x, y) => y - x)[0];
                return (
                  <Text style={{ fontSize: 13, color: '#4B5563', marginTop: 2, marginBottom: 8 }}>
                    <Text style={{ fontWeight: '700', color: '#047857' }}>{dentro}</Text> siguen en el sitio
                    {fuera > 0 ? ` · ${fuera} ya se fueron` : ''}
                    {' · última señal '}
                    {hhmm(new Date(ultima).toISOString())}
                  </Text>
                );
              })()}
              {entraron.length === 0 && (
                <Text style={{ fontSize: 13, color: '#9CA3AF', marginTop: 4 }}>Todavía no ha entrado nadie.</Text>
              )}
              {entraron.map((a: any, i: number) => fila(a, i, true))}
            </View>
          );
        })()}
      </View>
    );
  };

  const renderMatches = () => {
    const selectedEvent = events.find(e => e.id === selectedEventForMatches);
    
    return (
      <View style={styles.listContainer}>
        <Text style={styles.sectionTitle}>Matches y Calificaciones</Text>
        
        {!selectedEventForMatches ? (
          <View style={styles.realtimeInfo}>
            <Text style={styles.realtimeInfoText}>
              Selecciona un evento desde la vista de Eventos para ver los matches y calificaciones
            </Text>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => setCurrentView('events')}
            >
              <Text style={styles.actionButtonText}>Ir a Eventos</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {selectedEvent && (
              <View style={styles.eventInfoSection}>
                <Text style={styles.eventInfoTitle}>
                  {selectedEvent.name || `${selectedEvent.type} - ${selectedEvent.city}`}
                </Text>
                <Text style={styles.eventInfoDetail}>
                  📅 {selectedEvent.date} a las {formatTimeAmPm(selectedEvent.time)}
                </Text>
              </View>
            )}

            {loadingMatches ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={nospiColors.purpleDark} />
                <Text style={styles.loadingText}>Cargando datos...</Text>
              </View>
            ) : (
              <>
                <View style={styles.matchesSection}>
                  <Text style={styles.subsectionTitle}><Text style={{ color: '#880E4F' }}>♥</Text> Matches por Nivel ({eventMatches.length})</Text>
                  {eventMatches.length === 0 ? (
                    <Text style={styles.emptyText}>No hay matches registrados para este evento</Text>
                  ) : (
                    eventMatches.map((match) => {
                      const levelEmoji = match.level === 'divertido' ? '😄' : match.level === 'sensual' ? '😘' : '🔥';
                      const levelText = match.level === 'divertido' ? 'Divertido' : match.level === 'sensual' ? 'Coqueto' : 'Atrevido';
                      
                      return (
                        <View key={match.id} style={styles.matchItem}>
                          <View style={styles.matchHeader}>
                            <Text style={styles.matchLevel}>{levelEmoji} {levelText}</Text>
                            <Text style={styles.matchDate}>
                              {new Date(match.created_at).toLocaleString('es-ES')}
                            </Text>
                          </View>
                          <Text style={styles.matchUsers}>
                            👤 {match.user1?.name || 'Usuario 1'} ↔️ {match.user2?.name || 'Usuario 2'}
                          </Text>
                          <Text style={styles.matchEmails}>
                            📧 {match.user1?.email || 'N/A'} ↔️ {match.user2?.email || 'N/A'}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </View>

                <View style={styles.ratingsSection}>
                  <Text style={styles.subsectionTitle}>⭐ Calificaciones ({eventRatings.length})</Text>
                  {eventRatings.length === 0 ? (
                    <Text style={styles.emptyText}>No hay calificaciones registradas para este evento</Text>
                  ) : (
                    eventRatings.map((rating) => {
                      const stars = '⭐'.repeat(rating.rating);
                      
                      return (
                        <View key={rating.id} style={styles.ratingItem}>
                          <View style={styles.ratingHeader}>
                            <Text style={styles.ratingStars}>{stars} ({rating.rating}/5)</Text>
                            <Text style={styles.ratingDate}>
                              {new Date(rating.created_at).toLocaleString('es-ES')}
                            </Text>
                          </View>
                          <Text style={styles.ratingUsers}>
                            👤 {rating.rater?.name || 'Usuario'} calificó a {rating.rated?.name || 'Usuario'}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </View>
              </>
            )}
          </>
        )}
      </View>
    );
  };

  // Password modal
  if (checkingSession) {
    return (
      <View style={styles.fullScreenContainer}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={nospiColors.purpleDark} />
        </View>
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <View style={styles.fullScreenContainer}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.passwordContainer}>
          <Text style={styles.passwordTitle}>🔐 Panel de Administración</Text>
          <Text style={styles.passwordSubtitle}>Ingresa tu correo y contraseña</Text>
          <TextInput
            style={[styles.passwordInput, { width: '100%', maxWidth: 400 }]}
            placeholder="Correo"
            value={adminEmail}
            onChangeText={setAdminEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <div style={{ position: 'relative', width: '100%', maxWidth: 400 }}>
            <TextInput
              style={[styles.passwordInput, { paddingRight: 48, width: '100%' }]}
              placeholder="Contraseña"
              secureTextEntry={!showLoginPassword}
              value={adminPassword}
              onChangeText={setAdminPassword}
              autoCapitalize="none"
              onSubmitEditing={handleLogin}
            />
            <button
              onClick={() => setShowLoginPassword(p => !p)}
              style={{
                position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)',
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 18, color: '#9CA3AF', padding: 4, lineHeight: 1,
              }}
              type="button"
            >
              {showLoginPassword ? '🙈' : '👁️'}
            </button>
          </div>
          {loginError && (
            <Text style={{ color: '#EF4444', fontSize: 13, marginTop: 10, fontWeight: '600' }}>{loginError}</Text>
          )}
          <TouchableOpacity style={styles.passwordButton} onPress={handleLogin} disabled={loggingIn}>
            <Text style={styles.passwordButtonText}>{loggingIn ? 'Ingresando...' : 'Acceder'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <Text style={styles.backButtonText}>← Volver</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.fullScreenContainer}>
        <Stack.Screen options={{ title: 'Panel de Administración' }} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={nospiColors.purpleDark} />
          <Text style={styles.loadingText}>Cargando datos...</Text>
        </View>
      </View>
    );
  }

  const NAV_ITEMS = ADMIN_NAV_ITEMS as { key: AdminView; icon: string; label: string }[];

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Inject real CSS — StyleSheet can't do position:fixed, 100vh, or media queries */}
      <style dangerouslySetInnerHTML={{ __html: `
        html, body { height: 100%; margin: 0; padding: 0; overflow: hidden; }

        /* SIDEBAR — always position:fixed, independent of any parent */
        .nospi-sidebar {
          position: fixed;
          top: 0; left: 0;
          width: 240px;
          height: 100%;
          background: #6B0F3A;
          display: flex;
          flex-direction: column;
          z-index: 400;
          box-shadow: 4px 0 24px rgba(0,0,0,0.28);
          transition: transform 0.26s cubic-bezier(.4,0,.2,1);
        }
        .nospi-sidebar-hdr {
          display: flex; align-items: center; gap: 12px;
          padding: 28px 20px 22px;
          border-bottom: 1px solid rgba(255,255,255,0.12);
          flex-shrink: 0;
        }
        .nospi-logo {
          width: 42px; height: 42px; border-radius: 12px;
          background: rgba(255,255,255,0.18);
          display: flex; align-items: center; justify-content: center;
          font-size: 22px; font-weight: 700; color: #fff; flex-shrink: 0;
        }
        .nospi-brand { display: flex; flex-direction: column; }
        .nospi-brand-name { font-size: 15px; font-weight: 700; color: #fff; letter-spacing: 3px; }
        .nospi-brand-sub  { font-size: 10px; color: rgba(255,255,255,0.5); letter-spacing: 1.5px; margin-top: 2px; }
        .nospi-nav { flex: 1; padding: 12px 10px; overflow-y: auto; }
        .nospi-nav-btn {
          display: flex; align-items: center; gap: 12px;
          width: 100%; padding: 12px 14px; border-radius: 10px; margin-bottom: 4px;
          background: transparent; border: none; cursor: pointer;
          position: relative; text-align: left; transition: background 0.15s;
          -webkit-tap-highlight-color: transparent;
        }
        .nospi-nav-btn:hover  { background: rgba(255,255,255,0.10); }
        .nospi-nav-btn.active { background: rgba(255,255,255,0.18); }
        .nospi-nav-icon  { font-size: 17px; width: 22px; text-align: center; flex-shrink: 0; }
        .nospi-nav-label { font-size: 14px; font-weight: 600; color: rgba(255,255,255,0.65); flex: 1; }
        .nospi-nav-btn.active .nospi-nav-label { color: #fff; }
        .nospi-nav-dot {
          position: absolute; right: 0; top: 50%; transform: translateY(-50%);
          width: 3px; height: 22px; border-radius: 2px; background: #FF6B9D;
        }
        .nospi-sidebar-ftr {
          padding: 14px 20px; border-top: 1px solid rgba(255,255,255,0.10);
          font-size: 11px; color: rgba(255,255,255,0.3); text-align: center; flex-shrink: 0;
        }

        /* OVERLAY — behind sidebar, above content */
        .nospi-overlay {
          display: none; position: fixed; inset: 0;
          background: rgba(0,0,0,0.55); z-index: 300;
        }
        .nospi-overlay.show { display: block; }

        /* MAIN CONTENT — offset by sidebar width on desktop */
        .nospi-main {
          position: fixed;
          top: 0; left: 240px; right: 0; bottom: 0;
          display: flex; flex-direction: column;
          background: #F3E8FF;
          z-index: 1;
        }
        .nospi-mobile-hdr {
          display: none; flex-direction: row;
          align-items: center; justify-content: space-between;
          background: #6B0F3A; padding: 13px 16px; flex-shrink: 0;
          box-shadow: 0 2px 10px rgba(0,0,0,0.25);
        }
        .nospi-burger {
          width: 40px; height: 40px; border-radius: 8px;
          background: rgba(255,255,255,0.15); border: none;
          font-size: 20px; color: #fff; cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .nospi-mobile-title { font-size: 15px; font-weight: 700; color: #fff; letter-spacing: 2.5px; }
        .nospi-content {
          flex: 1; overflow-y: auto; overflow-x: hidden;
          -webkit-overflow-scrolling: touch;
        }
        .nospi-content-inner {
          padding: 24px; max-width: 1400px;
          margin: 0 auto; width: 100%; box-sizing: border-box;
        }

        /* MOBILE */
        @media (max-width: 767px) {
          .nospi-sidebar { transform: translateX(-240px); }
          .nospi-sidebar.open { transform: translateX(0); }
          .nospi-main { left: 0; }
          .nospi-mobile-hdr { display: flex; }
        }
      ` }} />

      {/* Overlay — closes sidebar on tap */}
      <div className={`nospi-overlay${sidebarOpen ? ' show' : ''}`} onClick={() => setSidebarOpen(false)} />

      {/* SIDEBAR — position:fixed, independent, always on top */}
      <div className={`nospi-sidebar${sidebarOpen ? ' open' : ''}`}>
        <div className="nospi-sidebar-hdr">
          <div className="nospi-logo">N</div>
          <div className="nospi-brand">
            <span className="nospi-brand-name">NOSPI</span>
            <span className="nospi-brand-sub">Admin Panel</span>
          </div>
        </div>
        <div className="nospi-nav">
          {NAV_ITEMS.map(item => (
            <button
              key={item.key}
              className={`nospi-nav-btn${currentView === item.key ? ' active' : ''}`}
              onClick={() => {
                if (item.key === 'questions') loadQuestions();
                if (item.key === 'config') { cargarSalas(); cargarStickers(); }
                if (item.key === 'moderation') { loadGroupChats(); loadChannels(); loadAllDirectConversations(); loadAllMatches(); loadFeedback(); }
                if (item.key === 'subscriptions') loadSubscriptions(); if (item.key === 'promo-codes') { router.push('/admin/promo-codes'); setSidebarOpen(false); return; } if (item.key === 'stats') { router.push('/admin/stats'); setSidebarOpen(false); return; } if (item.key === 'no-shows') { router.push('/admin/no-shows'); setSidebarOpen(false); return; } if (item.key === 'origen') { router.push('/admin/origen'); setSidebarOpen(false); return; } if (item.key === 'negocios') { router.push('/admin/negocios'); setSidebarOpen(false); return; }
                setCurrentView(item.key);
                setSidebarOpen(false);
              }}
            >
              <span className="nospi-nav-icon">{item.icon}</span>
              <span className="nospi-nav-label">{item.label}</span>
              {currentView === item.key && <div className="nospi-nav-dot" />}
            </button>
          ))}
        </div>
        <button
          onClick={handleRefreshAll}
          disabled={refreshing}
          style={{
            margin: '0 12px 8px', padding: '10px 14px', borderRadius: 10,
            background: 'rgba(255,255,255,0.10)', border: 'none', color: '#fff',
            fontSize: 13, fontWeight: 600, cursor: refreshing ? 'default' : 'pointer',
            textAlign: 'left', opacity: refreshing ? 0.6 : 1,
          }}
        >
          {refreshing ? '⏳ Actualizando...' : '🔄 Actualizar datos'}
        </button>
        {lastRefreshAt && !refreshing && (
          <div style={{ margin: '0 12px 8px', fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>
            Actualizado {lastRefreshAt.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
          </div>
        )}
                <button
          onClick={handleLogout}
          style={{
            margin: '0 12px 12px', padding: '10px 14px', borderRadius: 10,
            background: 'rgba(255,255,255,0.10)', border: 'none', color: '#fff',
            fontSize: 13, fontWeight: 600, cursor: 'pointer', textAlign: 'left',
          }}
        >
          🚪 Cerrar sesión
        </button>
<div className="nospi-sidebar-ftr">Nospi © 2025</div>
      </div>

      {/* MAIN — position:fixed offset from sidebar */}
      <div className="nospi-main">
        <div className="nospi-mobile-hdr">
          <button className="nospi-burger" onClick={() => setSidebarOpen(p => !p)}>
            {sidebarOpen ? '✕' : '☰'}
          </button>
          <span className="nospi-mobile-title">NOSPI Admin</span>
          <button
            onClick={handleRefreshAll}
            disabled={refreshing}
            title={lastRefreshAt ? `Ultima actualizacion: ${lastRefreshAt.toLocaleTimeString('es-CO')}` : 'Actualizar datos'}
            style={{
              width: 40, height: 40, borderRadius: 10, border: 'none',
              background: 'transparent', color: '#fff', fontSize: 20,
              cursor: refreshing ? 'default' : 'pointer', opacity: refreshing ? 0.5 : 1,
            }}
          >
            {refreshing ? '⏳' : '🔄'}
          </button>
        </div>
        <div className="nospi-content">
          <div className="nospi-content-inner">
            {currentView === 'dashboard'    && renderDashboard()}
            {currentView === 'events'       && renderEvents()}
            {currentView === 'users'        && renderUsers()}
            {currentView === 'questions'    && renderQuestions()}
            {currentView === 'realtime'     && renderRealtime()}
            {currentView === 'reconciliation' && renderReconciliation()}
            {currentView === 'subscriptions' && renderSubscriptions()}
            {currentView === 'moderation'   && renderModeration()}
            {currentView === 'config'       && renderConfig()}
          </div>
        </div>
      </div>

      {/* NEW: Configuration Modal */}
      <Modal
        visible={showConfigModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowConfigModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.configModalContent}>
            <View style={styles.configModalHeader}>
              <Text style={styles.configModalTitle}>Configuración del Evento</Text>
              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setShowConfigModal(false)}
              >
                <Text style={styles.closeModalButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            {selectedEventForConfig && (
              <>
                <View style={styles.eventInfoSection}>
                  <Text style={styles.eventInfoTitle}>
                    {selectedEventForConfig.name || `${selectedEventForConfig.type} - ${selectedEventForConfig.city}`}
                  </Text>
                  <Text style={styles.eventInfoDetail}>
                    📅 {selectedEventForConfig.date} a las {formatTimeAmPm(selectedEventForConfig.time)}
                  </Text>
                </View>

                <ScrollView style={styles.configActionsContainer}>
                  <TouchableOpacity
                    style={styles.configActionButton}
                    onPress={() => {
                      setShowConfigModal(false);
                      handleViewAttendees(selectedEventForConfig);
                    }}
                  >
                    <Text style={styles.configActionButtonText}>
                      {/* Asistentes REALES (confirmadas + las que ya asistieron),
                          sin contar las canceladas; los cancelados van aparte. */}
                      👥 Ver Asistentes ({appointments.filter(a => a.event_id === selectedEventForConfig.id && a.status !== 'cancelada').length})
                    </Text>
                  </TouchableOpacity>

          <TouchableOpacity
            style={[styles.configActionButton, { backgroundColor: '#8B5CF6' }]}
            onPress={() => {
              setShowConfigModal(false);
              setShowEventChatModal(true);
            }}
          >
            <Text style={styles.configActionButtonText}>💬 Chat del Evento</Text>
          </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.configActionButton, { backgroundColor: '#25D366' }]}
                    onPress={() => {
                      const confirmedForEvent = appointments.filter(
                        a => a.event_id === selectedEventForConfig.id && a.status === 'confirmada' && a.users?.phone
                      );
                      if (confirmedForEvent.length === 0) {
                        window.alert('No hay participantes confirmados con teléfono para este evento');
                        return;
                      }
                      setReminderWhatsAppModal({ list: confirmedForEvent, kind: '48h' });
                    }}
                  >
                    <Text style={styles.configActionButtonText}>📍 Confirmar un día antes</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.configActionButton, { backgroundColor: '#128C7E' }]}
                    onPress={() => {
                      const confirmedForEvent = appointments.filter(
                        a => a.event_id === selectedEventForConfig.id && a.status === 'confirmada' && a.users?.phone
                      );
                      if (confirmedForEvent.length === 0) {
                        window.alert('No hay participantes confirmados con teléfono para este evento');
                        return;
                      }
                      setReminderWhatsAppModal({ list: confirmedForEvent, kind: 'sameday' });
                    }}
                  >
                    <Text style={styles.configActionButtonText}>🎉 Confirmar el Mismo Día</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.configActionButton, { backgroundColor: nospiColors.purpleDark }]}
                    onPress={() => {
                      setAddUserSearchQuery('');
                      setAddUserError(null);
                      setAddUserSuccess(null);
                      setShowConfigModal(false);
                      setShowAddExistingUserModal(true);
                    }}
                    >
                      <Text style={styles.configActionButtonText}>➕ Agregar Usuario Existente</Text>
                  </TouchableOpacity>

                  {selectedEventForConfig.event_status === 'draft' && (
                    <TouchableOpacity
                      style={[styles.configActionButton, { backgroundColor: nospiColors.purpleDark }]}
                      onPress={() => {
                        setShowConfigModal(false);
                        handlePublishEvent(selectedEventForConfig.id);
                      }}
                    >
                      <Text style={styles.configActionButtonText}>✅ Publicar Evento</Text>
                    </TouchableOpacity>
                  )}

                  {/* En videollamada no hay nada que revelar: el acceso se activa
                      solo al guardar el link del Meet (trigger en la base). */}
                  {selectedEventForConfig.event_status === 'published' && !selectedEventForConfig.is_location_revealed && selectedEventForConfig.type !== 'virtual' && (
                    <TouchableOpacity
                      style={[styles.configActionButton, { backgroundColor: '#3B82F6' }]}
                      onPress={() => {
                        setShowConfigModal(false);
                        handleRevealLocation(selectedEventForConfig.id);
                      }}
                    >
                      <Text style={styles.configActionButtonText}>📍 Revelar Ubicación</Text>
                    </TouchableOpacity>
                )}
                {selectedEventForConfig.event_status === 'published' && !selectedEventForConfig.is_full && (
                <TouchableOpacity
                  style={[styles.configActionButton, { backgroundColor: '#EF4444' }]}
                  onPress={() => {
                    setShowConfigModal(false);
                    handleToggleRegistration(selectedEventForConfig.id, true);
                  }}
                  >
                <Text style={styles.configActionButtonText}>🚫 Cerrar Inscripciones</Text>
                </TouchableOpacity>
                )}
                  {selectedEventForConfig.event_status === 'published' && selectedEventForConfig.is_full && (
                <TouchableOpacity
                  style={[styles.configActionButton, { backgroundColor: '#22C55E' }]}
                  onPress={() => {
                    setShowConfigModal(false);
                    handleToggleRegistration(selectedEventForConfig.id, false);
                  }}
                  >
                <Text style={styles.configActionButtonText}>🔓 Abrir Inscripciones</Text>
                </TouchableOpacity>
                )}

                  {selectedEventForConfig.event_status === 'published' && (
                    <TouchableOpacity
                      style={[styles.configActionButton, { backgroundColor: '#F59E0B' }]}
                      onPress={() => {
                        setShowConfigModal(false);
                        handleCloseEvent(selectedEventForConfig.id);
                      }}
                    >
                      <Text style={styles.configActionButtonText}>🔒 Cerrar Evento</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={[styles.configActionButton, { backgroundColor: '#6366F1' }]}
                    onPress={() => {
                      setShowConfigModal(false);
                      openEditEventModal(selectedEventForConfig);
                    }}
                  >
                    <Text style={styles.configActionButtonText}>✏️ Editar Evento</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.configActionButton, { backgroundColor: '#0EA5E9' }]}
                    onPress={() => {
                      setShowConfigModal(false);
                      handleDuplicateEvent(selectedEventForConfig);
                    }}
                  >
                    <Text style={styles.configActionButtonText}>📋 Duplicar Evento</Text>
                  </TouchableOpacity>

                  {/* Los dos sorteos de ESTE evento. Mismos nombres que en la
                      pestaña de Preguntas, para no tener que recordar cuál es
                      cuál según dónde se esté. */}
                  <TouchableOpacity
                    style={[styles.configActionButton, { backgroundColor: '#8B5CF6' }]}
                    onPress={() => handleReshuffleEventQuestions(selectedEventForConfig.id, selectedEventForConfig.name, true)}
                  >
                    <Text style={styles.configActionButtonText}>🎚️ Re-sortear este evento · EQUILIBRADO por categoría</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.configActionButton, { backgroundColor: '#D97706' }]}
                    onPress={() => handleReshuffleEventQuestions(selectedEventForConfig.id, selectedEventForConfig.name, false)}
                  >
                    <Text style={styles.configActionButtonText}>🎲 Re-sortear este evento · AL AZAR, sin categorías</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.configActionButton, { backgroundColor: showEventQuestionsViewer ? nospiColors.purpleDark : '#fff', borderWidth: 1.5, borderColor: nospiColors.purpleDark }]}
                    onPress={toggleEventQuestionsViewer}
                  >
                    <Text style={[styles.configActionButtonText, { color: showEventQuestionsViewer ? '#fff' : nospiColors.purpleDark }]}>
                      👁️ {showEventQuestionsViewer ? 'Ocultar' : 'Ver'} preguntas asignadas
                    </Text>
                  </TouchableOpacity>

                  {showEventQuestionsViewer && (
                    <View style={{ borderWidth: 1, borderColor: '#EEE2E8', borderRadius: 12, padding: 12, marginBottom: 12, backgroundColor: '#fff' }}>
                      <Text style={{ fontSize: 11.5, color: '#8b7480', lineHeight: 17, marginBottom: 10 }}>
                        Esto es lo que realmente quedó guardado para este evento (no el banco global). Las fijadas 📌 salen igual en todos los eventos; el resto vino del último sorteo que le hayas hecho — equilibrado por categoría 🎚️ o al azar 🎲.
                      </Text>
                      {loadingEventAssignedQuestions ? (
                        <ActivityIndicator size="small" color={nospiColors.purpleDark} />
                      ) : eventAssignedQuestions.length === 0 ? (
                        <Text style={{ fontSize: 13, color: '#9CA3AF' }}>
                          Este evento todavía no tiene preguntas guardadas. Usa uno de los dos botones de re-sortear para asignarle preguntas del banco.
                        </Text>
                      ) : (
                        <>
                          {(['divertido', 'sensual', 'atrevido'] as const).map((lvl) => {
                            const lvlQs = eventAssignedQuestions.filter((q) => q.level === lvl);
                            if (lvlQs.length === 0) return null;
                            const lvlLabel = lvl === 'divertido' ? '😄 Divertido' : lvl === 'sensual' ? '😘 Coqueto' : '🔥 Atrevido';
                            return (
                              <View key={lvl} style={{ marginBottom: 12 }}>
                                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#5c0a37', marginBottom: 6 }}>
                                  {lvlLabel} <Text style={{ fontSize: 10, fontWeight: '700', color: '#8b7480', backgroundColor: '#F3E8FF', borderRadius: 999, paddingVertical: 2, paddingHorizontal: 7 }}>{lvlQs.length} preguntas</Text>
                                </Text>
                                {lvlQs.map((q, i) => {
                                  const meta = CATEGORY_META[(q.category as QuestionCategory) || 'opinion'];
                                  return (
                                    <View key={q.id || i} style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#EEE2E8', borderRadius: 9, paddingVertical: 6, paddingHorizontal: 8, marginBottom: 5, backgroundColor: '#fff' }, q.is_pinned && { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
                                      <Text style={{ fontSize: 10, fontWeight: '800', color: '#8b7480', width: 18 }}>#{i + 1}</Text>
                                      <Text style={{ fontSize: 9.5, fontWeight: '800', backgroundColor: meta.bg, color: meta.fg, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>
                                        {meta.short}
                                      </Text>
                                      <Text style={{ fontSize: 12, flex: 1, lineHeight: 17 }}>{q.question_text}</Text>
                                      {(q as any).applies_to === 'virtual' && (
                                        <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#6B21A8', backgroundColor: '#F3E8FF', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>🎥 video</Text>
                                      )}
                                      {q.is_pinned ? (
                                        <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#92400E', backgroundColor: 'rgba(245,158,11,0.25)', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>📌 FIJA</Text>
                                      ) : (
                                        <Text style={{ fontSize: 9.5, fontWeight: '600', color: '#6B7280', backgroundColor: '#F3F4F6', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>🎲 sorteo</Text>
                                      )}
                                    </View>
                                  );
                                })}
                              </View>
                            );
                          })}
                          {/* Resumen de conteos por categoría, sobre TODO el evento (los 3 niveles). */}
                          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', paddingTop: 8, borderTopWidth: 1, borderTopColor: '#EEE2E8', borderStyle: 'dashed' as any }}>
                            {QUESTION_CATEGORIES.map((cat) => {
                              const meta = CATEGORY_META[cat];
                              const count = eventAssignedQuestions.filter((q) => ((q.category as QuestionCategory) || 'opinion') === cat).length;
                              return (
                                <Text key={cat} style={{ fontSize: 10, fontWeight: '800', backgroundColor: meta.bg, color: meta.fg, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 9 }}>
                                  {meta.short}: {count}
                                </Text>
                              );
                            })}
                          </View>
                        </>
                      )}
                    </View>
                  )}

                  <TouchableOpacity
                    style={[styles.configActionButton, { backgroundColor: '#EF4444' }]}
                    onPress={() => {
                      setShowConfigModal(false);
                      handleDeleteEvent(selectedEventForConfig.id);
                    }}
                  >
                    <Text style={styles.configActionButtonText}>🗑️ Eliminar Evento</Text>
                  </TouchableOpacity>
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>
      <Modal
        visible={showEventChatModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEventChatModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.eventChatModalContent}>
            <View style={styles.configModalHeader}>
              <Text style={styles.configModalTitle} numberOfLines={1}>
                💬 Chat de {selectedEventForConfig?.name || 'Evento'}
              </Text>
              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setShowEventChatModal(false)}
              >
                <Text style={styles.closeModalButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.eventChatBody, chatAngosto && styles.eventChatBodyAngosto]}>
              {!(chatAngosto && activeEventConversationId) && (
              <ScrollView style={[styles.eventChatConvList, chatAngosto && styles.eventChatConvListAngosta]}>
                {eventConversationsLoading ? (
                  <Text style={styles.eventChatEmptyText}>Cargando conversaciones...</Text>
                ) : eventConversations.length === 0 ? (
                  <Text style={styles.eventChatEmptyText}>Sin conversaciones todavía</Text>
                ) : (
                  eventConversations.map((conv) => (
                    <TouchableOpacity
                      key={conv.conversation_id}
                      style={[
                        styles.eventChatConvRow,
                        activeEventConversationId === conv.conversation_id && styles.eventChatConvRowActive,
                      ]}
                      onPress={() => setActiveEventConversationId(conv.conversation_id)}
                    >
                      <Text style={styles.eventChatConvIcon}>{conv.conv_type === 'event_group' ? '👥' : '💬'}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.eventChatConvLabel} numberOfLines={1}>
                          {conv.conv_type === 'event_group' ? 'Grupo del evento' : (conv.label || 'Chat 1-1')}
                        </Text>
                        <Text style={styles.eventChatConvPreview} numberOfLines={1}>
                          {conv.last_message || `${conv.message_count} mensajes`}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
              )}

              {!(chatAngosto && !activeEventConversationId) && (
              <View style={[styles.eventChatThread, chatAngosto && styles.eventChatThreadAngosto]}>
                <View style={{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
                  paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#F3F4F6',
                  borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
                }}>
                  {chatAngosto && !!activeEventConversationId ? (
                    <TouchableOpacity onPress={() => setActiveEventConversationId(null)}>
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#880E4F' }}>← Volver a la lista</Text>
                    </TouchableOpacity>
                  ) : <View />}
                </View>
                <ScrollView
                  ref={refChatEvento}
                  onContentSizeChange={() => irAlFinal(refChatEvento)}
                  style={styles.eventChatMessagesScroll}>
                  {eventChatMessagesLoading ? (
                    <Text style={styles.eventChatEmptyText}>Cargando mensajes...</Text>
                  ) : eventChatMessages.length === 0 ? (
                    <Text style={styles.eventChatEmptyText}>Sin mensajes en esta conversación</Text>
                  ) : (
                    eventChatMessages.map((msg) => {
                      const isAdmin = msg.sender_id === '00000000-0000-0000-0000-000000000099';
                      return (
                        <View key={msg.id} style={styles.eventChatMsgRow}>
                          {msg.sender_photo ? (
                            <TouchableOpacity onPress={() => setZoomedPhoto(msg.sender_photo)}><FotoLiviana url={msg.sender_photo} style={styles.eventChatMsgAvatar as any} /></TouchableOpacity>
                          ) : (
                            <View style={[styles.eventChatMsgAvatar, styles.eventChatMsgAvatarPlaceholder]}>
                              <Text style={{ fontSize: 12 }}>{isAdmin ? '📣' : '👤'}</Text>
                            </View>
                          )}
                          <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => abrirMenuMensaje(msg, isAdmin ? 'Equipo Nospi' : (msg.sender_name || 'Participante'))}
                      style={[styles.eventChatMsgBubble, isAdmin && styles.eventChatMsgBubbleAdmin, msg.hidden_at ? { borderWidth: 1, borderColor: '#F59E0B' } : null]}>
                            <Text style={styles.eventChatMsgSender}>{isAdmin ? 'Equipo Nospi (tú)' : msg.sender_name}</Text>
                            {renderChatMedia(msg)}
                            {!!(msg.content || '').trim() && (
                              <Text style={styles.eventChatMsgContent}>{msg.content}</Text>
                            )}
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 3, flexWrap: 'wrap' }}>
                              <Text style={{ fontSize: 10, color: '#9ca3af' }}>{new Date(msg.created_at).toLocaleString('es-CO')}</Text>
                              <TouchableOpacity onPress={() => abrirVistos(msg.id, msg.content || '')}>
                                <Text style={{ fontSize: 10, fontWeight: '700', color: '#880E4F' }}>👁 Ver quién lo vio</Text>
                              </TouchableOpacity>
                            </View>
                          </TouchableOpacity>
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                <View style={styles.eventChatInputBar}>
                  <TextInput
                    style={styles.eventChatInput}
                    placeholder="Escribe como Equipo Nospi..."
                    value={eventChatDraft}
                    onChangeText={setEventChatDraft}
                    multiline
                  />
                  <TouchableOpacity
                    style={[
                      styles.eventChatSendButton,
                      (!eventChatDraft.trim() || !activeEventConversationId || eventChatSending) && styles.eventChatSendButtonDisabled,
                    ]}
                    onPress={handleSendEventChatMessage}
                    disabled={!eventChatDraft.trim() || !activeEventConversationId || eventChatSending}
                  >
                    <Text style={styles.eventChatSendButtonText}>{eventChatSending ? '...' : 'Enviar'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
              )}
            </View>
          </View>
        </View>
      </Modal>
      {/* Menu de un mensaje suelto: sale al hacer clic sobre la burbuja, en
          cualquiera de los chats del panel. Vive en la raiz por lo mismo que
          el de "quien lo vio": se abre desde cuatro pantallas distintas. */}
        <Modal visible={!!menuMensaje} transparent animationType="fade" onRequestClose={() => { setTextoEdicionAdmin(null); setMenuMensaje(null); }}>
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => { if (textoEdicionAdmin === null) setMenuMensaje(null); }}
            style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 20 }}
          >
            <TouchableOpacity activeOpacity={1} style={{ backgroundColor: '#FFFFFF', borderRadius: 16, width: '100%', maxWidth: textoEdicionAdmin !== null ? 640 : 460, overflow: 'hidden' }}>
              {textoEdicionAdmin !== null ? (
                <View style={{ padding: 16 }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: '#1f2937', marginBottom: 10 }}>✏️ Editar mensaje</Text>
                  <TextInput
                    value={textoEdicionAdmin}
                    onChangeText={setTextoEdicionAdmin}
                    multiline
                    autoFocus
                    style={{
                      backgroundColor: '#F9FAFB', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10,
                      padding: 12, fontSize: 14, lineHeight: 20, color: '#1f2937', height: 360, textAlignVertical: 'top',
                    } as any}
                  />
                  <Text style={{ fontSize: 11, color: '#6b7280', marginTop: 6 }}>
                    Se cambia para todos. En el chat queda la marca de editado.
                  </Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
                    <TouchableOpacity onPress={() => setTextoEdicionAdmin(null)} style={{ paddingVertical: 10, paddingHorizontal: 16 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#6b7280' }}>Cancelar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={guardarEdicionAdmin}
                      disabled={guardandoEdicionAdmin}
                      style={{ backgroundColor: '#880E4F', borderRadius: 20, paddingVertical: 10, paddingHorizontal: 20, opacity: guardandoEdicionAdmin ? 0.6 : 1 }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '800', color: '#FFFFFF' }}>{guardandoEdicionAdmin ? 'Guardando…' : 'Guardar'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (<>
              <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: '#E5E7EB' }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#AD1457' }}>
                  {menuMensaje?.autor}{menuMensaje ? ' · ' + fechaCorta(menuMensaje.created_at) : ''}
                </Text>
                <Text numberOfLines={4} style={{ fontSize: 13, color: '#1f2937', marginTop: 5, lineHeight: 18 }}>
                  {menuMensaje?.content || '(sin texto)'}
                </Text>
                {menuMensaje?.hidden && (
                  <Text style={{ fontSize: 11, color: '#B45309', marginTop: 7, fontWeight: '700' }}>
                    🙈 Oculto. Solo lo ven quien lo escribió y los admins.
                  </Text>
                )}
              </View>

              <TouchableOpacity
                onPress={() => {
                  if (menuMensaje) copiarAlPortapapeles(menuMensaje.content || '', 'mensaje');
                  setMenuMensaje(null);
                }}
                style={{ paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' }}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#1f2937' }}>📋 Copiar mensaje</Text>
              </TouchableOpacity>

              {esMensajeDeNospi && !!(menuMensaje?.content || '').trim() && (
                <TouchableOpacity
                  onPress={() => setTextoEdicionAdmin(menuMensaje?.content || '')}
                  style={{ paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' }}
                >
                  <Text style={{ fontSize: 14, fontWeight: '700', color: '#1f2937' }}>✏️ Editar mensaje</Text>
                  <Text style={{ fontSize: 11, color: '#6b7280', marginTop: 3 }}>
                    Corrige el texto para todos. Solo en los mensajes de Nospi.
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={alternarOculto}
                disabled={ocultando}
                style={{ paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#F3F4F6', opacity: ocultando ? 0.5 : 1 }}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: menuMensaje?.hidden ? '#047857' : '#B45309' }}>
                  {ocultando ? '…' : menuMensaje?.hidden ? '👁 Volver a mostrarlo a todos' : '🙈 Ocultar a los demás'}
                </Text>
                <Text style={{ fontSize: 11, color: '#6b7280', marginTop: 3 }}>
                  {menuMensaje?.hidden
                    ? 'Vuelve a verse en el chat para todo el mundo.'
                    : 'Quien lo escribió lo seguirá viendo igual y no se entera.'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={eliminarMensaje}
                disabled={eliminando}
                style={{ paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#F3F4F6', opacity: eliminando ? 0.5 : 1 }}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#B91C1C' }}>
                  {eliminando ? '…' : '🗑 Eliminar mensaje'}
                </Text>
                <Text style={{ fontSize: 11, color: '#6b7280', marginTop: 3 }}>
                  Desaparece para todos, incluida la persona que lo escribió.
                </Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => setMenuMensaje(null)} style={{ paddingVertical: 13, alignItems: 'center' }}>
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#6b7280' }}>Cancelar</Text>
              </TouchableOpacity>
              </>)}
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

      {/* Quién vio el mensaje. Vive AQUI, en la raiz, y no dentro del panel
          de canales: el mismo boton se usa ahora desde grupos, chats privados
          y el chat del evento, y un modal que solo existe mientras se mira la
          pestana de canales no abriria desde ninguno de los otros. */}
        <Modal visible={!!readersModal} transparent animationType="fade" onRequestClose={() => setReadersModal(null)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, width: '100%', maxWidth: 520, maxHeight: '85%', overflow: 'hidden' }}>
              <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: '#E5E7EB' }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#1f2937' }}>👁 Quién vio el mensaje</Text>
                <Text style={{ fontSize: 12, color: '#6B7280', marginTop: 4 }} numberOfLines={2}>
                  “{readersModal?.content || ''}”
                </Text>
                {!readersLoading && !!readersModal && (
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#6B21A8', marginTop: 8 }}>
                    {readersModal.rows.filter((r: any) => r.visto).length} de {readersModal.rows.length} lo vieron
                  </Text>
                )}
                <Text style={{ fontSize: 10.5, color: '#9CA3AF', marginTop: 6, lineHeight: 14 }}>
                  “Visto” = abrió el chat después de que se publicó el mensaje. La app no lleva acuse de recibo por mensaje.
                </Text>
              </View>

              <ScrollView style={{ maxHeight: 380 }}>
                {readersLoading ? (
                  <Text style={{ padding: 20, fontSize: 12.5, color: '#6B7280', textAlign: 'center' }}>Cargando…</Text>
                ) : (readersModal?.rows || []).length === 0 ? (
                  <Text style={{ padding: 20, fontSize: 12.5, color: '#6B7280', textAlign: 'center' }}>Sin participantes.</Text>
                ) : (readersModal?.rows || []).map((r: any) => (
                  <View key={r.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' }}>
                    <Text style={{ fontSize: 15 }}>{r.visto ? '✅' : '⬜'}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: r.visto ? '#1f2937' : '#9CA3AF' }} numberOfLines={1}>{r.name || 'Sin nombre'}</Text>
                      <Text style={{ fontSize: 11, color: '#9CA3AF' }} numberOfLines={1}>{r.phone || r.email || ''}</Text>
                    </View>
                    <Text style={{ fontSize: 10.5, color: '#9CA3AF' }}>
                      {r.visto && r.last_read_at
                        ? new Date(r.last_read_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                        : 'Sin abrir'}
                    </Text>
                  </View>
                ))}
              </ScrollView>

              <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: '#E5E7EB', alignItems: 'flex-end' }}>
                <TouchableOpacity onPress={() => setReadersModal(null)} style={{ backgroundColor: '#880E4F', borderRadius: 10, paddingVertical: 9, paddingHorizontal: 18 }}>
                  <Text style={{ color: '#fff', fontSize: 12.5, fontWeight: '700' }}>Cerrar</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

{/* Lightbox — foto de perfil ampliada (chat global y por evento) */}
      <Modal visible={zoomedPhoto !== null} transparent animationType="fade" onRequestClose={() => setZoomedPhoto(null)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setZoomedPhoto(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', alignItems: 'center', justifyContent: 'center' }}>
          {zoomedPhoto ? <Image source={{ uri: zoomedPhoto }} style={{ width: 340, height: 340, borderRadius: 18 }} resizeMode="contain" /> : null}
          <Text style={{ color: '#fff', marginTop: 16, fontSize: 13 }}>Toca para cerrar</Text>
        </TouchableOpacity>
      </Modal>
{/* Bulk WhatsApp Pending Modal — envío uno por uno, evita que el navegador móvil bloquee varias pestañas a la vez */}
      <Modal
        visible={bulkWhatsAppPending !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setBulkWhatsAppPending(null)}
        >
      
      <View style={styles.modalOverlay}>
      <View style={styles.configModalContent}>
      <View style={styles.configModalHeader}>
      <Text style={styles.configModalTitle}>Enviar Confirmación por WhatsApp</Text>
        <TouchableOpacity style={styles.closeModalButton} onPress={() => setBulkWhatsAppPending(null)}>
          <Text style={styles.closeModalButtonText}>✕</Text>
        </TouchableOpacity>
      </View>
        <Text style={{ paddingHorizontal: 20, paddingTop: 10, color: '#6B7280', fontSize: 13 }}>Toca "Enviar" en cada persona — el navegador móvil solo permite abrir una pestaña de WhatsApp a la vez.</Text>
        <ScrollView style={styles.configActionsContainer}>
          {(bulkWhatsAppPending || []).length === 0 && <Text style={{ padding: 20, color: '#6B7280' }}>✅ Ya se le envió a todos.</Text>}
          {(bulkWhatsAppPending || []).map(a => (
          <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 }}>
            <Text style={{ fontSize: 14, color: '#111827', flex: 1 }}>{a.users?.name}<CoronaPremium userId={a.user_id} /></Text>
            <a href={buildWhatsAppLink(a.users.phone, a.users.name, nombreLargoEvento(a.events), a.events?.date, a.events?.time, (a.events as any)?.type)} target="_blank" rel="noopener noreferrer" onClick={() => { markPurchaseWhatsAppSent(a.id); setBulkWhatsAppPending(prev => (prev || []).filter(x => x.id !== a.id)); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, backgroundColor: '#25D366', color: 'white', textDecoration: 'none', padding: '6px 14px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>💬 Enviar</a>
          </View>))}
        </ScrollView>
      </View>
      </View>
      </Modal>
      {/* Bulk Declined Payments WhatsApp Modal — envío uno por uno, mismo motivo que el anterior */}
      <Modal
        visible={bulkDeclinedPending !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setBulkDeclinedPending(null)}
        >
      
      <View style={styles.modalOverlay}>
      <View style={styles.configModalContent}>
      <View style={styles.configModalHeader}>
      <Text style={styles.configModalTitle}>Enviar WhatsApp a Pagos Declinados</Text>
        <TouchableOpacity style={styles.closeModalButton} onPress={() => setBulkDeclinedPending(null)}>
          <Text style={styles.closeModalButtonText}>✕</Text>
        </TouchableOpacity>
      </View>
        <Text style={{ paddingHorizontal: 20, paddingTop: 10, color: '#6B7280', fontSize: 13 }}>Toca "Enviar" en cada persona — el navegador móvil solo permite abrir una pestaña de WhatsApp a la vez.</Text>
        <ScrollView style={styles.configActionsContainer}>
          {(bulkDeclinedPending || []).length === 0 && <Text style={{ padding: 20, color: '#6B7280' }}>✅ Ya se le envió a todos.</Text>}
          {(bulkDeclinedPending || []).map((p: any) => (
          <View key={`${p.user_id}_${p.event_id}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 }}>
            <Text style={{ fontSize: 14, color: '#111827', flex: 1 }}>{p.user_name}<CoronaPremium userId={p.user_id} /></Text>
            <a href={buildDeclinedPaymentWhatsAppLink(p.user_phone, p.user_name, p.event_name, p.event_date, p.event_time)} target="_blank" rel="noopener noreferrer" onClick={() => { markDeclinedWhatsAppSent(p.user_id, p.event_id); setBulkDeclinedPending(prev => (prev || []).filter(x => !(x.user_id === p.user_id && x.event_id === p.event_id))); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, backgroundColor: '#25D366', color: 'white', textDecoration: 'none', padding: '6px 14px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>💬 Enviar</a>
          </View>))}
        </ScrollView>
      </View>
      </View>
      </Modal>
      {/* Event Reminder WhatsApp Modal — envío uno por uno, mismo motivo que el anterior */}
      <Modal
        visible={reminderWhatsAppModal !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setReminderWhatsAppModal(null)}
        >
      
      <View style={styles.modalOverlay}>
      <View style={styles.configModalContent}>
      <View style={styles.configModalHeader}>
      <Text style={styles.configModalTitle}>{reminderWhatsAppModal?.kind === '48h' ? 'Recordatorio Un Día Antes' : 'Mensaje del Día del Evento'}</Text>
      <TouchableOpacity style={styles.closeModalButton} onPress={() => setReminderWhatsAppModal(null)}>
      <Text style={styles.closeModalButtonText}>✕</Text>
      </TouchableOpacity>
      </View>
      <Text style={{ paddingHorizontal: 20, paddingTop: 10, color: '#6B7280', fontSize: 13 }}>Toca "Enviar" en cada persona — el navegador móvil solo permite abrir una pestaña de WhatsApp a la vez. Puedes volver a enviar cuando quieras, aunque ya aparezca como enviado.</Text>
      <ScrollView style={styles.configActionsContainer}>
        {(reminderWhatsAppModal?.list || []).length === 0 && <Text style={{ padding: 20, color: '#6B7280' }}>No hay participantes confirmados con teléfono para este evento.</Text>}
        {(reminderWhatsAppModal?.list || []).map(a => {
          const field = reminderWhatsAppModal?.kind === '48h' ? 'reminder_48h_sent_at' : 'sameday_reminder_sent_at';
          const liveAppointment = appointments.find(x => x.id === a.id) || a;
          const sentAtValue = field === 'reminder_48h_sent_at' ? liveAppointment.reminder_48h_sent_at : liveAppointment.sameday_reminder_sent_at;
          const alreadySent = !!sentAtValue;
          return (
          <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, color: '#111827', flex: 1 }}>{a.users?.name}<CoronaPremium userId={a.user_id} /></Text>
          <a href={buildReminderLinkForModal(a)} target="_blank" rel="noopener noreferrer" onClick={() => {
            const sentAt = new Date().toISOString();
            setAppointments(prev => prev.map(x => x.id === a.id ? { ...x, [field]: sentAt } : x));
            supabase.from('appointments').update({ [field]: sentAt }).eq('id', a.id).then(({ error }) => {
              if (error) console.error('Error marcando recordatorio como enviado:', error);
            });
          }} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, backgroundColor: alreadySent ? '#9CA3AF' : '#25D366', color: 'white', textDecoration: 'none', padding: '6px 14px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>{alreadySent ? '✅ Enviado' : '💬 Enviar'}</a>
          </View>);})}
      </ScrollView>
      </View>
      </View>
      </Modal>
      {/* Attendees Modal */}
      <Modal
        visible={showAttendeesModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAttendeesModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.attendeesModalContent}>
            <View style={styles.attendeesModalHeader}>
              <Text style={styles.attendeesModalTitle}>
                Asistentes del Evento
              </Text>
              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setShowAttendeesModal(false)}
              >
                <Text style={styles.closeModalButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            {selectedEventForAttendees && (
              <View style={styles.eventInfoSection}>
                <Text style={styles.eventInfoTitle}>{selectedEventForAttendees.name || `${selectedEventForAttendees.type} - ${selectedEventForAttendees.city}`}</Text>
                <Text style={styles.eventInfoDetail}>Fecha: {selectedEventForAttendees.date} a las {formatTimeAmPm(selectedEventForAttendees.time)}</Text>
                <Text style={styles.eventInfoDetail}>Total registrados: {eventAttendees.length}</Text>
                {/* Edades por genero: para ver de un vistazo si el grupo encaja
                    antes de armarlo. Los cancelados no cuentan. */}
                {renderResumenEdades(
                  eventAttendees
                    .filter((a: any) => a.status !== 'cancelada')
                    .map((a: any) => ({
                      gender: a.users?.gender,
                      age: a.users?.age,
                      appointmentId: a.id,
                      name: a.users?.name,
                    })),
                  (p) => irAlAsistente(p.appointmentId)
                )}
              </View>
            )}

            {/* Solapas. Solo aparecen si hay cancelados: si nadie cancelo, la
                pantalla se ve exactamente como antes. */}
            {!loadingAttendees && eventCancelled.length > 0 && (
              <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingBottom: 10 }}>
                {([
                  ['confirmados', `Confirmados (${eventAttendees.length})`],
                  ['cancelados', `Cancelados (${eventCancelled.length})`],
                ] as ['confirmados' | 'cancelados', string][]).map(([k, label]) => (
                  <TouchableOpacity
                    key={k}
                    onPress={() => { setAttendeesTab(k); setAttendeeSearch(''); }}
                    style={{
                      paddingVertical: 7, paddingHorizontal: 14, borderRadius: 20,
                      backgroundColor: attendeesTab === k ? nospiColors.purpleDark : '#F3F4F6',
                    }}
                  >
                    <Text style={{
                      fontSize: 13, fontWeight: '700',
                      color: attendeesTab === k ? '#FFFFFF' : '#4B5563',
                    }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {attendeesTab === 'cancelados' ? (
              <ScrollView style={styles.attendeesList}>
                {eventCancelled.map((c, i) => (
                  <View key={c.id} style={[styles.attendeeItem, { borderLeftWidth: 3, borderLeftColor: '#EF4444' }]}>
                    <View style={styles.attendeeHeader}>
                      <Text style={styles.attendeeNumber}>#{i + 1}</Text>
                      <Text style={styles.attendeeName}>{c.users.name}<CoronaPremium userId={c.user_id} /></Text>
                    </View>
                    <Text style={styles.attendeeDetail}>
                      👤 {c.users.gender === 'hombre' ? 'Hombre' : c.users.gender === 'mujer' ? 'Mujer' : 'No especificado'}
                      {c.users.age ? ` · ${c.users.age} años` : ''}
                      {c.users.age_range_min ? ` · pedía ${c.users.age_range_min}-${c.users.age_range_max}` : ''}
                    </Text>
                    <Text style={styles.attendeeDetail}>
                      🚫 Canceló: {c.cancelled_at
                        ? new Date(c.cancelled_at).toLocaleString('es-CO', {
                            day: '2-digit', month: 'short', year: 'numeric',
                            hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' })
                        : 'sin fecha — canceló antes de que se empezara a guardar'}
                    </Text>
                    <Text style={styles.attendeeDetail}>
                      📝 Se había inscrito: {c.created_at
                        ? new Date(c.created_at).toLocaleDateString('es-CO', {
                            day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Bogota' })
                        : '—'}
                    </Text>
                    {c.users.phone && (
                      <Text style={styles.attendeeDetail}>📱 {c.users.phone}</Text>
                    )}
                  </View>
                ))}
              </ScrollView>
            ) : (
            <>

            {!loadingAttendees && eventAttendees.length > 0 && (
              <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}>
                <TextInput
                  style={{
                    borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10,
                    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14,
                    backgroundColor: '#FFFFFF', color: '#111827',
                  }}
                  placeholder="🔎 Buscar por nombre, correo o celular…"
                  placeholderTextColor="#9CA3AF"
                  value={attendeeSearch}
                  onChangeText={setAttendeeSearch}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            )}

            {loadingAttendees ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={nospiColors.purpleDark} />
                <Text style={styles.loadingText}>Cargando asistentes...</Text>
              </View>
            ) : eventAttendees.length === 0 ? (
              <View style={styles.emptyAttendeesContainer}>
                <Text style={styles.emptyAttendeesText}>No hay usuarios registrados en este evento aún</Text>
              </View>
            ) : (() => {
              // Filtra por nombre (sin acentos), correo, o celular (por dígitos).
              const normed = (s: string | null | undefined) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
              const raw = normed(attendeeSearch);
              const rawDigits = raw.replace(/\D/g, '');
              const filteredAttendees = raw
                ? eventAttendees.filter((a) => {
                    const name = normed(a.users.name);
                    const email = (a.users.email || '').toLowerCase();
                    const phoneDigits = (a.users.phone || '').replace(/\D/g, '');
                    return name.includes(raw) || email.includes(raw) || (rawDigits.length > 0 && phoneDigits.includes(rawDigits));
                  })
                : eventAttendees;
              if (filteredAttendees.length === 0) {
                return (
                  <View style={styles.emptyAttendeesContainer}>
                    <Text style={styles.emptyAttendeesText}>Sin resultados para "{attendeeSearch}"</Text>
                  </View>
                );
              }
              return (
              <ScrollView style={styles.attendeesList}>
                {filteredAttendees.map((attendee, index) => {
                  const statusColor = attendee.status === 'confirmed' ? '#10B981' : '#F59E0B';
                  const paymentColor = attendee.payment_status === 'paid' ? '#10B981' : '#EF4444';
                  const interestedInText = attendee.users.interested_in === 'hombres' ? 'Hombres' : attendee.users.interested_in === 'mujeres' ? 'Mujeres' : attendee.users.interested_in === 'ambos' ? 'Ambos' : 'No especificado';
                  const genderText = attendee.users.gender === 'hombre' ? 'Hombre' : attendee.users.gender === 'mujer' ? 'Mujer' : 'No especificado';
                  
                  // Calculate age range preference display
                  const ageRangeMin = attendee.users.age_range_min || 18;
                  const ageRangeMax = attendee.users.age_range_max || 99;
                  const ageRangeText = `${ageRangeMin} - ${ageRangeMax} años`;
                  // Que respondio si el grupo no cae en el rango que pidio.
                  // Se reusa la misma etiqueta de la tabla de Usuarios para no
                  // tener dos formas de decir lo mismo en el panel.
                  const afines = etiquetaAfines(
                    (attendee.users as any).age_range_fallback,
                    (attendee.users as any).created_at || null
                  );
                  const resaltado = asistenteResaltado === attendee.id;

                  return (
                    <View
                      key={attendee.id}
                      nativeID={`asistente-${attendee.id}`}
                      style={[
                        styles.attendeeItem,
                        resaltado && {
                          borderWidth: 2, borderColor: nospiColors.purpleDark,
                          backgroundColor: '#F5F0FF',
                        },
                      ]}
                    >
                      <View style={styles.attendeeHeader}>
                        <Text style={styles.attendeeNumber}>#{index + 1}</Text>
                        <Text style={styles.attendeeName}>{attendee.users.name}<CoronaPremium userId={attendee.user_id} /></Text>
                        <TouchableOpacity
                          style={styles.sacarConSaldoButton}
                          onPress={() => handleSacarAsistente(attendee.id, attendee.users.name, 'saldo')}
                        >
                          <Text style={styles.sacarButtonText}>💸 Sacar y devolver</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.sacarSinSaldoButton}
                          onPress={() => handleSacarAsistente(attendee.id, attendee.users.name, 'silencio')}
                        >
                          <Text style={styles.sacarButtonText}>🔇 Sacar sin avisar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.sacarAmonestarButton}
                          onPress={() => handleSacarAsistente(attendee.id, attendee.users.name, 'amonestar')}
                        >
                          <Text style={styles.sacarButtonText}>⚠️ Sacar y amonestar</Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={styles.attendeeDetail}>📧 {attendee.users.email}</Text>
                      <Text style={styles.attendeeDetail}>
                        📝 Se inscribió: {attendee.created_at
                          ? new Date(attendee.created_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                          : '—'}
                      </Text>
                      <Text style={styles.attendeeDetail}>📱 {attendee.users.phone}</Text>
                      {ciudadNoCoincide(selectedEventForAttendees, attendee.users.city) ? (
                        <Text style={[styles.attendeeDetail, { color: '#B91C1C', fontWeight: '700' }]}>
                          ⚠️ {attendee.users.city}, {attendee.users.country} — no es la ciudad de este evento ({textoCiudadesEvento(selectedEventForAttendees as Event)})
                        </Text>
                      ) : (
                        <Text style={styles.attendeeDetail}>📍 {attendee.users.city}, {attendee.users.country}</Text>
                      )}
                      <Text style={styles.attendeeDetail}>👤 Género: {genderText}</Text>
                      <Text style={styles.attendeeDetail}>💝 Interesado en: {interestedInText}</Text>
                      {attendee.users.age && <Text style={styles.attendeeDetail}>🎂 Edad: {attendee.users.age} años</Text>}
                      <View style={styles.ageRangeHighlight}>
                        <Text style={styles.ageRangeLabel}>🎯 Rango de edad preferido:</Text>
                        <Text style={styles.ageRangeValue}>{ageRangeText}</Text>
                        {afines !== '' && (
                          <Text style={{
                            marginTop: 4, fontSize: 12.5, fontWeight: '700',
                            color: afines === 'Asiste igual' ? '#15803D'
                              : afines === 'Aplaza' ? '#B45309' : '#9CA3AF',
                          }}>
                            {afines === 'Asiste igual'
                              ? '✓ Si el grupo no encaja, asiste igual'
                              : afines === 'Aplaza'
                              ? '⚠ Si el grupo no encaja, prefiere aplazar'
                              : '· No respondió si asiste cuando el grupo no encaja'}
                          </Text>
                        )}
                      </View>
                      <View style={styles.attendeeStatusRow}>
                        <View style={[styles.statusBadge, { backgroundColor: statusColor }]}>
                          <Text style={styles.statusBadgeText}>{attendee.status}</Text>
                        </View>
                        <View style={[styles.statusBadge, { backgroundColor: paymentColor }]}>
                          <Text style={styles.statusBadgeText}>
                            {attendee.payment_status === 'paid' ? 'Pagado' : 'Pendiente'}
                          </Text>
                        </View>
                      </View>
                      {attendee.users.phone && (
                        <a
                          href={buildWhatsAppLink(
                            attendee.users.phone,
                            attendee.users.name,
                            nombreLargoEvento(selectedEventForAttendees),
                            selectedEventForAttendees?.date,
                            selectedEventForAttendees?.time,
                            selectedEventForAttendees?.type
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => markPurchaseWhatsAppSent(attendee.id)}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                            backgroundColor: attendee.purchase_whatsapp_sent_at ? '#9CA3AF' : '#25D366', color: 'white', textDecoration: 'none',
                            padding: '10px 16px', borderRadius: 10, fontSize: 14, fontWeight: 700,
                            marginTop: 8,
                          }}
                        >
                          {attendee.purchase_whatsapp_sent_at ? '✅ WhatsApp Enviado' : '💬 Enviar WhatsApp'}
                        </a>
                      )}
                      <TouchableOpacity
                        style={[styles.moveAttendeeButton, { backgroundColor: '#EDE9FE', marginTop: 8 }]}
                        onPress={() => handleOpenEditUser(attendee.users)}
                      >
                        <Text style={[styles.moveAttendeeButtonText, { color: '#6B21A8' }]}>✏️ Editar Usuario</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.moveAttendeeButton}
                        onPress={() => handleOpenMoveAttendeeModal(attendee)}
                      >
                        <Text style={styles.moveAttendeeButtonText}>🔄 Mover a Otro Evento</Text>
                      </TouchableOpacity>
                      {/* Si la persona ya confirmo su llegada (en el evento o
                          desde aqui), el boton queda deshabilitado y solo
                          informa, para no volver a confirmar por error. */}
                      <TouchableOpacity
                        style={[
                          styles.moveAttendeeButton,
                          { backgroundColor: attendee.location_confirmed ? '#F3F4F6' : '#DCFCE7', marginTop: 8 },
                        ]}
                        disabled={!!attendee.location_confirmed || confirmingArrivalId === attendee.id}
                        onPress={() => handleConfirmArrival(attendee.event_id, attendee.user_id, attendee.id)}
                      >
                        <Text style={[
                          styles.moveAttendeeButtonText,
                          { color: attendee.location_confirmed ? '#6B7280' : '#166534' },
                        ]}>
                          {attendee.location_confirmed
                            ? `✅ Llegada confirmada${attendee.checked_in_at ? ` · ${new Date(attendee.checked_in_at).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}` : ''}`
                            : confirmingArrivalId === attendee.id ? '⏳ Confirmando...' : '✅ Confirmar llegada'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </ScrollView>
              );
            })()}
            </>
            )}
          </View>
        </View>
      </Modal>

      {/* Event Creation/Edit Modal */}
      <Modal
        visible={showEventModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEventModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.eventModalContent}>
            <View style={styles.eventModalHeader}>
              <Text style={styles.eventModalTitle}>
                {editingEventId ? 'Editar Evento' : 'Crear Nuevo Evento'}
              </Text>
              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setShowEventModal(false)}
              >
                <Text style={styles.closeModalButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.eventModalBody}>
              <Text style={styles.inputLabel}>Nombre del Evento *</Text>
              <TextInput
                style={styles.input}
                placeholder="Ej: Noche de Solteros"
                value={eventForm.name}
                onChangeText={(text) => setEventForm({ ...eventForm, name: text })}
              />

              {/* En la tarjeta de la app caben dos renglones. Este campo
                  decide DONDE parte un nombre largo, en vez de dejar que se
                  corte solo en cualquier parte. Si se deja vacio, el espacio
                  queda reservado igual y todas las tarjetas miden lo mismo. */}
              <Text style={styles.inputLabel}>Segundo renglón (opcional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Ej: con gente de todo el país"
                value={eventForm.subtitulo}
                onChangeText={(text) => setEventForm({ ...eventForm, subtitulo: text })}
              />
              <Text style={{ fontSize: 12.5, lineHeight: 18, color: '#6B7280', marginTop: -10, marginBottom: 16 }}>
                {(() => {
                  const CABEN = 26;
                  const n = eventForm.name.trim();
                  const seg = eventForm.subtitulo.trim();
                  if (seg && n.length > CABEN) return `El nombre se va a cortar en el celular (${n.length} de ${CABEN}). Pasa parte al segundo renglón.`;
                  if (seg && seg.length > CABEN) return `El segundo renglón se va a cortar (${seg.length} de ${CABEN}). Acórtalo un poco.`;
                  if (!seg && n.length > CABEN * 2) return 'Muy largo incluso para dos renglones.';
                  if (!seg && n.length > CABEN) return 'Se parte solo en dos renglones. Usa el segundo renglón si quieres decidir dónde.';
                  return 'Cabe completo en la tarjeta.';
                })()}
              </Text>

              {/* El ingles lo llena solo el traductor (edge function
                  traducir-contenido). Estos campos son para los eventos con
                  nombre propio, donde la gracia esta en el nombre: "Sala de
                  Despecho" traducido deja de ser un nombre. Lo que se escriba
                  aqui queda marcado y el traductor no lo vuelve a tocar. */}
              <Text style={styles.inputLabel}>
                Nombre en inglés{' '}
                <Text style={{ fontWeight: '600', fontSize: 12, color: eventForm.name_en.trim() ? '#0f8a5f' : '#9CA3AF' }}>
                  {eventForm.name_en.trim() ? '· escrito a mano' : '· lo pone el traductor'}
                </Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder="Se llena solo. Escríbelo si quieres otro."
                value={eventForm.name_en}
                onChangeText={(text) => setEventForm({ ...eventForm, name_en: text })}
              />
              <Text style={{ fontSize: 12.5, lineHeight: 18, color: '#6B7280', marginTop: -10, marginBottom: 16 }}>
                {eventForm.name_en.trim()
                  ? 'El traductor no va a tocar esto aunque cambies el nombre en español. Bórralo para que vuelva a llenarse solo.'
                  : 'Vacío: se traduce solo cada vez que cambies el nombre en español.'}
              </Text>

              <Text style={styles.inputLabel}>¿A quién le aparece? *</Text>
              {/* Antes esto era un campo de texto libre con placeholder "Ej:
                  Bogotá", y por eso entraron "Medellin" sin tilde y "Medellín"
                  con tilde como dos ciudades distintas. Ahora sale de la misma
                  lista que ve la persona al registrarse.

                  "Todo el país" NO se guarda como las 1.122 ciudades una por
                  una: es una marca aparte. Asi, quien viva en un municipio que
                  ni esta en la lista igual ve los eventos nacionales. */}
              <div style={{ border: '1px solid #E0E0E0', borderRadius: 12, padding: 12, marginBottom: 16, background: '#FFF' }}>

                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', padding: '10px 12px', borderRadius: 10, border: eventForm.nacional ? '2px solid #880E4F' : '1px solid #E5E7EB', background: eventForm.nacional ? '#FCE4EC' : '#FFF' }}>
                  <input
                    type="checkbox"
                    checked={eventForm.nacional}
                    onChange={(e) => {
                      setEventForm({ ...eventForm, nacional: e.target.checked });
                      setCityPickerOpen(false);
                    }}
                    style={{ width: 18, height: 18, marginTop: 2, accentColor: '#880E4F', cursor: 'pointer' }}
                  />
                  <span>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: '#111827' }}>Todo el país</span>
                    <span style={{ display: 'block', fontSize: 12.5, color: '#6B4A58', marginTop: 2 }}>
                      Le aparece a cualquier persona, viva donde viva. No hay que marcar ciudades.
                    </span>
                  </span>
                </label>

                {/* Esconder la ciudad es SOLO cosmetico: no cambia a quien le
                    aparece el evento (eso lo deciden "Todo el país" y la lista
                    de ciudades). Sirve para los eventos de todo el país, donde
                    mostrar una ciudad confunde. */}
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', padding: '10px 12px', borderRadius: 10, marginTop: 10, border: eventForm.ocultar_ciudad ? '2px solid #0F766E' : '1px solid #E5E7EB', background: eventForm.ocultar_ciudad ? '#E6F4F1' : '#FFF' }}>
                  <input
                    type="checkbox"
                    checked={eventForm.ocultar_ciudad}
                    onChange={(e) => setEventForm({ ...eventForm, ocultar_ciudad: e.target.checked })}
                    style={{ width: 18, height: 18, marginTop: 2, accentColor: '#0F766E', cursor: 'pointer' }}
                  />
                  <span>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: '#111827' }}>Ocultar la ciudad</span>
                    <span style={{ display: 'block', fontSize: 12.5, color: '#4B5563', marginTop: 2 }}>
                      En la app no se muestra la ciudad de este evento, ni en la tarjeta de la lista ni en el detalle.
                      No cambia a quién le aparece: eso lo sigue decidiendo lo de arriba.
                    </span>
                  </span>
                </label>

                {!eventForm.nacional && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#880E4F', letterSpacing: 0.4, marginBottom: 7 }}>O ESCOGE CIUDADES</div>

                    <div style={{ border: '2px solid #880E4F', borderRadius: 10, padding: 9, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', minHeight: 28 }}>
                      {eventForm.cities.map((c) => (
                        <span key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#FCE4EC', borderRadius: 999, padding: '5px 6px 5px 12px', fontSize: 13.5, fontWeight: 700, color: '#880E4F' }}>
                          {c}
                          <button
                            type="button"
                            onClick={() => toggleCiudadEvento(c)}
                            aria-label={`Quitar ${c}`}
                            style={{ width: 19, height: 19, border: 0, borderRadius: 999, background: '#F8BBD9', color: '#880E4F', cursor: 'pointer', fontSize: 13, lineHeight: '19px', padding: 0 }}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      {eventForm.cities.length === 0 && (
                        <span style={{ fontSize: 13.5, color: '#9CA3AF', padding: '5px 4px' }}>Ninguna ciudad marcada todavía</span>
                      )}
                      <button
                        type="button"
                        onClick={() => { setCityPickerSearch(''); setCityPickerOpen((v) => !v); }}
                        style={{ border: '1px dashed #880E4F', background: '#FFF', borderRadius: 999, padding: '5px 13px', fontSize: 13, fontWeight: 700, color: '#880E4F', cursor: 'pointer' }}
                      >
                        {cityPickerOpen ? 'Cerrar lista' : '+ Agregar ciudad'}
                      </button>
                    </div>

                    {cityPickerOpen && (
                      <div style={{ marginTop: 9, border: '1px solid #D1D5DB', borderRadius: 12, overflow: 'hidden', background: '#FFF' }}>
                        <div style={{ padding: '10px 12px', borderBottom: '1px solid #F3F4F6', display: 'flex', gap: 8, alignItems: 'center' }}>
                          <input
                            value={cityPickerSearch}
                            onChange={(e) => setCityPickerSearch(e.target.value)}
                            placeholder="Busca ciudad o municipio (Envigado, Ipiales…)"
                            style={{ flex: 1, border: 0, outline: 'none', fontSize: 14.5, color: '#111827', background: 'transparent' }}
                          />
                          <span style={{ fontSize: 12, color: '#6B7280' }}>{eventForm.cities.length} marcadas</span>
                        </div>
                        <div style={{ maxHeight: 240, overflowY: 'auto', padding: 5 }}>
                          {buscarCiudades(cityPickerSearch).map(({ ciudad, via }) => {
                            const marcada = eventForm.cities.includes(ciudad.nombre);
                            return (
                              <label
                                key={ciudad.nombre}
                                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 8, cursor: 'pointer', background: marcada ? '#FCE4EC' : '#FFF' }}
                              >
                                <input
                                  type="checkbox"
                                  checked={marcada}
                                  onChange={() => toggleCiudadEvento(ciudad.nombre)}
                                  style={{ width: 17, height: 17, accentColor: '#880E4F', cursor: 'pointer' }}
                                />
                                <span style={{ flex: 1, fontSize: 14.5, fontWeight: marcada ? 700 : 500, color: '#111827' }}>{ciudad.nombre}</span>
                                <span style={{ fontSize: 12, color: '#9CA3AF' }}>{via ? `Incluye ${via}` : ciudad.departamento}</span>
                              </label>
                            );
                          })}
                          {buscarCiudades(cityPickerSearch).length === 0 && (
                            <div style={{ padding: '18px 12px', textAlign: 'center', fontSize: 13.5, color: '#6B7280' }}>No encontramos esa ciudad</div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 8, padding: '10px 12px', borderTop: '1px solid #F3F4F6', background: '#F9FAFB' }}>
                          <button
                            type="button"
                            onClick={() => setEventForm({ ...eventForm, cities: [] })}
                            style={{ border: '1px solid #D1D5DB', background: '#FFF', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 600, color: '#374151', cursor: 'pointer' }}
                          >
                            Quitar todas
                          </button>
                          <span style={{ flex: 1 }} />
                          <button
                            type="button"
                            onClick={() => setCityPickerOpen(false)}
                            style={{ border: 0, background: '#880E4F', borderRadius: 8, padding: '8px 18px', fontSize: 13, fontWeight: 700, color: '#FFF', cursor: 'pointer' }}
                          >
                            Listo
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div style={{ fontSize: 12.5, lineHeight: 1.5, color: '#6B4A58', marginTop: 10 }}>
                  {eventForm.nacional
                    ? 'Le aparece a cualquier persona del país. Es un solo evento y un solo grupo: todos entran al mismo cupo y al mismo chat.'
                    : eventForm.cities.length === 0
                      ? 'Sin ciudades marcadas el evento no le aparece a nadie.'
                      : eventForm.cities.length === 1
                        ? `Le aparece solo a quien tenga ${eventForm.cities[0]} en su perfil. Nadie de otra ciudad lo ve, ni siquiera si es videollamada.`
                        : `Le aparece a quien tenga ${textoCiudadesEvento({ cities: eventForm.cities })} en su perfil. Es un solo evento: todos entran al mismo cupo y al mismo grupo.`}
                </div>
              </div>

              <Text style={styles.inputLabel}>Descripción</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Describe el evento..."
                value={eventForm.description}
                onChangeText={(text) => setEventForm({ ...eventForm, description: text })}
                multiline
                numberOfLines={4}
              />

              {/* Condicion del lugar que hay que aceptar ANTES de reservar.
                  Si tiene texto, en la pantalla del evento sale una casilla que
                  bloquea el boton hasta marcarla, y la aceptacion queda
                  registrada en la cita (waiver_accepted_at) igual que la de una
                  caminata. Vacio = no sale nada.
                  Va por EVENTO y no por tipo justamente para no ponersela a
                  todos los bares cuando el del consumo minimo es solo uno. */}
              <Text style={styles.inputLabel}>
                Aviso que hay que aceptar{' '}
                <Text style={{ fontWeight: '600', fontSize: 12, color: eventForm.aviso_consumo.trim() ? '#B45309' : '#9CA3AF' }}>
                  {eventForm.aviso_consumo.trim() ? '· sale una casilla obligatoria' : '· opcional, solo si el sitio pone una condición'}
                </Text>
              </Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Ej: Entiendo que este lugar tiene un consumo mínimo de $150.000 por persona, aparte de mi cupo en Nospi."
                value={eventForm.aviso_consumo}
                onChangeText={(text) => setEventForm({ ...eventForm, aviso_consumo: text })}
                multiline
                numberOfLines={3}
              />

              <Text style={styles.inputLabel}>
                Ese aviso en inglés{' '}
                <Text style={{ fontWeight: '600', fontSize: 12, color: '#9CA3AF' }}>
                  · se escribe a mano; si falta se muestra el de español
                </Text>
              </Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Same warning in English"
                value={eventForm.aviso_consumo_en}
                onChangeText={(text) => setEventForm({ ...eventForm, aviso_consumo_en: text })}
                multiline
                numberOfLines={3}
              />


              <Text style={styles.inputLabel}>
                Descripción en inglés{' '}
                <Text style={{ fontWeight: '600', fontSize: 12, color: eventForm.description_en.trim() ? '#0f8a5f' : '#9CA3AF' }}>
                  {eventForm.description_en.trim() ? '· escrita a mano' : '· la pone el traductor'}
                </Text>
              </Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Se llena sola. Escríbela si quieres otra."
                value={eventForm.description_en}
                onChangeText={(text) => setEventForm({ ...eventForm, description_en: text })}
                multiline
                numberOfLines={4}
              />
              <Text style={{ fontSize: 12.5, lineHeight: 18, color: '#6B7280', marginTop: -10, marginBottom: 16 }}>
                {eventForm.description_en.trim()
                  ? 'El traductor no va a tocar esto aunque cambies la descripción en español. Bórrala para que vuelva a llenarse sola.'
                  : 'Vacía: se traduce sola cada vez que cambies la descripción en español.'}
              </Text>

              {/* Un evento de videollamada no tiene lugar que llenar ni GPS
                  que verificar: toda esa sección se reemplaza por el link. */}
              <Text style={styles.inputLabel}>Tipo de Evento *</Text>
              <select
                style={{
                  backgroundColor: '#F5F5F5',
                  borderWidth: 1,
                  borderColor: '#E0E0E0',
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 16,
                  marginBottom: 16,
                  width: '100%',
                }}
                value={eventForm.type}
                onChange={(e) => {
                  const type = e.target.value;
                  // Rooftop trae una descripcion general de base, solo si el
                  // campo esta vacio: nunca pisa lo que ya se escribio. Un
                  // evento especial (la Alborada) lleva la suya propia.
                  const description = type === 'rooftop' && !eventForm.description.trim()
                    ? DESCRIPCION_BASE_ROOFTOP
                    : eventForm.description;
                  setEventForm({ ...eventForm, type, description });
                }}
              >
                <option value="bar">Bar</option>
                <option value="baile">Baile</option>
                <option value="karaoke">Karaoke</option><option value="rooftop">Rooftop</option><option value="escape">Escape Room</option>
                {/* Decia value="restaurant" (sin la e). Ese valor no pasa la
                    restriccion de events.type en la base, asi que guardar un
                    evento elegido por aqui como Restaurante fallaba. */}
                <option value="restaurante">Restaurante</option><option value="caminata">Caminata</option><option value="cafe">Café</option><option value="bolos">Bolos</option><option value="virtual">Videollamada</option>
              </select>

              <Text style={styles.inputLabel}>Fecha</Text>
              <label style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16, color: '#333' }}>
                <input type="checkbox" checked={dateToBeDefined} onChange={(e) => setDateToBeDefined(e.target.checked)} />
                Fecha sin definir
              </label>
              {dateToBeDefined && <Text style={{ color: '#666', marginBottom: 16 }}>Al publicarlo, las personas verán “Fecha sin definir” y podrán comprar su cupo.</Text>}
              <input
                type="date"
                disabled={dateToBeDefined}
                style={{
                  backgroundColor: '#F5F5F5',
                  border: '1px solid #E0E0E0',
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 16,
                  marginBottom: 16,
                  width: '100%',
                }}
                value={eventForm.date}
                onChange={(e) => setEventForm({ ...eventForm, date: e.target.value })}
              />

              <Text style={styles.inputLabel}>Hora *</Text>
              <input
                type="time"
                disabled={dateToBeDefined}
                style={{
                  backgroundColor: '#F5F5F5',
                  border: '1px solid #E0E0E0',
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 16,
                  marginBottom: 16,
                  width: '100%',
                }}
                value={eventForm.time}
                onChange={(e) => setEventForm({ ...eventForm, time: e.target.value })}
              />

              {/* Videollamada: un solo campo en vez de los cuatro de ubicación.
                  El enlace no se envía por correo ni por WhatsApp — solo se abre
                  desde el botón de la app, y ese botón es el que registra la
                  asistencia. La verificación GPS tampoco aplica: cada quien
                  está en su casa. */}
              {(eventForm.type === 'virtual') ? (
                <>
                <Text style={styles.inputLabel}>Link de la videollamada (Google Meet) *</Text>
                <Text style={{ fontSize: 12, color: '#6B7280', marginBottom: 6, marginTop: -6 }}>
                  Pégalo aquí. Este link NO se envía por correo ni por WhatsApp: solo se abre desde el botón dentro de la app, y eso es lo que registra la asistencia. Al guardarlo, el acceso queda activo solo (no hay que activar nada). El día del evento, 15 minutos antes, los inscritos confirman en la Dinámica, escogen moderador y de ahí entran al Meet.
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="https://meet.google.com/abc-defg-hij"
                  value={eventForm.meet_link}
                  onChangeText={(text) => setEventForm({ ...eventForm, meet_link: text })}
                />
                {/* Las salas guardadas, para no ir a buscar el link a Meet.
                    Solo salen las que ese dia no tenga ya otro evento. */}
                {eventForm.date ? (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: -8, marginBottom: 12 }}>
                    {salasLibresForm.length === 0 ? (
                      <span style={{ fontSize: 12, color: '#9CA3AF' }}>
                        No hay salas guardadas libres ese día. Las administras en Config → Salas de videollamada.
                      </span>
                    ) : salasLibresForm.map((s) => {
                      const puesta = (eventForm.meet_link || '').trim() === s.url;
                      return (
                        <button
                          key={s.id}
                          onClick={() => setEventForm({ ...eventForm, meet_link: puesta ? '' : s.url })}
                          style={{
                            background: puesta ? '#B1185B' : '#F3F4F6',
                            color: puesta ? 'white' : '#111827',
                            border: 'none', borderRadius: 8, padding: '6px 11px',
                            fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
                          }}
                        >
                          📹 {s.etiqueta || s.url.replace('https://meet.google.com/', '')}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                {(() => {
                  const v = (eventForm.meet_link || '').trim();
                  if (!v) return null;
                  if (/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}/i.test(v)) {
                    return <Text style={{ fontSize: 13, color: '#10B981', marginTop: 4 }}>✅ Link de Meet válido</Text>;
                  }
                  if (/^https:\/\/meet\.google\.com\//i.test(v)) {
                    return <Text style={{ fontSize: 13, color: '#F59E0B', marginTop: 4 }}>⚠️ Es de meet.google.com pero no tiene el formato abc-defg-hij. Revísalo.</Text>;
                  }
                  return <Text style={{ fontSize: 13, color: '#EF4444', marginTop: 4 }}>⚠️ Esto no parece un link de Google Meet.</Text>;
                })()}
                </>
              ) : (
                <>
                <Text style={styles.inputLabel}>Nombre del Lugar</Text>
                <View style={{ position: 'relative', zIndex: 10 }}>
                  <TextInput
                    style={styles.input}
                    placeholder="Ej: Bar La Terraza"
                    value={eventForm.location_name}
                    onChangeText={(text) => { setEventForm({ ...eventForm, location_name: text }); setShowVenueSuggestions(true); }}
                    onFocus={() => setShowVenueSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowVenueSuggestions(false), 150)}
                  />
                  {showVenueSuggestions && venueSuggestions.length > 0 && (
                    <View
                      style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        marginTop: -12,
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E0E0E0',
                        borderRadius: 12,
                        boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                        overflow: 'hidden',
                        maxHeight: 240,
                      }}
                    >
                      {venueSuggestions.map((v, i) => (
                        <TouchableOpacity
                          key={v.location_name + i}
                          style={{
                            paddingVertical: 10,
                            paddingHorizontal: 12,
                            borderBottomWidth: i < venueSuggestions.length - 1 ? 1 : 0,
                            borderBottomColor: '#F0F0F0',
                          }}
                          onPress={() => {
                            setEventForm({
                              ...eventForm,
                              location_name: v.location_name,
                              location_address: v.location_address,
                              maps_link: v.maps_link,
                            });
                            setShowVenueSuggestions(false);
                            // Traer también el link del GPS y las coordenadas del lugar reusado.
                            setGpsLink(v.gps_link || '');
                            const vg = v.gps_link ? extractGpsFromLink(v.gps_link) : null;
                            if (vg && coordsEnColombia(vg.lat, vg.lng)) {
                              setMapsLinkCheck({ status: 'ok', lat: vg.lat, lng: vg.lng });
                            } else if (typeof v.latitude === 'number' && typeof v.longitude === 'number') {
                              setMapsLinkCheck({ status: 'ok', lat: v.latitude, lng: v.longitude });
                            } else {
                              setMapsLinkCheck({ status: 'idle' });
                            }
                          }}
                        >
                          <Text style={{ fontSize: 15, color: '#111827', fontWeight: '600' }}>📍 {v.location_name}</Text>
                          {!!v.location_address && (
                            <Text style={{ fontSize: 13, color: '#6B7280', marginTop: 2 }}>{v.location_address}</Text>
                          )}
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>

                <Text style={styles.inputLabel}>Dirección del Lugar</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej: Calle 85 #15-20"
                  value={eventForm.location_address}
                  onChangeText={(text) => setEventForm({ ...eventForm, location_address: text })}
                />

                <Text style={styles.inputLabel}>Link del computador (para el GPS)</Text>
                <Text style={{ fontSize: 12, color: '#6B7280', marginBottom: 6, marginTop: -6 }}>
                  Pega aquí primero el link largo de Google Maps del computador (el que tiene @ seguido de dos números). De aquí se sacan las coordenadas del confirmar-llegada.
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="https://www.google.com/maps/place/Nombre/@6.2454,-75.5920,16z/data=..."
                  value={gpsLink}
                  onChangeText={handleGpsLinkChange}
                />
                {mapsLinkCheck.status === 'ok' && (
                  <Text style={{ fontSize: 13, color: '#10B981', marginTop: 4 }}>✅ Coordenadas detectadas (lat: {mapsLinkCheck.lat?.toFixed(5)}, lng: {mapsLinkCheck.lng?.toFixed(5)}) — el confirmar-llegada queda listo.</Text>
                )}
                {mapsLinkCheck.status === 'fail' && mapsLinkCheck.error === 'fuera-rango' && (
                  <Text style={{ fontSize: 13, color: '#F59E0B', marginTop: 4 }}>⚠️ Detecté lat: {mapsLinkCheck.lat?.toFixed(5)}, lng: {mapsLinkCheck.lng?.toFixed(5)}, pero no parecen de Colombia. Revisa el link por si quedó cruzado.</Text>
                )}
                {mapsLinkCheck.status === 'fail' && mapsLinkCheck.error !== 'fuera-rango' && (
                  <Text style={{ fontSize: 13, color: '#F59E0B', marginTop: 4 }}>⚠️ Este link no trae coordenadas. Abre el link en el computador y pega la dirección larga (la que tiene @ con dos números).</Text>
                )}

                <Text style={[styles.inputLabel, { marginTop: 14 }]}>Link para mostrar</Text>
                <Text style={{ fontSize: 12, color: '#6B7280', marginBottom: 6, marginTop: -6 }}>
                  El link bonito que se envía a la gente por correo y WhatsApp (muestra el nombre del lugar). Si lo dejas vacío, se llena solo con el link limpio del de arriba.
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="https://maps.app.goo.gl/...  (o se autogenera del link de arriba)"
                  value={eventForm.maps_link}
                  onChangeText={(text) => setEventForm({ ...eventForm, maps_link: text })}
                />
              
                <View style={styles.checkboxContainer}>
                  <TouchableOpacity
                    style={styles.checkbox}
                    onPress={() => setEventForm({ ...eventForm, require_gps_verification: !eventForm.require_gps_verification })}
                  >
                    <Text style={styles.checkboxText}>
                      {eventForm.require_gps_verification ? '☑' : '☐'} Requerir verificación GPS al confirmar llegada
                    </Text>
                  </TouchableOpacity>
                </View>
                </>
              )}

              <Text style={styles.inputLabel}>Visibilidad por género</Text>
              <Text style={{ fontSize: 12, color: '#6B7280', marginBottom: 6, marginTop: -6 }}>
                Apaga un género cuando consideres que ya hay suficientes de ese género inscritos: el evento deja de aparecerle por completo en la app (no ve mensaje ni botón bloqueado, simplemente no lo ve).
              </Text>
              <View style={styles.checkboxContainer}>
                <TouchableOpacity
                  style={styles.checkbox}
                  onPress={() => setEventForm({ ...eventForm, registration_closed_men: !eventForm.registration_closed_men })}
                >
                  <Text style={styles.checkboxText}>
                    {eventForm.registration_closed_men ? '🔴' : '🟢'} Visible para hombres: {eventForm.registration_closed_men ? 'NO' : 'SÍ'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={styles.checkboxContainer}>
                <TouchableOpacity
                  style={styles.checkbox}
                  onPress={() => setEventForm({ ...eventForm, registration_closed_women: !eventForm.registration_closed_women })}
                >
                  <Text style={styles.checkboxText}>
                    {eventForm.registration_closed_women ? '🔴' : '🟢'} Visible para mujeres: {eventForm.registration_closed_women ? 'NO' : 'SÍ'}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>Máximo de Participantes</Text>
              <TextInput
                style={styles.input}
                placeholder="6"
                keyboardType="numeric"
                value={eventForm.max_participants === 0 ? '' : String(eventForm.max_participants)}
                onChangeText={(text) => {
                  const cleaned = text.replace(/[^0-9]/g, '');
                  setEventForm({ ...eventForm, max_participants: cleaned === '' ? 0 : parseInt(cleaned) });
                }}
                onBlur={() => {
                  if (!eventForm.max_participants) setEventForm({ ...eventForm, max_participants: 6 });
                }}
              />

              <Text style={styles.inputLabel}>Precio de este evento (COP)</Text>
              <TextInput
                style={styles.input}
                placeholder={`Precio global: $ ${Number(configEventPrice || 0).toLocaleString('es-CO')}`}
                keyboardType="numeric"
                value={eventForm.price}
                onChangeText={(text) => {
                  const cleaned = text.replace(/[^0-9]/g, '');
                  setEventForm({ ...eventForm, price: cleaned });
                }}
              />
              <Text style={{ fontSize: 12, color: '#9CA3AF', marginTop: -4, marginBottom: 4 }}>
                {`Déjalo vacío para usar el precio global ($ ${Number(configEventPrice || 0).toLocaleString('es-CO')} COP). Pon 0 para que el evento sea gratis.`}
              </Text>

              {eventForm.type !== 'virtual' && (
              <View style={styles.checkboxContainer}>
                <TouchableOpacity
                  style={styles.checkbox}
                  onPress={() => setEventForm({ ...eventForm, is_location_revealed: !eventForm.is_location_revealed })}
                >
                  <Text style={styles.checkboxText}>
                    {eventForm.is_location_revealed ? '☑' : '☐'} Revelar ubicación inmediatamente
                  </Text>
                </TouchableOpacity>
              </View>
              )}

              <Text style={styles.inputLabel}>Estado del Evento</Text>
              <select
                style={{
                  backgroundColor: '#F5F5F5',
                  borderWidth: 1,
                  borderColor: '#E0E0E0',
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 16,
                  marginBottom: 16,
                  width: '100%',
                }}
                value={eventForm.event_status}
                onChange={(e) => setEventForm({ ...eventForm, event_status: e.target.value as 'draft' | 'published' | 'closed' })}
              >
                <option value="draft">Borrador</option>
                <option value="published">Publicado</option>
                <option value="closed">Cerrado</option>
              </select>

              {/* Event Questions Section with Drag-and-Drop */}
              <View style={styles.questionsSection}>
                <TouchableOpacity
                  style={styles.questionsSectionHeader}
                  onPress={() => setShowEventQuestionsSection(!showEventQuestionsSection)}
                >
                  <Text style={styles.questionsSectionTitle}>
                    ❓ Preguntas del Evento (Opcional)
                  </Text>
                  <Text style={styles.questionsSectionToggle}>
                    {showEventQuestionsSection ? '▼' : '▶'}
                  </Text>
                </TouchableOpacity>

                {showEventQuestionsSection && (
                  <View style={styles.questionsContent}>
                    <Text style={styles.questionsInfo}>
                      Personaliza las preguntas para este evento específico. Arrastra las preguntas para reordenarlas. Si no agregas preguntas, se usarán las predeterminadas.
                    </Text>

                    {(['divertido', 'sensual', 'atrevido'] as const).map((level) => {
                      const levelEmoji = level === 'divertido' ? '😄' : level === 'sensual' ? '😘' : '🔥';
                      const levelText = level === 'divertido' ? 'Divertido' : level === 'sensual' ? 'Coqueto' : 'Atrevido';
                      
                      return (
                        <View key={level} style={styles.questionLevelSection}>
                          <Text style={styles.questionLevelTitle}>
                            {levelEmoji} Nivel {levelText}
                          </Text>
                          {eventQuestions[level].map((question, index) => (
                            <div
                              key={question.id || `new-${level}-${index}`}
                              draggable
                              onDragStart={() => {
                                // Store the dragged question info
                                (window as any).__draggedEventQuestion = { level, index };
                              }}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={() => {
                                const draggedInfo = (window as any).__draggedEventQuestion;
                                if (!draggedInfo || draggedInfo.level !== level || draggedInfo.index === index) {
                                  return;
                                }
                                
                                // Reorder questions within the same level
                                const newQuestions = { ...eventQuestions };
                                const [draggedQuestion] = newQuestions[level].splice(draggedInfo.index, 1);
                                newQuestions[level].splice(index, 0, draggedQuestion);
                                setEventQuestions(newQuestions);
                                
                                delete (window as any).__draggedEventQuestion;
                              }}
                              style={{
                                cursor: 'grab',
                                marginBottom: 8,
                              }}
                            >
                              <View style={styles.questionInputRow}>
                                <Text style={styles.dragHandle}>⋮⋮</Text>
                                <TouchableOpacity
                                  onPress={() => {
                                    const newQuestions = { ...eventQuestions };
                                    const current = newQuestions[level][index].category || 'opinion';
                                    newQuestions[level][index] = { ...newQuestions[level][index], category: nextCategory(current) };
                                    setEventQuestions(newQuestions);
                                  }}
                                >
                                  <Text style={{ fontSize: 10, fontWeight: '800', backgroundColor: CATEGORY_META[question.category || 'opinion'].bg, color: CATEGORY_META[question.category || 'opinion'].fg, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 7 }}>
                                    {CATEGORY_META[question.category || 'opinion'].short}
                                  </Text>
                                </TouchableOpacity>
                                <TextInput
                                  style={[styles.input, { flex: 1 }]}
                                  placeholder={`Pregunta ${index + 1}`}
                                  value={question.text}
                                  onChangeText={(text) => {
                                    const newQuestions = { ...eventQuestions };
                                    newQuestions[level][index] = { ...newQuestions[level][index], text };
                                    setEventQuestions(newQuestions);
                                  }}
                                />
                                <TouchableOpacity
                                  style={styles.removeQuestionButton}
                                  onPress={() => {
                                    const newQuestions = { ...eventQuestions };
                                    newQuestions[level].splice(index, 1);
                                    setEventQuestions(newQuestions);
                                  }}
                                >
                                  <Text style={styles.removeQuestionButtonText}>✕</Text>
                                </TouchableOpacity>
                              </View>
                            </div>
                          ))}
                          <TouchableOpacity
                            style={styles.addQuestionButton}
                            onPress={() => {
                              const newQuestions = { ...eventQuestions };
                              newQuestions[level].push({ text: '', category: 'opinion' });
                              setEventQuestions(newQuestions);
                            }}
                          >
                            <Text style={styles.addQuestionButtonText}>+ Agregar Pregunta</Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>

              <TouchableOpacity
                style={styles.saveEventButton}
                onPress={handleSaveEvent}
              >
                <Text style={styles.saveEventButtonText}>
                  {editingEventId ? '💾 Guardar Cambios' : '✨ Crear Evento'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Move Attendee Modal */}
      <Modal
        visible={showMoveAttendeeModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowMoveAttendeeModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.moveAttendeeModalContent}>
            <View style={styles.moveAttendeeModalHeader}>
              <Text style={styles.moveAttendeeModalTitle}>Mover Asistente</Text>
              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setShowMoveAttendeeModal(false)}
              >
                <Text style={styles.closeModalButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            {selectedAttendeeToMove && (
              <View style={styles.moveAttendeeModalBody}>
                <View style={styles.attendeeInfoSection}>
                  <Text style={styles.attendeeInfoTitle}>Asistente:</Text>
                  <Text style={styles.attendeeInfoName}>{selectedAttendeeToMove.users.name}<CoronaPremium userId={selectedAttendeeToMove.user_id} /></Text>
                  <Text style={styles.attendeeInfoDetail}>📧 {selectedAttendeeToMove.users.email}</Text>
                </View>

                <Text style={styles.inputLabel}>Seleccionar Evento de Destino:</Text>
                <ScrollView style={styles.eventSelectionList}>
                  {events
                    .filter(e => e.id !== selectedAttendeeToMove.event_id && e.event_status === 'published')
                    .map((event) => {
                      const eventName = event.name || `${event.type} - ${event.city}`;
                      const eventDate = event.date;
                      const eventTime = formatTimeAmPm(event.time);
                      const isSelected = targetEventId === event.id;
                      
                      return (
                        <TouchableOpacity
                          key={event.id}
                          style={[
                            styles.eventSelectionItem,
                            isSelected && styles.eventSelectionItemSelected,
                          ]}
                          onPress={() => setTargetEventId(event.id)}
                        >
                          <View style={styles.eventSelectionRadio}>
                            {isSelected && <View style={styles.eventSelectionRadioInner} />}
                          </View>
                          <View style={styles.eventSelectionInfo}>
                            <Text style={styles.eventSelectionName}>{eventName}</Text>
                            <Text style={styles.eventSelectionDate}>📅 {eventDate} a las {eventTime}</Text>
                            <Text style={styles.eventSelectionCity}>📍 {event.city}</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                </ScrollView>

                <View style={styles.moveAttendeeModalButtons}>
                  <TouchableOpacity
                    style={[styles.modalButton, styles.modalButtonCancel]}
                    onPress={() => setShowMoveAttendeeModal(false)}
                  >
                    <Text style={styles.modalButtonTextCancel}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.modalButton,
                      styles.modalButtonConfirm,
                      (!targetEventId || movingAttendee) && styles.modalButtonDisabled,
                    ]}
                    onPress={handleMoveAttendee}
                    disabled={!targetEventId || movingAttendee}
                  >
                    {movingAttendee ? (
                      <ActivityIndicator size="small" color="white" />
                    ) : (
                      <Text style={styles.modalButtonTextConfirm}>Mover Asistente</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Borrar usuario definitivamente */}
      <Modal visible={!!borrarUsuario} transparent animationType="fade" onRequestClose={() => setBorrarUsuario(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, width: '100%', maxWidth: 480, overflow: 'hidden' }}>
            <View style={{ padding: 18, borderBottomWidth: 1, borderBottomColor: '#E5E7EB' }}>
              <Text style={{ fontSize: 16, fontWeight: '800', color: '#B91C1C' }}>🗑 Eliminar cuenta</Text>
              <Text style={{ fontSize: 13, color: '#374151', marginTop: 10, lineHeight: 19 }}>
                Vas a borrar la cuenta de <Text style={{ fontWeight: '800' }}>{borrarUsuario?.name || 'esta persona'}</Text>, igual que si ella misma la borrara desde su perfil.
              </Text>
              <Text style={{ fontSize: 12.5, color: '#6B7280', marginTop: 10, lineHeight: 18 }}>
                Se va el perfil, la foto, sus mensajes y fotos del chat, sus eventos, sus matches, su suscripción y sus notificaciones. Solo queda el registro del pago, sin ningún dato de la persona, para que te cuadren las cuentas.
              </Text>
              <Text style={{ fontSize: 12.5, color: '#B91C1C', fontWeight: '700', marginTop: 10 }}>
                Esto no se puede deshacer.
              </Text>
            </View>

            <View style={{ padding: 18 }}>
              <Text style={{ fontSize: 12.5, color: '#374151', marginBottom: 8 }}>
                Para confirmar, escribe el correo: <Text style={{ fontWeight: '800' }}>{borrarUsuario?.email || ''}</Text>
              </Text>
              <input
                type="text"
                value={borrarConfirma}
                onChange={(e) => setBorrarConfirma(e.target.value)}
                placeholder={borrarUsuario?.email || ''}
                autoComplete="off"
                style={{
                  width: '100%', border: '2px solid #E5E7EB', borderRadius: 10,
                  padding: '10px 12px', fontSize: 14, color: '#1F2937', outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {!!borrarError && (
                <Text style={{ fontSize: 12.5, color: '#B91C1C', marginTop: 10 }}>{borrarError}</Text>
              )}
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, padding: 14, borderTopWidth: 1, borderTopColor: '#E5E7EB' }}>
              <TouchableOpacity
                onPress={() => { setBorrarUsuario(null); setBorrarConfirma(''); setBorrarError(null); }}
                disabled={borrando}
                style={{ backgroundColor: '#F3F4F6', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 18 }}
              >
                <Text style={{ color: '#374151', fontSize: 13, fontWeight: '700' }}>Cancelar</Text>
              </TouchableOpacity>
              {/* El boton solo se habilita cuando el correo coincide exacto (sin
                  importar mayusculas ni espacios sobrantes). */}
              <TouchableOpacity
                onPress={confirmarBorrarUsuario}
                disabled={borrando || borrarConfirma.trim().toLowerCase() !== String(borrarUsuario?.email || '').trim().toLowerCase()}
                style={{
                  backgroundColor: (borrando || borrarConfirma.trim().toLowerCase() !== String(borrarUsuario?.email || '').trim().toLowerCase()) ? '#FCA5A5' : '#DC2626',
                  borderRadius: 10, paddingVertical: 10, paddingHorizontal: 18,
                }}
              >
                <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>
                  {borrando ? 'Borrando…' : 'Sí, eliminar'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        visible={showEditUserModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEditUserModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.moveAttendeeModalContent}>
            <View style={styles.moveAttendeeModalHeader}>
              <Text style={styles.moveAttendeeModalTitle}>Editar Usuario</Text>
              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setShowEditUserModal(false)}
              >
                <Text style={styles.closeModalButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.moveAttendeeModalBody}>
              {userEditError && (
                <View style={{ backgroundColor: '#FEE2E2', borderRadius: 10, padding: 12, marginBottom: 14 }}>
                  <Text style={{ color: '#DC2626', fontSize: 13, fontWeight: '600' }}>{userEditError}</Text>
                </View>
              )}

              <Text style={styles.inputLabel}>Nombre</Text>
              <input
                style={editInputStyle}
                value={editUserForm.name || ''}
                onChange={(e: any) => setEditUserForm({ ...editUserForm, name: e.target.value })}
              />

              <Text style={styles.inputLabel}>Email</Text>
              <input
                style={editInputStyle}
                value={editUserForm.email || ''}
                onChange={(e: any) => setEditUserForm({ ...editUserForm, email: e.target.value })}
              />

              <Text style={styles.inputLabel}>Teléfono</Text>
              <input
                style={editInputStyle}
                value={editUserForm.phone || ''}
                onChange={(e: any) => setEditUserForm({ ...editUserForm, phone: e.target.value })}
              />

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Ciudad</Text>
                  <input
                    style={editInputStyle}
                    value={editUserForm.city || ''}
                    onChange={(e: any) => setEditUserForm({ ...editUserForm, city: e.target.value })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>País</Text>
                  <input
                    style={editInputStyle}
                    value={editUserForm.country || ''}
                    onChange={(e: any) => setEditUserForm({ ...editUserForm, country: e.target.value })}
                  />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Género</Text>
                  <select
                    style={editInputStyle}
                    value={editUserForm.gender || ''}
                    onChange={(e: any) => setEditUserForm({ ...editUserForm, gender: e.target.value })}
                  >
                    <option value="hombre">Hombre</option>
                    <option value="mujer">Mujer</option>
                  </select>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Interesado en</Text>
                  <select
                    style={editInputStyle}
                    value={editUserForm.interested_in || ''}
                    onChange={(e: any) => setEditUserForm({ ...editUserForm, interested_in: e.target.value })}
                  >
                    <option value="hombres">Hombres</option>
                    <option value="mujeres">Mujeres</option>
                    <option value="ambos">Ambos</option>
                  </select>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Edad</Text>
                  <input
                    type="number"
                    style={editInputStyle}
                    value={editUserForm.age ?? ''}
                    onChange={(e: any) => setEditUserForm({ ...editUserForm, age: parseInt(e.target.value, 10) || 0 })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Rango edad mín</Text>
                  <input
                    type="number"
                    style={editInputStyle}
                    value={editUserForm.age_range_min ?? ''}
                    onChange={(e: any) => setEditUserForm({ ...editUserForm, age_range_min: parseInt(e.target.value, 10) || 18 })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Rango edad máx</Text>
                  <input
                    type="number"
                    style={editInputStyle}
                    value={editUserForm.age_range_max ?? ''}
                    onChange={(e: any) => setEditUserForm({ ...editUserForm, age_range_max: parseInt(e.target.value, 10) || 99 })}
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>Fecha de nacimiento</Text>
              <input
                type="date"
                style={editInputStyle}
                value={editUserForm.birthdate || ''}
                onChange={(e: any) => setEditUserForm({ ...editUserForm, birthdate: e.target.value })}
              />
            </ScrollView>

            <View style={styles.moveAttendeeModalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => setShowEditUserModal(false)}
              >
                <Text style={styles.modalButtonTextCancel}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonConfirm, savingUserEdit && styles.modalButtonDisabled]}
                onPress={handleSaveUserEdit}
                disabled={savingUserEdit}
              >
                {savingUserEdit ? (
                  <ActivityIndicator size="small" color="white" />
                ) : (
                  <Text style={styles.modalButtonTextConfirm}>Guardar Cambios</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Existing User To Event Modal */}
      <Modal
        visible={showAddExistingUserModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAddExistingUserModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.moveAttendeeModalContent}>
            <View style={styles.moveAttendeeModalHeader}>
              <Text style={styles.moveAttendeeModalTitle}>
                ➕ Agregar Usuario a {selectedEventForConfig?.name || 'Evento'}
              </Text>
              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setShowAddExistingUserModal(false)}
              >
                <Text style={styles.closeModalButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={{ padding: 16, paddingBottom: 0 }}>
              <Text style={{ fontSize: 13, color: '#6B7280', marginBottom: 10 }}>
                Busca por nombre o email. Se agregará con la cita ya confirmada, sin necesidad de pago.
              </Text>
              <input
                autoFocus
                placeholder="Buscar por nombre o email..."
                value={addUserSearchQuery}
                onChange={(e: any) => { setAddUserSearchQuery(e.target.value); setAddUserError(null); setAddUserSuccess(null); }}
                style={{
                  width: '100%', border: '1.5px solid #E5E7EB', borderRadius: 10,
                  padding: '10px 12px', fontSize: 14, backgroundColor: '#FAFAFA', color: '#111',
                  boxSizing: 'border-box', marginBottom: 10,
                }}
              />
              {addUserError && (
                <View style={{ backgroundColor: '#FEE2E2', borderRadius: 10, padding: 10, marginBottom: 10 }}>
                  <Text style={{ color: '#DC2626', fontSize: 13, fontWeight: '600' }}>{addUserError}</Text>
                </View>
              )}
              {addUserSuccess && (
                <View style={{ backgroundColor: '#D1FAE5', borderRadius: 10, padding: 10, marginBottom: 10 }}>
                  <Text style={{ color: '#065F46', fontSize: 13, fontWeight: '600' }}>✅ {addUserSuccess}</Text>
                </View>
              )}
            </View>

            <ScrollView style={[styles.moveAttendeeModalBody, { maxHeight: 320 }]}>
              {addUserSearchQuery.trim().length < 2 ? (
                <Text style={{ fontSize: 13, color: '#9CA3AF', textAlign: 'center', padding: 20 }}>
                  Escribe al menos 2 letras para buscar
                </Text>
              ) : (() => {
                // Normaliza acentos y mayusculas: buscar fernandez debe encontrar Fernandez.
                const norm = (s: any) => String(s || '')
                  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                  .toLowerCase().trim();
                const q = norm(addUserSearchQuery);
                const qDigits = q.replace(/[^0-9]/g, '');
                // Ordena por relevancia (correo exacto primero) en vez de dejar el
                // orden por fecha de registro, que escondia a los usuarios antiguos.
                const allMatches = users
                  .map((u: any) => {
                    const name = norm(u.name);
                    const email = norm(u.email);
                    const phone = norm(u.phone).replace(/[^0-9]/g, '');
                    let score = -1;
                    if (email === q) score = 0;
                    else if (email.startsWith(q) || name.startsWith(q)) score = 1;
                    else if (email.includes(q) || name.includes(q)) score = 2;
                    else if (qDigits.length >= 4 && phone.includes(qDigits)) score = 3;
                    return { u, score, name };
                  })
                  .filter((r: any) => r.score >= 0);
                // Se puede agregar a cualquiera que tenga los datos que el evento
                // realmente necesita para armar las mesas: genero y edad.
                // OJO: `onboarding_completed` solo lo marca el registro DENTRO de la
                // app (app/onboarding/register.tsx). Quien entro por la web queda en
                // false aunque tenga el perfil completo, asi que filtrar por ese flag
                // escondia ~3 de cada 4 usuarios reales del buscador.
                const ranked = allMatches
                  .filter((r: any) => r.u.gender && r.u.age)
                  .sort((a: any, b: any) => a.score - b.score || a.name.localeCompare(b.name));
                const hiddenIncomplete = allMatches.length - ranked.length;
                const totalMatches = ranked.length;
                const LIMIT = 50;
                const results = ranked.slice(0, LIMIT).map((r: any) => r.u);
                const truncated = totalMatches > LIMIT;
                if (results.length === 0) {
                  return (
                    <Text style={{ fontSize: 13, color: '#9CA3AF', textAlign: 'center', padding: 20 }}>
                      {hiddenIncomplete > 0
                        ? `No se encontraron usuarios con genero y edad registrados. (${hiddenIncomplete} coincidencia${hiddenIncomplete === 1 ? '' : 's'} sin esos datos, no se pueden agregar.)`
                        : 'No se encontraron usuarios'}
                    </Text>
                  );
                }
                return (
                  <>
                    {hiddenIncomplete > 0 && (
                      <Text style={{ fontSize: 11, color: '#6B7280', paddingHorizontal: 4, paddingBottom: 6 }}>
                        Se ocultaron {hiddenIncomplete} perfil{hiddenIncomplete === 1 ? '' : 'es'} sin genero o edad.
                      </Text>
                    )}
                    {truncated && (
                      <Text style={{ fontSize: 12, color: '#B45309', backgroundColor: '#FEF3C7', borderRadius: 8, padding: 8, marginBottom: 6 }}>
                        Mostrando {results.length} de {totalMatches} coincidencias. Escribe mas letras (o el correo completo) para afinar.
                      </Text>
                    )}
                    {results.map(u => (
                  <View
                    key={u.id}
                    style={{
                      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                      paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: '#F3F4F6',
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#6B21A8' }}>{u.name}<CoronaPremium userId={u.id} /></Text>
                      <Text style={{ fontSize: 12, color: '#6B7280' }}>{u.email}{u.phone ? ` · ${u.phone}` : ''}</Text>
                      <Text style={{ fontSize: 11, color: '#9CA3AF' }}>
                        {u.created_at ? `Registrado ${new Date(u.created_at).toLocaleDateString('es-CO')}` : 'Sin fecha de registro'}
                        {u.onboarding_completed === true ? '' : ' \u00b7 registro sin terminar'}
                      </Text>
                    </View>
                    {addingUserId === u.id ? (
                      <View style={{ paddingVertical: 6, paddingHorizontal: 14 }}>
                        <ActivityIndicator size="small" color={nospiColors.purpleDark} />
                      </View>
                    ) : (
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <TouchableOpacity
                          onPress={() => handleAddExistingUserToEvent(u.id, 'directo')}
                          disabled={!!addingUserId}
                          style={{
                            backgroundColor: nospiColors.purpleDark, borderRadius: 20,
                            paddingVertical: 6, paddingHorizontal: 12,
                            opacity: addingUserId ? 0.5 : 1,
                          }}
                        >
                          <Text style={{ color: 'white', fontSize: 12, fontWeight: '700' }}>Pagó directo</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleAddExistingUserToEvent(u.id, 'cortesia')}
                          disabled={!!addingUserId}
                          style={{
                            backgroundColor: '#F59E0B', borderRadius: 20,
                            paddingVertical: 6, paddingHorizontal: 12,
                            opacity: addingUserId ? 0.5 : 1,
                          }}
                        >
                          <Text style={{ color: 'white', fontSize: 12, fontWeight: '700' }}>Cortesía</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                    ))}
                  </>
                );
              })()}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Questions Management Modal */}
      <Modal
        visible={showQuestionsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowQuestionsModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.questionsModalContent}>
            <View style={styles.questionsModalHeader}>
              <Text style={styles.questionsModalTitle}>Gestión de Preguntas</Text>
              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setShowQuestionsModal(false)}
              >
                <Text style={styles.closeModalButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.questionsModalBody}>
              <View style={styles.levelSelector}>
                <TouchableOpacity
                  style={[styles.levelButton, selectedLevel === 'divertido' && styles.levelButtonActive]}
                  onPress={() => {
                    setSelectedLevel('divertido');
                    loadQuestions();
                  }}
                >
                  <Text style={[styles.levelButtonText, selectedLevel === 'divertido' && styles.levelButtonTextActive]}>
                    😄 Divertido
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.levelButton, selectedLevel === 'sensual' && styles.levelButtonActive]}
                  onPress={() => {
                    setSelectedLevel('sensual');
                    loadQuestions();
                  }}
                >
                  <Text style={[styles.levelButtonText, selectedLevel === 'sensual' && styles.levelButtonTextActive]}>
                    😘 Coqueto
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.levelButton, selectedLevel === 'atrevido' && styles.levelButtonActive]}
                  onPress={() => {
                    setSelectedLevel('atrevido');
                    loadQuestions();
                  }}
                >
                  <Text style={[styles.levelButtonText, selectedLevel === 'atrevido' && styles.levelButtonTextActive]}>
                    🔥 Atrevido
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.addQuestionSection}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Nueva pregunta..."
                  value={newQuestionText}
                  onChangeText={setNewQuestionText}
                />
                <TouchableOpacity style={styles.addButton} onPress={handleAddQuestion}>
                  <Text style={styles.addButtonText}>+ Agregar</Text>
                </TouchableOpacity>
              </View>

              {loadingQuestions ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="large" color={nospiColors.purpleDark} />
                </View>
              ) : (
                <ScrollView style={styles.questionsList}>
                  {questions.map((question, index) => (
                    <div
                      key={question.id}
                      draggable
                      onDragStart={() => handleDragStart(question.id)}
                      onDragOver={handleDragOver}
                      onDrop={() => handleDrop(question.id)}
                      style={{
                        cursor: 'grab',
                        opacity: draggedQuestionId === question.id ? 0.5 : 1,
                      }}
                    >
                      <View style={styles.questionItem}>
                        <Text style={styles.dragHandle}>⋮⋮</Text>
                        <Text style={styles.questionNumber}>#{index + 1}</Text>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          value={question.question_text}
                          onChangeText={(text) => {
                            const updatedQuestions = [...questions];
                            updatedQuestions[index].question_text = text;
                            setQuestions(updatedQuestions);
                          }}
                          onBlur={() => handleUpdateQuestion(question.id, question.question_text)}
                        />
                        <TouchableOpacity
                          style={styles.deleteQuestionButton}
                          onPress={() => handleDeleteQuestion(question.id)}
                        >
                          <Text style={styles.deleteQuestionButtonText}>🗑️</Text>
                        </TouchableOpacity>
                      </View>
                    </div>
                  ))}
                </ScrollView>
              )}
            </View>
          </View>
        </View>
      </Modal>
      {/* Manual Confirmation Modal */}

    </>
  );
}

const styles = StyleSheet.create({
  fullScreenContainer: {
    flex: 1,
    backgroundColor: '#F3E8FF',
  },
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: nospiColors.purpleDark,
  },
  passwordContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    maxWidth: 500,
    alignSelf: 'center',
    width: '100%',
  },
  passwordTitle: {
    fontSize: 36,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 8,
    textAlign: 'center',
  },
  passwordSubtitle: {
    fontSize: 18,
    color: nospiColors.purpleDark,
    opacity: 0.8,
    marginBottom: 32,
    textAlign: 'center',
  },
  passwordInput: {
    width: '100%',
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    marginBottom: 16,
    borderWidth: 2,
    borderColor: nospiColors.purpleLight,
  },
  passwordButton: {
    width: '100%',
    backgroundColor: nospiColors.purpleDark,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  passwordButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  backButton: {
    padding: 12,
  },
  backButtonText: {
    color: nospiColors.purpleDark,
    fontSize: 16,
  },
  passwordHint: {
    marginTop: 24,
    fontSize: 14,
    color: nospiColors.purpleDark,
    opacity: 0.6,
    textAlign: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  tab: {
    flex: 1,
    paddingVertical: 16,
    alignItems: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: nospiColors.purpleDark,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6B7280',
  },
  tabTextActive: {
    color: nospiColors.purpleDark,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: 24,
    maxWidth: 1400,
    alignSelf: 'center',
    width: '100%',
  },
  dashboardContainer: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 32,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 24,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -8,
    marginBottom: 32,
  },
  statCard: {
    width: 'calc(25% - 16px)',
    minWidth: 200,
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 24,
    margin: 8,
    borderLeftWidth: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  statValue: {
    fontSize: 48,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 8,
  },
  statLabel: {
    fontSize: 16,
    color: '#6B7280',
    fontWeight: '600',
  },
  quickActions: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  quickActionsTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 16,
  },
  actionButton: {
    backgroundColor: nospiColors.purpleDark,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  actionButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  actionButtonSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: nospiColors.purpleDark,
  },
  actionButtonTextSecondary: {
    color: nospiColors.purpleDark,
    fontSize: 16,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  listContainer: {
    flex: 1,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  createButton: {
    backgroundColor: nospiColors.purpleDark,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  createButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
  codeHighlight: {
    backgroundColor: '#FEF3C7',
    borderRadius: 8,
    padding: 12,
    marginVertical: 8,
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  codeLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#92400E',
    marginBottom: 4,
  },
  codeValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#92400E',
    letterSpacing: 2,
  },
  listItemCompact: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
    borderLeftWidth: 4,
    borderLeftColor: nospiColors.purpleMid,
  },
  compactInfoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
  },
  compactInfoText: {
    fontSize: 13,
    color: '#6B7280',
    fontWeight: '500',
  },
  configButton: {
    backgroundColor: nospiColors.purpleDark,
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  configButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
  accionesEvento: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  dividirButton: {
    backgroundColor: '#B1185B',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    flex: 1,
  },
  configModalContent: {
    backgroundColor: 'white',
    borderRadius: 20,
    width: '90%',
    maxWidth: 600,
    maxHeight: '80%',
    overflow: 'hidden',
  },
  configModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  configModalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
  },
  closeModalButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeModalButtonText: {
    fontSize: 20,
    color: '#6B7280',
    fontWeight: 'bold',
  },
  configActionsContainer: {
    flex: 1,
    padding: 20,
  },
  configActionButton: {
    backgroundColor: nospiColors.purpleMid,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  configActionButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  eventChatModalContent: {
    backgroundColor: 'white',
    borderRadius: 20,
    width: '90%',
    maxWidth: 800,
    maxHeight: '85%',
    overflow: 'hidden',
  },
  sectionSubtitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#6b7280',
    letterSpacing: 0.5,
    marginTop: 18,
    marginBottom: 9,
  },
  eventChatBody: {
    flexDirection: 'row',
    height: 500,
  },
  // Version angosta (celular): una cosa a la vez, en columna y sin alto fijo.
  eventChatBodyAngosto: {
    flexDirection: 'column',
    height: 'auto',
    minHeight: 420,
  },
  eventChatConvList: {
    width: 220,
    borderRightWidth: 1,
    borderRightColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  eventChatConvListAngosta: {
    width: '100%',
    maxHeight: 460,
    borderRightWidth: 0,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  eventChatThreadAngosto: {
    // minWidth 0 es lo que evita que el texto largo estire la fila y termine
    // partido letra por letra; en columna ademas necesita alto propio.
    minWidth: 0,
    width: '100%',
    minHeight: 420,
  },
  eventChatConvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  eventChatConvRowActive: {
    backgroundColor: '#EDE9FE',
  },
  eventChatConvIcon: {
    fontSize: 18,
    marginRight: 8,
  },
  eventChatConvLabel: {
    fontSize: 13,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
  },
  eventChatConvPreview: {
    fontSize: 11,
    color: '#9CA3AF',
    marginTop: 2,
  },
  eventChatThread: {
    flex: 1,
    flexDirection: 'column',
  },
  eventChatMessagesScroll: {
    flex: 1,
    padding: 16,
  },
  eventChatEmptyText: {
    fontSize: 13,
    color: '#9CA3AF',
    padding: 16,
    textAlign: 'center',
  },
  eventChatMsgRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  eventChatMsgAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginRight: 8,
  },
  eventChatMsgAvatarPlaceholder: {
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventChatMsgBubble: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    padding: 10,
  },
  eventChatMsgBubbleAdmin: {
    backgroundColor: '#EDE9FE',
  },
  eventChatMsgSender: {
    fontSize: 11,
    fontWeight: 'bold',
    color: nospiColors.purpleMid,
    marginBottom: 2,
  },
  eventChatMsgContent: {
    fontSize: 13,
    color: '#1F2937',
  },
  eventChatInputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  eventChatInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    marginRight: 8,
    maxHeight: 80,
  },
  eventChatSendButton: {
    backgroundColor: nospiColors.purpleMid,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  eventChatSendButtonDisabled: {
    backgroundColor: '#D1D5DB',
  },
  eventChatSendButtonText: {
    color: 'white',
    fontSize: 13,
    fontWeight: 'bold',
  },
realtimeInfo: {
    backgroundColor: '#E0E7FF',
    borderRadius: 12,
    padding: 20,
    marginBottom: 24,
  },
  realtimeInfoText: {
    fontSize: 16,
    color: '#3730A3',
    textAlign: 'center',
    marginBottom: 16,
  },
  eventSelector: {
    marginBottom: 24,
  },
  participantsContainer: {
    marginTop: 24,
  },
  participantsTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 16,
  },
  participantItem: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  participantHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  participantNumber: {
    fontSize: 16,
    fontWeight: 'bold',
    color: nospiColors.purpleMid,
    marginRight: 8,
  },
  participantName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    flex: 1,
  },
  participantDetail: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4,
  },
  matchesSection: {
    marginBottom: 32,
  },
  ratingsSection: {
    marginBottom: 32,
  },
  subsectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 14,
    color: '#9CA3AF',
    fontStyle: 'italic',
    textAlign: 'center',
    padding: 20,
  },
  matchItem: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  matchHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  matchLevel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
  },
  matchDate: {
    fontSize: 12,
    color: '#9CA3AF',
  },
  matchUsers: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4,
  },
  matchEmails: {
    fontSize: 12,
    color: '#9CA3AF',
  },
  ratingItem: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  ratingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  ratingStars: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#F59E0B',
  },
  ratingDate: {
    fontSize: 12,
    color: '#9CA3AF',
  },
  ratingUsers: {
    fontSize: 14,
    color: '#6B7280',
  },
  listItem: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  listItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  listItemTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    flex: 1,
  },
  listItemDetail: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  statusBadgeText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: nospiColors.purpleDark,
    marginBottom: 8,
    marginTop: 12,
  },
  eventInfoSection: {
    padding: 20,
    backgroundColor: nospiColors.purpleLight,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  eventInfoTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 8,
  },
  eventInfoDetail: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4,
  },
  attendeesModalContent: {
    backgroundColor: 'white',
    borderRadius: 20,
    width: '90%',
    maxWidth: 600,
    maxHeight: '80%',
    overflow: 'hidden',
  },
  attendeesModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  attendeesModalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
  },
  emptyAttendeesContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyAttendeesText: {
    fontSize: 16,
    color: '#9CA3AF',
    textAlign: 'center',
  },
  attendeesList: {
    flex: 1,
    padding: 20,
  },
  attendeeItem: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  attendeeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    // Con dos botones al lado del nombre, en pantallas angostas hay que dejar
    // que bajen de renglon en vez de aplastar el nombre.
    flexWrap: 'wrap',
    rowGap: 6,
  },
  attendeeNumber: {
    fontSize: 16,
    fontWeight: 'bold',
    color: nospiColors.purpleMid,
    marginRight: 8,
  },
  attendeeName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    flex: 1,
  },
  attendeeDetail: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4,
  },
  attendeeStatusRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  eventModalContent: {
    backgroundColor: 'white',
    borderRadius: 20,
    width: '90%',
    maxWidth: 700,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  eventModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  eventModalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
  },
  eventModalBody: {
    flex: 1,
    padding: 20,
  },
  input: {
    backgroundColor: '#F5F5F5',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    marginBottom: 16,
  },
  textArea: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  checkboxContainer: {
    marginBottom: 16,
  },
  checkbox: {
    padding: 12,
  },
  checkboxText: {
    fontSize: 16,
    color: nospiColors.purpleDark,
  },
  questionsSection: {
    marginTop: 24,
    marginBottom: 24,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 16,
  },
  questionsSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
  },
  questionsSectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
  },
  questionsSectionToggle: {
    fontSize: 16,
    color: nospiColors.purpleDark,
  },
  questionsContent: {
    marginTop: 16,
  },
  questionsInfo: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 16,
    fontStyle: 'italic',
  },
  questionLevelSection: {
    marginBottom: 20,
    padding: 16,
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
  },
  questionLevelTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 12,
  },
  questionInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dragHandle: {
    fontSize: 20,
    color: '#9CA3AF',
    marginRight: 8,
    cursor: 'grab',
  },
  removeQuestionButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeQuestionButtonText: {
    fontSize: 18,
    color: '#DC2626',
    fontWeight: 'bold',
  },
  addQuestionButton: {
    backgroundColor: nospiColors.purpleLight,
    borderRadius: 8,
    padding: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  addQuestionButtonText: {
    color: nospiColors.purpleDark,
    fontSize: 14,
    fontWeight: 'bold',
  },
  saveEventButton: {
    backgroundColor: nospiColors.purpleDark,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 24,
  },
  saveEventButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  questionsModalContent: {
    backgroundColor: 'white',
    borderRadius: 20,
    width: '90%',
    maxWidth: 700,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  questionsModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  questionsModalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
  },
  questionsModalBody: {
    flex: 1,
    padding: 20,
  },
  levelSelector: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 20,
  },
  levelButton: {
    flex: 1,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
  },
  levelButtonActive: {
    backgroundColor: nospiColors.purpleDark,
  },
  levelButtonText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#6B7280',
  },
  levelButtonTextActive: {
    color: 'white',
  },
  addQuestionSection: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 20,
  },
  addButton: {
    backgroundColor: nospiColors.purpleDark,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  addButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
  bulkActionsSection: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  bulkActionButton: {
    backgroundColor: '#E0E7FF',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bulkActionButtonText: {
    color: '#3730A3',
    fontSize: 12,
    fontWeight: 'bold',
  },
  questionsList: {
    flex: 1,
  },
  questionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  questionNumber: {
    fontSize: 14,
    fontWeight: 'bold',
    color: nospiColors.purpleMid,
    width: 32,
  },
  deleteQuestionButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteQuestionButtonText: {
    fontSize: 18,
  },
  dragHandle: {
    fontSize: 20,
    color: '#9CA3AF',
    marginRight: 8,
    cursor: 'grab',
  },
  deleteAttendeeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  // Dos botones en vez de uno: sacar con saldo (verde, es la salida amable) y
  // sacar en silencio (rojo, no devuelve nada). Van con texto y no con un
  // iconito porque confundirlos le cuesta plata a alguien.
  sacarConSaldoButton: {
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  sacarSinSaldoButton: {
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 6,
  },
  // Naranja, entre el verde de "devolver" y el rojo de "sin avisar": es el
  // unico que le deja una falta a la persona, asi que no puede parecerse a los
  // otros dos.
  sacarAmonestarButton: {
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 6,
  },
  sacarButtonText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#374151',
  },
  deleteAttendeeButtonText: {
    fontSize: 16,
  },
  ageRangeHighlight: {
    marginTop: 4,
  },
  ageRangeLabel: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 0,
  },
  ageRangeValue: {
    fontSize: 14,
    color: '#6B7280',
  },
  moveAttendeeButton: {
    backgroundColor: nospiColors.purpleDark,
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  moveAttendeeButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
  moveAttendeeModalContent: {
    backgroundColor: 'white',
    borderRadius: 20,
    width: '90%',
    maxWidth: 600,
    maxHeight: '80%',
    overflow: 'hidden',
  },
  moveAttendeeModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  moveAttendeeModalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
  },
  moveAttendeeModalBody: {
    flex: 1,
    padding: 20,
  },
  attendeeInfoSection: {
    backgroundColor: '#F3E8FF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  attendeeInfoTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: nospiColors.purpleDark,
    marginBottom: 8,
  },
  attendeeInfoName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 4,
  },
  attendeeInfoDetail: {
    fontSize: 14,
    color: '#6B7280',
  },
  eventSelectionList: {
    flex: 1,
    marginBottom: 20,
  },
  eventSelectionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: '#E5E7EB',
  },
  eventSelectionItemSelected: {
    backgroundColor: '#E0E7FF',
    borderColor: nospiColors.purpleDark,
  },
  eventSelectionRadio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: nospiColors.purpleDark,
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  eventSelectionRadioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: nospiColors.purpleDark,
  },
  eventSelectionInfo: {
    flex: 1,
  },
  eventSelectionName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: nospiColors.purpleDark,
    marginBottom: 4,
  },
  eventSelectionDate: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 2,
  },
  eventSelectionCity: {
    fontSize: 14,
    color: '#6B7280',
  },
  moveAttendeeModalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  modalButton: {
    flex: 1,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  modalButtonCancel: {
    backgroundColor: '#F3F4F6',
  },
  modalButtonConfirm: {
    backgroundColor: nospiColors.purpleDark,
  },
  modalButtonDisabled: {
    backgroundColor: '#9CA3AF',
    opacity: 0.6,
  },
  modalButtonTextCancel: {
    color: '#6B7280',
    fontSize: 16,
    fontWeight: 'bold',
  },
  modalButtonTextConfirm: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
