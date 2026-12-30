import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, SafeAreaView, TextInput,
  Keyboard, Modal,
} from 'react-native';
// El KeyboardAvoidingView de react-native no compensa nada en Android con
// edge-to-edge (la ventana ya no se encoge al abrir el teclado). Este mide el
// teclado de verdad y usa el mismo behavior en las dos plataformas.
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { LinearGradient } from 'expo-linear-gradient';
import { nospiColors } from '@/constants/Colors';
import { FALLBACK_EVENT_PRICE_COP, FALLBACK_SUBSCRIPTION_PRICE_COP, precioDesdeConfig, textoPrecio } from '@/constants/Pricing';
import { useAppConfig } from '@/contexts/AppConfigContext';
import { useRouter, useLocalSearchParams, Stack } from 'expo-router';
import { supabase } from '@/lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSupabase } from '@/contexts/SupabaseContext';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useIdioma } from '@/contexts/IdiomaContext';

import { localeDe } from '@/lib/i18n';
const WOMPI_PUBLIC_KEY = 'pub_prod_Vvbl4VKr7Gmjd4vIIJQsBWusp4Ijl06L';
const WOMPI_API_URL = 'https://production.wompi.co/v1';
const SUPABASE_URL = 'https://wjdiraurfbawotlcndmk.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndqZGlyYXVyZmJhd290bGNuZG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA0MDMxMTUsImV4cCI6MjA4NTk3OTExNX0.FxMBafEjIliTDzRBRlnY59i1wEcbIx6u8ZdVf1uxuj8';

// Funciona en web Y en nativo (Alert.alert no funciona en web)
const showAlert = (title: string, message?: string) => {
  if (typeof window !== 'undefined' && !(window as any).ReactNativeWebView) {
    window.alert(title + (message ? '\n\n' + message : ''));
  } else {
    Alert.alert(title, message);
  }
};

const showConfirm = (title: string, message: string, confirmText: string, onConfirm: () => void) => {
  if (typeof window !== 'undefined' && !(window as any).ReactNativeWebView) {
    if (window.confirm(title + '\n\n' + message)) {
      onConfirm();
    }
  } else {
    Alert.alert(title, message, [
      { text: 'Volver', style: 'cancel' },
      { text: confirmText, style: 'destructive', onPress: onConfirm },
    ]);
  }
};

function getCardBrand(rawNumber: string): 'visa' | 'mastercard' | 'amex' | 'diners' | 'discover' | null {
  const n = rawNumber.replace(/\D/g, '');
  if (!n) return null;
  if (n.startsWith('4')) return 'visa';
  if (/^3[47]/.test(n)) return 'amex';
  if (/^30[0-5]/.test(n) || /^36/.test(n) || /^38/.test(n)) return 'diners';
  if (/^6011/.test(n) || /^65/.test(n) || /^64[4-9]/.test(n)) return 'discover';
  const num6 = parseInt(n.slice(0, 6), 10);
  if (/^5[1-5]/.test(n)) return 'mastercard';
  if (n.length >= 4) {
    const num4 = parseInt(n.slice(0, 4), 10);
    if (num4 >= 2221 && num4 <= 2720) return 'mastercard';
  }
  if (n.length >= 6 && num6 >= 622126 && num6 <= 622925) return 'discover';
  return null;
}

const CARD_BRAND_COLORS: Record<string, string> = {
  visa: '#1A1F71',
  mastercard: '#EB001B',
  amex: '#007BC1',
  diners: '#004A97',
  discover: '#FF6600',
};

const CARD_BRAND_LABELS: Record<string, string> = {
  visa: 'VISA',
  mastercard: 'MASTERCARD',
  amex: 'AMEX',
  diners: 'DINERS',
  discover: 'DISCOVER',
};

function renderCardBrandMark(brand: 'visa' | 'mastercard' | 'amex' | 'diners' | 'discover') {
  if (brand === 'visa') {
    return (
      <View style={styles.cardBrandMark}>
        <Text style={{ fontStyle: 'italic', fontWeight: '800', fontSize: 15, color: '#1A1F71', letterSpacing: 0.5 }}>VISA</Text>
      </View>
    );
  }
  if (brand === 'mastercard') {
    return (
      <View style={[styles.cardBrandMark, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }]}>
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: '#EB001B' }} />
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: '#F79E1B', marginLeft: -8, opacity: 0.85 }} />
      </View>
    );
  }
  if (brand === 'amex') {
    return (
      <View style={[styles.cardBrandMark, { backgroundColor: '#2E77BC' }]}>
        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700', letterSpacing: 0.3 }}>AMEX</Text>
      </View>
    );
  }
  return (
    <View style={[styles.cardBrandBadge, { backgroundColor: CARD_BRAND_COLORS[brand] }]}>
      <Text style={styles.cardBrandBadgeText}>{CARD_BRAND_LABELS[brand]}</Text>
    </View>
  );
}


// El valor que se guarda en la base sigue siendo el texto en espanol: es la
// respuesta historica de cientos de cancelaciones y cambiarlo partiria el
// reporte. Aqui solo se traduce lo que se ve en pantalla.
const CLAVE_MOTIVO: Record<string, string> = {
  'Es muy costoso': 'motivo.costoso',
  'No lo uso lo suficiente': 'motivo.pocoUso',
  'Encontré otra alternativa': 'motivo.alternativa',
  'Problemas técnicos con la app': 'motivo.tecnicos',
  'No cumplió mis expectativas': 'motivo.expectativas',
  'Otro': 'motivo.otro',
};

const CANCEL_REASONS = [
  'Es muy costoso',
  'No lo uso lo suficiente',
  'Encontré otra alternativa',
  'Problemas técnicos con la app',
  'No cumplió mis expectativas',
  'Otro',
];

interface SubscriptionRow {
  id: string;
  status: string;
  price: number;
  end_date: string;
  next_charge_date: string | null;
  auto_renew: boolean;
  wompi_payment_source_id: string | null;
}

