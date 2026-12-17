// src/app/verification_request.tsx  (KRI-FIT)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, Animated, RefreshControl, ScrollView, StatusBar, StyleProp, StyleSheet,
    Text, TouchableOpacity, View, ViewStyle,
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
const RED = '#C0392B';
const AMBER = '#9A7A14';
const BLUE = '#1D5F8A';
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (same as Gentech verification request) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT
const BANK_ROUTE = '/bank_details';
const KYC_ROUTE = '/kyc_details';

type Icon = keyof typeof Ionicons.glyphMap;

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

// Loose equality helper, same as `result[0].status == 1` in the web code
const eq = (v: any, n: number) => v !== null && v !== undefined && String(v).trim() === String(n);
// Aadhar / PAN rows: value exists, is not 'null' and not empty
const hasValue = (v: any) => !!v && v !== 'null' && v !== '';
// Bank proof / mobile / bank details rows: simply not null
const notNull = (v: any) => v !== null && v !== undefined;
// 'aadhar_check' / 'pan_check' → 0, 1 (or -1 when missing)
const toCheck = (v: string | null): number => (v === '0' ? 0 : v === '1' ? 1 : -1);

type VerifyStatus = 'verified' | 'pending' | 'document' | 'declined' | 'sent' | 'none';
type ChecklistRow = { key: string; label: string; done: boolean; route: string };
type VerifyData = { rows: ChecklistRow[]; status: VerifyStatus; reason: string };

// Same four combinations as the web code (pan_check / aadhar_check)
function isComplete(r: any, panCheck: number, aadharCheck: number): boolean | null {
  const bankTrio = notNull(r.cancel_check) && notNull(r.mobile_no) && notNull(r.bank_id);
  const aadharSet = notNull(r.addhar_no) && notNull(r.aadhar) && notNull(r.aadhar_back);
  const panSet = notNull(r.pan_no) && notNull(r.pan_card);

  if (panCheck === 0 && aadharCheck === 0) return bankTrio;
  if (panCheck === 1 && aadharCheck === 1) return panSet && aadharSet && bankTrio;
  if (panCheck === 0 && aadharCheck === 1) return aadharSet && bankTrio;
  if (panCheck === 1 && aadharCheck === 0) return bankTrio;
  return null; // checks not available → no banner (same as web)
}

function buildVerifyData(r: any, panCheck: number, aadharCheck: number): VerifyData {
  const rows: ChecklistRow[] = [
    { key: 'adhar_no', label: 'Aadhar Number', done: hasValue(r.addhar_no), route: KYC_ROUTE },
    { key: 'adhar_card', label: 'Aadhar Card Front Image', done: hasValue(r.aadhar), route: KYC_ROUTE },
    { key: 'adhar_back', label: 'Aadhar Card Back Image', done: hasValue(r.aadhar_back), route: KYC_ROUTE },
    { key: 'pan_no', label: 'Pan Number', done: hasValue(r.pan_no), route: KYC_ROUTE },
    { key: 'pan_card', label: 'Pan Card Image', done: hasValue(r.pan_card), route: KYC_ROUTE },
    { key: 'bank_check', label: 'Bank Proof', done: notNull(r.cancel_check), route: BANK_ROUTE },
    { key: 'bank_detials', label: 'Bank Details', done: notNull(r.bank_id), route: BANK_ROUTE },
    { key: 'mobile_no', label: 'Mobile No', done: notNull(r.mobile_no), route: KYC_ROUTE },
  ];

  let status: VerifyStatus = 'none';
  let reason = '';

  if (eq(r.status, 1)) {
    status = 'verified';
  } else if (eq(r.view_user, 2)) {
    status = 'pending';
  } else if (eq(r.view_user, 3)) {
    const complete = isComplete(r, panCheck, aadharCheck);
    if (complete === true) {
      status = 'declined';
      reason = str(r.un_verify_reason).trim();
    } else if (complete === false) {
      status = 'document';
    }
  } else {
    const complete = isComplete(r, panCheck, aadharCheck);
    if (complete === true) status = 'sent';
    else if (complete === false) status = 'document';
  }

  return { rows, status, reason };
}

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
      <View style={[s.band, { top: 240, right: -60, transform: [{ rotate: '-28deg' }] }]} />
      <View style={[s.band, { bottom: 240, left: -90, backgroundColor: 'rgba(23,119,63,0.07)', transform: [{ rotate: '-28deg' }] }]} />
      <DotGrid style={{ top: 150, left: 14 }} />
      <DotGrid style={{ bottom: 140, right: 14 }} />
      <Ionicons name="shield-checkmark" size={120} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '30%', right: -24 }]} />
      <Ionicons name="finger-print" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10 }]} />
      <Ionicons name="document-text" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 110, right: 90, transform: [{ rotate: '18deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '62%', left: 30 }]} />
    </View>
  );
}

