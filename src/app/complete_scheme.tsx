// src/app/complete_scheme.tsx
// KRI-FIT "Complete Schemes" (Cordova backend: WSPReadscheemofferscompleteavil, company_id = 40)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Image,
    RefreshControl,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import Navbar from './components/navbar';
import Sidebar from './components/sidebar';

/* ───────── Theme (KRI-FIT) ───────── */
const GREEN = '#0F5A2E';
const GREEN_LIGHT = '#17773F';
const GREEN_DEEP = '#0A4024';
const GOLD = '#E9C86B';
const BORDER = '#EADFBF';
const DARK = '#1F2A22';
const MUTED = '#6B7A6F';
const MINT = '#DDF2E5';
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (from the Cordova app) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const COMPANY_ID = '40'; // KRI-FIT
const SCHEME_ROUTE = '/scheme'; // the Offers & Schemes screen (Back button)

type Scheme = {
  id: string;
  name: string;
  image: string;
  extra: string;
  product: string;
  start: string;
  end: string;
  redeem: string;
};

async function postJson(fn: string, data: Record<string, string>): Promise<any> {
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

function toScheme(x: any, i: number): Scheme {
  return {
    id: str(x.id) || `idx-${i}`,
    name: str(x.name),
    image: x.img ? encodeURI(`${IMG_BASE}Scheme/${x.img}`) : '',
    extra: str(x.extra_points),
    product: str(x.product_name),
    start: str(x.start_date),
    end: str(x.end_date),
    redeem: str(x.no_of_redeem),
  };
}

/* ───────── Decorative background ───────── */
function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[s.blob, { top: 90, right: -110, backgroundColor: 'rgba(233,200,107,0.30)' }]} />
      <View style={[s.blob, { top: '48%', left: -150, backgroundColor: 'rgba(23,119,63,0.09)' }]} />
      <View style={[s.ring, { top: 60, left: -80 }]} />
      <View style={[s.ring, { bottom: 90, right: -100 }]} />
      <Ionicons name="trophy" size={90} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '36%', right: -14 }]} />
      <Ionicons name="gift" size={70} color="rgba(184,144,43,0.14)" style={[s.abs, { bottom: 60, left: 8 }]} />
    </View>
  );
}

function SchemeImage({ uri }: { uri: string }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return null;
  return <Image source={{ uri }} style={s.img} resizeMode="cover" onError={() => setFailed(true)} />;
}

export default function CompleteSchemeScreen() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [items, setItems] = useState<Scheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const session = useRef({ id: '', status: '' });
  const cursorRef = useRef<string | null>(null);
  const lastCursorRef = useRef('0');
  const busyRef = useRef(false);

  const fetchPage = (cursor: string) =>
    postJson('WSPReadscheemofferscompleteavil', {
      id: session.current.id,
      company_id: COMPANY_ID,
      page_next_cursor: cursor,
    });

  /* ───── defultfunction ───── */
  const loadFirstPage = async () => {
    cursorRef.current = null;
    lastCursorRef.current = '0';
    // Cordova: only loads when id is set and status == 1, otherwise "no scheme"
    if (!session.current.id || Number(session.current.status) !== 1) {
      setItems([]);
      return;
    }
    try {
      const r = await fetchPage('0');
      if (r && Array.isArray(r.scheme) && r.scheme.length > 0) {
        setItems(r.scheme.map((x: any, i: number) => toScheme(x, i)));
        cursorRef.current = r.next_cursor != null ? String(r.next_cursor) : null;
      } else {
        setItems([]);
      }
    } catch (e) {
      console.log('Error fetching schemes:', e);
      setItems([]);
    }
  };

  /* ───── scrollfunction ───── */
  const loadMore = async () => {
    const cursor = cursorRef.current;
    if (cursor == null || cursor === lastCursorRef.current || busyRef.current) return;
    busyRef.current = true;
    lastCursorRef.current = cursor;
    setLoadingMore(true);
    try {
      const r = await fetchPage(cursor);
      if (r && Array.isArray(r.scheme) && r.scheme.length > 0) {
        const list: Scheme[] = r.scheme.map((x: any, i: number) => toScheme(x, i));
        setItems((prev) => [...prev, ...list.filter((l) => !prev.some((p) => p.id === l.id))]);
        cursorRef.current = r.next_cursor != null ? String(r.next_cursor) : null;
      } else {
        cursorRef.current = null;
      }
    } catch (e) {
      console.log('Error fetching schemes:', e);
      lastCursorRef.current = '0'; // allow retry
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    (async () => {
      const id = await AsyncStorage.getItem('id');
      if (!id || id === 'null' || id === 'undefined') {
        router.replace('/');
        return;
      }
      const status = (await AsyncStorage.getItem('status')) ?? '';
      const name = await AsyncStorage.getItem('name');
      session.current = { id, status };
      setUserName(name && name !== 'null' ? name : 'User');
      setReady(true);
      await loadFirstPage();
      setLoading(false);
    })();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadFirstPage();
    setRefreshing(false);
  };

  if (!ready) {
    return (
      <LinearGradient colors={BG} style={[s.fill, s.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={GREEN} />
      </LinearGradient>
    );
  }

  const header = (
    <View>
      <View style={s.titleRow}>
        <View style={s.titleBar} />
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>Offers only for you</Text>
          <Text style={s.title}>Complete Schemes</Text>
        </View>
        {items.length > 0 && (
          <View style={s.countPill}>
            <Text style={s.countValue}>{items.length}</Text>
            <Text style={s.countLabel}>done</Text>
          </View>
        )}
      </View>

      <TouchableOpacity activeOpacity={0.85} onPress={() => router.replace(SCHEME_ROUTE as any)} style={s.backWrap}>
        <Ionicons name="arrow-back" size={16} color={GREEN} />
        <Text style={s.backText}>Back</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={items}
        keyExtractor={(it) => it.id}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <View style={s.card}>
            <View>
              <SchemeImage uri={item.image} />
              <View style={s.doneChip}>
                <Ionicons name="checkmark-circle" size={13} color={GREEN_LIGHT} />
                <Text style={s.doneText}>Completed</Text>
              </View>
            </View>
            <View style={s.body}>
              <View style={s.badge}>
                <Ionicons name="diamond" size={12} color={GREEN_DEEP} />
                <Text style={s.badgeText}>Get extra {item.extra} pts</Text>
              </View>
              <Text style={s.name}>{item.name}</Text>
              <View style={s.terms}>
                <Text style={s.termsTitle}>Terms & Conditions</Text>
                {!!item.product && <Text style={s.small}>{item.product}</Text>}
                <View style={s.dates}>
                  <Ionicons name="calendar-outline" size={13} color={GREEN_LIGHT} />
                  <Text style={s.small}>
                    {item.start} to {item.end}
                  </Text>
                </View>
              </View>
              <View style={s.stats}>
                <Text style={s.small}>No of redeem: {item.redeem}</Text>
                <Text style={s.count}>
                  {item.redeem}/{item.redeem}
                </Text>
              </View>
              <View style={s.track}>
                <View style={[s.trackFill, { width: '100%', backgroundColor: GREEN }]} />
              </View>
            </View>
          </View>
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} />
          ) : (
            <View style={s.empty}>
              <Ionicons name="gift-outline" size={40} color={GREEN_LIGHT} />
              <Text style={s.termsTitle}>There is no scheme available</Text>
            </View>
          )
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator color={GREEN} style={{ margin: 16 }} /> : undefined}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />
    </LinearGradient>
  );
}