export default function SubscriptionMembershipScreen() {
  const router = useRouter();
  const { user, loading: authLoading } = useSupabase();

  // Misma cadena que subscription-plans: leer la sesion, renovarla si esta
  // vencida, y getUser() como ultimo recurso. Antes se hacia solo
  // `session?.user ?? user`, que se apoyaba en que el contexto conservara un
  // usuario aunque la sesion estuviera muerta. Desde el arreglo del 5 de
  // octubre (#93) el contexto cierra sesion de verdad cuando no se puede
  // renovar, asi que ese respaldo quedo vacio y estas pantallas empezaron a
  // fallar con un "Sesion no encontrada" tecnico en medio de un cobro.
  const resolverSesion = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) return session.user;
    } catch {}
    try {
      await supabase.auth.refreshSession();
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) return session.user;
    } catch {}
    try {
      const { data: { user: authUser } } = await supabase.auth.getUser();
      if (authUser) return authUser;
    } catch {}
    return user ?? null;
  };

  const exigirSesion = async () => {
    const actual = await resolverSesion();
    if (actual) return actual;
    showAlert(
      'Tu sesión se venció',
      'Vuelve a iniciar sesión para continuar. No se te cobró nada.'
    );
    router.push('/login');
    return null;
  };

  // Quien entra con Google o Apple queda con cuenta creada pero SIN fila en la
  // tabla users hasta que termina el registro. La tabla subscriptions tiene una
  // llave foránea contra users, así que si paga antes de eso el cobro pasa en
  // Wompi y la suscripción no se puede guardar nunca: queda pagando sin tener
  // nada. Preferimos mandarlo a completar el perfil antes que cobrarle.
  // La edge function wompi-create-subscription valida lo mismo del lado del
  // servidor; esta validación es para no dejarlo llegar ni al formulario.
  const exigirPerfilCompleto = async (userId: string): Promise<boolean> => {
    try {
      const { data } = await supabase
        .from('users')
        .select('id')
        .eq('id', userId)
        .maybeSingle();
      if (data) return true;
    } catch {
      // Si la consulta falla no bloqueamos: el servidor vuelve a validar.
      return true;
    }
    showAlert(
      'Falta completar tu perfil',
      'Antes de suscribirte necesitamos tus datos. Completa tu perfil y vuelve a intentarlo. No se te cobró nada.'
    );
    router.push('/onboarding/name');
    return false;
  };
  const { appConfig } = useAppConfig();
  const { t, idioma } = useIdioma();
  const { startCardForm } = useLocalSearchParams<{ startCardForm?: string }>();
  const subscriptionPrice = precioDesdeConfig(appConfig.subscription_price, FALLBACK_SUBSCRIPTION_PRICE_COP);
  const eventPrice = precioDesdeConfig(appConfig.event_price, FALLBACK_EVENT_PRICE_COP);

  // Planes de 1, 3 y 6 meses. El precio de cada uno sale de app_config; los
  // respaldos son los mismos que usan las edge functions de cobro, para que la
  // pantalla nunca muestre un precio distinto al que se va a cobrar.
  // Cada plan lleva su precio en pesos (lo que Wompi cobra de verdad) y su
  // precio en dolares (solo lo que se MUESTRA a quien ve la app en ingles).
  // Los dos salen de app_config, asi que se mueven sin build nuevo.
  const subscriptionPriceUsd = precioDesdeConfig(appConfig.subscription_price_usd, 29);
  const PLANES = [
    { clave: '1_month' as const,  meses: 1, etiqueta: t('sus.plan1'), precio: subscriptionPrice,
      precioUsd: subscriptionPriceUsd },
    { clave: '3_months' as const, meses: 3, etiqueta: t('sus.plan3'), precio: precioDesdeConfig(appConfig.subscription_price_3m, 74900),
      precioUsd: precioDesdeConfig(appConfig.subscription_price_3m_usd, 69) },
    { clave: '6_months' as const, meses: 6, etiqueta: t('sus.plan6'), precio: precioDesdeConfig(appConfig.subscription_price_6m, 125900),
      precioUsd: precioDesdeConfig(appConfig.subscription_price_6m_usd, 109) },
  ];
  const PLAN_RECOMENDADO = '3_months';
  const [planSeleccionado, setPlanSeleccionado] = useState<string>(PLAN_RECOMENDADO);
  const planActual = PLANES.find((p) => p.clave === planSeleccionado) || PLANES[0];
  // Ahorro contra pagar ese mismo numero de meses sueltos.
  const ahorroDelPlan = (p: typeof PLANES[number]) => p.meses * subscriptionPrice - p.precio;

  const [loading, setLoading] = useState(true);
  const [subscription, setSubscription] = useState<SubscriptionRow | null>(null);
  const [showCardForm, setShowCardForm] = useState(startCardForm === '1');
  const [processing, setProcessing] = useState(false);

  // Codigo promocional para la suscripcion: baja SOLO el primer cobro. Aqui
  // solo se valida para mostrar el precio; el servidor (wompi-create-
  // subscription) lo vuelve a validar y es el que decide cuanto se cobra.
  const [mostrarCodigo, setMostrarCodigo] = useState(false);
  const [codigoTexto, setCodigoTexto] = useState('');
  const [codigoAplicado, setCodigoAplicado] = useState<{ code: string; discount: number } | null>(null);
  const [codigoError, setCodigoError] = useState<string | null>(null);
  const [validandoCodigo, setValidandoCodigo] = useState(false);
  const aplicarCodigoSuscripcion = async () => {
    if (!codigoTexto.trim() || validandoCodigo) return;
    setValidandoCodigo(true);
    setCodigoError(null);
    try {
      const { data: { user: u } } = await supabase.auth.getUser();
      if (!u) { setCodigoError(idioma === 'en' ? 'Sign in to use a code.' : 'Inicia sesión para usar un código.'); return; }
      const { data, error } = await supabase.rpc('promo_validar_suscripcion', { p_code: codigoTexto.trim(), p_user_id: u.id });
      if (error || !data?.success) {
        const msgs: Record<string, string> = idioma === 'en'
          ? { not_found: 'Invalid or expired code.', no_aplica: 'This code does not apply to the membership.', max_uses_reached: 'This code reached its usage limit.', already_used: 'You already used this code.' }
          : { not_found: 'Código no válido o expirado.', no_aplica: 'Este código no aplica para la suscripción.', max_uses_reached: 'Este código ya alcanzó su límite de usos.', already_used: 'Ya usaste este código antes.' };
        setCodigoError(msgs[data?.error] || (idioma === 'en' ? 'We could not validate the code.' : 'No pudimos validar el código.'));
        return;
      }
      setCodigoAplicado({ code: data.code, discount: Number(data.discount_percent) });
    } catch {
      setCodigoError(idioma === 'en' ? 'We could not validate the code.' : 'No pudimos validar el código.');
    } finally {
      setValidandoCodigo(false);
    }
  };
  const [cancelling, setCancelling] = useState(false);
  const [reactivating, setReactivating] = useState(false);
  const [showCancelReasonModal, setShowCancelReasonModal] = useState(false);
  const [selectedCancelReason, setSelectedCancelReason] = useState('');
  const [otherCancelReason, setOtherCancelReason] = useState('');
  const [showSubscribeSuccessModal, setShowSubscribeSuccessModal] = useState(false);
  const [showCancelSuccessModal, setShowCancelSuccessModal] = useState(false);
  const [showReactivateSuccessModal, setShowReactivateSuccessModal] = useState(false);

  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [cardHolder, setCardHolder] = useState('');

  // ── Cambiar tarjeta de cobro (suscripcion activa) ──────────────────────────
  // La marca / ultimos 4 se consultan EN VIVO a Wompi via la edge function
  // wompi-update-payment-method; Nospi nunca guarda datos de la tarjeta.
  const [currentCard, setCurrentCard] = useState<{ brand: string | null; lastFour: string | null; expMonth: string | null; expYear: string | null } | null>(null);
  const [showChangeCardForm, setShowChangeCardForm] = useState(false);
  const [changingCard, setChangingCard] = useState(false);
  const [showCardChangedModal, setShowCardChangedModal] = useState(false);

  const loadSubscription = useCallback(async () => {
    // Sesión todavía resolviéndose (refresh reciente, red lenta) — esperar en
    // vez de concluir "no hay usuario".
    if (authLoading) return;
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data } = await supabase
      .from('subscriptions')
      .select('id, status, price, end_date, next_charge_date, auto_renew, wompi_payment_source_id')
      .eq('user_id', user.id)
      .maybeSingle();
    setSubscription(data as SubscriptionRow | null);
    setLoading(false);
  }, [user?.id, authLoading]);

  useEffect(() => { loadSubscription(); }, [loadSubscription]);

  const isActive = subscription?.status === 'active' && subscription?.end_date && new Date(subscription.end_date) > new Date();

  useEffect(() => {
    if (!isActive || !subscription?.wompi_payment_source_id || !user?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/wompi-update-payment-method`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` },
          body: JSON.stringify({ action: 'get', userId: user.id }),
        });
        const data = await res.json();
        if (!cancelled && data?.card) setCurrentCard(data.card);
      } catch (_e) { /* sin tarjeta visible; el boton de cambiar sigue funcionando */ }
    })();
    return () => { cancelled = true; };
  }, [isActive, subscription?.wompi_payment_source_id, user?.id]);

  const getWompiTokens = async () => {
    const res = await fetch(`${WOMPI_API_URL}/merchants/${WOMPI_PUBLIC_KEY}`);
    const data = await res.json();
    return {
      acceptanceToken: data.data?.presigned_acceptance?.acceptance_token,
      personalDataToken: data.data?.presigned_personal_data_auth?.acceptance_token,
    };
  };

  const handleChangeCard = async () => {
    if (!cardNumber || !cardExpiry || !cardCvc || !cardHolder) {
      showAlert(t('comun.error'), t('sus.tarjetaIncompleta'));
      return;
    }
    if (cardHolder.trim().length < 5) {
      showAlert(t('comun.error'), t('sus.titularCorto'));
      return;
    }
    setChangingCard(true);
    try {
      const currentUser = await exigirSesion();
      if (currentUser && !(await exigirPerfilCompleto(currentUser.id))) return;
      if (!currentUser) { setChangingCard(false); return; }

      const [expMonthRaw, expYearRaw] = cardExpiry.split('/');
      const expMonth = (expMonthRaw || '').trim();
      const expYearTrimmed = (expYearRaw || '').trim();
      if (!expMonth || !expYearTrimmed) throw new Error('Fecha de vencimiento inválida. Usa el formato MM/AA.');
      const expYearFull = expYearTrimmed.length === 4 ? expYearTrimmed.slice(2) : expYearTrimmed;

      // El numero de la tarjeta va DIRECTO a Wompi (tokenizacion), nunca a Nospi.
      const tokenRes = await fetch(`${WOMPI_API_URL}/tokens/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${WOMPI_PUBLIC_KEY}` },
        body: JSON.stringify({
          number: cardNumber.replace(/\s/g, ''),
          exp_month: expMonth,
          exp_year: expYearFull,
          cvc: cardCvc,
          card_holder: cardHolder,
        }),
      });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.data?.id) {
        const msgs = tokenData.error?.messages;
        const readable = msgs ? Object.values(msgs).flat().join(', ') : JSON.stringify(tokenData.error);
        throw new Error(readable || 'Datos de tarjeta inválidos');
      }

      const { acceptanceToken, personalDataToken } = await getWompiTokens();
      if (!acceptanceToken) throw new Error('No se pudo obtener token de aceptación de Wompi');

      const response = await fetch(`${SUPABASE_URL}/functions/v1/wompi-update-payment-method`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` },
        body: JSON.stringify({
          action: 'change',
          userId: currentUser.id,
          userEmail: currentUser.email || '',
          cardToken: tokenData.data.id,
          acceptanceToken,
          personalDataToken,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result?.ok) {
        throw new Error(typeof result?.error === 'string' ? result.error : 'No se pudo cambiar la tarjeta');
      }

      if (result.card) setCurrentCard(result.card);
      setCardNumber(''); setCardExpiry(''); setCardCvc(''); setCardHolder('');
      setShowChangeCardForm(false);
      setShowCardChangedModal(true);
    } catch (e: any) {
      showAlert('No se pudo cambiar la tarjeta', e.message || 'Intenta de nuevo.');
    } finally {
      setChangingCard(false);
    }
  };

  const handleSubscribe = async () => {
    if (!cardNumber || !cardExpiry || !cardCvc || !cardHolder) {
      showAlert(t('comun.error'), t('sus.tarjetaIncompleta'));
      return;
    }
    if (cardHolder.trim().length < 5) {
      showAlert(t('comun.error'), t('sus.titularCorto'));
      return;
    }
    setProcessing(true);
    try {
      const currentUser = await exigirSesion();
      if (currentUser && !(await exigirPerfilCompleto(currentUser.id))) return;
      if (!currentUser) { setProcessing(false); return; }

      const [expMonthRaw, expYearRaw] = cardExpiry.split('/');
      const expMonth = (expMonthRaw || '').trim();
      const expYearTrimmed = (expYearRaw || '').trim();
      if (!expMonth || !expYearTrimmed) {
        throw new Error('Fecha de vencimiento inválida. Usa el formato MM/AA.');
      }
      const expYearFull = expYearTrimmed.length === 4 ? expYearTrimmed.slice(2) : expYearTrimmed;

      const tokenRes = await fetch(`${WOMPI_API_URL}/tokens/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${WOMPI_PUBLIC_KEY}` },
        body: JSON.stringify({
          number: cardNumber.replace(/\s/g, ''),
          exp_month: expMonth,
          exp_year: expYearFull,
          cvc: cardCvc,
          card_holder: cardHolder,
        }),
      });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.data?.id) {
        const msgs = tokenData.error?.messages;
        const readable = msgs ? Object.values(msgs).flat().join(', ') : JSON.stringify(tokenData.error);
        throw new Error(readable || 'Datos de tarjeta inválidos');
      }
      const cardToken = tokenData.data.id;

      const { acceptanceToken, personalDataToken } = await getWompiTokens();
      if (!acceptanceToken) throw new Error('No se pudo obtener token de aceptación de Wompi');

      const response = await fetch(`${SUPABASE_URL}/functions/v1/wompi-create-subscription`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` },
        body: JSON.stringify({
          cardToken,
          acceptanceToken,
          personalDataToken,
          userId: currentUser.id,
          userEmail: currentUser.email || '',
          planType: planSeleccionado,
          redirectUrl: 'https://app.nospi.co/payment-callback',
          promoCode: codigoAplicado?.code || undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        const errorText = typeof result.error === 'string' ? result.error : JSON.stringify(result.error);
        let bankDetail = '';
        try {
          if (result.bankResponse) bankDetail = JSON.stringify(result.bankResponse).slice(0, 600);
        } catch {}
        const fullMsg = [errorText, bankDetail].filter(Boolean).join(' — ');
        throw new Error(fullMsg || 'No se pudo procesar la suscripción');
      }

      if (result.status !== 'APPROVED') {
        if (result.status === 'DECLINED' || result.status === 'ERROR' || result.status === 'VOIDED') {
          throw new Error('El banco rechazó el pago. Intenta con otra tarjeta.');
        }

        // Estado intermedio (normalmente PENDING): la mayoria de las veces esto
        // es solo liquidacion asincrona del banco, no una verificacion real que
        // requiera salir de la app. Antes nos quedabamos colgados mostrando un
        // aviso y sin hacer nada mas. Ahora, si Wompi de verdad entrego una URL
        // de verificacion (raro para tarjeta), redirigimos; si no, reintentamos
        // en segundo plano igual que el pago por evento, y si se aprueba
        // seguimos exactamente el mismo flujo de exito (incluye confirmar la
        // cita pendiente con su modal, igual que en el pago unico).
        const transactionId = result.transactionId;
        const paymentSourceId = result.paymentSourceId;

        if (result.threeDsUrl && typeof window !== 'undefined') {
          await AsyncStorage.setItem('nospi_transaction_id', transactionId || '');
          await AsyncStorage.setItem('nospi_payment_method', 'subscription');
          await AsyncStorage.setItem('nospi_payment_opened_time', Date.now().toString());
          await AsyncStorage.setItem('nospi_subscription_payment_source_id', paymentSourceId || '');
          await AsyncStorage.setItem('nospi_subscription_user_email', currentUser.email || '');
          try {
            const { data: { session: currentSession } } = await supabase.auth.getSession();
            if (currentSession?.access_token) {
              await AsyncStorage.setItem('nospi_access_token', currentSession.access_token);
              await AsyncStorage.setItem('nospi_refresh_token', currentSession.refresh_token || '');
            }
          } catch {}
          showAlert(t('sus.verifRequerida'), t('sus.verifRequeridaMsg'));
          window.location.href = result.threeDsUrl;
          return;
        }

        const checkStatus = async (): Promise<'APPROVED' | 'DECLINED' | 'PENDING'> => {
          try {
            const res = await fetch(`${SUPABASE_URL}/functions/v1/wompi-finalize-subscription`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` },
              body: JSON.stringify({
                transactionId,
                userId: currentUser.id,
                userEmail: currentUser.email || '',
                paymentSourceId: paymentSourceId || '',
                planType: planSeleccionado,
              }),
            });
            const data = await res.json();
            if (data.status === 'APPROVED') return 'APPROVED';
            if (data.status === 'DECLINED' || data.status === 'ERROR' || data.status === 'VOIDED') return 'DECLINED';
            return 'PENDING';
          } catch {
            return 'PENDING';
          }
        };

        let finalStatus: 'APPROVED' | 'DECLINED' | 'PENDING' = 'PENDING';
        for (let attempt = 0; attempt < 20; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 3000));
          finalStatus = await checkStatus();
          if (finalStatus !== 'PENDING') break;
        }

        if (finalStatus === 'DECLINED') {
          throw new Error('El banco rechazó el pago. Intenta con otra tarjeta.');
        }
        if (finalStatus === 'PENDING') {
          showAlert(t('sus.pagoEnVerif'), t('sus.pagoEnVerifMsg'));
          return;
        }
        // finalStatus === 'APPROVED': continúa al flujo de éxito normal.
      }

      setShowCardForm(false);
      setCardNumber(''); setCardExpiry(''); setCardCvc(''); setCardHolder('');
      await loadSubscription();

      try {
        // La sesion se lee aqui mismo: arriba ya no queda una variable `session`
        // desde que el chequeo pasa por exigirSesion().
        const { data: { session: sesionCorreo } } = await supabase.auth.getSession();
        fetch(`${SUPABASE_URL}/functions/v1/notify-subscription-email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${sesionCorreo?.access_token || SUPABASE_ANON_KEY}` },
          body: JSON.stringify({
            type: 'subscribed',
            userEmail: currentUser.email,
            userName: currentUser.user_metadata?.name || '',
            // OJO: va el precio del plan que la persona REALMENTE eligio, no el
            // mensual. Antes iba `subscriptionPrice` fijo, asi que a quien
            // compraba 3 meses por $59.000 le llegaba un correo diciendo
            // "$29.900 COP/mes" y con el proximo cobro a 30 dias.
            price: planActual.precio,
            planType: planSeleccionado,
            planMonths: planActual.meses,
            nextChargeDate: (() => {
              const d = new Date();
              d.setMonth(d.getMonth() + planActual.meses);
              return d.toISOString();
            })(),
          }),
        }).catch(() => {});
      } catch {}

      const pendingEventId = await AsyncStorage.getItem('pending_event_confirmation');
      if (pendingEventId) {
        // Ya hay un modal de exito propio en subscription-plans para
        // confirmar la cita puntual; no duplicamos con otro modal aca.
        router.replace('/subscription-plans');
      } else {
        setShowSubscribeSuccessModal(true);
      }
    } catch (e: any) {
      showAlert('Error', e.message || 'No se pudo procesar la suscripción');
    } finally {
      setProcessing(false);
    }
  };

  const handleCancel = () => {
    if (!subscription) return;
    setSelectedCancelReason('');
    setOtherCancelReason('');
    setShowCancelReasonModal(true);
  };

  const confirmCancelWithReason = async () => {
    if (!subscription) return;
    // Con "Otro" el texto es OBLIGATORIO: antes se podia enviar vacio y en el
    // admin quedaba "Otro" a secas, sin saber el motivo real.
    if (selectedCancelReason === 'Otro' && !otherCancelReason.trim()) {
      showAlert(t('sus.cuentanosMotivo'), t('sus.cuentanosMotivoMsg'));
      return;
    }
    const reason = selectedCancelReason === 'Otro'
      ? otherCancelReason.trim()
      : selectedCancelReason;

    if (!reason) {
      showAlert(t('sus.seleccionaMotivo'), t('sus.seleccionaMotivoMsg'));
      return;
    }

    setCancelling(true);
    // cambiar_renovacion_suscripcion apaga la renovacion y guarda el motivo y
    // cancelled_at con la hora real del servidor. Solo puede tocar eso: ni el
    // estado, ni las fechas, ni el precio, ni la tarjeta.
    const { data: resultado, error } = await supabase.rpc('cambiar_renovacion_suscripcion', {
      p_activar: false,
      p_motivo: reason,
    });
    setCancelling(false);

    if (error || resultado?.success !== true) {
      showAlert(t('comun.error'), t('sus.noCancelo'));
      return;
    }

    setShowCancelReasonModal(false);
    await loadSubscription();

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const currentUser = session?.user ?? user;
      if (currentUser?.email) {
        fetch(`${SUPABASE_URL}/functions/v1/notify-subscription-email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${session?.access_token || SUPABASE_ANON_KEY}` },
          body: JSON.stringify({
            type: 'cancelled',
            userEmail: currentUser.email,
            userName: currentUser.user_metadata?.name || '',
            cancellationReason: reason,
          }),
        }).catch(() => {});
      }
    } catch {}

    setShowCancelSuccessModal(true);
  };

  // Reactiva la renovación automática de una suscripción que sigue vigente
  // (auto_renew=false, status='active', end_date todavía no pasa) pero fue
  // cancelada antes. No pide tarjeta de nuevo: reusa el wompi_payment_source_id
  // que ya está guardado, así que el cron de cobro recurrente la vuelve a
  // tomar en cuenta apenas se cumpla next_charge_date.
  const handleReactivate = async () => {
    if (!subscription) return;
    setReactivating(true);
    // Al reactivar se limpian tambien el motivo y la fecha: la cancelacion se
    // deshizo, y dejarlos haria que el admin la siguiera mostrando cancelada.
    const { data: resultado, error } = await supabase.rpc('cambiar_renovacion_suscripcion', {
      p_activar: true,
    });
    setReactivating(false);

    if (error || resultado?.success !== true) {
      showAlert(t('comun.error'), t('sus.noReactivo'));
      return;
    }

    await loadSubscription();

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const currentUser = session?.user ?? user;
      if (currentUser?.email) {
        fetch(`${SUPABASE_URL}/functions/v1/notify-subscription-email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${session?.access_token || SUPABASE_ANON_KEY}` },
          body: JSON.stringify({
            type: 'reactivated',
            userEmail: currentUser.email,
            userName: currentUser.user_metadata?.name || '',
            // Al reactivar hay que usar lo que esa persona tiene contratado, que
            // esta congelado en la fila de subscriptions, no el precio de hoy.
            price: subscription.price ?? subscriptionPrice,
            planType: subscription.plan_type || '1_month',
            nextChargeDate: subscription.next_charge_date || subscription.end_date,
          }),
        }).catch(() => {});
      }
    } catch {}

    setShowReactivateSuccessModal(true);
  };

  const breakEvenEvents = Math.ceil(subscriptionPrice / eventPrice);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.centered}><ActivityIndicator size="large" color={nospiColors.purpleMid} /></View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={[nospiColors.gradientDark, nospiColors.gradientMid, nospiColors.gradientLight]} style={StyleSheet.absoluteFill} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="chevron-back" size={26} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('sus.titulo')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {isActive && subscription ? (
          <View style={styles.activeCard}>
            <Ionicons name="ribbon" size={40} color={nospiColors.purpleMid} style={{ marginBottom: 10 }} />
            <Text style={styles.activeTitle}>{t('sus.activa')}</Text>
            <Text style={styles.activeSubtitle}>
              {t('sus.accesoHasta', { fecha: new Date(subscription.end_date).toLocaleDateString(localeDe(idioma), { day: 'numeric', month: 'long' }) })}
            </Text>
            <Text style={styles.activeSubtitle}>
              {subscription.auto_renew ? t('sus.seRenueva') : t('sus.noSeRenueva')}
            </Text>

            {!showChangeCardForm ? (
              <View style={styles.payBox}>
                <Text style={styles.payBoxTitle}>{t('sus.metodoPago')}</Text>
                <View style={styles.payCardRow}>
                  {(() => {
                    const b = (currentCard?.brand || '').toLowerCase();
                    if (b === 'visa' || b === 'mastercard' || b === 'amex' || b === 'diners' || b === 'discover') {
                      return renderCardBrandMark(b as any);
                    }
                    return <Ionicons name="card-outline" size={22} color={nospiColors.purpleMid} />;
                  })()}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.payCardNum}>
                      {currentCard?.lastFour ? `•••• ${currentCard.lastFour}` : 'Tarjeta registrada'}
                    </Text>
                    {currentCard?.expMonth && currentCard?.expYear ? (
                      <Text style={styles.payCardExp}>Vence {String(currentCard.expMonth).padStart(2, '0')}/{String(currentCard.expYear).slice(-2)}</Text>
                    ) : null}
                  </View>
                </View>
                {subscription.auto_renew && subscription.next_charge_date ? (
                  <Text style={styles.payNextCharge}>
                    {t('sus.proximoCobro')} <Text style={styles.payNextChargeStrong}>{new Date(subscription.next_charge_date).toLocaleDateString(localeDe(idioma), { day: 'numeric', month: 'long' })}</Text> · <Text style={styles.payNextChargeStrong}>${Number(subscription.price).toLocaleString('es-CO')} COP</Text>
                  </Text>
                ) : null}
                <TouchableOpacity style={styles.changeCardBtn} onPress={() => setShowChangeCardForm(true)} activeOpacity={0.85}>
                  <Text style={styles.changeCardBtnText}>💳 Cambiar tarjeta</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.payBox}>
                <Text style={styles.changeFormTitle}>💳 Cambiar tarjeta</Text>
                <Text style={styles.changeFormSubtitle}>
                  Tu suscripción sigue igual. No se hace ningún cobro ahora: el próximo cobro se hará a la tarjeta nueva.
                </Text>
                <KeyboardAvoidingView behavior="padding">
                  <TextInput style={styles.input} placeholder={t('sus.nombreTitular')} placeholderTextColor={nospiColors.gray400} value={cardHolder} onChangeText={setCardHolder} autoComplete="cc-name" importantForAutofill="yes" />
                  <View style={styles.cardNumberRow}>
                    <TextInput
                      style={[styles.input, styles.cardNumberInput]}
                      placeholder={t('sus.numeroTarjeta')}
                      placeholderTextColor={nospiColors.gray400}
                      keyboardType="number-pad"
                      value={cardNumber}
                      onChangeText={(t) => { const digits = t.replace(/\D/g, '').slice(0, 16); setCardNumber(digits.replace(/(.{4})/g, '$1 ').trim()); }}
                      maxLength={19}
                      autoComplete="cc-number"
                      textContentType="creditCardNumber"
                      importantForAutofill="yes"
                    />
                    {(() => {
                      const brand = getCardBrand(cardNumber.replace(/\s/g, ''));
                      if (!brand) return null;
                      return renderCardBrandMark(brand);
                    })()}
                  </View>
                  <View style={{ flexDirection: 'row' }}>
                    <TextInput
                      style={[styles.input, { flex: 1, minWidth: 0, marginRight: 10 }]}
                      placeholder={t('sus.mmaa')}
                      placeholderTextColor={nospiColors.gray400}
                      value={cardExpiry}
                      onChangeText={(t) => { const digits = t.replace(/\D/g, '').slice(0, 4); setCardExpiry(digits.length >= 2 ? digits.slice(0, 2) + '/' + digits.slice(2) : digits); }}
                      keyboardType="number-pad"
                      maxLength={5}
                      autoComplete="cc-exp"
                      importantForAutofill="yes"
                    />
                    <TextInput style={[styles.input, { flex: 1, minWidth: 0 }]} placeholder="CVC" placeholderTextColor={nospiColors.gray400} keyboardType="number-pad" maxLength={4} value={cardCvc} onChangeText={setCardCvc} autoComplete="cc-csc" importantForAutofill="yes" />
                  </View>
                  <TouchableOpacity
                    style={styles.subscribeButton}
                    onPress={() => { Keyboard.dismiss(); handleChangeCard(); }}
                    disabled={changingCard}
                    activeOpacity={0.85}
                  >
                    {changingCard ? <ActivityIndicator color="#fff" /> : <Text style={styles.subscribeButtonText}>{t('sus.guardarTarjeta')}</Text>}
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => { if (!changingCard) { setShowChangeCardForm(false); setCardNumber(''); setCardExpiry(''); setCardCvc(''); setCardHolder(''); } }} activeOpacity={0.7}>
                    <Text style={styles.changeFormBackLink}>{t('sus.volverSinCambiar')}</Text>
                  </TouchableOpacity>
                </KeyboardAvoidingView>
              </View>
            )}

            {subscription.auto_renew ? (
              <TouchableOpacity style={styles.cancelLink} onPress={handleCancel} disabled={cancelling}>
                {cancelling ? <ActivityIndicator color={nospiColors.error} /> : <Text style={styles.cancelLinkText}>{t('sus.cancelarRenovacion')}</Text>}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.subscribeButton, { marginTop: 20, paddingHorizontal: 24 }]}
                onPress={handleReactivate}
                disabled={reactivating}
                activeOpacity={0.85}
              >
                {reactivating
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={styles.subscribeButtonText}>{t('sus.reactivarRenovacion')}</Text>}
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <>
            {startCardForm !== '1' && (
              <>
                <Text style={styles.introTitle}>Acceso ilimitado</Text>
                <Text style={styles.introSubtitle}>{t('sus.introSubtitulo')}</Text>
              </>
            )}

            <View style={styles.planCardFeatured}>
              {startCardForm !== '1' && (
                <>
                  <View style={styles.badge}><Text style={styles.badgeText}>{t('sus.recomendado')}</Text></View>
                  <View style={styles.planHeaderRow}>
                    <Ionicons name="ribbon-outline" size={20} color={nospiColors.purpleMid} />
                    <Text style={styles.planName}>{t('sus.titulo')}</Text>
                  </View>
                  <Text style={styles.planDesc}>{t('sus.descripcion')}</Text>

                  {PLANES.map((p) => {
                    const activo = p.clave === planSeleccionado;
                    const ahorro = ahorroDelPlan(p);
                    const ahorroUsd = p.meses * subscriptionPriceUsd - p.precioUsd;
                    const porMes = Math.round(p.precio / p.meses);
                    return (
                      <TouchableOpacity
                        key={p.clave}
                        style={[styles.planOpcion, activo && styles.planOpcionActiva]}
                        onPress={() => setPlanSeleccionado(p.clave)}
                        activeOpacity={0.8}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: activo }}
                        accessibilityLabel={`${p.etiqueta} — ${textoPrecio(idioma, p.precio, p.precioUsd)}`}
                      >
                        {p.clave === PLAN_RECOMENDADO && (
                          <View style={styles.planOpcionBadge}><Text style={styles.planOpcionBadgeText}>{t('sus.masElegido')}</Text></View>
                        )}
                        <View style={styles.planOpcionIzq}>
                          <Text style={[styles.planOpcionNombre, activo && styles.planOpcionNombreActivo]}>{p.etiqueta}</Text>
                          <Text style={[styles.planOpcionPorMes, activo && styles.planOpcionPorMesActivo]}>
                            {t('sus.alMes', { precio: textoPrecio(idioma, porMes, Math.round(p.precioUsd / p.meses)) })}
                          </Text>
                        </View>
                        <View style={styles.planOpcionDer}>
                          <Text style={[styles.planOpcionPrecio, activo && styles.planOpcionPrecioActivo]}>
                            {textoPrecio(idioma, p.precio, p.precioUsd)}
                          </Text>
                          {ahorro > 0 && (
                            <Text style={styles.planOpcionAhorro}>{t('sus.ahorras', { monto: textoPrecio(idioma, ahorro, ahorroUsd) })}</Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })}

                  <View style={styles.featureRow}><Ionicons name="checkmark" size={16} color={nospiColors.purpleMid} /><Text style={styles.featureText}>{t('sus.feature1')}</Text></View>
                  <View style={styles.featureRow}><Ionicons name="checkmark" size={16} color={nospiColors.purpleMid} /><Text style={styles.featureText}>{t('sus.feature2')}</Text></View>
                  <View style={styles.featureRow}><Ionicons name="checkmark" size={16} color={nospiColors.purpleMid} /><Text style={styles.featureText}>{t('sus.feature3')}</Text></View>

                  <Text style={styles.breakEvenText}>{t('sus.breakEven', { n: breakEvenEvents })}</Text>
                </>
              )}

              {startCardForm === '1' && (
                <Text style={[styles.planPrice, { marginBottom: 14 }]}>
                  {textoPrecio(idioma, planActual.precio, planActual.precioUsd)} <Text style={styles.planPriceUnit}>· {planActual.etiqueta}</Text>
                </Text>
              )}

              {!showCardForm ? (
                <TouchableOpacity style={styles.subscribeButton} onPress={() => setShowCardForm(true)} activeOpacity={0.85}>
                  <Text style={styles.subscribeButtonText}>{t('sus.suscribirme')}</Text>
                </TouchableOpacity>
              ) : (
                <KeyboardAvoidingView behavior="padding">
                  <TextInput style={styles.input} placeholder={t('sus.nombreTitular')} placeholderTextColor={nospiColors.gray400} value={cardHolder} onChangeText={setCardHolder} autoComplete="cc-name" importantForAutofill="yes" />
                  <View style={styles.cardNumberRow}>
                    <TextInput
                      style={[styles.input, styles.cardNumberInput]}
                      placeholder={t('sus.numeroTarjeta')}
                      placeholderTextColor={nospiColors.gray400}
                      keyboardType="number-pad"
                      value={cardNumber}
                      onChangeText={(t) => { const digits = t.replace(/\D/g, '').slice(0, 16); setCardNumber(digits.replace(/(.{4})/g, '$1 ').trim()); }}
                      maxLength={19}
                      autoComplete="cc-number"
                      textContentType="creditCardNumber"
                      importantForAutofill="yes"
                    />
                    {(() => {
                      const brand = getCardBrand(cardNumber.replace(/\s/g, ''));
                      if (!brand) return null;
                      return renderCardBrandMark(brand);
                    })()}
                  </View>
                  <View style={{ flexDirection: 'row' }}>
                    <TextInput
                      style={[styles.input, { flex: 1, minWidth: 0, marginRight: 10 }]}
                      placeholder={t('sus.mmaa')}
                      placeholderTextColor={nospiColors.gray400}
                      value={cardExpiry}
                      onChangeText={(t) => { const digits = t.replace(/\D/g, '').slice(0, 4); setCardExpiry(digits.length >= 2 ? digits.slice(0, 2) + '/' + digits.slice(2) : digits); }}
                      keyboardType="number-pad"
                      maxLength={5}
                      autoComplete="cc-exp"
                      importantForAutofill="yes"
                    />
                    <TextInput style={[styles.input, { flex: 1, minWidth: 0 }]} placeholder="CVC" placeholderTextColor={nospiColors.gray400} keyboardType="number-pad" maxLength={4} value={cardCvc} onChangeText={setCardCvc} autoComplete="cc-csc" importantForAutofill="yes" />
                  </View>
                  {!codigoAplicado && !mostrarCodigo && (
                    <TouchableOpacity onPress={() => setMostrarCodigo(true)} style={{ alignItems: 'center', paddingVertical: 10 }} activeOpacity={0.7}>
                      <Text style={{ fontSize: 14, color: nospiColors.purpleDark, textDecorationLine: 'underline', fontWeight: '500' }}>
                        {idioma === 'en' ? 'Have a promo code?' : '¿Tienes un código promocional?'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  {!codigoAplicado && mostrarCodigo && (
                    <View style={{ marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row' }}>
                        <TextInput
                          style={[styles.input, { flex: 1, minWidth: 0, marginRight: 10, marginBottom: 0, textTransform: 'uppercase' }]}
                          placeholder={idioma === 'en' ? 'Promo code' : 'Código promocional'}
                          placeholderTextColor={nospiColors.gray400}
                          value={codigoTexto}
                          onChangeText={(v) => { setCodigoTexto(v); setCodigoError(null); }}
                          autoCapitalize="characters"
                          autoCorrect={false}
                          onSubmitEditing={aplicarCodigoSuscripcion}
                          editable={!validandoCodigo}
                        />
                        <TouchableOpacity
                          onPress={aplicarCodigoSuscripcion}
                          disabled={validandoCodigo || !codigoTexto.trim()}
                          style={{ paddingHorizontal: 16, borderRadius: 12, backgroundColor: nospiColors.purpleDark, alignItems: 'center', justifyContent: 'center', opacity: validandoCodigo || !codigoTexto.trim() ? 0.6 : 1 }}
                          activeOpacity={0.8}
                        >
                          {validandoCodigo ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontWeight: '700' }}>{idioma === 'en' ? 'Apply' : 'Aplicar'}</Text>}
                        </TouchableOpacity>
                      </View>
                      {!!codigoError && <Text style={{ fontSize: 12, color: '#A32D2D', marginTop: 6 }}>{codigoError}</Text>}
                    </View>
                  )}
                  {codigoAplicado && (
                    <View style={{ backgroundColor: '#F3EEFF', borderRadius: 12, padding: 12, marginBottom: 10 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: nospiColors.purpleDark }}>
                        {idioma === 'en'
                          ? `✓ Code ${codigoAplicado.code}: ${codigoAplicado.discount}% off your first payment`
                          : `✓ Código ${codigoAplicado.code}: ${codigoAplicado.discount}% de descuento en tu primer pago`}
                      </Text>
                      <Text style={{ fontSize: 12.5, color: '#555', marginTop: 2 }}>
                        {idioma === 'en'
                          ? `Then it renews at ${textoPrecio(idioma, planActual.precio, planActual.precioUsd)}.`
                          : `Después se renueva a ${textoPrecio(idioma, planActual.precio, planActual.precioUsd)}.`}
                      </Text>
                    </View>
                  )}
                  <TouchableOpacity
                    style={styles.subscribeButton}
                    onPress={() => { Keyboard.dismiss(); handleSubscribe(); }}
                    disabled={processing}
                    activeOpacity={0.85}
                  >
                    {processing
                      ? <ActivityIndicator color="#fff" />
                      : <Text style={styles.subscribeButtonText}>{t('sus.pagarYActivar', {
                          precio: codigoAplicado
                            ? textoPrecio(
                                idioma,
                                Math.max(1000, Math.round(planActual.precio * (1 - codigoAplicado.discount / 100))),
                                Math.round(planActual.precioUsd * (1 - codigoAplicado.discount / 100)),
                              )
                            : textoPrecio(idioma, planActual.precio, planActual.precioUsd),
                        })}</Text>}
                  </TouchableOpacity>
                </KeyboardAvoidingView>
              )}
            </View>

            <Text style={styles.footnote}>
              {planActual.meses === 1 ? t('sus.renuevaMes') : t('sus.renuevaMeses', { n: planActual.meses })}
            </Text>
          </>
        )}
      </ScrollView>

      <Modal visible={showCancelReasonModal} transparent animationType="fade" onRequestClose={() => setShowCancelReasonModal(false)}>
        <View style={styles.cancelModalOverlay}>
          <View style={styles.cancelModalContent}>
            <Text style={styles.cancelModalTitle}>{t('sus.porQueCancelas')}</Text>
            <Text style={styles.cancelModalSubtitle}>{t('sus.nosAyuda')}</Text>

            {CANCEL_REASONS.map((reason) => (
              <TouchableOpacity
                key={reason}
                style={[styles.cancelReasonRow, selectedCancelReason === reason && styles.cancelReasonRowSelected]}
                onPress={() => setSelectedCancelReason(reason)}
                activeOpacity={0.7}
              >
                <View style={[styles.cancelReasonDot, selectedCancelReason === reason && styles.cancelReasonDotSelected]} />
                <Text style={styles.cancelReasonText}>{t(CLAVE_MOTIVO[reason] || reason)}</Text>
              </TouchableOpacity>
            ))}

            {selectedCancelReason === 'Otro' && (
              <TextInput
                style={[styles.input, { marginTop: 8 }]}
                placeholder={t('sus.otroMotivoPh')}
                placeholderTextColor={nospiColors.gray400}
                value={otherCancelReason}
                onChangeText={setOtherCancelReason}
              />
            )}

            <View style={styles.cancelModalButtons}>
              <TouchableOpacity
                style={styles.cancelModalButtonSecondary}
                onPress={() => setShowCancelReasonModal(false)}
                disabled={cancelling}
              >
                <Text style={styles.cancelModalButtonSecondaryText}>{t('sus.volver')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.cancelModalButtonPrimary}
                onPress={confirmCancelWithReason}
                disabled={cancelling || !selectedCancelReason || (selectedCancelReason === 'Otro' && !otherCancelReason.trim())}
              >
                {cancelling
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={styles.cancelModalButtonPrimaryText}>{t('sus.cancelarSuscripcion')}</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showSubscribeSuccessModal} transparent animationType="fade">
        <View style={styles.successModalOverlay}>
          <View style={styles.successModalContent}>
            <Text style={styles.successModalEmoji}>👑</Text>
            <Text style={[styles.successModalTitle, { color: nospiColors.purpleDark }]}>{t('sus.activada')}</Text>
            <Text style={styles.successModalSubtitle}>{t('sus.yaPuedesIr')}</Text>
            <TouchableOpacity
              style={[styles.successModalButton, { backgroundColor: nospiColors.purpleDark }]}
              onPress={() => setShowSubscribeSuccessModal(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.successModalButtonText}>Entendido</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showCancelSuccessModal} transparent animationType="fade">
        <View style={styles.successModalOverlay}>
          <View style={styles.successModalContent}>
            <Text style={styles.successModalEmoji}>👋</Text>
            <Text style={[styles.successModalTitle, { color: nospiColors.gray700 }]}>{t('sus.cancelada')}</Text>
            <Text style={styles.successModalSubtitle}>{t('sus.canceladaSub')}</Text>
            <TouchableOpacity
              style={[styles.successModalButton, { backgroundColor: nospiColors.gray700 }]}
              onPress={() => setShowCancelSuccessModal(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.successModalButtonText}>Entendido</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showCardChangedModal} transparent animationType="fade">
        <View style={styles.successModalOverlay}>
          <View style={styles.successModalContent}>
            <Text style={styles.successModalEmoji}>💳</Text>
            <Text style={[styles.successModalTitle, { color: nospiColors.purpleDark }]}>{t('sus.tarjetaActualizada')}</Text>
            <Text style={styles.successModalSubtitle}>
              {`Tu próximo cobro${subscription?.next_charge_date ? ` del ${new Date(subscription.next_charge_date).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' })}` : ''} se hará a la tarjeta ${currentCard?.lastFour ? `terminada en ${currentCard.lastFour}` : 'nueva'}. No se realizó ningún cobro.`}
            </Text>
            <TouchableOpacity
              style={[styles.successModalButton, { backgroundColor: nospiColors.purpleDark }]}
              onPress={() => setShowCardChangedModal(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.successModalButtonText}>Entendido</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showReactivateSuccessModal} transparent animationType="fade">
        <View style={styles.successModalOverlay}>
          <View style={styles.successModalContent}>
            <Text style={styles.successModalEmoji}>🎉</Text>
            <Text style={[styles.successModalTitle, { color: nospiColors.purpleDark }]}>{t('sus.reactivada')}</Text>
            <Text style={styles.successModalSubtitle}>{t('sus.reactivadaSub')}</Text>
            <TouchableOpacity
              style={[styles.successModalButton, { backgroundColor: nospiColors.purpleDark }]}
              onPress={() => setShowReactivateSuccessModal(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.successModalButtonText}>Entendido</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // ── Metodo de pago (cambiar tarjeta) ────────────────────────────────────────
  payBox: { marginTop: 16, backgroundColor: '#faf5f8', borderWidth: 1, borderColor: '#eedde7', borderRadius: 14, padding: 14, width: '100%' },
  payBoxTitle: { fontSize: 11, fontWeight: '800', color: '#9b6b83', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, textAlign: 'left' },
  payCardRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  payCardNum: { fontSize: 15, fontWeight: '700', color: '#2b2b2e', letterSpacing: 1, textAlign: 'left' },
  payCardExp: { fontSize: 11.5, color: '#8a8a8f', marginTop: 2, textAlign: 'left' },
  payNextCharge: { fontSize: 12.5, color: '#555', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#f0e2ea', textAlign: 'left' },
  payNextChargeStrong: { color: '#880E4F', fontWeight: '800' },
  changeCardBtn: { marginTop: 12, borderWidth: 1.5, borderColor: '#AD1457', borderRadius: 24, paddingVertical: 10, alignItems: 'center', backgroundColor: '#fff' },
  changeCardBtnText: { color: '#AD1457', fontSize: 13.5, fontWeight: '800' },
  changeFormTitle: { fontSize: 16.5, fontWeight: '800', color: '#6d0e3c', textAlign: 'center', marginBottom: 4 },
  changeFormSubtitle: { fontSize: 12.5, color: '#666', textAlign: 'center', lineHeight: 18, marginBottom: 14 },
  changeFormBackLink: { textAlign: 'center', color: '#8a8a8f', fontSize: 13, marginTop: 14 },
  safeArea: { flex: 1, backgroundColor: nospiColors.gradientDark },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#fff' },
  scrollContent: { padding: 20, paddingBottom: 60 },
  introTitle: { fontSize: 24, fontWeight: '800', color: '#fff', textAlign: 'center', marginTop: 8 },
  introSubtitle: { fontSize: 14, color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginBottom: 24 },
  planCard: { backgroundColor: '#fff', borderRadius: 16, padding: 20, marginBottom: 14 },
  planCardFeatured: { backgroundColor: '#fff', borderRadius: 16, padding: 20, borderWidth: 2, borderColor: nospiColors.purpleMid, position: 'relative' },
  // --- Selector de planes (1 / 3 / 6 meses) ---
  planOpcion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: nospiColors.gray200, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 9, backgroundColor: '#fff', position: 'relative' },
  planOpcionActiva: { borderWidth: 2, borderColor: nospiColors.purpleMid, backgroundColor: nospiColors.purplePale },
  planOpcionBadge: { position: 'absolute', top: -9, left: 12, backgroundColor: nospiColors.purpleMid, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 20 },
  planOpcionBadgeText: { fontSize: 10, fontWeight: '700', color: '#fff', letterSpacing: 0.3 },
  planOpcionIzq: { flex: 1, minWidth: 0 },
  planOpcionDer: { alignItems: 'flex-end' },
  planOpcionNombre: { fontSize: 15, fontWeight: '700', color: nospiColors.gray900 },
  planOpcionNombreActivo: { color: nospiColors.purpleDark },
  planOpcionPorMes: { fontSize: 12, color: nospiColors.gray500, marginTop: 2 },
  planOpcionPorMesActivo: { color: nospiColors.purpleMid },
  planOpcionPrecio: { fontSize: 17, fontWeight: '700', color: nospiColors.gray900 },
  planOpcionPrecioActivo: { color: nospiColors.purpleDark },
  planOpcionAhorro: { fontSize: 12, color: nospiColors.success, marginTop: 2, fontWeight: '600' },
  badge: { position: 'absolute', top: -12, left: 16, backgroundColor: nospiColors.purplePale, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 12, fontWeight: '700', color: nospiColors.purpleDark },
  planHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8, marginTop: 4 },
  planName: { fontSize: 15, fontWeight: '700', color: nospiColors.gray900 },
  planPrice: { fontSize: 26, fontWeight: '800', color: nospiColors.gray900, marginBottom: 4 },
  planPriceUnit: { fontSize: 13, fontWeight: '500', color: nospiColors.gray400 },
  planDesc: { fontSize: 13, color: nospiColors.gray500, marginBottom: 12 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  featureText: { fontSize: 13, color: nospiColors.gray700 },
  breakEvenText: { fontSize: 12, color: nospiColors.purpleMid, fontWeight: '700', marginTop: 8, marginBottom: 14 },
  subscribeButton: { backgroundColor: nospiColors.purpleMid, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  subscribeButtonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  input: { backgroundColor: nospiColors.gray50, borderWidth: 1, borderColor: nospiColors.gray200, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, marginBottom: 10, color: nospiColors.gray900 },
  cardNumberRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: nospiColors.gray200, borderRadius: 10, paddingHorizontal: 14, marginBottom: 10, backgroundColor: nospiColors.gray50 },
  cardNumberInput: { flex: 1, minWidth: 0, borderWidth: 0, marginBottom: 0, paddingHorizontal: 0, backgroundColor: 'transparent' },
  cardBrandBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginLeft: 8 },
  cardBrandMark: { width: 44, height: 30, borderRadius: 6, backgroundColor: '#fff', borderWidth: 1, borderColor: nospiColors.gray200, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  cardBrandBadgeText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
  footnote: { fontSize: 12, color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginTop: 18 },
  activeCard: { backgroundColor: '#fff', borderRadius: 20, padding: 28, alignItems: 'center', marginTop: 40 },
  activeTitle: { fontSize: 18, fontWeight: '800', color: nospiColors.gray900, marginBottom: 8, textAlign: 'center' },
  activeSubtitle: { fontSize: 13, color: nospiColors.gray500, textAlign: 'center', marginBottom: 4 },
  cancelLink: { marginTop: 20 },
  cancelLinkText: { color: nospiColors.error, fontSize: 13, fontWeight: '600' },
  cancelModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  cancelModalContent: { backgroundColor: '#fff', borderRadius: 20, padding: 24, width: '100%', maxWidth: 380 },
  cancelModalTitle: { fontSize: 18, fontWeight: '800', color: nospiColors.gray900, marginBottom: 4 },
  cancelModalSubtitle: { fontSize: 13, color: nospiColors.gray500, marginBottom: 16 },
  cancelReasonRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: nospiColors.gray200, marginBottom: 8 },
  cancelReasonRowSelected: { borderColor: nospiColors.purpleMid, backgroundColor: nospiColors.purplePale },
  cancelReasonDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: nospiColors.gray300, marginRight: 10 },
  cancelReasonDotSelected: { borderColor: nospiColors.purpleMid, backgroundColor: nospiColors.purpleMid },
  cancelReasonText: { fontSize: 14, color: nospiColors.gray900, flex: 1 },
  cancelModalButtons: { flexDirection: 'row', gap: 10, marginTop: 16 },
  cancelModalButtonSecondary: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: nospiColors.gray200, alignItems: 'center' },
  cancelModalButtonSecondaryText: { color: nospiColors.gray700, fontWeight: '700', fontSize: 14 },
  cancelModalButtonPrimary: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: nospiColors.error, alignItems: 'center' },
  cancelModalButtonPrimaryText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  successModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  successModalContent: { backgroundColor: '#fff', borderRadius: 24, padding: 32, alignItems: 'center', width: '100%', maxWidth: 320 },
  successModalEmoji: { fontSize: 56, marginBottom: 12 },
  successModalTitle: { fontSize: 20, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  successModalSubtitle: { fontSize: 14, color: nospiColors.gray500, lineHeight: 20, textAlign: 'center', marginBottom: 20 },
  successModalButton: { width: '100%', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  successModalButtonText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
