import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';

// NEGOCIOS Y RESERVAS
// Directorio de restaurantes, cafes y demas lugares donde Nospi hace eventos, y
// el tablero de reservas de los proximos eventos (incluidos los borradores).
// Regla del negocio: un evento tiene como maximo UNA reserva abierta o
// confirmada (indice unico reservas_negocio_una_abierta_por_evento), para que
// nunca queden dos lugares reservados el mismo dia para el mismo evento.

type Negocio = {
  id: string; nombre: string; tipo: string; zona: string | null; direccion: string | null;
  telefono: string | null; contacto_nombre: string | null; canal: string | null; instagram: string | null;
  maps_link: string | null; capacidad: number | null; estado: 'activo' | 'prospecto' | 'descartado'; notas: string | null;
  latitude: number | null; longitude: number | null;
};
type Reserva = {
  id: string; event_id: string; negocio_id: string; estado: string; gestiona: string; personas: number | null;
  contactado_at: string | null; respondido_at: string | null; notas: string | null;
};
type Evento = {
  id: string; name: string; type: string; date: string; time: string | null; event_status: string; location_name: string | null;
  location_address: string | null; maps_link: string | null; latitude: number | null; longitude: number | null;
};

const ZONA = 'America/Bogota';
const ESTADOS: { key: string; label: string; color: string; bg: string }[] = [
  { key: 'por_contactar', label: 'Por contactar', color: '#92400E', bg: '#FEF3C7' },
  { key: 'contactado', label: 'Contactado', color: '#1E40AF', bg: '#DBEAFE' },
  { key: 'confirmado', label: 'Confirmado', color: '#065F46', bg: '#D1FAE5' },
  { key: 'rechazado', label: 'Rechazado', color: '#991B1B', bg: '#FEE2E2' },
  { key: 'cancelado', label: 'Cancelado', color: '#4B5563', bg: '#F3F4F6' },
];
const ABIERTOS = ['por_contactar', 'contactado', 'confirmado'];
const TIPOS = ['cafe', 'restaurante', 'karaoke', 'escape', 'bolos', 'baile', 'bar', 'rooftop', 'otro'];
const TIPO_LABEL: Record<string, string> = { cafe: 'Café', restaurante: 'Restaurante', karaoke: 'Karaoke', escape: 'Escape room', bolos: 'Bolos', baile: 'Baile', bar: 'Bar', rooftop: 'Rooftop', otro: 'Otro' };
// Tipo de evento -> tipo de negocio que le sirve (para sugerir en el selector).
const TIPO_EVENTO_A_NEGOCIO: Record<string, string> = { cafe: 'cafe', restaurante: 'restaurante', karaoke: 'karaoke', escape: 'escape', bolos: 'bolos', baile: 'baile', bar: 'bar', rooftop: 'rooftop' };

function estadoInfo(k: string) { return ESTADOS.find((x) => x.key === k) || ESTADOS[0]; }
function fechaCorta(iso: string) {
  return new Date(iso).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: ZONA });
}
function horaAmPm(t: string | null) {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || '');
  if (!m) return t || '';
  let h = parseInt(m[1], 10); const suf = h >= 12 ? 'p.m.' : 'a.m.'; h = h % 12 || 12;
  return `${h}:${m[2]} ${suf}`;
}
function hace(iso: string | null) {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`;
}
function coords(lat: number | null, lng: number | null) {
  return lat != null && lng != null ? `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}` : null;
}
function waLink(tel: string | null) {
  const dig = (tel || '').replace(/\D/g, '');
  return dig.length >= 10 && !dig.startsWith('57604') ? `https://wa.me/${dig}` : null;
}

const card: React.CSSProperties = { background: 'white', borderRadius: 14, padding: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.07)', marginBottom: 12 };
const input: React.CSSProperties = { padding: '8px 10px', borderRadius: 8, border: '1px solid #D1D5DB', fontSize: 14, width: '100%', boxSizing: 'border-box' };
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: 'none', fontSize: 14, fontWeight: 700, cursor: 'pointer' };

