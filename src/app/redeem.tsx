// src/app/redeem.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, Animated, FlatList, Keyboard, RefreshControl, ScrollView,
    StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Navbar from './components/navbar';
import Sidebar from './components/sidebar';

/* ───────── Theme (KRI-FIT) ───────── */
const GREEN = '#0F5A2E';
const GREEN_LIGHT = '#17773F';
const GREEN_DEEP = '#0A4024';
const GOLD = '#E9C86B';
const GOLD_TEXT = '#7A5F14';
const GOLD_SOFT = '#F7EBC4';
const BORDER = '#EADFBF';
const DARK = '#1F2A22';
const MUTED = '#6B7A6F';
const MINT = '#DDF2E5';
const RED = '#DC2626';
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (same as Gentech redeem) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const COMPANY_ID = '40'; // KRI-FIT
const PAYMENT_ROUTE = '/paymentdetails';

type Icon = keyof typeof Ionicons.glyphMap;
const FILTERS: { label: string; icon: Icon; value: string; hint: string }[] = [
  { label: 'Amount', icon: 'cash-outline', value: '0', hint: 'Enter amount' },
  { label: 'Month', icon: 'calendar-outline', value: '1', hint: 'Enter date' },
  { label: 'Status', icon: 'flag-outline', value: '2', hint: 'Enter status' },
  { label: 'Transaction Id', icon: 'barcode-outline', value: '3', hint: 'Enter transaction id' },
];

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const B64 = `${CHARS}+/`;
const randomString = (n: number) =>
  Array.from({ length: n }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join('');

function toBase64(s: string) {
  let out = '';
  for (let i = 0; i < s.length; i += 3) {
    const n = (s.charCodeAt(i) << 16) | ((s.charCodeAt(i + 1) || 0) << 8) | (s.charCodeAt(i + 2) || 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < s.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < s.length ? B64[n & 63] : '=';
  }
  return out;
}

async function postForm(fn: string, data: Record<string, string>): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${API_BASE}?f=${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: Object.entries(data)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join('&'),
      signal: controller.signal,
    });
    const text = (await res.text()).trim();
    try {
      return text ? JSON.parse(text) : 0;
    } catch {
      return 0;
    }
  } finally {
    clearTimeout(timer);
  }
}

function statusLook(status: string): { color: string; bg: string; icon: Icon } {
  if (/fail|reject|cancel|declin|unsuccess/i.test(status)) return { color: RED, bg: '#FDECEA', icon: 'close-circle' };
  if (/success|complet|paid|approv/i.test(status)) return { color: GREEN_LIGHT, bg: MINT, icon: 'checkmark-circle' };
  return { color: GOLD_TEXT, bg: GOLD_SOFT, icon: 'time' };
}

/* ───────── Decorative background ───────── */
function Dots({ style }: { style: object }) {
  return (
    <View style={[s.dots, style]}>
      {Array.from({ length: 30 }, (_, i) => <View key={i} style={s.dot} />)}
    </View>
  );
}

function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[s.blob, { top: 90, right: -110, backgroundColor: 'rgba(233,200,107,0.30)' }]} />
      <View style={[s.blob, { top: '45%', left: -150, backgroundColor: 'rgba(23,119,63,0.09)' }]} />
      <View style={[s.blob, { bottom: -90, right: -80, backgroundColor: 'rgba(233,200,107,0.24)' }]} />
      <View style={[s.ring, { top: 60, left: -80 }]} />
      <View style={[s.ring, { bottom: 110, right: -100 }]} />
      <Dots style={{ top: 130, right: 14 }} />
      <Dots style={{ bottom: 50, left: 16 }} />
      <Ionicons name="wallet" size={90} color="rgba(15,90,46,0.07)" style={[s.deco, { top: '38%', right: -16, transform: [{ rotate: '-18deg' }] }]} />
      <Ionicons name="cash" size={70} color="rgba(184,144,43,0.14)" style={[s.deco, { top: '63%', left: -10, transform: [{ rotate: '22deg' }] }]} />
      <Ionicons name="gift" size={60} color="rgba(15,90,46,0.07)" style={[s.deco, { bottom: 60, right: 40, transform: [{ rotate: '14deg' }] }]} />
    </View>
  );
}

