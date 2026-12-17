// src/app/social_links.tsx  (KRI-FIT)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
    Animated, Easing, FlatList, Linking, PanResponder, RefreshControl, StatusBar, StyleProp, StyleSheet,
    Text, TouchableOpacity, View, ViewStyle,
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
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

const RED = '#C0392B';

/* ───────── Backend (same as Gentech social links) ───────── */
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

type IconName = keyof typeof Ionicons.glyphMap;

// The backend sends a FontAwesome HTML tag (e.g. <i class="fa-brands fa-facebook"></i>) in `tag`,
// which React Native cannot render. So the icon is picked from keywords in tag / name / link.
const ICON_RULES: { keys: string[]; icon: IconName; color: string }[] = [
  { keys: ['facebook'], icon: 'logo-facebook', color: '#1877F2' },
  { keys: ['instagram'], icon: 'logo-instagram', color: '#D62976' },
  { keys: ['youtube', 'youtu.be'], icon: 'logo-youtube', color: '#E60000' },
  { keys: ['whatsapp', 'wa.me'], icon: 'logo-whatsapp', color: '#128C4A' },
  { keys: ['linkedin'], icon: 'logo-linkedin', color: '#0A66C2' },
  { keys: ['twitter', 'x.com', 'fa-x-twitter'], icon: 'logo-twitter', color: '#0C85D0' },
  { keys: ['pinterest'], icon: 'logo-pinterest', color: '#C8102E' },
  { keys: ['snapchat'], icon: 'logo-snapchat', color: '#B7791F' },
  { keys: ['tiktok'], icon: 'logo-tiktok', color: '#111111' },
  { keys: ['telegram', 't.me'], icon: 'paper-plane', color: '#1D8FC9' },
  { keys: ['google', 'play.google'], icon: 'logo-google', color: '#B7791F' },
  { keys: ['mail', 'envelope'], icon: 'mail', color: '#C0392B' },
];

function pickIcon(tag: string, name: string, link: string): { icon: IconName; color: string } {
  const hay = `${tag} ${name} ${link}`.toLowerCase();
  for (const rule of ICON_RULES) {
    if (rule.keys.some((k) => hay.includes(k))) return { icon: rule.icon, color: rule.color };
  }
  return { icon: 'globe-outline', color: GREEN };
}

type SocialItem = {
  key: string;
  name: string;
  link: string;
  icon: IconName;
  color: string;
};

function mapSocial(r: any, i: number): SocialItem {
  const link = str(r.link).trim();
  const name = str(r.names) || 'Social Link';
  const { icon, color } = pickIcon(str(r.tag), name, link);
  return { key: `${i}-${name}`, name, link, icon, color };
}