export default function NegociosScreen() {
  const router = useRouter();
  const volverAlPanel = () => router.replace('/admin');
  const [vista, setVista] = useState<'reservas' | 'directorio'>('reservas');
  const [negocios, setNegocios] = useState<Negocio[]>([]);
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [pasados, setPasados] = useState<{ location_name: string | null; date: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [filtroTipo, setFiltroTipo] = useState('todos');
  const [filtroEstadoNeg, setFiltroEstadoNeg] = useState('todos');
  const [editando, setEditando] = useState<Negocio | null>(null);
  // Filtro del tablero: 'todos', un estado de reserva o 'sin' (eventos sin lugar).
  const [filtroReserva, setFiltroReserva] = useState<string>('todos');

  const cargar = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const ahora = new Date().toISOString();
      const [n, r, e, p] = await Promise.all([
        supabase.from('negocios').select('*').order('nombre'),
        supabase.from('reservas_negocio').select('*').order('created_at', { ascending: false }),
        supabase.from('events').select('id, name, type, date, time, event_status, location_name, location_address, maps_link, latitude, longitude')
          .gte('date', ahora).is('dividido_at', null).neq('event_status', 'closed').order('date').limit(120),
        supabase.from('events').select('location_name, date').lt('date', ahora).not('location_name', 'is', null).limit(2000),
      ]);
      if (n.error) throw n.error; if (r.error) throw r.error; if (e.error) throw e.error;
      setNegocios((n.data || []) as Negocio[]);
      setReservas((r.data || []) as Reserva[]);
      setEventos((e.data || []) as Evento[]);
      setPasados((p.data || []) as any);
    } catch (err: any) {
      setError(err?.message || 'Error cargando negocios');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const negPorId = useMemo(() => { const m: Record<string, Negocio> = {}; negocios.forEach((x) => { m[x.id] = x; }); return m; }, [negocios]);

  // Historial por negocio: cuantos eventos ya hicimos ahi y la ultima vez.
  const historial = useMemo(() => {
    const m: Record<string, { n: number; ultima: string | null }> = {};
    const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    negocios.forEach((neg) => {
      const clave = norm(neg.nombre).slice(0, 10);
      let n = 0; let ultima: string | null = null;
      pasados.forEach((ev) => {
        if (ev.location_name && norm(ev.location_name).startsWith(clave)) {
          n++; if (!ultima || ev.date > ultima) ultima = ev.date;
        }
      });
      m[neg.id] = { n, ultima };
    });
    return m;
  }, [negocios, pasados]);

  // Al confirmar una reserva, el evento queda con los datos del lugar: nombre,
  // direccion, link corto de Maps y coordenadas GPS. NO toca
  // is_location_revealed: revelar la ubicacion a los usuarios sigue siendo
  // una decision aparte en Eventos.
  async function cargarLugarEnEvento(eventId: string, neg: Negocio) {
    const patch: any = { location_name: neg.nombre, location: neg.nombre };
    if (neg.direccion) patch.location_address = neg.direccion;
    if (neg.maps_link) patch.maps_link = neg.maps_link;
    if (neg.latitude != null && neg.longitude != null) { patch.latitude = neg.latitude; patch.longitude = neg.longitude; }
    const { error } = await supabase.from('events').update(patch).eq('id', eventId);
    if (error) window.alert('La reserva quedo, pero no se pudo cargar el lugar en el evento: ' + error.message);
  }

  async function cambiarEstado(r: Reserva, estado: string) {
    setGuardando(r.id);
    const patch: any = { estado, updated_at: new Date().toISOString() };
    if (estado === 'contactado' && !r.contactado_at) patch.contactado_at = patch.updated_at;
    if (['confirmado', 'rechazado'].includes(estado)) patch.respondido_at = patch.updated_at;
    const { error } = await supabase.from('reservas_negocio').update(patch).eq('id', r.id);
    setGuardando(null);
    if (error) { window.alert('No se pudo guardar: ' + error.message); return; }
    if (estado === 'confirmado' && negPorId[r.negocio_id]) await cargarLugarEnEvento(r.event_id, negPorId[r.negocio_id]);
    cargar();
  }
  async function asignar(ev: Evento, negocioId: string) {
    if (!negocioId) return;
    setGuardando(ev.id);
    const { error } = await supabase.from('reservas_negocio').insert({ event_id: ev.id, negocio_id: negocioId, estado: 'por_contactar' });
    setGuardando(null);
    if (error) {
      window.alert(error.message.includes('una_abierta') ? 'Ese evento ya tiene una reserva abierta. Marca la anterior como rechazada o cancelada antes de asignar otro lugar.' : 'No se pudo asignar: ' + error.message);
      return;
    }
    cargar();
  }
  async function guardarNota(r: Reserva, notas: string) {
    if ((r.notas || '') === notas) return;
    await supabase.from('reservas_negocio').update({ notas, updated_at: new Date().toISOString() }).eq('id', r.id);
    cargar();
  }
  async function guardarNegocio(neg: Negocio) {
    const datos: any = { ...neg, updated_at: new Date().toISOString() };
    delete datos.id;
    for (const k of ['latitude', 'longitude']) { const v = datos[k]; datos[k] = v === '' || v == null || isNaN(Number(v)) ? null : Number(v); }
    const res = neg.id ? await supabase.from('negocios').update(datos).eq('id', neg.id) : await supabase.from('negocios').insert(datos);
    if (res.error) { window.alert('No se pudo guardar: ' + res.error.message); return; }
    setEditando(null); cargar();
  }

  // ---------- Vista: reservas ----------
  function vistaReservas() {
    const conteo: Record<string, number> = { sin: 0 };
    ESTADOS.forEach((x) => { conteo[x.key] = 0; });
    const filas = eventos.map((ev) => {
      const delEvento = reservas.filter((r) => r.event_id === ev.id);
      const abierta = delEvento.find((r) => ABIERTOS.includes(r.estado)) || null;
      const historico = delEvento.filter((r) => r !== abierta);
      if (abierta) conteo[abierta.estado]++; else conteo.sin++;
      return { ev, abierta, historico };
    });
    return (
      <div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          {[{ key: 'todos', label: 'Todos', color: '#6B21A8', bg: '#F3E8FF', n: filas.length },
            ...ESTADOS.slice(0, 3).map((x) => ({ key: x.key, label: x.label, color: x.color, bg: x.bg, n: conteo[x.key] })),
            { key: 'sin', label: 'Sin lugar', color: '#B91C1C', bg: '#FDE2E2', n: conteo.sin }].map((c) => {
            const activo = filtroReserva === c.key;
            return (
              <button key={c.key} onClick={() => setFiltroReserva(c.key)}
                style={{ background: c.bg, color: c.color, padding: '6px 12px', borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  border: activo ? `2px solid ${c.color}` : '2px solid transparent' }}>
                {c.label}: {c.n}
              </button>
            );
          })}
        </div>
        {filas.filter(({ abierta }) => filtroReserva === 'todos' || (filtroReserva === 'sin' ? !abierta : abierta?.estado === filtroReserva)).map(({ ev, abierta, historico }) => {
          const neg = abierta ? negPorId[abierta.negocio_id] : null;
          const info = abierta ? estadoInfo(abierta.estado) : null;
          const tipoNeg = TIPO_EVENTO_A_NEGOCIO[ev.type] || '';
          const opciones = negocios.filter((x) => x.estado !== 'descartado').sort((a, b) => (a.tipo === tipoNeg ? -1 : 1) - (b.tipo === tipoNeg ? -1 : 1) || a.nombre.localeCompare(b.nombre));
          const wa = neg ? waLink(neg.telefono) : null;
          return (
            <div key={ev.id} style={{ ...card, borderLeft: `5px solid ${info ? info.color : '#DC2626'}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 13, color: '#6B7280', textTransform: 'capitalize' }}>{fechaCorta(ev.date)} · {horaAmPm(ev.time)} · {ev.event_status === 'draft' ? 'Borrador' : 'Publicado'}</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#111827' }}>{ev.name.trim()}</div>
                </div>
                {abierta && info ? (
                  <select value={abierta.estado} disabled={guardando === abierta.id} onChange={(e) => cambiarEstado(abierta, e.target.value)}
                    style={{ ...input, width: 'auto', background: info.bg, color: info.color, fontWeight: 700, border: 'none' }}>
                    {ESTADOS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                  </select>
                ) : null}
              </div>
              {abierta && neg ? (
                <div style={{ marginTop: 10, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', fontSize: 14 }}>
                  <b>{neg.nombre}</b>
                  {neg.zona ? <span style={{ color: '#6B7280' }}>{neg.zona}</span> : null}
                  {abierta.personas ? <span>{abierta.personas} personas</span> : null}
                  <span style={{ color: '#6B7280' }}>Gestiona: {abierta.gestiona === 'claude' ? 'Claude' : 'Johnatan'}</span>
                  {abierta.contactado_at ? <span style={{ color: '#6B7280' }}>Contactado {hace(abierta.contactado_at)}</span> : null}
                  {wa ? <a href={wa} target="_blank" rel="noreferrer" style={{ color: '#059669', fontWeight: 700 }}>WhatsApp</a> : null}
                </div>
              ) : (
                <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ color: '#B91C1C', fontWeight: 700, fontSize: 14 }}>Sin lugar asignado</span>
                  <select defaultValue="" disabled={guardando === ev.id} onChange={(e) => asignar(ev, e.target.value)} style={{ ...input, width: 'auto', maxWidth: 320 }}>
                    <option value="">Asignar negocio…</option>
                    {opciones.map((x) => <option key={x.id} value={x.id}>{x.nombre}{x.estado === 'prospecto' ? ' (nuevo)' : ''}</option>)}
                  </select>
                </div>
              )}
              {abierta && neg && abierta.estado === 'confirmado' ? (() => {
                const gps = coords(ev.latitude, ev.longitude);
                const falta = !ev.location_address || !ev.maps_link || !gps;
                return (
                  <div style={{ marginTop: 10, background: '#ECFDF5', borderRadius: 10, padding: 10, fontSize: 13, color: '#065F46', lineHeight: 1.6 }}>
                    <div style={{ fontWeight: 800 }}>✅ Reservado — así quedó el lugar en el evento</div>
                    <div>🏪 {ev.location_name || <i>sin nombre</i>}</div>
                    <div>📍 {ev.location_address || <i>sin dirección</i>}</div>
                    <div>🧭 {gps || <i>sin coordenadas GPS</i>}</div>
                    <div>🗺️ {ev.maps_link ? <a href={ev.maps_link} target="_blank" rel="noreferrer" style={{ color: '#2563EB' }}>{ev.maps_link}</a> : <i>sin link de ubicación</i>}</div>
                    {falta || (ev.location_name || '') !== neg.nombre ? (
                      <button style={{ ...btn, marginTop: 6, background: '#065F46', color: 'white', fontSize: 13 }} disabled={guardando === ev.id}
                        onClick={async () => { setGuardando(ev.id); await cargarLugarEnEvento(ev.id, neg); setGuardando(null); cargar(); }}>
                        Cargar los datos de {neg.nombre} en el evento
                      </button>
                    ) : null}
                  </div>
                );
              })() : null}
              {abierta ? (
                <textarea defaultValue={abierta.notas || ''} placeholder="Notas de la reserva" onBlur={(e) => guardarNota(abierta, e.target.value)}
                  style={{ ...input, marginTop: 10, minHeight: 38, fontFamily: 'inherit' }} />
              ) : null}
              {historico.length ? (
                <div style={{ marginTop: 8, fontSize: 12, color: '#9CA3AF' }}>
                  Antes: {historico.map((h) => `${negPorId[h.negocio_id]?.nombre || '?'} (${estadoInfo(h.estado).label.toLowerCase()})`).join(' · ')}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  }

  // ---------- Vista: directorio ----------
  function vistaDirectorio() {
    const lista = negocios.filter((x) => (filtroTipo === 'todos' || x.tipo === filtroTipo) && (filtroEstadoNeg === 'todos' || x.estado === filtroEstadoNeg));
    return (
      <div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} style={{ ...input, width: 'auto' }}>
            <option value="todos">Todos los tipos</option>
            {TIPOS.map((t) => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}
          </select>
          <select value={filtroEstadoNeg} onChange={(e) => setFiltroEstadoNeg(e.target.value)} style={{ ...input, width: 'auto' }}>
            <option value="todos">Todos</option>
            <option value="activo">Ya trabajamos</option>
            <option value="prospecto">Nuevos (prospectos)</option>
            <option value="descartado">Descartados</option>
          </select>
          <button style={{ ...btn, background: '#6B21A8', color: 'white' }}
            onClick={() => setEditando({ id: '', nombre: '', tipo: 'restaurante', zona: '', direccion: '', telefono: '', contacto_nombre: '', canal: 'whatsapp', instagram: '', maps_link: '', capacidad: null, estado: 'prospecto', notas: '', latitude: null, longitude: null })}>
            + Agregar negocio
          </button>
        </div>
        {lista.map((neg) => {
          const h = historial[neg.id] || { n: 0, ultima: null };
          const wa = waLink(neg.telefono);
          const proxima = reservas
            .filter((r) => r.negocio_id === neg.id && ABIERTOS.includes(r.estado))
            .map((r) => eventos.find((e) => e.id === r.event_id))
            .filter(Boolean) as Evento[];
          return (
            <div key={neg.id} style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>{neg.nombre}
                    <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, color: neg.estado === 'activo' ? '#065F46' : neg.estado === 'prospecto' ? '#1E40AF' : '#6B7280' }}>
                      {neg.estado === 'activo' ? 'Ya trabajamos' : neg.estado === 'prospecto' ? 'Nuevo' : 'Descartado'}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: '#6B7280' }}>{TIPO_LABEL[neg.tipo] || neg.tipo}{neg.zona ? ` · ${neg.zona}` : ''}{neg.direccion ? ` · ${neg.direccion}` : ''}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {wa ? <a href={wa} target="_blank" rel="noreferrer" style={{ ...btn, background: '#25D366', color: 'white', textDecoration: 'none' }}>WhatsApp</a> : null}
                  {neg.maps_link ? <a href={neg.maps_link} target="_blank" rel="noreferrer" style={{ ...btn, background: '#F3F4F6', color: '#111827', textDecoration: 'none' }}>Mapa</a> : null}
                  <button style={{ ...btn, background: '#F3F4F6', color: '#111827' }} onClick={() => setEditando({ ...neg })}>Editar</button>
                </div>
              </div>
              <div style={{ marginTop: 8, display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, color: '#374151' }}>
                <span>📞 {neg.telefono || 'sin teléfono'}{neg.contacto_nombre ? ` (${neg.contacto_nombre})` : ''}</span>
                <span>🎉 {h.n} evento{h.n === 1 ? '' : 's'} hechos{h.ultima ? ` · último ${fechaCorta(h.ultima)}` : ''}</span>
                {coords(neg.latitude, neg.longitude) ? <span>🧭 {coords(neg.latitude, neg.longitude)}</span> : <span style={{ color: '#B45309' }}>🧭 sin coordenadas</span>}
                {neg.instagram ? <span>📷 {neg.instagram}</span> : null}
                {neg.capacidad ? <span>👥 hasta {neg.capacidad}</span> : null}
                {proxima.length ? <span style={{ color: '#6B21A8', fontWeight: 700 }}>Próximo: {proxima.map((e) => e.name.trim()).join(', ')}</span> : null}
              </div>
              {neg.maps_link ? <div style={{ marginTop: 6, fontSize: 13 }}>🗺️ <a href={neg.maps_link} target="_blank" rel="noreferrer" style={{ color: '#2563EB' }}>{neg.maps_link}</a></div> : null}
              {neg.notas ? <div style={{ marginTop: 6, fontSize: 13, color: '#6B7280' }}>{neg.notas}</div> : null}
            </div>
          );
        })}
      </div>
    );
  }

  function formulario() {
    if (!editando) return null;
    const set = (k: keyof Negocio, v: any) => setEditando({ ...editando, [k]: v });
    const campo = (label: string, k: keyof Negocio) => (
      <label style={{ display: 'block', marginBottom: 10, fontSize: 13, color: '#374151' }}>{label}
        <input style={{ ...input, marginTop: 4 }} value={(editando[k] as any) ?? ''} onChange={(e) => set(k, k === 'capacidad' ? (e.target.value ? parseInt(e.target.value, 10) : null)
          : (k === 'latitude' || k === 'longitude') ? (e.target.value.trim() && !isNaN(Number(e.target.value)) ? Number(e.target.value) : e.target.value.trim() ? e.target.value : null)
          : e.target.value)} />
      </label>
    );
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }}>
        <div style={{ background: 'white', borderRadius: 16, padding: 20, width: 'min(520px, 92vw)', maxHeight: '90vh', overflowY: 'auto' }}>
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>{editando.id ? 'Editar negocio' : 'Nuevo negocio'}</div>
          {campo('Nombre', 'nombre')}
          <label style={{ display: 'block', marginBottom: 10, fontSize: 13, color: '#374151' }}>Tipo
            <select style={{ ...input, marginTop: 4 }} value={editando.tipo} onChange={(e) => set('tipo', e.target.value)}>
              {TIPOS.map((t) => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}
            </select>
          </label>
          <label style={{ display: 'block', marginBottom: 10, fontSize: 13, color: '#374151' }}>Estado
            <select style={{ ...input, marginTop: 4 }} value={editando.estado} onChange={(e) => set('estado', e.target.value)}>
              <option value="activo">Ya trabajamos</option><option value="prospecto">Nuevo (prospecto)</option><option value="descartado">Descartado</option>
            </select>
          </label>
          {campo('Zona', 'zona')}{campo('Dirección', 'direccion')}{campo('Teléfono / WhatsApp', 'telefono')}
          {campo('Nombre del contacto', 'contacto_nombre')}{campo('Instagram', 'instagram')}{campo('Link de Google Maps', 'maps_link')}{campo('Latitud (GPS)', 'latitude')}{campo('Longitud (GPS)', 'longitude')}{campo('Capacidad', 'capacidad')}
          <label style={{ display: 'block', marginBottom: 10, fontSize: 13, color: '#374151' }}>Notas
            <textarea style={{ ...input, marginTop: 4, minHeight: 70, fontFamily: 'inherit' }} value={editando.notas || ''} onChange={(e) => set('notas', e.target.value)} />
          </label>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button style={{ ...btn, background: '#F3F4F6' }} onClick={() => setEditando(null)}>Cancelar</button>
            <button style={{ ...btn, background: '#6B21A8', color: 'white' }} disabled={!editando.nombre.trim()} onClick={() => guardarNegocio(editando)}>Guardar</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Negocios y reservas', headerShown: false }} />
      <div style={{ background: '#F5F3F7', height: '100vh', overflowY: 'auto', padding: 16, boxSizing: 'border-box' }}>
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button onClick={volverAlPanel} style={{ ...btn, background: 'white', color: '#6B21A8', border: '1px solid #6B21A8' }}>← Volver al panel</button>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#6B21A8' }}>🏪 Negocios y reservas</div>
            </div>
            <button style={{ ...btn, background: '#6B21A8', color: 'white' }} onClick={cargar}>{loading ? 'Actualizando…' : '🔄 Actualizar'}</button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            {(['reservas', 'directorio'] as const).map((v) => (
              <button key={v} onClick={() => setVista(v)} style={{ ...btn, background: vista === v ? '#6B21A8' : 'white', color: vista === v ? 'white' : '#6B21A8', border: '1px solid #6B21A8' }}>
                {v === 'reservas' ? 'Reservas de eventos' : 'Directorio de negocios'}
              </button>
            ))}
          </div>
          {loading && !negocios.length ? <ActivityIndicator size="large" color="#6B21A8" style={{ marginTop: 40 }} />
            : error ? <div style={{ color: '#B91C1C' }}>{error}</div>
            : vista === 'reservas' ? vistaReservas() : vistaDirectorio()}
        </div>
      </div>
      {formulario()}
    </>
  );
}