export default function RedeemScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [ready, setReady] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [points, setPoints] = useState('0.00');
  const [options, setOptions] = useState<{ amount: string; points: number }[]>([]);
  const [minBalance, setMinBalance] = useState('0');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState(0);
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState<{ error: boolean; title: string; msg: string } | null>(null);

  const userId = useRef('');
  const cursorRef = useRef<string | null>(null);
  const lastCursorRef = useRef('0');
  const busyRef = useRef(false);
  const searchMode = useRef(false);
  const reqId = useRef(0);
  const toastAnim = useRef(new Animated.Value(0)).current;

  const base = () => ({ id: userId.current, company_id: COMPANY_ID });

  useEffect(() => {
    if (!toast) return;
    toastAnim.setValue(0);
    const anim = Animated.sequence([
      Animated.spring(toastAnim, { toValue: 1, friction: 7, useNativeDriver: true }),
      Animated.delay(3000),
      Animated.timing(toastAnim, { toValue: 0, duration: 250, useNativeDriver: true }),
    ]);
    anim.start(({ finished }) => finished && setToast(null));
    return () => anim.stop();
  }, [toast]);

  const loadBalance = async () => {
    try {
      const [pv, user] = await Promise.all([
        postForm('WASReadpointvalue', base()),
        postForm('WASReadpointsinusers', base()),
      ]);
      if (pv != 0 && pv?.[0]) {
        const rate = Number(pv[0].point_value);
        setOptions([1, 2, 3, 4, 5].map((n) => {
          const amount = String(pv[0][`target${n}`] ?? '');
          return { amount, points: Number(amount) * rate };
        }));
        setMinBalance(String(pv[0].minimum_balnce ?? '0'));
      }
      if (user != 0 && user?.[0]) setPoints(String(user[0].point ?? '0'));
    } catch (e) {
      console.log('Balance error:', e);
    }
  };

  const loadHistory = async () => {
    const my = ++reqId.current;
    searchMode.current = false;
    cursorRef.current = null;
    lastCursorRef.current = '0';
    setLoading(true);
    try {
      const r = await postForm('WASReadpaymenthistory', { ...base(), page_next_cursor: '0' });
      if (my !== reqId.current) return;
      const list = r != 0 && Array.isArray(r?.payment) ? r.payment : [];
      setItems(list);
      cursorRef.current = list.length && r[1] != null ? String(r[1]) : null;
    } catch (e) {
      console.log('Payment history error:', e);
      if (my === reqId.current) setItems([]);
    }
    if (my === reqId.current) setLoading(false);
  };

  const loadMore = async () => {
    const cursor = cursorRef.current;
    if (searchMode.current || busyRef.current || cursor == null || cursor === lastCursorRef.current) return;
    busyRef.current = true;
    lastCursorRef.current = cursor;
    setLoadingMore(true);
    const my = reqId.current;
    try {
      const r = await postForm('WASReadpaymenthistoryscroll', {
        ...base(), page_next_cursor: cursor, serach_box: '', input_value: FILTERS[filter].value,
      });
      if (my === reqId.current) {
        const list = r != 0 && Array.isArray(r?.payment) ? r.payment : [];
        setItems((prev) => [...prev, ...list]);
        cursorRef.current = list.length && r[1] != null ? String(r[1]) : null;
      }
    } catch (e) {
      console.log('Payment scroll error:', e);
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  };

  const runSearch = async () => {
    const term = query.trim();
    Keyboard.dismiss();
    if (!term) return loadHistory();
    const my = ++reqId.current;
    searchMode.current = true;
    setItems([]);
    setLoading(true);
    try {
      const r = await postForm('WASReadsearchtyperedeem', {
        ...base(), serach_box: term, input_value: FILTERS[filter].value,
      });
      if (my !== reqId.current) return;
      setItems(Array.isArray(r) ? r : []);
    } catch (e) {
      console.log('Redeem search error:', e);
    }
    if (my === reqId.current) setLoading(false);
  };

  const changeQuery = (t: string) => {
    setQuery(t);
    if (!t && searchMode.current) loadHistory();
  };

  useEffect(() => {
    (async () => {
      const id = await AsyncStorage.getItem('id');
      if (!id || id === 'null' || id === 'undefined') {
        router.replace('/');
        return;
      }
      const name = await AsyncStorage.getItem('name');
      userId.current = id;
      setUserName(name && name !== 'null' ? name : 'User');
      setReady(true);
      await Promise.all([loadBalance(), loadHistory()]);
    })();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadBalance(), searchMode.current ? runSearch() : loadHistory()]);
    setRefreshing(false);
  };

  const requestPayment = async (opt: { amount: string; points: number }) => {
    const status = await AsyncStorage.getItem('status');
    const have = parseFloat(points);
    const fail = (title: string, msg: string, error = false) => setToast({ title, msg, error });
    if (status == '0') return fail('Verify account', 'Please verify your account to redeem points.');
    if (have < parseFloat(minBalance)) {
      return fail('Low balance', `Please maintain a balance of more than ${minBalance} points.`);
    }
    if (!(have >= opt.points)) return fail('Insufficient points', "You don't have enough points for this amount.", true);
    await AsyncStorage.multiSet([
      ['requested_amount', randomString(3) + toBase64(opt.amount) + randomString(4)],
      ['requested_point', String(opt.points)],
    ]);
    router.push(PAYMENT_ROUTE as any);
  };

  if (!ready) {
    return (
      <LinearGradient colors={BG} style={[s.fill, s.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={GREEN} />
      </LinearGradient>
    );
  }

  const have = parseFloat(points) || 0;
  const min = parseFloat(minBalance) || 0;
  const progress = min > 0 ? Math.min(have / min, 1) : 0;

  const header = (
    <View>
      <View style={s.titleRow}>
        <View style={s.titleBar} />
        <View>
          <Text style={s.eyebrow}>Turn points into cash</Text>
          <Text style={s.title}>Redeem Points</Text>
        </View>
      </View>

      <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <View style={s.heroRing} />
        <Text style={s.heroLabel}>Available points</Text>
        <Text style={s.heroValue} numberOfLines={1} adjustsFontSizeToFit>{points}</Text>
        {min > 0 && (
          <>
            <View style={s.track}><View style={[s.trackFill, { width: `${progress * 100}%` }]} /></View>
            <Text style={s.heroHint}>
              {have >= min ? `Minimum balance of ${minBalance} reached` : `${+(min - have).toFixed(2)} more to reach the minimum of ${minBalance}`}
            </Text>
          </>
        )}
      </LinearGradient>

      <Text style={s.section}>Choose an amount</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bleed} contentContainerStyle={s.tickets}>
        {options.map((o, i) => {
          const open = have >= o.points && have >= min;
          return (
            <TouchableOpacity key={i} activeOpacity={0.85} onPress={() => requestPayment(o)} style={[s.ticket, open && s.ticketOpen]}>
              <View style={[s.lock, open && { backgroundColor: MINT }]}>
                <Ionicons name={open ? 'lock-open' : 'lock-closed'} size={13} color={open ? GREEN : MUTED} />
              </View>
              <Text style={s.amount}>₹{o.amount}</Text>
              <Text style={s.small}>to your account</Text>
              <View style={s.tear}>
                <View style={[s.notch, { left: -9 }]} />
                <View style={s.dash} />
                <View style={[s.notch, { right: -9 }]} />
              </View>
              <View style={[s.cost, open && { backgroundColor: GOLD }]}>
                <Text style={s.costText}>{+o.points.toFixed(2)} pts</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Text style={s.section}>History</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
        {FILTERS.map((f, i) => {
          const on = i === filter;
          return (
            <TouchableOpacity
              key={f.label}
              style={[s.chip, on && s.chipOn]}
              onPress={() => { setFilter(i); setQuery(''); if (searchMode.current) loadHistory(); }}
            >
              <Ionicons name={f.icon} size={14} color={on ? GOLD : MUTED} />
              <Text style={[s.chipText, on && { color: '#FFFFFF' }]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={s.search}>
        <Ionicons name="search" size={17} color={GREEN_LIGHT} />
        <TextInput
          style={s.input} value={query} onChangeText={changeQuery} onSubmitEditing={runSearch}
          placeholder={FILTERS[filter].hint} placeholderTextColor={MUTED}
          returnKeyType="search" autoCorrect={false}
        />
        {!!query && (
          <TouchableOpacity onPress={() => changeQuery('')}>
            <Ionicons name="close-circle" size={18} color={MUTED} />
          </TouchableOpacity>
        )}
        <TouchableOpacity style={s.go} onPress={runSearch}>
          <Ionicons name="arrow-forward" size={18} color={GOLD} />
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={loading ? [] : items}
        keyExtractor={(it, i) => `${it.user_transaction_id}-${i}`}
        ListHeaderComponent={header}
        renderItem={({ item }) => {
          const look = statusLook(String(item.status ?? ''));
          return (
            <View style={s.card}>
              <View style={s.cardTop}>
                <View style={[s.bank, { backgroundColor: look.bg }]}>
                  <Ionicons name="business" size={18} color={look.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.mode} numberOfLines={1}>{item.payment_mode}</Text>
                  <Text style={s.small}>{item.date}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={s.paid}>₹{item.amount}</Text>
                  <Text style={s.small}>{item.point_value} pts</Text>
                </View>
              </View>
              <View style={s.cardFoot}>
                <Text style={[s.small, { flex: 1 }]} numberOfLines={1} selectable>ID: {item.user_transaction_id}</Text>
                <View style={[s.status, { backgroundColor: look.bg }]}>
                  <Ionicons name={look.icon} size={12} color={look.color} />
                  <Text style={[s.statusText, { color: look.color }]}>{item.status || '-'}</Text>
                </View>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} />
          ) : (
            <View style={s.empty}>
              <Ionicons name="receipt-outline" size={36} color={GREEN_LIGHT} />
              <Text style={s.mode}>No data found</Text>
            </View>
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator color={GREEN} style={{ margin: 16 }} /> : undefined}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {toast && (
        <Animated.View
          style={[s.toast, {
            top: insets.top + 10, opacity: toastAnim, borderLeftColor: toast.error ? RED : GOLD,
            transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) }],
          }]}
        >
          <Ionicons name={toast.error ? 'alert-circle' : 'warning'} size={24} color={toast.error ? RED : GOLD_TEXT} />
          <View style={{ flex: 1 }}>
            <Text style={s.mode}>{toast.title}</Text>
            <Text style={s.small}>{toast.msg}</Text>
          </View>
        </Animated.View>
      )}
    </LinearGradient>
  );
}

const card = {
  backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER, shadowColor: '#5A4510',
  shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
};
const row = { flexDirection: 'row', alignItems: 'center' } as const;

const s = StyleSheet.create({
  fill: { flex: 1 },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 22, borderColor: 'rgba(184,144,43,0.10)' },
  dots: { position: 'absolute', width: 80, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: 'rgba(184,144,43,0.35)' },
  deco: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 18, paddingBottom: 40 },
  titleRow: { ...row, gap: 12, marginTop: 20, marginBottom: 16 },
  titleBar: { width: 5, height: 44, borderRadius: 3, backgroundColor: GOLD },
  eyebrow: { fontSize: 13, fontWeight: '600', color: MUTED },
  title: { fontSize: 30, fontWeight: '800', color: GREEN },

  hero: { borderRadius: 26, padding: 20, overflow: 'hidden', borderWidth: 1, borderColor: GOLD },
  heroRing: {
    position: 'absolute', top: -60, right: -40, width: 170, height: 170, borderRadius: 85,
    borderWidth: 26, borderColor: 'rgba(233,200,107,0.14)',
  },
  heroLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  heroValue: { color: GOLD, fontSize: 48, fontWeight: '800' },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden', marginTop: 8 },
  trackFill: { height: 8, borderRadius: 4, backgroundColor: GOLD },
  heroHint: { color: '#FFFFFF', fontSize: 11.5, marginTop: 8 },

  section: { fontSize: 19, fontWeight: '800', color: GREEN, marginTop: 24, marginBottom: 12 },
  bleed: { marginHorizontal: -18 },
  tickets: { paddingHorizontal: 18, paddingBottom: 6, gap: 12 },
  ticket: { ...card, width: 138, borderRadius: 20, padding: 12, alignItems: 'center' },
  ticketOpen: { borderColor: GREEN_LIGHT, borderWidth: 1.5 },
  lock: { alignSelf: 'flex-end', width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F1EC' },
  amount: { fontSize: 28, fontWeight: '800', color: GREEN },
  small: { fontSize: 11.5, color: MUTED },
  tear: { ...row, alignSelf: 'stretch', marginHorizontal: -12, marginVertical: 10 },
  notch: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: '#F6EECF' },
  dash: { flex: 1, marginHorizontal: 14, borderTopWidth: 1, borderStyle: 'dashed', borderColor: GOLD },
  cost: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 8, borderRadius: 14, backgroundColor: GOLD_SOFT },
  costText: { fontSize: 12.5, fontWeight: '800', color: GREEN_DEEP },

  chip: { ...row, gap: 6, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, marginRight: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12.5, fontWeight: '700', color: MUTED },
  search: { ...card, ...row, gap: 8, height: 52, borderRadius: 26, paddingLeft: 16, paddingRight: 6, marginBottom: 8 },
  input: { flex: 1, color: DARK, fontSize: 14, paddingVertical: 0 },
  go: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: GREEN },

  card: { ...card, borderRadius: 20, padding: 14, marginTop: 10 },
  cardTop: { ...row, gap: 12 },
  bank: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  mode: { fontSize: 14, fontWeight: '800', color: DARK },
  paid: { fontSize: 19, fontWeight: '800', color: GREEN },
  cardFoot: { ...row, gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: BORDER },
  status: { ...row, gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  statusText: { fontSize: 11, fontWeight: '800' },
  empty: { alignItems: 'center', gap: 8, marginTop: 30 },

  toast: { ...card, ...row, position: 'absolute', left: 16, right: 16, gap: 12, padding: 14, borderRadius: 16, borderLeftWidth: 4, elevation: 20, zIndex: 99 },
});