// openExternalUrl(): add https:// when missing, then open in the system browser / app
// onError is called when the link cannot be opened (the screen shows a toast)
async function openExternalUrl(url: string, onError: () => void) {
  if (!url || url === '#' || url === 'javascript:void(0);') return;
  let target = String(url).trim();
  if (target.length === 0) return;

  if (!/^https?:\/\//i.test(target)) target = 'https://' + target;

  try {
    await Linking.openURL(target);
  } catch (err) {
    console.log('Failed to open URL:', err);
    onError();
  }
}

/* ───────────── Animated toast (replaces Alert.alert) ─────────────
   • springs in from the top with a slight scale-up
   • icon pops in (success) or shakes (error)
   • countdown bar, auto-hides
   • swipe up to dismiss, tap to dismiss
*/
const TOAST_DURATION = 3200;
const TOAST_HIDDEN_Y = -200;

type ToastType = 'success' | 'error';
type ToastState = { id: number; visible: boolean; type: ToastType; title: string; message: string };

const TOAST_THEME: Record<ToastType, { icon: IconName; color: string; border: string; bg: string }> = {
  success: { icon: 'checkmark-circle', color: GREEN_LIGHT, border: 'rgba(23,119,63,0.35)', bg: MINT },
  error: { icon: 'alert-circle', color: RED, border: 'rgba(192,57,43,0.35)', bg: '#FDECEA' },
};

function Toast({ id, visible, type, title, message, onHide }: ToastState & { onHide: () => void }) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(TOAST_HIDDEN_Y)).current;
  const scale = useRef(new Animated.Value(0.92)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const iconScale = useRef(new Animated.Value(0)).current;
  const shakeX = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);
  const theme = TOAST_THEME[type];

  const onHideRef = useRef(onHide);
  onHideRef.current = onHide;

  // swipe up to dismiss
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy < -4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy < 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy < -30 || g.vy < -0.6) onHideRef.current();
        else Animated.spring(translateY, { toValue: 0, useNativeDriver: true, bounciness: 8 }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.stopAnimation();
      progress.setValue(0);
      iconScale.setValue(0);
      shakeX.setValue(0);
      translateY.setValue(TOAST_HIDDEN_Y);
      scale.setValue(0.92);

      // card enters
      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, speed: 12, bounciness: 9 }),
        Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 12, bounciness: 9 }),
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();

      // icon pops in
      Animated.spring(iconScale, {
        toValue: 1,
        delay: 160,
        friction: 3.5,
        tension: 150,
        useNativeDriver: true,
      }).start();

      // error icon shakes after it appears
      if (type === 'error') {
        Animated.sequence([
          Animated.delay(320),
          Animated.timing(shakeX, { toValue: 7, duration: 60, useNativeDriver: true }),
          Animated.timing(shakeX, { toValue: -7, duration: 60, useNativeDriver: true }),
          Animated.timing(shakeX, { toValue: 5, duration: 60, useNativeDriver: true }),
          Animated.timing(shakeX, { toValue: -5, duration: 60, useNativeDriver: true }),
          Animated.timing(shakeX, { toValue: 0, duration: 60, useNativeDriver: true }),
        ]).start();
      }

      // countdown bar → auto hide
      Animated.timing(progress, {
        toValue: 1,
        duration: TOAST_DURATION,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) onHide();
      });
    } else if (mounted) {
      progress.stopAnimation();
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: TOAST_HIDDEN_Y,
          duration: 280,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, { toValue: 0, duration: 240, useNativeDriver: true }),
      ]).start(() => setMounted(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, id]);

  if (!mounted) return null;

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['100%', '0%'] });

  return (
    <Animated.View
      {...panResponder.panHandlers}
      pointerEvents="box-none"
      style={[s.toastWrap, { top: insets.top + 8, opacity, transform: [{ translateY }, { scale }] }]}
    >
      <TouchableOpacity activeOpacity={0.92} onPress={onHide} style={s.toastOuter}>
        <LinearGradient
          colors={['#FFFFFF', '#FFFDF4']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[s.toast, { borderColor: theme.border }]}
        >
          <View style={[s.toastStripe, { backgroundColor: theme.color }]} />

          <View style={s.toastBody}>
            <Animated.View
              style={[
                s.toastIcon,
                { backgroundColor: theme.bg, borderColor: theme.border },
                { transform: [{ scale: iconScale }, { translateX: shakeX }] },
              ]}
            >
              <Ionicons name={theme.icon} size={22} color={theme.color} />
            </Animated.View>

            <View style={{ flex: 1 }}>
              <Text style={s.toastTitle}>{title}</Text>
              <Text style={s.toastMsg}>{message}</Text>
            </View>

            <View style={s.toastClose}>
              <Ionicons name="close" size={14} color={MUTED} />
            </View>
          </View>

          <View style={s.toastTrack}>
            <Animated.View style={[s.toastProgress, { width: barWidth, backgroundColor: theme.color }]} />
          </View>
        </LinearGradient>
      </TouchableOpacity>
    </Animated.View>
  );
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
      <View style={[s.band, { top: 260, right: -60, transform: [{ rotate: '-28deg' }] }]} />
      <View style={[s.band, { bottom: 240, left: -90, backgroundColor: 'rgba(23,119,63,0.07)', transform: [{ rotate: '-28deg' }] }]} />
      <DotGrid style={{ top: 170, left: 14 }} />
      <DotGrid style={{ bottom: 140, right: 14 }} />
      <Ionicons name="share-social" size={120} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '34%', right: -24 }]} />
      <Ionicons name="gift" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10, transform: [{ rotate: '-12deg' }] }]} />
      <Ionicons name="chatbubbles" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 120, right: 90, transform: [{ rotate: '18deg' }] }]} />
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
      {Array.from({ length: 5 }).map((_, i) => (
        <View key={i} style={s.skelRow} />
      ))}
    </Animated.View>
  );
}

