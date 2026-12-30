import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, TextInput, Platform, useWindowDimensions } from 'react-native';
import { nospiColors } from '@/constants/Colors';
import { Stack } from 'expo-router';
import { supabase } from '@/lib/supabase';
import AdminShell from '@/components/admin/AdminShell';

const SUPABASE_URL = 'https://wjdiraurfbawotlcndmk.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndqZGlyYXVyZmJhd290bGNuZG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA0MDMxMTUsImV4cCI6MjA4NTk3OTExNX0.FxMBafEjIliTDzRBRlnY59i1wEcbIx6u8ZdVf1uxuj8';

interface PromoCode {
  id: string;
  code: string;
  discount_percent: number;
  max_uses: number | null;
  current_uses: number;
  expires_at: string | null;
  active: boolean;
  label: string | null;
  created_at: string;
  redemption_count: number;
  aplica_a?: 'evento' | 'suscripcion' | 'ambos';
  usos_por_persona?: number | null;
}

const APLICA_LABEL: Record<string, string> = {
  evento: 'Eventos',
  suscripcion: 'Suscripción (1er cobro)',
  ambos: 'Eventos y suscripción',
};
const PLAN_LABEL: Record<string, string> = { '1_month': '1 mes', '3_months': '3 meses', '6_months': '6 meses' };

interface RedemptionUser {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  country: string | null;
  gender: string | null;
  interested_in: string | null;
  age: number | null;
  age_range_min: number | null;
  age_range_max: number | null;
}

interface RedemptionEvent {
  id: string;
  name: string;
  date: string;
}

interface Redemption {
  id: string;
  created_at: string;
  discount_percent_applied: number;
  tipo?: string;
  plan_type?: string | null;
  monto_cobrado_cop?: number | null;
  users: RedemptionUser | null;
  events: RedemptionEvent | null;
}

async function callAdminPromoCodes(body: Record<string, any>) {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token || SUPABASE_ANON_KEY;
  const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-promo-codes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(json.error || `Error (HTTP ${res.status})`);
  return json;
}

