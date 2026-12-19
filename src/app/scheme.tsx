// src/app/scheme.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList, Image, Modal, RefreshControl,
  StatusBar, StyleSheet, Text, TouchableOpacity, View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
const RED = '#DC2626';
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (same as Gentech schemes) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const COMPANY_ID = '40'; // KRI-FIT

type Scheme = {
  id: string; name: string; image: string; extra: string; product: string;
  start: string; end: string; need: string; count: number; percent: number; done: boolean;
};

async function postText(fn: string, data: Record<string, string>): Promise<string> {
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
    return (await res.text()).trim();
  } finally {
    clearTimeout(timer);
  }
}

const str = (v: any) => String(v ?? '');

async function toScheme(x: any, id: string): Promise<Scheme> {
  let count = 0;
  try {
    const text = await postText('ReadFatchScheemRedeemCount', {
      sid: str(x.id), id, company_id: COMPANY_ID, scheme_wise: str(x.scheme_wise),
      start_date: str(x.start_date), end_date: str(x.end_date),
      prd_id: str(x.product_id), cat_id: str(x.cat_id),
    });
    count = parseInt(text, 10) || 0;
  } catch {
    count = 0;
  }
  const needed = parseFloat(x.no_of_redeem);
  const percent = count >= needed ? 100 : (count / needed) * 100;
  return {
    id: str(x.id), name: str(x.name), image: encodeURI(`${IMG_BASE}Scheme/${x.img}`),
    extra: str(x.extra_points), product: str(x.product_name), start: str(x.start_date),
    end: str(x.end_date), need: str(x.no_of_redeem), count,
    percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0,
    done: count >= parseInt(x.no_of_redeem, 10),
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
  if (failed) return null;
  return <Image source={{ uri }} style={s.img} resizeMode="cover" onError={() => setFailed(true)} />;
}

export default function SchemeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [ready, setReady] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [items, setItems] = useState<Scheme[]>([]);
  const [verified, setVerified] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirm, setConfirm] = useState<Scheme | null>(null);
  const [availing, setAvailing] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showBanner, setShowBanner] = useState(false);

  const session = useRef({ id: '', status: '' });
  const cursorRef = useRef<string | null>(null);
  const lastCursorRef = useRef('0');
  const busyRef = useRef(false);

  const completed = items.filter((i) => i.done);

  useEffect(() => {
    if (!completed.length) return;
    setShowBanner(true);
    const t = setTimeout(() => setShowBanner(false), 10000);
    return () => clearTimeout(t);
  }, [completed.length]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchPage = (cursor: string) =>
    postText('WSPReadscheemoffersupdated', {
      id: session.current.id, company_id: COMPANY_ID, page_next_cursor: cursor,
    }).then((text) => {
      try {
        return text ? JSON.parse(text) : 0;
      } catch {
        return 0;
      }
    });

  const loadFirstPage = async () => {
    const { id, status } = session.current;
    cursorRef.current = null;
    lastCursorRef.current = '0';
    // Schemes load only for verified accounts (status == 1)
    if (Number(status) !== 1) {
      setVerified(false);
      setItems([]);
      return;
    }
    setVerified(true);
    try {
      const r = await fetchPage('0');
      if (r && r.scheme?.length) {
        setItems(await Promise.all(r.scheme.map((x: any) => toScheme(x, id))));
        cursorRef.current = r.next_cursor != null ? String(r.next_cursor) : null;
      } else {
        setItems([]);
      }
    } catch (e) {
      console.log('Error fetching schemes:', e);
      setItems([]);
    }
  };

  const loadMore = async () => {
    const cursor = cursorRef.current;
    if (cursor == null || cursor === lastCursorRef.current || busyRef.current) return;
    busyRef.current = true;
    lastCursorRef.current = cursor;
    setLoadingMore(true);
    try {
      const r = await fetchPage(cursor);
      if (r && r.scheme?.length) {
        const list: Scheme[] = await Promise.all(r.scheme.map((x: any) => toScheme(x, session.current.id)));
        setItems((prev) => [...prev, ...list.filter((l) => !prev.some((p) => p.id === l.id))]);
        cursorRef.current = r.next_cursor != null ? String(r.next_cursor) : null;
      } else {
        cursorRef.current = null;
      }
    } catch (e) {
      console.log('Error fetching schemes:', e);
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

  const avail = async () => {
    if (!confirm || availing) return;
    setAvailing(true);
    let ok = false;
    try {
      const text = await postText('UpdateAvailScheem', {
        sid: confirm.id, id: session.current.id, company_id: COMPANY_ID,
      });
      ok = Number(text) === 1;
    } catch (e) {
      console.log('Avail error:', e);
    }
    setAvailing(false);
    setConfirm(null);
    setToast({ ok, msg: ok ? 'Scheme availed successfully!' : 'Something went wrong. Please try again.' });
    onRefresh();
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
          <Text style={s.title}>Offers & Schemes</Text>
        </View>
      </View>
      <TouchableOpacity activeOpacity={0.85} onPress={() => router.push('/complete_scheme' as any)}>
        <LinearGradient
          colors={[GREEN_LIGHT, GREEN_DEEP]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.completeBtn}
        >
          <Ionicons name="checkmark-done-circle" size={20} color={GOLD} />
          <Text style={s.btnText}>Complete Scheme</Text>
          <Ionicons name="chevron-forward" size={16} color={GOLD} />
        </LinearGradient>
      </TouchableOpacity>
      {showBanner && completed.length > 0 && (
        <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} style={s.banner}>
          <Ionicons name="trophy" size={28} color={GOLD} />
          <View style={{ flex: 1 }}>
            <Text style={s.bannerTitle}>Congratulations! You completed:</Text>
            {completed.map((c) => <Text key={c.id} style={s.bannerItem}>• {c.name}</Text>)}
          </View>
        </LinearGradient>
      )}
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
            <SchemeImage uri={item.image} />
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
                  <Text style={s.small}>{item.start} to {item.end}</Text>
                </View>
              </View>
              <View style={s.stats}>
                <Text style={s.small}>No of redeem: {item.need}</Text>
                <Text style={s.count}>{item.count}/{item.need}</Text>
              </View>
              <View style={s.track}>
                <View style={[s.trackFill, { width: `${item.percent}%`, backgroundColor: item.done ? GREEN : GOLD }]} />
              </View>
              {item.done && (
                <TouchableOpacity activeOpacity={0.85} onPress={() => setConfirm(item)}>
                  <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} style={s.btn}>
                    <Ionicons name="gift" size={16} color={GOLD} />
                    <Text style={s.btnText}>Avail scheme</Text>
                  </LinearGradient>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} />
          ) : (
            <View style={s.empty}>
              <Ionicons name={verified ? 'gift-outline' : 'shield-checkmark-outline'} size={40} color={GREEN_LIGHT} />
              <Text style={s.termsTitle}>{verified ? 'There is no scheme available' : 'Verify your account to see schemes'}</Text>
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

      <Modal visible={!!confirm} transparent animationType="fade"   onRequestClose={() => {
    if (!availing) setConfirm(null);
  }}>
        <View style={s.overlay}>
          <View style={s.dialog}>
            <View style={s.dialogIcon}>
              <Ionicons name="gift" size={30} color={GREEN} />
            </View>
            <Text style={s.name}>Avail Scheme</Text>
            <Text style={[s.small, { textAlign: 'center' }]}>Are you sure you want to avail "{confirm?.name}"?</Text>
            <View style={s.dialogBtns}>
              <TouchableOpacity style={[s.dialogBtn, { backgroundColor: '#F1F1EC' }]} disabled={availing} onPress={() => setConfirm(null)}>
                <Text style={s.termsTitle}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.dialogBtn, { backgroundColor: GREEN }]} disabled={availing} onPress={avail}>
                {availing ? <ActivityIndicator color={GOLD} /> : <Text style={s.btnText}>Yes, avail</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {toast && (
        <TouchableOpacity
          onPress={() => setToast(null)}
          style={[s.toast, { top: insets.top + 10, borderLeftColor: toast.ok ? GREEN : RED }]}
        >
          <Ionicons name={toast.ok ? 'checkmark-circle' : 'alert-circle'} size={24} color={toast.ok ? GREEN : RED} />
          <Text style={[s.termsTitle, { flex: 1 }]}>{toast.msg}</Text>
        </TouchableOpacity>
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
  center: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 22, borderColor: 'rgba(184,144,43,0.10)' },
  list: { paddingHorizontal: 18, paddingBottom: 40 },
  titleRow: { ...row, gap: 12, marginTop: 20, marginBottom: 16 },
  titleBar: { width: 5, height: 44, borderRadius: 3, backgroundColor: GOLD },
  eyebrow: { fontSize: 13, fontWeight: '600', color: MUTED },
  title: { fontSize: 28, fontWeight: '800', color: GREEN },
  banner: { ...row, gap: 12, padding: 16, borderRadius: 20, marginBottom: 16, borderWidth: 1, borderColor: GOLD },
  bannerTitle: { color: GOLD, fontSize: 13.5, fontWeight: '800' },
  bannerItem: { color: '#FFFFFF', fontSize: 12.5, marginTop: 3 },
  completeBtn: { ...row, justifyContent: 'center', gap: 8, height: 48, borderRadius: 24, marginBottom: 16, borderWidth: 1, borderColor: GOLD },

  card: { ...card, borderRadius: 24, marginBottom: 16 },
  img: { width: '100%', height: 160, borderTopLeftRadius: 23, borderTopRightRadius: 23 },
  body: { padding: 16 },
  badge: { ...row, alignSelf: 'flex-start', gap: 6, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 14, backgroundColor: GOLD },
  badgeText: { fontSize: 13, fontWeight: '800', color: GREEN_DEEP },
  name: { fontSize: 20, fontWeight: '800', color: GREEN, marginVertical: 10 },
  terms: { padding: 12, borderRadius: 14, backgroundColor: '#FFFBEF', borderWidth: 1, borderColor: BORDER, borderStyle: 'dashed' },
  termsTitle: { fontSize: 13, fontWeight: '800', color: DARK },
  small: { fontSize: 12, color: MUTED, lineHeight: 18 },
  dates: { ...row, gap: 6, marginTop: 6 },
  stats: { ...row, justifyContent: 'space-between', marginTop: 14, marginBottom: 6 },
  count: { fontSize: 14, fontWeight: '800', color: GREEN },
  track: { height: 10, borderRadius: 5, backgroundColor: MINT, overflow: 'hidden' },
  trackFill: { height: 10, borderRadius: 5 },
  btn: { ...row, justifyContent: 'center', gap: 8, height: 48, borderRadius: 24, marginTop: 14 },
  btnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  empty: { alignItems: 'center', gap: 10, marginTop: 40 },

  overlay: { flex: 1, justifyContent: 'center', paddingHorizontal: 28, backgroundColor: 'rgba(0,0,0,0.5)' },
  dialog: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 22, alignItems: 'center', borderWidth: 1, borderColor: GOLD },
  dialogIcon: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT },
  dialogBtns: { ...row, gap: 10, marginTop: 20 },
  dialogBtn: { flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  toast: { ...card, ...row, position: 'absolute', left: 16, right: 16, gap: 12, padding: 14, borderRadius: 16, borderLeftWidth: 4, elevation: 20, zIndex: 99 },
});