const card = {
  backgroundColor: '#FFFFFF',
  borderWidth: 1,
  borderColor: BORDER,
  shadowColor: '#5A4510',
  shadowOpacity: 0.09,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 4 },
  elevation: 3,
};
const row = { flexDirection: 'row', alignItems: 'center' } as const;

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    borderWidth: 22,
    borderColor: 'rgba(184,144,43,0.10)',
  },
  list: { paddingHorizontal: 18, paddingBottom: 40 },

  titleRow: { ...row, gap: 12, marginTop: 20, marginBottom: 14 },
  titleBar: { width: 5, height: 44, borderRadius: 3, backgroundColor: GOLD },
  eyebrow: { fontSize: 13, fontWeight: '600', color: MUTED },
  title: { fontSize: 28, fontWeight: '800', color: GREEN },
  countPill: {
    ...row,
    alignItems: 'baseline',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: MINT,
  },
  countValue: { fontSize: 15, fontWeight: '800', color: GREEN },
  countLabel: { fontSize: 11, fontWeight: '700', color: GREEN },

  backWrap: {
    ...row,
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18,
    marginBottom: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  backText: { fontSize: 13, fontWeight: '800', color: GREEN },

  card: { ...card, borderRadius: 24, marginBottom: 16 },
  img: { width: '100%', height: 160, borderTopLeftRadius: 23, borderTopRightRadius: 23 },
  doneChip: {
    ...row,
    position: 'absolute',
    top: 10,
    right: 10,
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: '#BFE3CB',
  },
  doneText: { fontSize: 11, fontWeight: '800', color: GREEN_LIGHT },
  body: { padding: 16 },
  badge: {
    ...row,
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: GOLD,
  },
  badgeText: { fontSize: 13, fontWeight: '800', color: GREEN_DEEP },
  name: { fontSize: 20, fontWeight: '800', color: GREEN, marginVertical: 10 },
  terms: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#FFFBEF',
    borderWidth: 1,
    borderColor: BORDER,
    borderStyle: 'dashed',
  },
  termsTitle: { fontSize: 13, fontWeight: '800', color: DARK },
  small: { fontSize: 12, color: MUTED, lineHeight: 18 },
  dates: { ...row, gap: 6, marginTop: 6 },
  stats: { ...row, justifyContent: 'space-between', marginTop: 14, marginBottom: 6 },
  count: { fontSize: 14, fontWeight: '800', color: GREEN },
  track: { height: 10, borderRadius: 5, backgroundColor: MINT, overflow: 'hidden' },
  trackFill: { height: 10, borderRadius: 5 },
  empty: { alignItems: 'center', gap: 10, marginTop: 40 },
});