// src/app/privacy.tsx  (KRI-FIT)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack } from 'expo-router';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated, FlatList, RefreshControl, StatusBar, StyleProp, StyleSheet,
    Text, View, ViewStyle,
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


/* ───────── Backend (same as Gentech privacy) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT

const toForm = (obj: Record<string, string>) =>
  Object.keys(obj)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&');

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

// The web page injects `head` / `text` as HTML. React Native shows plain text,
// so line breaks are kept and the remaining tags / entities are cleaned.
function cleanHtml(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

type PolicyItem = {
  key: string;
  head: string;
  text: string;
};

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
      <Ionicons name="lock-closed" size={120} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '34%', right: -24 }]} />
      <Ionicons name="gift" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10, transform: [{ rotate: '-12deg' }] }]} />
      <Ionicons name="shield-checkmark" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 120, right: 90, transform: [{ rotate: '18deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '62%', left: 30 }]} />
    </View>
  );
}

function FadeIn({
  index,
  style,
  children,
}: {
  index: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 380,
      delay: (index % 8) * 60,
      useNativeDriver: true,
    }).start();
  }, []);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
        },
      ]}
    >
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
      {Array.from({ length: 3 }).map((_, i) => (
        <View key={i} style={s.skelRow} />
      ))}
    </Animated.View>
  );
}

/* ───────── Screen ───────── */
export default function PrivacyScreen() {
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [items, setItems] = useState<PolicyItem[]>([]);
  const [loadingFirst, setLoadingFirst] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  const companyIdRef = useRef<string>(FALLBACK_COMPANY_ID);

  // ───────── Load privacy policy (WASappreadprivacy, only company_id is sent) ─────────
  const loadPrivacy = useCallback(async () => {
    try {
      setFailed(false);
      const result = await postForm('WASappreadprivacy', toForm({ company_id: companyIdRef.current }));
      const list = result && result != 0 && Array.isArray(result) ? result : [];
      setItems(
        list.map((r: any, i: number) => ({
          key: `${i}-${str(r.id)}`,
          head: cleanHtml(str(r.head)),
          text: cleanHtml(str(r.text)),
        })),
      );
    } catch (e) {
      console.log('Privacy error:', e);
      setFailed(true);
      setItems([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await AsyncStorage.getItem('company_id');
      companyIdRef.current = stored && stored !== 'null' ? stored : FALLBACK_COMPANY_ID;
      const storedName = await AsyncStorage.getItem('name');
      if (!cancelled) setUserName(storedName && storedName !== 'null' ? storedName : 'User');
      if (cancelled) return;
      await loadPrivacy();
      if (!cancelled) setLoadingFirst(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadPrivacy();
    setRefreshing(false);
  };

  const header = (
    <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
      <View style={s.heroIcon}>
        <Ionicons name="lock-closed" size={22} color={GREEN_DEEP} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.eyebrow}>YOUR PRIVACY MATTERS</Text>
        <Text style={s.heroTitle}>Privacy Policy</Text>
      </View>
      <View style={s.countBadge}>
        <Text style={s.countNum}>{items.length}</Text>
        <Text style={s.countLabel}>SECTIONS</Text>
      </View>
    </LinearGradient>
  );

  const renderItem = ({ item, index }: { item: PolicyItem; index: number }) => (
    <FadeIn index={index} style={s.cardWrap}>
      <View style={s.card}>
        <View style={s.headRow}>
          <View style={s.headDot} />
          <Text style={s.cardHead}>{item.head}</Text>
        </View>
        <Text style={s.cardText}>{item.text}</Text>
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
                <Ionicons name={failed ? 'cloud-offline-outline' : 'shield-checkmark-outline'} size={32} color={GREEN_LIGHT} />
              </View>
              <Text style={s.emptyTitle}>{failed ? 'Could Not Load Policy' : 'No Privacy Policy Found'}</Text>
              <Text style={s.emptySub}>
                {failed ? 'Check your connection and pull down to try again.' : 'The privacy policy is not available right now. Check back later.'}
              </Text>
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
  heroTitle: { fontSize: 24, fontWeight: '800', color: GOLD, marginTop: 1 },
  countBadge: { alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: GOLD },
  countNum: { fontSize: 18, fontWeight: '800', color: GOLD },
  countLabel: { fontSize: 8.5, fontWeight: '800', letterSpacing: 1.5, color: '#FFFFFF' },


  cardWrap: { marginBottom: 14 },
  card: {
    padding: 16, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
    shadowColor: '#5A4510', shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
  headDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: GOLD, marginTop: 7 },
  cardHead: { flex: 1, fontSize: 16, fontWeight: '800', lineHeight: 22, color: GREEN },
  cardText: { fontSize: 13.5, color: DARK, lineHeight: 21 },
  skelRow: { height: 150, borderRadius: 20, marginBottom: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },

  empty: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)', marginBottom: 14 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: DARK, textAlign: 'center' },
  emptySub: { fontSize: 12.5, color: MUTED, textAlign: 'center', marginTop: 6, lineHeight: 18 },
});