import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, useWindowDimensions } from 'react-native';
import { nospiColors } from '@/constants/Colors';
import { Stack } from 'expo-router';
import { supabase } from '@/lib/supabase';
import AdminShell from '@/components/admin/AdminShell';

const SUPABASE_URL = 'https://wjdiraurfbawotlcndmk.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndqZGlyYXVyZmJhd290bGNuZG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA0MDMxMTUsImV4cCI6MjA4NTk3OTExNX0.FxMBafEjIliTDzRBRlnY59i1wEcbIx6u8ZdVf1uxuj8';

const dateInputStyle: any = {
    border: '1px solid #E5E7EB',
    borderRadius: 8,
    padding: '8px 10px',
    fontSize: 13,
    backgroundColor: '#fff',
    color: '#111',
    fontFamily: 'inherit',
    outline: 'none',
    colorScheme: 'light',
};

interface EventRef {
  id: string;
  name: string;
  type: string;
  city: string;
  date: string;
}

interface AppointmentRow {
  id: string;
  created_at: string;
  status: string;
  payment_status: string;
  amount_paid_cop: number | null;
  payment_method: string | null;
  event: EventRef | null;
}

interface ZonaRow {
  created_at: string;
  zonas_preferidas: string[] | null;
  zona_otra: string | null;
}

interface SubscriptionRow {
  id: string;
  created_at: string;
  plan_type: string;
  price: number;
  status: string;
  payment_method: string;
}