/* ───────── Small components ───────── */
function FadeIn({ index, style, children }: { index: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 380, delay: (index % 8) * 60, useNativeDriver: true }).start();
  }, []);
  return (
    <Animated.View
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}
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
      <View style={s.skelCard} />
      <View style={s.skelBanner} />
    </Animated.View>
  );
}

const BANNER_META: Record<
  Exclude<VerifyStatus, 'none' | 'declined'>,
  { icon: Icon; color: string; bg: string; border: string; title: string; text?: string }
> = {
  verified: { icon: 'shield-checkmark', color: GREEN_LIGHT, bg: MINT, border: 'rgba(23,119,63,0.35)', title: 'You Are Verified' },
  pending: { icon: 'hourglass-outline', color: AMBER, bg: '#FBF3D3', border: 'rgba(154,122,20,0.4)', title: 'Request Pending...' },
  document: { icon: 'document-text-outline', color: AMBER, bg: '#FBF3D3', border: 'rgba(154,122,20,0.4)', title: 'Please Complete Document' },
  sent: {
    icon: 'paper-plane-outline', color: BLUE, bg: '#E0F0FA', border: 'rgba(29,95,138,0.35)', title: 'Request Sent',
    text: 'Your request has been sent successfully. Within 24 hours, your request will be accepted. If your request is not accepted, you can send it again by clicking on Send Request Button.',
  },
};

