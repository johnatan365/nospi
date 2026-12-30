// Pestana "WhatsApp avisos" dentro de Comunicacion (admin web).
// Muestra, en solo lectura, todo lo que sale y entra por el numero oficial de
// avisos (Nospi Avisos, +57 312 804 7187): las plantillas automaticas que se
// le mandan a cada persona y lo que la gente responde (que recibe una
// respuesta automatica con el enlace al WhatsApp de soporte).
// Datos: RPC admin_wa_conversaciones() y admin_wa_mensajes(p_tel), solo admin.
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, TextInput, useWindowDimensions } from 'react-native';
import { supabase } from '@/lib/supabase';

type Conversacion = {
  telefono: string;
  nombre: string | null;
  user_id: string | null;
  ultimo_texto: string | null;
  ultimo_at: string;
  total: number;
  entrantes: number;
  ultimo_entrante_at: string | null;
};

type Mensaje = {
  created_at: string;
  entrante: boolean;
  accion: string;
  plantilla: string | null;
  texto: string | null;
  estado: string | null;
  evento: string | null;
};

const VINO = '#880E4F';

function hora(iso: string) {
  const d = new Date(iso);
  const hoy = new Date();
  const mismoDia = d.toDateString() === hoy.toDateString();
  return d.toLocaleString('es-CO', mismoDia
    ? { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' }
    : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });
}

function telBonito(t: string) {
  const d = (t || '').replace(/\D/g, '');
  if (d.startsWith('57') && d.length === 12) return `+57 ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}`;
  return `+${d}`;
}

function marcaEstado(estado: string | null) {
  if (estado === 'read') return { txt: '✓✓ Leído', color: '#2563eb' };
  if (estado === 'delivered') return { txt: '✓✓ Entregado', color: '#6b7280' };
  if (estado === 'sent') return { txt: '✓ Enviado', color: '#6b7280' };
  if (estado === 'failed') return { txt: '⚠️ No se entregó', color: '#b91c1c' };
  return { txt: '✓ Enviado', color: '#9ca3af' };
}

const NOMBRE_PLANTILLA: Record<string, string> = {
  nospi_quedaste_dentro: 'Inscripción',
  nospi_inscripcion_confirmada: 'Inscripción',
  nospi_lugar_revelado: 'Lugar revelado',
  nospi_hoy_es: 'Hoy es',
  nospi_alerta_division: 'Alerta división',
  nospi_aviso_inscritos: 'Alerta división',
};

