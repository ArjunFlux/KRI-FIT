// src/app/redeem_status.tsx  (KRI-FIT)  – "Pending" tab of the redeem status screens
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, Animated, Easing, FlatList, Image, Modal, PanResponder, RefreshControl,
    StatusBar, StyleSheet, Text, TouchableOpacity, View,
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
const RED = '#C0392B';
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (same as Gentech redeem status) ───────── */
const BASE = 'https://app.loyaltyiz.com';
const API = `${BASE}/functions/`;
const DEFAULT_COMPANY_ID = '40'; // KRI-FIT

type Icon = keyof typeof Ionicons.glyphMap;

const TABS: { key: string; label: string; icon: Icon; route: string }[] = [
  { key: 'pending', label: 'Pending', icon: 'time-outline', route: '/redeem_status' },
  { key: 'processing', label: 'Processing', icon: 'settings-outline', route: '/redeem_processing' },
  { key: 'dispatch', label: 'Dispatch', icon: 'car-outline', route: '/redeem_dispatch' },
  { key: 'complete', label: 'Complete', icon: 'checkmark-circle-outline', route: '/redeem_complete' },
];

type Reward = {
  id: number | string;
  name: string;
  gift_img: string;
  gift_points: number | string;
  trans_id: number | string;
};

const getCompanyId = async () => {
  const stored = await AsyncStorage.getItem('company_id');
  return stored && stored !== 'null' ? stored : DEFAULT_COMPANY_ID;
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
      <Ionicons name="gift" size={120} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '34%', right: -24, transform: [{ rotate: '12deg' }] }]} />
      <Ionicons name="ribbon" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10 }]} />
      <Ionicons name="cube" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 120, right: 90, transform: [{ rotate: '18deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '62%', left: 30 }]} />
    </View>
  );
}

/* ───────── Animated toast (swipe up or tap to dismiss) ───────── */
const TOAST_DURATION = 3200;
const TOAST_HIDDEN_Y = -200;

type ToastType = 'success' | 'error';
type ToastState = { id: number; visible: boolean; type: ToastType; title: string; message: string };

const TOAST_THEME: Record<ToastType, { icon: Icon; color: string }> = {
  success: { icon: 'checkmark-circle', color: GREEN_LIGHT },
  error: { icon: 'alert-circle', color: RED },
};