function formatDate(iso: string | null) {
  if (!iso) return 'Sin expiración';
  return new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function genderLabel(g: string | null) {
  if (g === 'hombre' || g === 'male' || g === 'Hombre') return 'Hombre';
  if (g === 'mujer' || g === 'female' || g === 'Mujer') return 'Mujer';
  return 'No especificado';
}

function interestedInLabel(v: string | null) {
  if (v === 'hombres' || v === 'male') return 'Hombres';
  if (v === 'mujeres' || v === 'female') return 'Mujeres';
  if (v === 'ambos' || v === 'both') return 'Ambos';
  return 'No especificado';
}

function PromoCodesScreenContenido() {
  // La tabla de 7 columnas no cabe en un telefono: el codigo y la etiqueta se
  // partian letra por letra. Debajo de 768 cada codigo es una tarjeta.
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const [codes, setCodes] = useState<PromoCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formCode, setFormCode] = useState('');
  const [formDiscount, setFormDiscount] = useState('');
  const [formMaxUses, setFormMaxUses] = useState('');
  const [formExpiresAt, setFormExpiresAt] = useState('');
  const [formLabel, setFormLabel] = useState('');
  const [formAplicaA, setFormAplicaA] = useState<'evento' | 'suscripcion' | 'ambos'>('evento');
  const [formUsosPersona, setFormUsosPersona] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [redemptionsByCode, setRedemptionsByCode] = useState<Record<string, Redemption[]>>({});
  const [loadingRedemptions, setLoadingRedemptions] = useState<string | null>(null);

  const loadCodes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const json = await callAdminPromoCodes({ action: 'list' });
      setCodes(json.codes || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadCodes(); }, [loadCodes]);

  const resetForm = () => {
    setFormCode('');
    setFormDiscount('');
    setFormMaxUses('');
    setFormExpiresAt('');
    setFormLabel('');
    setFormAplicaA('evento');
    setFormUsosPersona('1');
    setFormError(null);
  };

  const handleCreate = async () => {
    setFormError(null);
    if (!formCode.trim()) { setFormError('El código es requerido.'); return; }
    const discountNum = parseInt(formDiscount, 10);
    if (!discountNum || discountNum < 1 || discountNum > 100) {
      setFormError('El porcentaje de descuento debe ser un número entre 1 y 100.');
      return;
    }
    if (formAplicaA === 'suscripcion' && discountNum >= 100) {
      setFormError('Para la suscripción el descuento debe ser menor a 100%.');
      return;
    }
    setSaving(true);
    try {
      await callAdminPromoCodes({
        action: 'create',
        code: formCode.trim(),
        discountPercent: discountNum,
        maxUses: formMaxUses.trim() || null,
        expiresAt: formExpiresAt.trim() ? new Date(formExpiresAt.trim()).toISOString() : null,
        label: formLabel.trim() || null,
        aplicaA: formAplicaA,
        usosPorPersona: formUsosPersona.trim() === '' ? 0 : parseInt(formUsosPersona, 10),
      });
      resetForm();
      setShowForm(false);
      await loadCodes();
    } catch (e: any) {
      setFormError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: PromoCode) => {
    setTogglingId(item.id);
    try {
      await callAdminPromoCodes({ action: 'update', id: item.id, updates: { active: !item.active } });
      await loadCodes();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (item: PromoCode) => {
    if (typeof window !== 'undefined' && !window.confirm(`¿Eliminar el código "${item.code}"? Esta acción no se puede deshacer.`)) return;
    setDeletingId(item.id);
    try {
      await callAdminPromoCodes({ action: 'delete', id: item.id });
      if (expandedId === item.id) setExpandedId(null);
      await loadCodes();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleRedemptions = async (item: PromoCode) => {
    if (expandedId === item.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(item.id);
    if (!redemptionsByCode[item.id]) {
      setLoadingRedemptions(item.id);
      try {
        const json = await callAdminPromoCodes({ action: 'redemptions', id: item.id });
        setRedemptionsByCode((prev) => ({ ...prev, [item.id]: json.redemptions || [] }));
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoadingRedemptions(null);
      }
    }
  };

  const renderRedemptions = (item: PromoCode) => (
    <View style={[styles.redemptionsPanel, isMobile && styles.redemptionsPanelMobile]}>
      {loadingRedemptions === item.id ? (
        <ActivityIndicator size="small" color={nospiColors.purpleDark} style={{ marginVertical: 16 }} />
      ) : (redemptionsByCode[item.id] || []).length === 0 ? (
        <Text style={styles.emptyRedemptionsText}>Nadie ha usado este código todavía.</Text>
      ) : (
        <View style={styles.redemptionsList}>
          {(redemptionsByCode[item.id] || []).map((r) => (
            <View key={r.id} style={styles.redemptionCard}>
              <View style={styles.redemptionHeaderRow}>
                <Text style={styles.redemptionName}>{r.users?.name || 'Sin nombre'}</Text>
                <Text style={styles.redemptionDate}>{formatDateTime(r.created_at)}</Text>
              </View>
              <View style={styles.redemptionGrid}>
                <Text style={[styles.redemptionField, isMobile && styles.redemptionFieldMobile]}>📧 {r.users?.email || '—'}</Text>
                <Text style={[styles.redemptionField, isMobile && styles.redemptionFieldMobile]}>📱 {r.users?.phone || '—'}</Text>
                <Text style={[styles.redemptionField, isMobile && styles.redemptionFieldMobile]}>📍 {[r.users?.city, r.users?.country].filter(Boolean).join(', ') || '—'}</Text>
                <Text style={[styles.redemptionField, isMobile && styles.redemptionFieldMobile]}>🎂 Edad: {r.users?.age ?? '—'}</Text>
                <Text style={[styles.redemptionField, isMobile && styles.redemptionFieldMobile]}>⚧ {genderLabel(r.users?.gender ?? null)}</Text>
                <Text style={[styles.redemptionField, isMobile && styles.redemptionFieldMobile]}>💘 Interesado en: {interestedInLabel(r.users?.interested_in ?? null)}</Text>
                <Text style={[styles.redemptionField, isMobile && styles.redemptionFieldMobile]}>
                  📊 Rango edad: {r.users?.age_range_min ?? '—'} - {r.users?.age_range_max ?? '—'}
                </Text>
                <Text style={[styles.redemptionField, isMobile && styles.redemptionFieldMobile]}>
                  {r.tipo === 'suscripcion'
                    ? `🔁 Suscripción ${PLAN_LABEL[r.plan_type || ''] || ''}${r.monto_cobrado_cop != null ? ` · cobrado $${Number(r.monto_cobrado_cop).toLocaleString('es-CO')}` : ''}`
                    : `🎟️ Evento: ${r.events?.name || '—'}`}
                </Text>
                <Text style={[styles.redemptionField, isMobile && styles.redemptionFieldMobile]}>💸 Descuento aplicado: {r.discount_percent_applied}%</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, isMobile && styles.contentMobile]}>
      <Stack.Screen options={{ title: 'Códigos promocionales' }} />

      <View style={[styles.headerRow, isMobile && styles.headerRowMobile]}>
        <Text style={[styles.title, isMobile && { fontSize: 21 }]}>Códigos promocionales</Text>
        <TouchableOpacity style={styles.newButton} onPress={() => { setShowForm((v) => !v); resetForm(); }}>
          <Text style={styles.newButtonText}>{showForm ? 'Cancelar' : '+ Nuevo código'}</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.subtitle}>Crea códigos para influencers o promociones puntuales. Un descuento del 100% deja la inscripción gratis; menos del 100% se descuenta del total al pagar.</Text>

      {showForm && (
        <View style={styles.formCard}>
          <Text style={styles.formLabel}>Código</Text>
          <TextInput style={styles.input} placeholder="Nombre del código" value={formCode} onChangeText={setFormCode} autoCapitalize="characters" />

          <Text style={styles.formLabel}>Porcentaje de descuento (1-100)</Text>
          <TextInput style={styles.input} placeholder="Ej: 100" value={formDiscount} onChangeText={(t) => setFormDiscount(t.replace(/\D/g, ''))} keyboardType="numeric" />

          <Text style={styles.formLabel}>¿Dónde sirve?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {(['evento', 'suscripcion', 'ambos'] as const).map((op) => (
              <TouchableOpacity
                key={op}
                onPress={() => setFormAplicaA(op)}
                style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1.5, borderColor: formAplicaA === op ? nospiColors.purpleDark : '#E5E7EB', backgroundColor: formAplicaA === op ? nospiColors.purpleDark : '#fff' }}
              >
                <Text style={{ color: formAplicaA === op ? '#fff' : '#333', fontWeight: '600', fontSize: 13 }}>{APLICA_LABEL[op]}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {formAplicaA !== 'evento' && (
            <Text style={{ fontSize: 12, color: '#666', marginTop: -6, marginBottom: 12 }}>En la suscripción el descuento aplica solo al primer cobro; las renovaciones salen al precio normal.</Text>
          )}

          <Text style={styles.formLabel}>Usos por persona</Text>
          <TextInput style={styles.input} placeholder="1 = una sola vez. Vacío = sin límite" value={formUsosPersona} onChangeText={(t) => setFormUsosPersona(t.replace(/\D/g, ''))} keyboardType="numeric" />

          <Text style={styles.formLabel}>Máximo de usos en total (opcional)</Text>
          <TextInput style={styles.input} placeholder="Vacío = sin límite" value={formMaxUses} onChangeText={(t) => setFormMaxUses(t.replace(/\D/g, ''))} keyboardType="numeric" />

          <Text style={styles.formLabel}>Fecha de expiración (opcional)</Text>
          <TextInput style={styles.input} placeholder="AAAA-MM-DD, ej: 2026-07-27" value={formExpiresAt} onChangeText={setFormExpiresAt} />

          <Text style={styles.formLabel}>Etiqueta (opcional, solo para identificarlo internamente)</Text>
          <TextInput style={styles.input} placeholder="Ej: Beta - influencer" value={formLabel} onChangeText={setFormLabel} />

          {!!formError && <Text style={styles.errorText}>{formError}</Text>}

          <TouchableOpacity style={[styles.saveButton, saving && styles.saveButtonDisabled]} onPress={handleCreate} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveButtonText}>Crear código</Text>}
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <ActivityIndicator size="large" color={nospiColors.purpleDark} style={{ marginTop: 40 }} />
      ) : error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : codes.length === 0 ? (
        <Text style={styles.emptyText}>Todavía no has creado ningún código.</Text>
      ) : (
        <View style={[styles.table, isMobile && styles.tableMobile]}>
          {!isMobile && <View style={[styles.tableRow, styles.tableHeaderRow]}>
            <Text style={[styles.th, { flex: 1.1 }]}>Código</Text>
            <Text style={[styles.th, { flex: 0.7 }]}>Descuento</Text>
            <Text style={[styles.th, { flex: 1 }]}>Usos</Text>
            <Text style={[styles.th, { flex: 1 }]}>Expira</Text>
            <Text style={[styles.th, { flex: 1.1 }]}>Etiqueta</Text>
            <Text style={[styles.th, { flex: 0.8 }]}>Estado</Text>
            <Text style={[styles.th, { flex: 1.3 }]}>Acciones</Text>
          </View>}
          {codes.map((item) => (
            <React.Fragment key={item.id}>
              {isMobile ? (
                <View style={styles.mCard}>
                  <View style={styles.mTop}>
                    <Text style={styles.mCode}>{item.code}</Text>
                    <TouchableOpacity
                      style={[styles.statusPill, styles.mPill, item.active ? styles.statusActive : styles.statusInactive]}
                      onPress={() => handleToggleActive(item)}
                      disabled={togglingId === item.id}
                    >
                      {togglingId === item.id ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.statusPillText}>{item.active ? 'Activo' : 'Inactivo'}</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.mDiscount}>{item.discount_percent}% de descuento · {APLICA_LABEL[item.aplica_a || 'evento']}</Text>
                  <Text style={{ fontSize: 12, color: '#666', marginBottom: 6 }}>{item.usos_por_persona ? `${item.usos_por_persona} ${item.usos_por_persona === 1 ? 'vez' : 'veces'} por persona` : 'Sin límite por persona'}</Text>

                  <View style={styles.mGrid}>
                    <View style={styles.mCell}>
                      <Text style={styles.mLabel}>Usos</Text>
                      <Text style={styles.mValue}>{`${item.current_uses}${item.max_uses ? ` / ${item.max_uses}` : ''}`}</Text>
                    </View>
                    <View style={styles.mCell}>
                      <Text style={styles.mLabel}>Expira</Text>
                      <Text style={styles.mValue}>{formatDate(item.expires_at)}</Text>
                    </View>
                  </View>
                  {!!item.label && (
                    <View style={styles.mField}>
                      <Text style={styles.mLabel}>Etiqueta</Text>
                      <Text style={styles.mValueSoft}>{item.label}</Text>
                    </View>
                  )}

                  <View style={styles.mActions}>
                    <TouchableOpacity style={[styles.viewButton, styles.mBtn]} onPress={() => handleToggleRedemptions(item)}>
                      <Text style={styles.viewButtonText}>{expandedId === item.id ? 'Ocultar' : `👥 Ver (${item.redemption_count})`}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.deleteButton, styles.mBtnDel]} onPress={() => handleDelete(item)} disabled={deletingId === item.id}>
                      {deletingId === item.id ? <ActivityIndicator size="small" color="#A32D2D" /> : <Text style={styles.deleteButtonText}>🗑️</Text>}
                    </TouchableOpacity>
                  </View>

                  {expandedId === item.id && renderRedemptions(item)}
                </View>
              ) : (
                <>
                  <View style={styles.tableRow}>
                    <Text style={[styles.td, { flex: 1.1, fontWeight: '700', color: nospiColors.purpleDark }]}>{item.code}</Text>
                    <Text style={[styles.td, { flex: 0.7 }]}>{`${item.discount_percent}%\n${APLICA_LABEL[item.aplica_a || 'evento']}\n${item.usos_por_persona ? `${item.usos_por_persona}x persona` : 'sin límite x persona'}`}</Text>
                    <Text style={[styles.td, { flex: 1 }]}>{`${item.current_uses}${item.max_uses ? ` / ${item.max_uses}` : ''}`}</Text>
                    <Text style={[styles.td, { flex: 1 }]}>{formatDate(item.expires_at)}</Text>
                    <Text style={[styles.td, { flex: 1.1, color: '#666' }]}>{item.label || '—'}</Text>
                    <TouchableOpacity
                      style={[styles.statusPill, item.active ? styles.statusActive : styles.statusInactive, { flex: 0.8 }]}
                      onPress={() => handleToggleActive(item)}
                      disabled={togglingId === item.id}
                    >
                      {togglingId === item.id ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.statusPillText}>{item.active ? 'Activo' : 'Inactivo'}</Text>
                      )}
                    </TouchableOpacity>
                    <View style={[styles.actionsCell, { flex: 1.3 }]}>
                      <TouchableOpacity style={styles.viewButton} onPress={() => handleToggleRedemptions(item)}>
                        <Text style={styles.viewButtonText}>{expandedId === item.id ? 'Ocultar' : `👥 Ver (${item.redemption_count})`}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.deleteButton} onPress={() => handleDelete(item)} disabled={deletingId === item.id}>
                        {deletingId === item.id ? <ActivityIndicator size="small" color="#A32D2D" /> : <Text style={styles.deleteButtonText}>🗑️</Text>}
                      </TouchableOpacity>
                    </View>
                  </View>

                  {expandedId === item.id && renderRedemptions(item)}
                </>
              )}
            </React.Fragment>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  content: { padding: 24, paddingBottom: 60, maxWidth: 960, width: '100%', alignSelf: 'center' },
  contentMobile: { padding: 14, paddingBottom: 60 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  headerRowMobile: { flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  title: { fontSize: 26, fontWeight: 'bold', color: nospiColors.purpleDark },
  subtitle: { fontSize: 13, color: '#6B7280', marginBottom: 20, lineHeight: 19 },
  newButton: { backgroundColor: nospiColors.purpleDark, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16 },
  newButtonText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  formCard: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#E5E7EB', padding: 20, marginBottom: 24 },
  formLabel: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1.5, borderColor: '#E5E7EB', borderRadius: 10, paddingHorizontal: 12, paddingVertical: Platform.OS === 'web' ? 10 : 12, fontSize: 14, color: '#111' },
  saveButton: { backgroundColor: nospiColors.purpleDark, borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: 20 },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  errorText: { color: '#A32D2D', fontSize: 13, marginTop: 12 },
  emptyText: { color: '#9CA3AF', fontSize: 14, marginTop: 40, textAlign: 'center' },
  table: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', overflow: 'hidden' },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  tableHeaderRow: { backgroundColor: '#F9FAFB' },
  th: { fontSize: 12, fontWeight: '700', color: '#6B7280', textTransform: 'uppercase' },
  td: { fontSize: 13, color: '#111' },
  statusPill: { borderRadius: 8, paddingVertical: 6, alignItems: 'center' },
  statusActive: { backgroundColor: '#10B981' },
  statusInactive: { backgroundColor: '#9CA3AF' },
  statusPillText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  actionsCell: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  viewButton: { backgroundColor: '#EEF2FF', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8 },
  viewButtonText: { color: nospiColors.purpleDark, fontSize: 12, fontWeight: '700' },
  deleteButton: { backgroundColor: '#FEF2F2', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  deleteButtonText: { fontSize: 13 },
  redemptionsPanel: { backgroundColor: '#FAFAFB', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  emptyRedemptionsText: { color: '#9CA3AF', fontSize: 13, textAlign: 'center', paddingVertical: 8 },
  redemptionsList: { gap: 10 },
  redemptionCard: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#E5E7EB', padding: 12 },
  redemptionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  redemptionName: { fontSize: 14, fontWeight: '700', color: '#111' },
  redemptionDate: { fontSize: 11, color: '#9CA3AF' },
  redemptionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  redemptionField: { fontSize: 12, color: '#4B5563', minWidth: '45%' },
  redemptionFieldMobile: { minWidth: '100%' },
  redemptionsPanelMobile: { backgroundColor: 'transparent', paddingHorizontal: 0, paddingBottom: 0, borderBottomWidth: 0, marginTop: 12 },
  // --- tarjetas de celular (reemplazan la tabla debajo de 768px) ---
  tableMobile: { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, gap: 10, overflow: 'visible' },
  mCard: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', padding: 14 },
  mTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  mCode: { flex: 1, fontSize: 17, fontWeight: '800', color: nospiColors.purpleDark },
  mPill: { flex: 0, paddingHorizontal: 12, minWidth: 78 },
  mDiscount: { fontSize: 13, color: '#374151', marginTop: 4, fontWeight: '600' },
  mGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 },
  mCell: { flexGrow: 1, flexBasis: '42%', minWidth: 0 },
  mField: { marginTop: 12 },
  mLabel: { fontSize: 10, fontWeight: '700', color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 0.3 },
  mValue: { fontSize: 14.5, fontWeight: '700', color: '#111', marginTop: 2 },
  mValueSoft: { fontSize: 13.5, color: '#4B5563', marginTop: 2 },
  mActions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  mBtn: { flex: 1, paddingVertical: 10, alignItems: 'center' },
  mBtnDel: { paddingVertical: 10, paddingHorizontal: 18 },
});

// Con el menu lateral del admin (web), igual que el panel principal.
export default function PromoCodesScreen() {
  return React.createElement(AdminShell, { active: 'promo-codes', children: React.createElement(PromoCodesScreenContenido) });
}