/* ───────── Screen ───────── */
export default function SocialLinksScreen() {
  const router = useRouter();

  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [items, setItems] = useState<SocialItem[]>([]);
  const [loadingFirst, setLoadingFirst] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);

  const [toast, setToast] = useState<ToastState>({ id: 0, visible: false, type: 'error', title: '', message: '' });
  const showToast = (type: ToastType, title: string, message: string) =>
    setToast({ id: Date.now(), visible: true, type, title, message });
  const hideToast = () => setToast((t) => ({ ...t, visible: false }));

  const session = useRef({ id: '', companyId: '' });

  /* ───── WSPappreadsocaillinks ───── */
  const loadLinks = useCallback(async () => {
    const { id, companyId } = session.current;
    try {
      setFailed(false);
      const result = await postForm('WSPappreadsocaillinks', toForm({ id, company_id: companyId }));
      const list = result && result != 0 && Array.isArray(result) ? result : [];
      setItems(list.map((r: any, i: number) => mapSocial(r, i)));
    } catch (e) {
      console.log('Social links error:', e);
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
      await loadLinks();
      if (!cancelled) setLoadingFirst(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadLinks();
    setRefreshing(false);
  };

  const header = (
    <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
      <View style={s.heroIcon}>
        <Ionicons name="share-social" size={22} color={GREEN_DEEP} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.eyebrow}>CONNECT WITH US</Text>
        <Text style={s.heroTitle}>Social Links</Text>
      </View>
      <View style={s.countBadge}>
        <Text style={s.countNum}>{items.length}</Text>
        <Text style={s.countLabel}>LINKS</Text>
      </View>
    </LinearGradient>
  );

  const renderItem = ({ item, index }: { item: SocialItem; index: number }) => (
    <FadeIn index={index} style={s.cardWrap}>
      <TouchableOpacity
        activeOpacity={0.85}
        style={s.card}
        onPress={() =>
          openExternalUrl(item.link, () =>
            showToast('error', 'Unable to open link', 'This link could not be opened on your device.'),
          )
        }
      >
        <View style={s.iconBox}>
          <Ionicons name={item.icon} size={24} color={item.color} />
        </View>
        <Text style={s.name} numberOfLines={1}>
          {item.name}
        </Text>
        <View style={s.chevronCircle}>
          <Ionicons name="chevron-forward" size={16} color={GREEN_LIGHT} />
        </View>
      </TouchableOpacity>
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
                <Ionicons name={failed ? 'cloud-offline-outline' : 'share-social-outline'} size={32} color={GREEN_LIGHT} />
              </View>
              <Text style={s.emptyTitle}>{failed ? 'Could Not Load Links' : 'NO DATA FOUND'}</Text>
              <Text style={s.emptySub}>
                {failed ? 'Check your connection and pull down to try again.' : 'No social links are available right now.'}
              </Text>
            </View>
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* Toast (floats above everything) */}
      <Toast {...toast} onHide={hideToast} />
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

  /* Toast */
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 999,
    elevation: 20,
  },
  toastOuter: {
    borderRadius: 18,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  toast: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  toastStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  toastBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingLeft: 18,
    paddingRight: 14,
  },
  toastIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  toastTitle: { fontWeight: '800', fontSize: 15, color: DARK },
  toastMsg: { fontSize: 12.5, color: MUTED, marginTop: 2, lineHeight: 17 },
  toastClose: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: MINT,
  },
  toastTrack: { height: 3, backgroundColor: BORDER },
  toastProgress: { height: 3 },


  cardWrap: { marginBottom: 12 },
  card: {
    ...row, padding: 14, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
    shadowColor: '#5A4510', shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  iconBox: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF4', borderWidth: 1, borderColor: BORDER },
  name: { flex: 1, marginLeft: 14, fontSize: 16, fontWeight: '800', color: DARK },
  chevronCircle: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT },
  skelRow: { height: 78, borderRadius: 20, marginBottom: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },

  empty: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)', marginBottom: 14 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: DARK },
  emptySub: { fontSize: 12.5, color: MUTED, textAlign: 'center', marginTop: 6, lineHeight: 18 },
});