// src/app/cancel_payment.tsx  (KRI-FIT)  – "Cancel" tab of the payment status screens
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated, FlatList, RefreshControl, StatusBar, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle,
} from 'react-native';
import Navbar from './components/navbar';
import Sidebar from './components/sidebar';

/* ───────── Theme (KRI-FIT) ───────── */
const GREEN = '#0F5A2E';
const GREEN_LIGHT = '#17773F';
const GREEN_DEEP = '#0A4024';
const GOLD = '#E9C86B';
const DANGER = '#C0392B';
const BORDER = '#EADFBF';
const DARK = '#1F2A22';
const MUTED = '#6B7A6F';
const MINT = '#DDF2E5';
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (same as Gentech cancel payment) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT

type Icon = keyof typeof Ionicons.glyphMap;

// Adjust the routes if your Complete / Cancel payment files are named differently
const TABS: { key: string; label: string; icon: Icon; route: string }[] = [
  { key: 'pending', label: 'Pending', icon: 'time-outline', route: '/payment_status' },
  { key: 'complete', label: 'Complete', icon: 'checkmark-circle-outline', route: '/complete_payment' },
  { key: 'cancel', label: 'Cancel', icon: 'close-circle-outline', route: '/cancel_payment' },
];

const toForm = (obj: Record<string, string>) =>
  Object.keys(obj).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`).join('&');

async function postForm(fn: string, body: string, timeoutMs = 15000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}?f=${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: controller.signal,
    });
    const text = (await res.text()).trim();
    if (!text) return 0;
    try {
      return JSON.parse(text);
    } catch {
      return 0;
    }
  } finally {
    clearTimeout(timer);
  }
}

const str = (v: any) => String(v ?? '');

// "2025-03-07" -> "07 Mar 2025" (same as formatDate in the Gentech code)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function formatDate(d: string) {
  const [year, month, day] = d.split('-');
  const m = MONTHS[parseInt(month, 10) - 1];
  return year && day && m ? `${day} ${m} ${year}` : d;
}

type PaymentItem = { key: string; sno: number; date: string; txnId: string; amount: string; status: string };

/* ───────── Background design ───────── */
function DotGrid({ style }: { style: object }) {
  return (
    <View style={[s.dotGrid, style]}>
      {Array.from({ length: 36 }).map((_, i) => <View key={i} style={s.dot} />)}
    </View>
  );
}

function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[s.blob, { top: 70, right: -120, backgroundColor: 'rgba(233,200,107,0.32)' }]} />
      <View style={[s.blob, { top: '48%', left: -160, backgroundColor: 'rgba(23,119,63,0.10)' }]} />
      <View style={[s.blob, { bottom: -100, right: -80, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(233,200,107,0.22)' }]} />
      <View style={[s.ring, { top: 40, left: -90 }]} />
      <View style={[s.ringSmall, { top: 80, left: -50 }]} />
      <View style={[s.ring, { bottom: 60, right: -110 }]} />
      <View style={[s.band, { top: 260, right: -60, transform: [{ rotate: '-28deg' }] }]} />
      <View style={[s.band, { bottom: 240, left: -90, backgroundColor: 'rgba(23,119,63,0.07)', transform: [{ rotate: '-28deg' }] }]} />
      <DotGrid style={{ top: 170, left: 14 }} />
      <DotGrid style={{ bottom: 140, right: 14 }} />
      <Ionicons name="close-circle" size={120} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '34%', right: -24 }]} />
      <Ionicons name="wallet" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10, transform: [{ rotate: '-12deg' }] }]} />
      <Ionicons name="cash" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 120, right: 90, transform: [{ rotate: '18deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '62%', left: 30 }]} />
    </View>
  );
}

function FadeIn({ index, style, children }: { index: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 380, delay: (index % 8) * 60, useNativeDriver: true }).start();
  }, []);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

function SkeletonList() {
  const v = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <Animated.View style={{ opacity: v }}>
      {Array.from({ length: 4 }).map((_, i) => <View key={i} style={s.skelRow} />)}
    </Animated.View>
  );
}

function Line({ icon, label, value }: { icon: Icon; label: string; value: string }) {
  return (
    <View style={s.line}>
      <Ionicons name={icon} size={14} color={GREEN_LIGHT} />
      <Text style={s.lineLabel}>{label}</Text>
      <Text style={s.lineValue} numberOfLines={1}>{value || '-'}</Text>
    </View>
  );
}

/* ───────── Screen ───────── */
export default function CancelPaymentScreen() {
  const router = useRouter();

  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [items, setItems] = useState<PaymentItem[]>([]);
  const [loadingFirst, setLoadingFirst] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  const session = useRef({ id: '', companyId: '' });

  /* ───── WASappreadcancelpayment ───── */
  const loadPayments = useCallback(async () => {
    const { id, companyId } = session.current;
    try {
      setFailed(false);
      const result = await postForm('WASappreadcancelpayment', toForm({ id, company_id: companyId }));
      const list = result && result != 0 && Array.isArray(result) ? result : [];
      setItems(
        list.map((r: any, i: number) => ({
          key: `${i}-${str(r.user_transaction_id)}`,
          sno: i + 1,
          date: formatDate(str(r.date)),
          txnId: str(r.user_transaction_id),
          amount: str(r.amount),
          status: str(r.getway_status),
        })),
      );
    } catch (e) {
      console.log('Cancel payment error:', e);
      setFailed(true);
      setItems([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const id = await AsyncStorage.getItem('id');
      if (!id || id === 'null' || id === 'undefined') {
        router.replace('/');
        return;
      }
      const stored = await AsyncStorage.getItem('company_id');
      const companyId = stored && stored !== 'null' ? stored : FALLBACK_COMPANY_ID;
      const storedName = await AsyncStorage.getItem('name');
      if (!cancelled) setUserName(storedName && storedName !== 'null' ? storedName : 'User');
      session.current = { id, companyId };
      if (cancelled) return;
      await loadPayments();
      if (!cancelled) setLoadingFirst(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadPayments();
    setRefreshing(false);
  };

  const header = (
    <View>
      <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <View style={s.heroIcon}>
          <Ionicons name="close-circle" size={24} color={GREEN_DEEP} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>PAYMENT STATUS</Text>
          <Text style={s.heroTitle}>Cancel Payment Request</Text>
        </View>
        <View style={s.countBadge}>
          <Text style={s.countNum}>{items.length}</Text>
          <Text style={s.countLabel}>REQUESTS</Text>
        </View>
      </LinearGradient>

      <View style={s.tabs}>
        {TABS.map((t) => {
          const active = t.key === 'cancel';
          return (
            <TouchableOpacity
              key={t.key}
              style={[s.tab, active && s.tabActive]}
              activeOpacity={0.8}
              onPress={() => !active && router.replace(t.route as any)}
            >
              <Ionicons name={t.icon} size={18} color={active ? '#FFFFFF' : GREEN_LIGHT} />
              <Text style={[s.tabText, active && { color: '#FFFFFF' }]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const renderItem = ({ item, index }: { item: PaymentItem; index: number }) => (
    <FadeIn index={index} style={s.cardWrap}>
      <View style={s.card}>
        <View style={s.cardTop}>
          <View style={s.snoBadge}>
            <Text style={s.snoText}>#{item.sno}</Text>
          </View>
          <Text style={s.amount}>₹ {item.amount}</Text>
          <View style={s.statusPill}>
            <Text style={s.statusText} numberOfLines={1}>{item.status || '-'}</Text>
          </View>
        </View>
        <View style={s.divider} />
        <Line icon="calendar-outline" label="Date" value={item.date} />
        <Line icon="receipt-outline" label="Transaction Id" value={item.txnId} />
      </View>
    </FadeIn>
  );

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={items}
        keyExtractor={(it) => it.key}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={
          loadingFirst ? (
            <SkeletonList />
          ) : (
            <View style={s.empty}>
              <View style={s.emptyIcon}>
                <Ionicons name={failed ? 'cloud-offline-outline' : 'card-outline'} size={32} color={GREEN_LIGHT} />
              </View>
              <Text style={s.emptyTitle}>{failed ? 'Could Not Load Payments' : 'No Data Found..'}</Text>
              {failed && <Text style={s.emptySub}>Check your connection and pull down to try again.</Text>}
            </View>
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />
    </LinearGradient>
  );
}

/* ───────── Styles ───────── */
const row = { flexDirection: 'row', alignItems: 'center' } as const;

const s = StyleSheet.create({
  fill: { flex: 1 },
  abs: { position: 'absolute' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 22, borderColor: 'rgba(184,144,43,0.10)' },
  ringSmall: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: 'rgba(23,119,63,0.18)' },
  band: { position: 'absolute', width: 320, height: 46, borderRadius: 23, backgroundColor: 'rgba(233,200,107,0.16)' },
  dotGrid: { position: 'absolute', width: 96, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(15,90,46,0.16)' },

  list: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 50 },

  hero: { ...row, gap: 12, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: GOLD, marginBottom: 14 },
  heroIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 2.2, color: 'rgba(255,255,255,0.75)' },
  heroTitle: { fontSize: 18, fontWeight: '800', color: GOLD, marginTop: 1 },
  countBadge: { alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: GOLD },
  countNum: { fontSize: 18, fontWeight: '800', color: GOLD },
  countLabel: { fontSize: 8.5, fontWeight: '800', letterSpacing: 1.5, color: '#FFFFFF' },

  tabs: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  tab: {
    flex: 1, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 4,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
  },
  tabActive: { backgroundColor: GREEN, borderColor: GREEN },
  tabText: { color: GREEN_LIGHT, fontSize: 10, fontWeight: '800' },

  cardWrap: { marginTop: 12 },
  card: {
    padding: 14, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
    shadowColor: '#5A4510', shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  cardTop: { ...row, gap: 10 },
  snoBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: '#FFFDF4', borderWidth: 1, borderColor: GOLD },
  snoText: { fontSize: 11, fontWeight: '800', color: GREEN },
  amount: { flex: 1, fontSize: 18, fontWeight: '800', color: DARK },
  statusPill: { maxWidth: '40%', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#FDECEA', borderWidth: 1, borderColor: 'rgba(192,57,43,0.35)' },
  statusText: { fontSize: 11, fontWeight: '800', color: DANGER },
  divider: { height: 1, backgroundColor: BORDER, marginVertical: 10 },
  line: { ...row, gap: 8, marginTop: 4 },
  lineLabel: { fontSize: 12, fontWeight: '700', color: MUTED },
  lineValue: { flex: 1, textAlign: 'right', fontSize: 13, fontWeight: '700', color: DARK },

  skelRow: { height: 110, borderRadius: 20, marginTop: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },

  empty: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)', marginBottom: 14 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: DARK, textAlign: 'center' },
  emptySub: { fontSize: 12.5, color: MUTED, textAlign: 'center', marginTop: 6, lineHeight: 18 },
});