function Toast({ id, visible, type, title, message, onHide }: ToastState & { onHide: () => void }) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(TOAST_HIDDEN_Y)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const iconScale = useRef(new Animated.Value(0)).current;
  const shakeX = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);
  const theme = TOAST_THEME[type];

  const onHideRef = useRef(onHide);
  onHideRef.current = onHide;

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy < -4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => { if (g.dy < 0) translateY.setValue(g.dy); },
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

      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, speed: 12, bounciness: 9 }),
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();

      Animated.spring(iconScale, { toValue: 1, delay: 160, friction: 3.5, tension: 150, useNativeDriver: true }).start();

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

      Animated.timing(progress, { toValue: 1, duration: TOAST_DURATION, easing: Easing.linear, useNativeDriver: false })
        .start(({ finished }) => { if (finished) onHide(); });
    } else if (mounted) {
      progress.stopAnimation();
      Animated.parallel([
        Animated.timing(translateY, { toValue: TOAST_HIDDEN_Y, duration: 280, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 240, useNativeDriver: true }),
      ]).start(() => setMounted(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, id]);

  if (!mounted) return null;

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['100%', '0%'] });

  return (
    <Animated.View
      {...pan.panHandlers}
      pointerEvents="box-none"
      style={[s.toastWrap, { top: insets.top + 8, opacity, transform: [{ translateY }] }]}
    >
      <TouchableOpacity activeOpacity={0.92} onPress={onHide} style={[s.toast, { borderColor: theme.color }]}>
        <View style={[s.toastStripe, { backgroundColor: theme.color }]} />
        <View style={s.toastBody}>
          <Animated.View style={[s.toastIcon, { backgroundColor: `${theme.color}1A`, borderColor: theme.color, transform: [{ scale: iconScale }, { translateX: shakeX }] }]}>
            <Ionicons name={theme.icon} size={22} color={theme.color} />
          </Animated.View>
          <View style={{ flex: 1 }}>
            <Text style={s.toastTitle}>{title}</Text>
            <Text style={s.toastMsg}>{message}</Text>
          </View>
          <Ionicons name="close" size={16} color={MUTED} />
        </View>
        <View style={s.toastTrack}>
          <Animated.View style={[s.toastProgress, { width: barWidth, backgroundColor: theme.color }]} />
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

/* ───────── Screen ───────── */
export default function RedeemStatusScreen() {
  const router = useRouter();

  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failedImgs, setFailedImgs] = useState<Record<string, boolean>>({});

  const [confirmItem, setConfirmItem] = useState<Reward | null>(null);
  const lastItem = useRef<Reward | null>(null); // keeps text visible while the dialog fades out
  if (confirmItem) lastItem.current = confirmItem;
  const [cancelling, setCancelling] = useState(false);

  const [toast, setToast] = useState<ToastState>({ id: 0, visible: false, type: 'success', title: '', message: '' });
  const showToast = (type: ToastType, title: string, message: string) =>
    setToast({ id: Date.now(), visible: true, type, title, message });
  const hideToast = () => setToast((t) => ({ ...t, visible: false }));

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : 'User'));
  }, []);

  /* ───── WASappreadrewardstts ───── */
  const loadRewards = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const id = (await AsyncStorage.getItem('id')) ?? '';
      const company_id = await getCompanyId();

      const res = await fetch(`${API}?f=WASappreadrewardstts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ id, company_id }).toString(),
      });
      const text = (await res.text()).trim();
      let result: any = 0;
      try {
        result = text ? JSON.parse(text) : 0;
      } catch {
        result = 0;
      }

      setRewards(Array.isArray(result) && result.length > 0 ? result : []);
    } catch (e) {
      console.log('Reward error:', e);
      setRewards([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { loadRewards(); }, [loadRewards]));

  const onRefresh = () => {
    setRefreshing(true);
    loadRewards(true);
  };

  /* ───── WASappdeleteredeem (after the user taps "Yes, Cancel") ───── */
  const confirmCancel = async () => {
    if (!confirmItem || cancelling) return;
    const item = confirmItem;
    setCancelling(true);
    try {
      const id = (await AsyncStorage.getItem('id')) ?? '';
      const company_id = await getCompanyId();

      const body = new URLSearchParams({
        reward_id: String(item.id),
        gift_points: String(item.gift_points),
        id,
        company_id,
        trans_id: String(item.trans_id),
      }).toString();

      const res = await fetch(`${API}?f=WASappdeleteredeem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      const text = (await res.text()).trim();

      setConfirmItem(null);
      if (text === '1') {
        showToast('success', 'Good job!', 'Reward cancelled successfully.');
        loadRewards(true);
      } else {
        console.log('Something Went Wrong', text);
        showToast('error', 'Error', 'Something went wrong. Please try again.');
      }
    } catch (e) {
      console.log(e);
      setConfirmItem(null);
      showToast('error', 'Network error', 'Please check your connection and try again.');
    } finally {
      setCancelling(false);
    }
  };

  const renderItem = ({ item, index }: { item: Reward; index: number }) => {
    const key = `${item.id}-${index}`;
    const failed = failedImgs[key];
    return (
      <View style={s.card}>
        <View style={s.imgBox}>
          {failed || !item.gift_img ? (
            <Ionicons name="gift-outline" size={40} color={GREEN_LIGHT} />
          ) : (
            <Image
              source={{ uri: encodeURI(`${BASE}/img/Gift Image/${item.gift_img}`) }}
              style={s.cardImg}
              resizeMode="contain"
              onError={() => setFailedImgs((p) => ({ ...p, [key]: true }))}
            />
          )}
        </View>
        <Text style={s.cardName} numberOfLines={2}>{item.name}</Text>
        <Text style={s.cardPts}>
          {item.gift_points} <Text style={s.cardPtsLabel}>Pts</Text>
        </Text>
        <TouchableOpacity style={s.cancelBtn} onPress={() => setConfirmItem(item)} activeOpacity={0.8}>
          <Ionicons name="close-circle-outline" size={14} color={RED} />
          <Text style={s.cancelText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const header = (
    <View>
      <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <View style={s.heroIcon}>
          <Ionicons name="gift" size={22} color={GREEN_DEEP} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>REWARD STATUS</Text>
          <Text style={s.heroTitle}>Pending</Text>
        </View>
        <View style={s.countBadge}>
          <Text style={s.countNum}>{rewards.length}</Text>
          <Text style={s.countLabel}>REWARDS</Text>
        </View>
      </LinearGradient>

      <View style={s.tabs}>
        {TABS.map((t) => {
          const active = t.key === 'pending';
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

  const empty = loading ? (
    <ActivityIndicator size="large" color={GREEN} style={{ marginTop: 60 }} />
  ) : (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Ionicons name="gift-outline" size={34} color={GREEN_LIGHT} />
      </View>
      <Text style={s.emptyText}>No Data Found..</Text>
    </View>
  );

  const dialogItem = confirmItem ?? lastItem.current;

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={rewards}
        keyExtractor={(item, i) => `${item.id}-${i}`}
        extraData={failedImgs}
        numColumns={2}
        columnWrapperStyle={{ justifyContent: 'space-between' }}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* Confirm cancel dialog */}
      <Modal
        visible={confirmItem !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => { if (!cancelling) setConfirmItem(null); }}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalBox}>
            <View style={s.modalIconRing}>
              <Ionicons name="close-circle-outline" size={34} color={RED} />
            </View>
            <Text style={s.modalTitle}>Cancel Reward</Text>
            <Text style={s.modalText}>
              {dialogItem
                ? `Are you sure you want to cancel "${dialogItem.name}"? ${dialogItem.gift_points} points will be returned to you.`
                : ''}
            </Text>
            <View style={s.modalBtnRow}>
              <TouchableOpacity activeOpacity={0.85} style={s.modalNo} disabled={cancelling} onPress={() => setConfirmItem(null)}>
                <Text style={s.modalNoText}>No</Text>
              </TouchableOpacity>
              <TouchableOpacity activeOpacity={0.85} style={s.modalYes} disabled={cancelling} onPress={confirmCancel}>
                {cancelling ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={s.modalYesText}>Yes, Cancel</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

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

  tabs: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  tab: {
    flex: 1, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 4,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
  },
  tabActive: { backgroundColor: GREEN, borderColor: GREEN },
  tabText: { color: GREEN_LIGHT, fontSize: 10, fontWeight: '800' },

  empty: { alignItems: 'center', marginTop: 50 },
  emptyIcon: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)' },
  emptyText: { color: DARK, fontSize: 15, fontWeight: '800', marginTop: 18 },

  card: {
    width: '48%', marginTop: 14, padding: 12, borderRadius: 20, alignItems: 'center',
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
    shadowColor: '#5A4510', shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  imgBox: { width: '100%', height: 100, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF4', marginBottom: 8 },
  cardImg: { width: '100%', height: '100%' },
  cardName: { color: DARK, fontSize: 13, fontWeight: '800', textAlign: 'center', minHeight: 34 },
  cardPts: { color: GREEN_LIGHT, fontSize: 18, fontWeight: '800', marginTop: 6 },
  cardPtsLabel: { fontSize: 11, fontWeight: '700' },
  cancelBtn: {
    ...row, justifyContent: 'center', gap: 5, marginTop: 10, width: '100%', paddingVertical: 9, borderRadius: 12,
    backgroundColor: 'rgba(192,57,43,0.08)', borderWidth: 1, borderColor: 'rgba(192,57,43,0.4)',
  },
  cancelText: { color: RED, fontWeight: '800', fontSize: 12 },

  /* Confirm dialog */
  modalOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, backgroundColor: 'rgba(15,40,25,0.6)' },
  modalBox: { width: '100%', maxWidth: 360, padding: 24, borderRadius: 24, alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  modalIconRing: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: RED, backgroundColor: 'rgba(192,57,43,0.08)' },
  modalTitle: { fontSize: 21, fontWeight: '800', color: DARK, marginTop: 14 },
  modalText: { fontSize: 13.5, color: MUTED, textAlign: 'center', lineHeight: 20, marginTop: 8 },
  modalBtnRow: { flexDirection: 'row', gap: 10, marginTop: 22, width: '100%' },
  modalNo: { flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: BORDER },
  modalNoText: { fontSize: 15, fontWeight: '800', color: MUTED },
  modalYes: { flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: RED },
  modalYesText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },

  /* Toast */
  toastWrap: { position: 'absolute', left: 16, right: 16, zIndex: 999, elevation: 20 },
  toast: {
    borderRadius: 18, borderWidth: 1, overflow: 'hidden', backgroundColor: '#FFFFFF',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 12,
  },
  toastStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  toastBody: { ...row, gap: 12, paddingVertical: 14, paddingLeft: 18, paddingRight: 14 },
  toastIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  toastTitle: { fontSize: 15.5, fontWeight: '800', color: DARK },
  toastMsg: { fontSize: 12.5, color: MUTED, marginTop: 2, lineHeight: 17 },
  toastTrack: { height: 3, backgroundColor: '#F1EFE3' },
  toastProgress: { height: 3 },
});