async function callAdminStats(body: Record<string, any>) {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token || SUPABASE_ANON_KEY;
  const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-stats`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(json.error || `Error (HTTP ${res.status})`);
  return json;
}

function dayKey(iso: string) {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

function todayBogota() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

function formatDayLabel(day: string) {
  const parts = day.split('-');
  return `${parts[2]}/${parts[1]}`;
}

function formatDayFull(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatCOP(n: number) {
  return `$${Math.round(n).toLocaleString('es-CO')}`;
}

// Devuelve el monto REAL cobrado, o null si no hay forma de saberlo.
// - amount_paid_cop guardado (dato real: DB o API de Wompi) -> ese valor.
// - inscripcion gratuita via suscripcion activa o saldo virtual -> 0 (dato real, no una suposicion).
// - cualquier otro caso sin amount_paid_cop -> null (sin informacion de pago). Nunca se inventa un numero.
function revenueFor(a: AppointmentRow): number | null {
  if (a.amount_paid_cop != null) return a.amount_paid_cop;
  if (a.payment_method === 'subscription' || a.payment_method === 'virtual_balance') return 0;
  return null;
}

// Clasifica el origen de la inscripcion para poder comparar el conteo
// directo contra el dashboard de Wompi:
// - 'wompi': pago real procesado por Wompi (pse, tarjeta, bancolombia, nequi).
// - 'subscription' / 'virtual_balance': cupo gratis por suscripcion mensual o saldo virtual.
// - 'manual': agregada a mano desde el admin (sin metodo de pago, sin transaccion).
//   Estas NO deben compararse contra Wompi porque nunca pasaron por ahi.
function paymentSource(a: AppointmentRow): 'wompi' | 'subscription' | 'virtual_balance' | 'manual' {
  if (a.payment_method === 'subscription') return 'subscription';
  if (a.payment_method === 'virtual_balance') return 'virtual_balance';
  if (a.payment_method) return 'wompi';
  return 'manual';
}

function planLabel(plan: string) {
  if (plan === '1_month') return '1 mes';
  if (plan === '3_months') return '3 meses';
  if (plan === '6_months') return '6 meses';
  return plan;
}

interface DayBar {
  day: string;
  value: number;
}

function BarChart({ data, color }: { data: DayBar[]; color: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chartScroll} contentContainerStyle={styles.chartRow}>
      {data.map((d) => (
        <View key={d.day} style={styles.chartCol}>
          <Text style={styles.chartValue}>{d.value}</Text>
          <View style={[styles.chartBar, { height: Math.max(4, (d.value / max) * 120), backgroundColor: color }]} />
          <Text style={styles.chartLabel}>{formatDayLabel(d.day)}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function StatsScreenContenido() {
  // Las dos tablas de 4 columnas no caben en un telefono. Debajo de 768 cada
  // fila se muestra como tarjeta.
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);
  const [zonaRows, setZonaRows] = useState<ZonaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState(todayBogota());
  const [dateTo, setDateTo] = useState(todayBogota());
  // La pregunta de zona se responde UNA sola vez por compra, asi que con el
  // rango por defecto (hoy) el bloque casi siempre salia vacio y parecia que
  // nadie habia respondido. Por eso arranca en acumulado y el rango de arriba
  // es opt-in solo para este bloque.
  const [zonasAcumulado, setZonasAcumulado] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const json = await callAdminStats({ action: 'report' });
      setAppointments(json.appointments || []);
      setSubscriptions(json.subscriptions || []);

      // Zonas preferidas: consulta directa, aparte del reporte. Se deja asi a
      // proposito para no tener que redesplegar la edge function admin-stats.
      // Si falla, el resto de estadisticas sigue funcionando igual.
      try {
        const { data: zd } = await supabase
          .from('appointments')
          .select('created_at, zonas_preferidas, zona_otra')
          .not('zonas_preferidas', 'is', null)
          .order('created_at', { ascending: false })
          .limit(5000);
        setZonaRows((zd as ZonaRow[]) || []);
      } catch {
        setZonaRows([]);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const apptsFiltered = useMemo(() => {
    return appointments.filter((a) => {
      const day = dayKey(a.created_at);
      return day >= dateFrom && day <= dateTo;
    });
  }, [appointments, dateFrom, dateTo]);

  const subsFiltered = useMemo(() => {
    return subscriptions.filter((s) => {
      const day = dayKey(s.created_at);
      return day >= dateFrom && day <= dateTo;
    });
  }, [subscriptions, dateFrom, dateTo]);

  // Conteo de zonas marcadas y de lo que la gente escribio en "Otra".
  // OJO: es una PREFERENCIA, no el lugar donde fue el evento.
  const zonasResumen = useMemo(() => {
    const ETIQUETAS: Record<string, string> = {
      poblado: 'El Poblado',
      laureles: 'Laureles',
      envigado: 'Envigado',
      otra: 'Otra',
    };
    const conteo: Record<string, number> = {};
    const libres: Record<string, number> = {};
    let personas = 0;
    for (const r of zonaRows) {
      const day = dayKey(r.created_at);
      if (!zonasAcumulado && (day < dateFrom || day > dateTo)) continue;
      if (!Array.isArray(r.zonas_preferidas) || r.zonas_preferidas.length === 0) continue;
      personas += 1;
      for (const z of r.zonas_preferidas) conteo[z] = (conteo[z] || 0) + 1;
      const otra = (r.zona_otra || '').trim();
      if (otra) {
        const clave = otra.toLocaleLowerCase('es-CO');
        libres[clave] = (libres[clave] || 0) + 1;
      }
    }
    const filas = Object.entries(conteo)
      .map(([k, n]) => ({ zona: ETIQUETAS[k] || k, n }))
      .sort((a, b) => b.n - a.n);
    const maximo = filas.length ? filas[0].n : 0;
    const escritas = Object.entries(libres)
      .map(([texto, n]) => ({ texto: texto.charAt(0).toLocaleUpperCase('es-CO') + texto.slice(1), n }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 25);
    return { filas, maximo, escritas, personas };
  }, [zonaRows, dateFrom, dateTo, zonasAcumulado]);

  const apptsByDay = useMemo(() => {
    const map: Record<string, { day: string; count: number; revenue: number; unknown: number; wompiCount: number; manualCount: number }> = {};
    for (const a of apptsFiltered) {
      const day = dayKey(a.created_at);
      if (!map[day]) map[day] = { day, count: 0, revenue: 0, unknown: 0, wompiCount: 0, manualCount: 0 };
      map[day].count += 1;
      const r = revenueFor(a);
      if (r != null) map[day].revenue += r;
      else map[day].unknown += 1;
      const source = paymentSource(a);
      if (source === 'wompi') map[day].wompiCount += 1;
      else if (source === 'manual') map[day].manualCount += 1;
    }
    return Object.values(map).sort((x, y) => x.day.localeCompare(y.day));
  }, [apptsFiltered]);

  const apptsByDayEvent = useMemo(() => {
    const map: Record<string, { day: string; eventName: string; count: number; revenue: number; unknown: number; wompiCount: number; manualCount: number }> = {};
    for (const a of apptsFiltered) {
      const day = dayKey(a.created_at);
      const eventName = a.event?.name || 'Sin evento';
      const key = `${day}|${eventName}`;
      if (!map[key]) map[key] = { day, eventName, count: 0, revenue: 0, unknown: 0, wompiCount: 0, manualCount: 0 };
      map[key].count += 1;
      const r = revenueFor(a);
      if (r != null) map[key].revenue += r;
      else map[key].unknown += 1;
      const source = paymentSource(a);
      if (source === 'wompi') map[key].wompiCount += 1;
      else if (source === 'manual') map[key].manualCount += 1;
    }
    return Object.values(map).sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : x.eventName.localeCompare(y.eventName)));
  }, [apptsFiltered]);

  const subsByDay = useMemo(() => {
    const map: Record<string, { day: string; count: number; revenue: number }> = {};
    for (const s of subsFiltered) {
      const day = dayKey(s.created_at);
      if (!map[day]) map[day] = { day, count: 0, revenue: 0 };
      map[day].count += 1;
      map[day].revenue += Number(s.price) || 0;
    }
    return Object.values(map).sort((x, y) => x.day.localeCompare(y.day));
  }, [subsFiltered]);

  const subsByDayPlan = useMemo(() => {
    const map: Record<string, { day: string; plan: string; count: number; revenue: number }> = {};
    for (const s of subsFiltered) {
      const day = dayKey(s.created_at);
      const key = `${day}|${s.plan_type}`;
      if (!map[key]) map[key] = { day, plan: s.plan_type, count: 0, revenue: 0 };
      map[key].count += 1;
      map[key].revenue += Number(s.price) || 0;
    }
    return Object.values(map).sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : x.plan.localeCompare(y.plan)));
  }, [subsFiltered]);

  const totalAppts = apptsFiltered.length;
  const totalApptsRevenue = apptsFiltered.reduce((s, a) => { const r = revenueFor(a); return r != null ? s + r : s; }, 0);
  const totalApptsUnknown = apptsFiltered.filter((a) => revenueFor(a) == null).length;
  const totalWompi = apptsFiltered.filter((a) => paymentSource(a) === 'wompi').length;
  const totalManual = apptsFiltered.filter((a) => paymentSource(a) === 'manual').length;
  const totalSubs = subsFiltered.length;
  const totalSubsRevenue = subsFiltered.reduce((s, su) => s + (Number(su.price) || 0), 0);

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, isMobile && styles.contentMobile]}>
      <Stack.Screen options={{ title: 'Estadísticas' }} />

      <Text style={[styles.title, isMobile && { fontSize: 21 }]}>Estadísticas</Text>
      <Text style={styles.subtitle}>Inscripciones a eventos y suscripciones mensuales, día por día.</Text>

      <View style={styles.filterBar}>
        <View style={styles.filterField}>
          <Text style={styles.filterLabel}>Desde</Text>
          <input type="date" value={dateFrom} max={dateTo} onChange={(e: any) => setDateFrom(e.target.value)} style={dateInputStyle} />
        </View>
        <View style={styles.filterField}>
          <Text style={styles.filterLabel}>Hasta</Text>
          <input type="date" value={dateTo} min={dateFrom} onChange={(e: any) => setDateTo(e.target.value)} style={dateInputStyle} />
        </View>
        <TouchableOpacity style={styles.filterBtn} onPress={() => { const t = todayBogota(); setDateFrom(t); setDateTo(t); }}>
          <Text style={styles.filterBtnText}>Hoy</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.filterBtn} onPress={() => { setDateFrom('2000-01-01'); setDateTo(todayBogota()); }}>
          <Text style={styles.filterBtnText}>Todo el histórico</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={nospiColors.purpleDark} style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : (
        <>
          <View style={styles.cardsRow}>
            <View style={[styles.card, isMobile && styles.cardMobile]}>
              <Text style={styles.cardValue}>{totalAppts}</Text>
              <Text style={styles.cardLabel}>Inscripciones a eventos (total)</Text>
            </View>
            <View style={[styles.card, isMobile && styles.cardMobile]}>
              <Text style={styles.cardValue}>{totalWompi}</Text>
              <Text style={styles.cardLabel}>Pagadas por Wompi</Text>
            </View>
            <View style={[styles.card, isMobile && styles.cardMobile]}>
              <Text style={styles.cardValue}>{totalManual}</Text>
              <Text style={styles.cardLabel}>Agregadas manualmente (sin pago)</Text>
            </View>
            <View style={[styles.card, isMobile && styles.cardMobile]}>
              <Text style={styles.cardValue}>{formatCOP(totalApptsRevenue)}</Text>
              <Text style={styles.cardLabel}>Recaudado en eventos (real)</Text>
            </View>
            <View style={[styles.card, isMobile && styles.cardMobile]}>
              <Text style={styles.cardValue}>{totalApptsUnknown}</Text>
              <Text style={styles.cardLabel}>Sin información de pago</Text>
            </View>
            <View style={[styles.card, isMobile && styles.cardMobile]}>
              <Text style={styles.cardValue}>{totalSubs}</Text>
              <Text style={styles.cardLabel}>Suscripciones mensuales</Text>
            </View>
            <View style={[styles.card, isMobile && styles.cardMobile]}>
              <Text style={styles.cardValue}>{formatCOP(totalSubsRevenue)}</Text>
              <Text style={styles.cardLabel}>Ingreso por suscripciones</Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Inscripciones a eventos por día</Text>
          {apptsByDay.length === 0 ? (
            <Text style={styles.emptyText}>No hay inscripciones en el rango seleccionado.</Text>
          ) : (
            <BarChart data={apptsByDay.map((d) => ({ day: d.day, value: d.count }))} color={nospiColors.purpleDark} />
          )}

          <Text style={styles.sectionTitle}>Inscripciones por día y evento</Text>
          {apptsByDayEvent.length === 0 ? (
            <Text style={styles.emptyText}>No hay inscripciones en el rango seleccionado.</Text>
          ) : isMobile ? (
            <View style={styles.mList}>
              {apptsByDayEvent.map((row) => (
                <View key={`${row.day}|${row.eventName}`} style={styles.mCard}>
                  <Text style={styles.mTitle}>{row.eventName}</Text>
                  <Text style={styles.mDate}>{formatDayFull(row.day)}</Text>
                  <View style={styles.mGrid}>
                    <View style={styles.mCell}>
                      <Text style={styles.mLabel}>Inscripciones</Text>
                      <Text style={styles.mValue}>{row.count}</Text>
                      <Text style={styles.tdMuted}>{row.wompiCount} por Wompi{row.manualCount > 0 ? ` · ${row.manualCount} manual` : ''}</Text>
                    </View>
                    <View style={styles.mCell}>
                      <Text style={styles.mLabel}>Recaudo</Text>
                      <Text style={styles.mValue}>{formatCOP(row.revenue)}</Text>
                      {row.unknown > 0 ? <Text style={styles.tdMuted}>+{row.unknown} sin información</Text> : null}
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.table}>
              <View style={[styles.tableRow, styles.tableHeaderRow]}>
                <Text style={[styles.th, { flex: 1 }]}>Fecha</Text>
                <Text style={[styles.th, { flex: 1.6 }]}>Evento</Text>
                <Text style={[styles.th, { flex: 0.9 }]}>Inscripciones</Text>
                <Text style={[styles.th, { flex: 1.2 }]}>Recaudo</Text>
              </View>
              {apptsByDayEvent.map((row) => (
                <View key={`${row.day}|${row.eventName}`} style={styles.tableRow}>
                  <Text style={[styles.td, { flex: 1 }]}>{formatDayFull(row.day)}</Text>
                  <Text style={[styles.td, { flex: 1.6, fontWeight: '600' }]}>{row.eventName}</Text>
                  <View style={{ flex: 0.9 }}>
                    <Text style={styles.td}>{row.count}</Text>
                    <Text style={styles.tdMuted}>{row.wompiCount} por Wompi{row.manualCount > 0 ? ` · ${row.manualCount} manual` : ''}</Text>
                  </View>
                  <View style={{ flex: 1.2 }}>
                    <Text style={styles.td}>{formatCOP(row.revenue)}</Text>
                    {row.unknown > 0 ? <Text style={styles.tdMuted}>+{row.unknown} sin información</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          )}
          <Text style={styles.noteText}>El recaudo mostrado es el monto real registrado (base de datos o API de Wompi). Las inscripciones marcadas "sin información" no tienen un pago rastreable y no se les asigna ningún valor estimado. "Por Wompi" son las que sí deberían coincidir con el dashboard de Wompi; las "manuales" fueron agregadas a mano desde el admin y nunca pasaron por Wompi.</Text>

          <Text style={styles.sectionTitle}>Suscripciones mensuales por día</Text>
          {subsByDay.length === 0 ? (
            <Text style={styles.emptyText}>No hay suscripciones en el rango seleccionado.</Text>
          ) : (
            <BarChart data={subsByDay.map((d) => ({ day: d.day, value: d.count }))} color="#10B981" />
          )}

          <Text style={styles.sectionTitle}>Suscripciones por día y plan</Text>
          {subsByDayPlan.length === 0 ? (
            <Text style={styles.emptyText}>No hay suscripciones en el rango seleccionado.</Text>
          ) : isMobile ? (
            <View style={styles.mList}>
              {subsByDayPlan.map((row) => (
                <View key={`${row.day}|${row.plan}`} style={styles.mCard}>
                  <Text style={styles.mTitle}>{planLabel(row.plan)}</Text>
                  <Text style={styles.mDate}>{formatDayFull(row.day)}</Text>
                  <View style={styles.mGrid}>
                    <View style={styles.mCell}>
                      <Text style={styles.mLabel}>Suscripciones</Text>
                      <Text style={styles.mValue}>{row.count}</Text>
                    </View>
                    <View style={styles.mCell}>
                      <Text style={styles.mLabel}>Ingreso</Text>
                      <Text style={styles.mValue}>{formatCOP(row.revenue)}</Text>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.table}>
              <View style={[styles.tableRow, styles.tableHeaderRow]}>
                <Text style={[styles.th, { flex: 1 }]}>Fecha</Text>
                <Text style={[styles.th, { flex: 1 }]}>Plan</Text>
                <Text style={[styles.th, { flex: 0.8 }]}>Suscripciones</Text>
                <Text style={[styles.th, { flex: 1 }]}>Ingreso</Text>
              </View>
              {subsByDayPlan.map((row) => (
                <View key={`${row.day}|${row.plan}`} style={styles.tableRow}>
                  <Text style={[styles.td, { flex: 1 }]}>{formatDayFull(row.day)}</Text>
                  <Text style={[styles.td, { flex: 1, fontWeight: '600' }]}>{planLabel(row.plan)}</Text>
                  <Text style={[styles.td, { flex: 0.8 }]}>{row.count}</Text>
                  <Text style={[styles.td, { flex: 1 }]}>{formatCOP(row.revenue)}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Zonas que pide la gente. Es DEMANDA, no donde fue el evento: sirve
              para decidir a que zonas vale la pena abrir. Mismo criterio que el
              panel de ciudades buscadas. */}
          <Text style={styles.sectionTitle}>Zonas que pide la gente</Text>
          <View style={styles.zonaToggle}>
            <TouchableOpacity
              style={[styles.filterBtn, zonasAcumulado && styles.filterBtnOn]}
              onPress={() => setZonasAcumulado(true)}
            >
              <Text style={[styles.filterBtnText, zonasAcumulado && styles.filterBtnTextOn]}>Acumulado</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.filterBtn, !zonasAcumulado && styles.filterBtnOn]}
              onPress={() => setZonasAcumulado(false)}
            >
              <Text style={[styles.filterBtnText, !zonasAcumulado && styles.filterBtnTextOn]}>Rango de arriba</Text>
            </TouchableOpacity>
          </View>
          {zonasResumen.filas.length === 0 ? (
            <Text style={styles.emptyText}>
              {zonasAcumulado
                ? 'Todavia nadie ha respondido la pregunta de zona. Aparece al inscribirse a un evento presencial.'
                : 'Nadie respondio la pregunta de zona en el rango seleccionado. Cambia a "Acumulado" para ver todas las respuestas.'}
            </Text>
          ) : (
            <>
              <Text style={styles.zonaNota}>
                {zonasResumen.personas} {zonasResumen.personas === 1 ? 'persona respondio' : 'personas respondieron'}
                {zonasAcumulado ? ' desde que existe la pregunta' : ' en el rango de arriba'}. Es lo que les gustaria, no donde fue el evento.
              </Text>
              <View style={styles.table}>
                {zonasResumen.filas.map((f) => (
                  <View key={f.zona} style={styles.tableRow}>
                    <Text style={[styles.td, { flex: 1, fontWeight: '600' }]}>{f.zona}</Text>
                    <View style={{ flex: 1.4, justifyContent: 'center' }}>
                      <View
                        style={[
                          styles.zonaBarra,
                          { width: `${zonasResumen.maximo ? Math.round((f.n / zonasResumen.maximo) * 100) : 0}%` },
                        ]}
                      />
                    </View>
                    <Text style={[styles.td, { flex: 0.4, textAlign: 'right', fontWeight: '700' }]}>{f.n}</Text>
                  </View>
                ))}
              </View>

              {zonasResumen.escritas.length > 0 && (
                <>
                  <Text style={styles.sectionTitle}>Lo que escribieron en "Otra"</Text>
                  <Text style={styles.zonaNota}>
                    Este es el dato que no se tenia de ninguna otra forma: zonas donde Nospi todavia no hace nada.
                  </Text>
                  <View style={styles.table}>
                    {zonasResumen.escritas.map((e) => (
                      <View key={e.texto} style={styles.tableRow}>
                        <Text style={[styles.td, { flex: 1, fontStyle: 'italic' }]}>{e.texto}</Text>
                        <Text style={[styles.td, { flex: 0.3, textAlign: 'right', fontWeight: '700' }]}>{e.n}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  zonaNota: { fontSize: 12, color: '#6B7280', marginTop: -6, marginBottom: 10, lineHeight: 17 },
  zonaToggle: { flexDirection: 'row', gap: 8, marginTop: -4, marginBottom: 12 },
  zonaBarra: { height: 8, borderRadius: 99, backgroundColor: nospiColors.purpleMid, minWidth: 4 },
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  content: { padding: 24, paddingBottom: 60, maxWidth: 960, width: '100%', alignSelf: 'center' },
  contentMobile: { padding: 14, paddingBottom: 60 },
  title: { fontSize: 26, fontWeight: 'bold', color: nospiColors.purpleDark },
  subtitle: { fontSize: 13, color: '#6B7280', marginBottom: 16, lineHeight: 19 },
  filterBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10, marginBottom: 24 },
  filterField: { minWidth: 130 },
  filterLabel: { fontSize: 11, fontWeight: '700', color: '#6B7280', marginBottom: 4, textTransform: 'uppercase' },
  filterInput: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, backgroundColor: '#fff', color: '#111' },
  filterBtn: { borderWidth: 1, borderColor: nospiColors.purpleDark, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
  filterBtnText: { color: nospiColors.purpleDark, fontSize: 12, fontWeight: '600' },
  filterBtnOn: { backgroundColor: nospiColors.purpleDark },
  filterBtnTextOn: { color: '#fff' },
  errorText: { color: '#A32D2D', fontSize: 13, marginTop: 12 },
  emptyText: { color: '#9CA3AF', fontSize: 14, marginVertical: 16, textAlign: 'center' },
  noteText: { color: '#9CA3AF', fontSize: 11, marginTop: -20, marginBottom: 24, fontStyle: 'italic' },
  cardsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 28 },
  card: { flexGrow: 1, minWidth: 160, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB', padding: 16 },
  cardMobile: { minWidth: 0, flexBasis: '46%', padding: 12 },
  cardValue: { fontSize: 22, fontWeight: 'bold', color: nospiColors.purpleDark },
  cardLabel: { fontSize: 12, color: '#6B7280', marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#111', marginTop: 12, marginBottom: 12 },
  chartScroll: { marginBottom: 28 },
  chartRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 4, paddingBottom: 4 },
  chartCol: { alignItems: 'center', width: 40 },
  chartValue: { fontSize: 11, color: '#374151', marginBottom: 4, fontWeight: '600' },
  chartBar: { width: 18, borderRadius: 4 },
  chartLabel: { fontSize: 9, color: '#9CA3AF', marginTop: 6 },
  table: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', overflow: 'hidden', marginBottom: 28 },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  tableHeaderRow: { backgroundColor: '#F9FAFB' },
  th: { fontSize: 12, fontWeight: '700', color: '#6B7280', textTransform: 'uppercase' },
  td: { fontSize: 13, color: '#111' },
  tdMuted: { fontSize: 10, color: '#9CA3AF', marginTop: 2, fontStyle: 'italic' },
  // --- tarjetas de celular (reemplazan las tablas debajo de 768px) ---
  mList: { gap: 10, marginBottom: 28 },
  mCard: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', padding: 14 },
  mTitle: { fontSize: 14.5, fontWeight: '700', color: '#111', lineHeight: 20 },
  mDate: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },
  mGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 },
  mCell: { flexGrow: 1, flexBasis: '42%', minWidth: 0 },
  mLabel: { fontSize: 10, fontWeight: '700', color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.3 },
  mValue: { fontSize: 15, fontWeight: '700', color: '#111', marginTop: 2 },
});

// Con el menu lateral del admin (web), igual que el panel principal.
export default function StatsScreen() {
  return React.createElement(AdminShell, { active: 'stats', children: React.createElement(StatsScreenContenido) });
}