/* ───────── Screen ───────── */
export default function VerificationRequestScreen() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [data, setData] = useState<VerifyData | null>(null);
  const [loadingFirst, setLoadingFirst] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  const session = useRef({ id: '', companyId: '' });

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : 'User'));
  }, []);

  /* ───── WSPreadvverifycoulmn ───── */
  const loadVerification = useCallback(async () => {
    const { id, companyId } = session.current;
    try {
      setFailed(false);
      const [result, aadharRaw, panRaw] = await Promise.all([
        postForm('WSPreadvverifycoulmn', toForm({ id, company_id: companyId })),
        AsyncStorage.getItem('aadhar_check'),
        AsyncStorage.getItem('pan_check'),
      ]);

      if (result != 0 && result != null) {
        const r = Array.isArray(result) ? result[0] : result.data ? result.data[0] : result;
        if (r) {
          setData(buildVerifyData(r, toCheck(panRaw), toCheck(aadharRaw)));
          return;
        }
      }
      setData(null);
    } catch (e) {
      console.log('Verification error:', e);
      setFailed(true);
      setData(null);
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
      session.current = { id, companyId };
      if (cancelled) return;
      setReady(true);
      await loadVerification();
      if (!cancelled) setLoadingFirst(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadVerification();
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

  const renderBanner = () => {
    if (!data) return null;

    if (data.status === 'declined') {
      return (
        <FadeIn index={9} style={s.bannerWrap}>
          <View style={[s.banner, { backgroundColor: 'rgba(192,57,43,0.07)', borderColor: 'rgba(192,57,43,0.4)' }]}>
            <View style={s.bannerHead}>
              <Ionicons name="close-circle" size={22} color={RED} />
              <Text style={[s.bannerTitle, { color: RED }]}>Your request has been declined</Text>
            </View>
            <Text style={s.reasonLabel}>Reason</Text>
            <View style={s.reasonBox}>
              <Text style={s.reasonText}>{data.reason || 'No reason provided.'}</Text>
            </View>
          </View>
        </FadeIn>
      );
    }

    if (data.status === 'none') return null;

    const meta = BANNER_META[data.status];
    return (
      <FadeIn index={9} style={s.bannerWrap}>
        <View style={[s.banner, { backgroundColor: meta.bg, borderColor: meta.border }]}>
          <View style={s.bannerHead}>
            <Ionicons name={meta.icon} size={22} color={meta.color} />
            <Text style={[s.bannerTitle, { color: meta.color }]}>{meta.title}</Text>
          </View>
          {!!meta.text && <Text style={s.bannerText}>{meta.text}</Text>}
        </View>
      </FadeIn>
    );
  };

  const doneCount = data ? data.rows.filter((r) => r.done).length : 0;

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
      >
        {/* Hero */}
        <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
          <View style={s.heroIcon}>
            <Ionicons name="shield-checkmark" size={22} color={GREEN_DEEP} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.eyebrow}>YOUR ACCOUNT</Text>
            <Text style={s.heroTitle}>Verification Request</Text>
            <Text style={s.heroSub}>Complete every item to get verified</Text>
          </View>
          {data && (
            <View style={s.countBadge}>
              <Text style={s.countNum}>{doneCount}/{data.rows.length}</Text>
              <Text style={s.countLabel}>DONE</Text>
            </View>
          )}
        </LinearGradient>

        {loadingFirst ? (
          <SkeletonList />
        ) : data ? (
          <>
            <View style={s.hintBox}>
              <Ionicons name="hand-left-outline" size={18} color={GREEN_LIGHT} />
              <Text style={s.hintText}>Tap on any item below to verify and complete your details.</Text>
            </View>

            <View style={s.card}>
              {data.rows.map((row, i) => (
                <FadeIn key={row.key} index={i} style={[s.rowWrap, i === data.rows.length - 1 && s.rowLast]}>
                  <TouchableOpacity style={s.row} activeOpacity={0.7} onPress={() => router.push(row.route as any)}>
                    <View style={s.rowIndex}>
                      <Text style={s.rowIndexText}>{i + 1}</Text>
                    </View>
                    <Text style={s.rowLabel}>{row.label}</Text>
                    <Ionicons
                      name={row.done ? 'checkmark-circle' : 'close-circle'}
                      size={24}
                      color={row.done ? GREEN_LIGHT : RED}
                    />
                    <Ionicons name="chevron-forward" size={18} color={MUTED} style={{ marginLeft: 6 }} />
                  </TouchableOpacity>
                </FadeIn>
              ))}
            </View>

            {renderBanner()}
          </>
        ) : (
          <View style={s.emptyWrap}>
            <View style={s.emptyIcon}>
              <Ionicons name={failed ? 'cloud-offline-outline' : 'shield-outline'} size={30} color={GREEN_LIGHT} />
            </View>
            <Text style={s.emptyTitle}>{failed ? 'Could Not Load Status' : 'No Verification Data'}</Text>
            <Text style={s.emptySub}>
              {failed
                ? 'Check your connection and pull down to try again.'
                : 'We could not find any verification details for your account yet.'}
            </Text>
          </View>
        )}
      </ScrollView>

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />
    </LinearGradient>
  );
}

/* ───────── Styles ───────── */
const row = { flexDirection: 'row', alignItems: 'center' } as const;

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 22, borderColor: 'rgba(184,144,43,0.10)' },
  ringSmall: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: 'rgba(23,119,63,0.18)' },
  band: { position: 'absolute', width: 320, height: 46, borderRadius: 23, backgroundColor: 'rgba(233,200,107,0.16)' },
  dotGrid: { position: 'absolute', width: 96, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(15,90,46,0.16)' },

  scroll: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 50 },

  hero: { ...row, gap: 12, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: GOLD, marginBottom: 14 },
  heroIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 2.2, color: 'rgba(255,255,255,0.75)' },
  heroTitle: { fontSize: 20, fontWeight: '800', color: GOLD, marginTop: 1 },
  heroSub: { fontSize: 11.5, color: '#FFFFFF', marginTop: 2 },
  countBadge: { alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: GOLD },
  countNum: { fontSize: 16, fontWeight: '800', color: GOLD },
  countLabel: { fontSize: 8.5, fontWeight: '800', letterSpacing: 1.5, color: '#FFFFFF' },

  hintBox: { ...row, gap: 10, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14, borderRadius: 14, backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)' },
  hintText: { flex: 1, fontSize: 13, fontWeight: '600', color: DARK, lineHeight: 18 },

  card: {
    paddingHorizontal: 16, paddingVertical: 6, borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
    shadowColor: '#5A4510', shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  rowWrap: { borderBottomWidth: 1, borderBottomColor: BORDER },
  rowLast: { borderBottomWidth: 0 },
  row: { ...row, paddingVertical: 13 },
  rowIndex: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, marginRight: 12 },
  rowIndexText: { fontSize: 12, fontWeight: '800', color: GREEN },
  rowLabel: { flex: 1, fontSize: 14, fontWeight: '700', color: DARK, paddingRight: 8 },

  bannerWrap: { marginTop: 16 },
  banner: { padding: 16, borderRadius: 20, borderWidth: 1 },
  bannerHead: { ...row, gap: 10 },
  bannerTitle: { fontSize: 17, fontWeight: '800', flex: 1 },
  bannerText: { fontSize: 12.5, color: MUTED, lineHeight: 19, marginTop: 10 },
  reasonLabel: { fontSize: 12, fontWeight: '800', color: MUTED, marginTop: 14, marginBottom: 6 },
  reasonBox: { minHeight: 64, padding: 12, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  reasonText: { fontSize: 13, color: DARK, lineHeight: 19 },

  skelCard: { height: 480, borderRadius: 22, backgroundColor: 'rgba(15,90,46,0.08)' },
  skelBanner: { height: 70, borderRadius: 20, marginTop: 16, backgroundColor: 'rgba(15,90,46,0.08)' },

  emptyWrap: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)', marginBottom: 14 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: DARK },
  emptySub: { fontSize: 12.5, color: MUTED, textAlign: 'center', marginTop: 6, lineHeight: 18 },
});