export default function WhatsAppAvisos() {
  const { width } = useWindowDimensions();
  const angosto = width < 900;
  const [convs, setConvs] = useState<Conversacion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activa, setActiva] = useState<Conversacion | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [cargandoMsgs, setCargandoMsgs] = useState(false);
  const [busqueda, setBusqueda] = useState('');

  const cargarConvs = useCallback(async () => {
    setCargando(true);
    setError(null);
    const { data, error: e } = await supabase.rpc('admin_wa_conversaciones');
    if (e) setError(e.message);
    setConvs((data as Conversacion[]) || []);
    setCargando(false);
  }, []);

  const abrir = useCallback(async (c: Conversacion) => {
    setActiva(c);
    setCargandoMsgs(true);
    const { data } = await supabase.rpc('admin_wa_mensajes', { p_tel: c.telefono });
    setMensajes((data as Mensaje[]) || []);
    setCargandoMsgs(false);
  }, []);

  useEffect(() => { cargarConvs(); }, [cargarConvs]);

  const filtradas = convs.filter((c) => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return true;
    return (c.nombre || '').toLowerCase().includes(q) || c.telefono.includes(q.replace(/\D/g, '') || '§');
  });

  const lista = (
    <View style={{ width: angosto ? '100%' : 340, borderRightWidth: angosto ? 0 : 1, borderColor: '#eee', flexShrink: 0 }}>
      <View style={{ flexDirection: 'row', gap: 8, padding: 10, alignItems: 'center' }}>
        <TextInput
          value={busqueda}
          onChangeText={setBusqueda}
          placeholder="Buscar por nombre o número"
          style={{ flex: 1, borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 }}
        />
        <TouchableOpacity onPress={() => { cargarConvs(); if (activa) abrir(activa); }} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: '#f1f1f4' }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: '#374151' }}>↻</Text>
        </TouchableOpacity>
      </View>
      <ScrollView style={{ flex: 1 }}>
        {cargando ? (
          <ActivityIndicator color={VINO} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={{ color: '#b91c1c', padding: 14 }}>{error}</Text>
        ) : filtradas.length === 0 ? (
          <Text style={{ color: '#6b7280', padding: 14 }}>Todavía no hay mensajes por este número.</Text>
        ) : filtradas.map((c) => {
          const sel = activa?.telefono === c.telefono;
          return (
            <TouchableOpacity key={c.telefono} onPress={() => abrir(c)}
              style={{ paddingVertical: 10, paddingHorizontal: 12, backgroundColor: sel ? '#FCE7F3' : '#fff', borderBottomWidth: 1, borderColor: '#f3f4f6' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text numberOfLines={1} style={{ fontWeight: '700', color: '#111827', fontSize: 14, flex: 1 }}>{c.nombre || telBonito(c.telefono)}</Text>
                <Text style={{ fontSize: 11, color: '#9ca3af', marginLeft: 8 }}>{hora(c.ultimo_at)}</Text>
              </View>
              {!!c.nombre && <Text style={{ fontSize: 11, color: '#9ca3af' }}>{telBonito(c.telefono)}</Text>}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                <Text numberOfLines={1} style={{ fontSize: 12.5, color: '#6b7280', flex: 1 }}>{(c.ultimo_texto || '').replace(/\s+/g, ' ')}</Text>
                {c.entrantes > 0 && (
                  <View style={{ backgroundColor: '#16a34a', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 1, marginLeft: 6 }}>
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{c.entrantes} resp.</Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  const chat = activa && (
    <View style={{ flex: 1, backgroundColor: '#efeae2' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#eee' }}>
        {angosto && (
          <TouchableOpacity onPress={() => setActiva(null)}><Text style={{ fontSize: 18, color: VINO, fontWeight: '700' }}>‹</Text></TouchableOpacity>
        )}
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '800', color: '#111827' }}>{activa.nombre || telBonito(activa.telefono)}</Text>
          <Text style={{ fontSize: 12, color: '#6b7280' }}>{telBonito(activa.telefono)} · {activa.total} mensajes</Text>
        </View>
        <TouchableOpacity onPress={() => window.open(`https://wa.me/${activa.telefono.replace(/\D/g, '')}`, '_blank')}
          style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f1f1f4' }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#374151' }}>Escribir desde soporte</Text>
        </TouchableOpacity>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 8 }}>
        {cargandoMsgs ? <ActivityIndicator color={VINO} style={{ marginTop: 24 }} /> : mensajes.map((m, i) => {
          const est = marcaEstado(m.estado);
          return (
            <View key={i} style={{ alignSelf: m.entrante ? 'flex-start' : 'flex-end', maxWidth: '80%' }}>
              <View style={{ backgroundColor: m.entrante ? '#fff' : '#d9fdd3', borderRadius: 10, paddingHorizontal: 11, paddingVertical: 8 }}>
                {!m.entrante && (
                  <Text style={{ fontSize: 11, fontWeight: '700', color: VINO, marginBottom: 3 }}>
                    {m.accion === 'respuesta_soporte' ? 'Respuesta automática' : (NOMBRE_PLANTILLA[m.plantilla || ''] || m.plantilla || 'Mensaje')}
                    {m.evento ? ` · ${m.evento}` : ''}
                    {m.accion === 'enviar_prueba' ? ' · prueba' : ''}
                  </Text>
                )}
                <Text style={{ fontSize: 13.5, color: '#111827', lineHeight: 19 }}>{m.texto || ''}</Text>
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                  {!m.entrante && <Text style={{ fontSize: 10.5, color: est.color }}>{est.txt}</Text>}
                  <Text style={{ fontSize: 10.5, color: '#9ca3af' }}>{hora(m.created_at)}</Text>
                </View>
              </View>
            </View>
          );
        })}
      </ScrollView>
      <View style={{ padding: 10, backgroundColor: '#fff', borderTopWidth: 1, borderColor: '#eee' }}>
        <Text style={{ fontSize: 12, color: '#6b7280', textAlign: 'center' }}>
          Solo lectura. Este número es de avisos: si alguien escribe, recibe una respuesta automática con el enlace al WhatsApp de soporte (301 771 4655).
        </Text>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, minHeight: 520, flexDirection: 'row', backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#eee' }}>
      {(!angosto || !activa) && lista}
      {!angosto && !activa && (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fafafa' }}>
          <Text style={{ color: '#9ca3af' }}>Elige una conversación</Text>
        </View>
      )}
      {chat}
    </View>
  );
}
