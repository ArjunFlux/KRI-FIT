// src/app/history.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
    FlatList,
    Image,
    Modal,
    Pressable,
    RefreshControl,
    StatusBar,
    StyleProp,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    ViewStyle,
} from 'react-native';
import Navbar from './components/navbar';
import Sidebar from './components/sidebar';

/* ───────────── Theme (KRI-FIT) ───────────── */
const GREEN = '#0F5A2E';
const GREEN_LIGHT = '#17773F';
const GREEN_DEEP = '#0A4024';
const GOLD = '#B8902B';
const GOLD_SOFT = '#F3D98A';
const GOLD_BTN = '#E9C86B';
const CREAM = '#FFFBEF';
const BORDER = '#EADFBF';
const TEXT_DARK = '#1F2A22';
const TEXT_MUTED = '#6B7A6F';
const MINT = '#DDF2E5';
const DANGER = '#DC2626';
const DANGER_SOFT = '#FDECEA';
const TRACK = '#EFE3B6';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (same as Gentech) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id

const STATUS_TABS: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string | null;
}[] = [
  { label: 'Pending', icon: 'time-outline', route: null },
  { label: 'Processing', icon: 'settings-outline', route: '/processing_history' },
  { label: 'Dispatch', icon: 'car-outline', route: '/dispatch_history' },
  { label: 'Complete', icon: 'checkmark-circle-outline', route: '/complete_history' },
];

const toForm = (obj: Record<string, string>) =>
  Object.keys(obj)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&');

async function postText(fn: string, body: string, timeoutMs = 15000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}?f=${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: controller.signal,
    });
    return (await res.text()).trim();
  } finally {
    clearTimeout(timer);
  }
}

async function postForm(fn: string, body: string): Promise<any> {
  const text = await postText(fn, body);
  if (!text) return 0;
  try {
    return JSON.parse(text);
  } catch {
    return 0;
  }
}

const str = (v: any) => String(v ?? '');

type RewardItem = {
  key: string;
  id: string;
  transId: string;
  name: string;
  points: string;
  image: string;
};

function mapReward(r: any, i: number): RewardItem {
  return {
    key: `${str(r.id)}-${str(r.trans_id)}-${i}`,
    id: str(r.id),
    transId: str(r.trans_id),
    name: str(r.name),
    points: str(r.gift_points),
    image: encodeURI(`${IMG_BASE}Gift Image/${r.gift_img}`),
  };
}

/* ───────────── Notification dialog (replaces Alert.alert) ───────────── */
type DialogType = 'confirm' | 'success' | 'error';

type DialogState = {
  visible: boolean;
  type: DialogType;
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  detail: { name: string; points: string } | null;
};

const DIALOG_CLOSED: DialogState = {
  visible: false,
  type: 'confirm',
  title: '',
  message: '',
  confirmText: 'OK',
  cancelText: 'No',
  detail: null,
};

/* ───────────── UI helpers ───────────── */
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

function SkeletonGrid() {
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
    <Animated.View style={[styles.skelWrap, { opacity: v }]}>
      {Array.from({ length: 4 }).map((_, i) => (
        <View key={i} style={styles.skelCard}>
          <View style={styles.skelImg} />
          <View style={styles.skelLineLong} />
          <View style={styles.skelLineShort} />
          <View style={styles.skelBtn} />
        </View>
      ))}
    </Animated.View>
  );
}

/* ───────────── Screen ───────────── */
export default function RewardStatusScreen() {
  const router = useRouter();

  const [ready, setReady] = useState<boolean>(false);
  const [userName, setUserName] = useState<string>('');
  const [items, setItems] = useState<RewardItem[]>([]);
  const [loadingFirst, setLoadingFirst] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [cancellingKey, setCancellingKey] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  const session = useRef({ id: '', companyId: '' });

  // dialog
  const [dialog, setDialog] = useState<DialogState>(DIALOG_CLOSED);
  const dialogAnim = useRef(new Animated.Value(0)).current;
  const onConfirmRef = useRef<(() => void) | null>(null);

  const showDialog = (
    cfg: Partial<DialogState> & { type: DialogType; title: string; message: string },
    onConfirm?: () => void,
  ) => {
    onConfirmRef.current = onConfirm ?? null;
    setDialog({ ...DIALOG_CLOSED, ...cfg, visible: true });
    dialogAnim.setValue(0);
    Animated.spring(dialogAnim, {
      toValue: 1,
      friction: 9,
      tension: 70,
      useNativeDriver: true,
    }).start();
  };

  // closes the sheet, then (optionally) runs a callback once it is gone
  const closeDialog = (after?: () => void) => {
    Animated.timing(dialogAnim, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      setDialog((d) => ({ ...d, visible: false }));
      if (after) after();
    });
  };

  const onDialogConfirm = () => {
    const cb = onConfirmRef.current;
    onConfirmRef.current = null;
    closeDialog(cb ?? undefined);
  };

  const onDialogDismiss = () => {
    onConfirmRef.current = null;
    closeDialog();
  };

  const dialogTranslate = dialogAnim.interpolate({ inputRange: [0, 1], outputRange: [380, 0] });
  const dialogOverlay = dialogAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  const dialogColor =
    dialog.type === 'success' ? GREEN_LIGHT : dialog.type === 'error' ? DANGER : GOLD;
  const dialogIcon: keyof typeof Ionicons.glyphMap =
    dialog.type === 'success'
      ? 'checkmark-circle'
      : dialog.type === 'error'
        ? 'close-circle'
        : 'help-circle';

  /* ───────────── data (WASappreadrewardstts) ───────────── */
  const loadRewards = useCallback(async () => {
    const { id, companyId } = session.current;
    try {
      const r = await postForm('WASappreadrewardstts', toForm({ id, company_id: companyId }));
      if (r && r != 0 && r != '0' && Array.isArray(r) && r.length > 0) {
        setItems(r.map((row: any, i: number) => mapReward(row, i)));
      } else {
        setItems([]);
      }
    } catch (e) {
      console.log('Reward status error:', e);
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
      const storedCompany = await AsyncStorage.getItem('company_id');
      const companyId =
        storedCompany && storedCompany !== 'null' ? storedCompany : FALLBACK_COMPANY_ID;
      const storedName = await AsyncStorage.getItem('name');
      session.current = { id, companyId };
      if (cancelled) return;
      setUserName(storedName && storedName !== 'null' ? storedName : 'User');
      setReady(true);
      await loadRewards();
      if (!cancelled) setLoadingFirst(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadRewards();
    setRefreshing(false);
  };

  /* ───────────── cancel reward (WASappdeleteredeem) ───────────── */
  const doCancel = async (item: RewardItem) => {
    const { id, companyId } = session.current;
    setCancellingKey(item.key);
    try {
      const text = await postText(
        'WASappdeleteredeem',
        toForm({
          reward_id: item.id,
          gift_points: item.points,
          id,
          company_id: companyId,
          trans_id: item.transId,
        }),
      );
      if (Number(text) === 1) {
        showDialog(
          {
            type: 'success',
            title: 'Cancelled Successfully',
            message: 'Your reward request has been cancelled.',
            confirmText: 'Done',
          },
          () => onRefresh(),
        );
      } else {
        showDialog({
          type: 'error',
          title: 'Something Went Wrong',
          message: 'We could not cancel this reward. Please try again.',
          confirmText: 'OK',
        });
      }
    } catch (e) {
      console.log('Cancel error:', e);
      showDialog({
        type: 'error',
        title: 'Connection Error',
        message: 'Unable to reach the server. Check your internet connection and try again.',
        confirmText: 'OK',
      });
    } finally {
      setCancellingKey('');
    }
  };

  const cancelReward = (item: RewardItem) => {
    showDialog(
      {
        type: 'confirm',
        title: 'Cancel Reward?',
        message: 'Are you sure you want to cancel this reward request?',
        confirmText: 'Yes, Cancel',
        cancelText: 'No, Keep It',
        detail: { name: item.name, points: item.points },
      },
      () => doCancel(item),
    );
  };

  if (!ready) {
    return (
      <LinearGradient colors={BG_COLORS} style={[styles.container, styles.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="small" color={GREEN} />
      </LinearGradient>
    );
  }

  /* ───── Header (title + status tabs) ───── */
  const ListHeader = (
    <View>
      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          <View style={styles.titleBar} />
          <View>
            <Text style={styles.eyebrow}>Reward status</Text>
            <Text style={styles.title}>Pending</Text>
          </View>
        </View>
        <View style={styles.countPill}>
          <Text style={styles.countValue}>{items.length}</Text>
          <Text style={styles.countLabel}>rewards</Text>
        </View>
      </View>

      <View style={styles.tabsRow}>
        {STATUS_TABS.map((t) => {
          const active = t.route === null;
          return (
            <TouchableOpacity
              key={t.label}
              activeOpacity={0.85}
              disabled={active}
              onPress={() => t.route && router.push(t.route as any)}
              style={styles.tabOuter}
            >
              {active ? (
                <LinearGradient
                  colors={[GREEN_LIGHT, GREEN_DEEP]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.tab, styles.tabActive]}
                >
                  <Ionicons name={t.icon} size={18} color={GOLD_BTN} />
                  <Text style={[styles.tabText, styles.tabTextActive]} numberOfLines={1}>
                    {t.label}
                  </Text>
                </LinearGradient>
              ) : (
                <View style={styles.tab}>
                  <Ionicons name={t.icon} size={18} color={GREEN_LIGHT} />
                  <Text style={styles.tabText} numberOfLines={1}>
                    {t.label}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const renderItem = ({ item, index }: { item: RewardItem; index: number }) => {
    const busy = cancellingKey === item.key;
    return (
      <FadeIn index={index} style={styles.cardWrap}>
        <View style={styles.card}>
          <View style={styles.imgWrap}>
            <Image source={{ uri: item.image }} style={styles.cardImg} resizeMode="cover" />
            <LinearGradient
              colors={['rgba(10,64,36,0)', 'rgba(10,64,36,0.7)']}
              style={styles.imgFade}
            />
            <View style={styles.ptsBadge}>
              <Ionicons name="diamond" size={11} color={GREEN_DEEP} />
              <Text style={styles.ptsBadgeValue}>{item.points}</Text>
              <Text style={styles.ptsBadgeUnit}>PTS</Text>
            </View>
            <View style={styles.statusChip}>
              <Ionicons name="time" size={10} color="#7A5F14" />
              <Text style={styles.statusChipText}>Pending</Text>
            </View>
          </View>

          <View style={styles.cardBody}>
            <Text style={styles.cardName} numberOfLines={2}>{item.name}</Text>

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={busy}
              onPress={() => cancelReward(item)}
              style={styles.cancelBtn}
            >
              {busy ? (
                <ActivityIndicator size="small" color={DANGER} />
              ) : (
                <>
                  <Ionicons name="close-circle-outline" size={16} color={DANGER} />
                  <Text style={styles.cancelText}>Cancel</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </FadeIn>
    );
  };

  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* Soft glows behind the content */}
      <View pointerEvents="none" style={styles.glowGold} />
      <View pointerEvents="none" style={styles.glowGreen} />

      {/* Navbar (menu, company name, notifications, logout) */}
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={items}
        keyExtractor={(it) => it.key}
        renderItem={renderItem}
        numColumns={2}
        columnWrapperStyle={styles.columns}
        ListHeaderComponent={ListHeader}
        ListEmptyComponent={
          loadingFirst ? (
            <SkeletonGrid />
          ) : (
            <View style={styles.emptyWrap}>
              <View style={styles.emptyHalo}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="gift-outline" size={30} color={GREEN_LIGHT} />
                </View>
              </View>
              <Text style={styles.emptyTitle}>No pending rewards</Text>
              <Text style={styles.emptySub}>Rewards you redeem will wait here for approval.</Text>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => router.push('/gift_rewards' as any)}
                style={styles.emptyBtnWrap}
              >
                <LinearGradient
                  colors={[GREEN_LIGHT, GREEN_DEEP]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.emptyBtn}
                >
                  <Ionicons name="gift" size={15} color={GOLD_BTN} style={{ marginRight: 8 }} />
                  <Text style={styles.emptyBtnText}>Browse gifts</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )
        }
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      {/* ───── Side drawer ───── */}
      <Sidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        userName={userName}
      />

      {/* ───── Notification sheet (confirm / success / error) ───── */}
      <Modal
        visible={dialog.visible}
        transparent
        animationType="none"
        onRequestClose={onDialogDismiss}
      >
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.dialogOverlay, { opacity: dialogOverlay }]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onDialogDismiss} />
        </Animated.View>

        <View style={styles.sheetWrap} pointerEvents="box-none">
          <Animated.View style={[styles.sheet, { transform: [{ translateY: dialogTranslate }] }]}>
            <View style={styles.sheetHandle} />

            <View
              style={[
                styles.sheetIconHalo,
                { backgroundColor: `${dialogColor}1A`, borderColor: `${dialogColor}55` },
              ]}
            >
              <View style={[styles.sheetIconCore, { backgroundColor: `${dialogColor}26` }]}>
                <Ionicons name={dialogIcon} size={34} color={dialogColor} />
              </View>
            </View>

            <Text style={styles.sheetTitle}>{dialog.title}</Text>
            <Text style={styles.sheetMsg}>{dialog.message}</Text>

            {dialog.detail && (
              <View style={styles.detailBox}>
                <Text style={styles.detailName} numberOfLines={2}>
                  {dialog.detail.name}
                </Text>
                <View style={styles.detailPts}>
                  <Ionicons name="diamond" size={10} color={GREEN_DEEP} />
                  <Text style={styles.detailPtsText}>{dialog.detail.points} PTS</Text>
                </View>
              </View>
            )}

            {dialog.type === 'confirm' ? (
              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={styles.ghostBtn}
                  activeOpacity={0.85}
                  onPress={onDialogDismiss}
                >
                  <Text style={styles.ghostBtnText}>{dialog.cancelText}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.dangerBtn}
                  activeOpacity={0.85}
                  onPress={onDialogConfirm}
                >
                  <Text style={styles.dangerBtnText}>{dialog.confirmText}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[
                  styles.mainBtn,
                  { backgroundColor: dialog.type === 'error' ? DANGER : GREEN_LIGHT },
                ]}
                activeOpacity={0.85}
                onPress={onDialogConfirm}
              >
                <Text style={styles.mainBtnText}>{dialog.confirmText}</Text>
              </TouchableOpacity>
            )}
          </Animated.View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },

  /* Background glows */
  glowGold: {
    position: 'absolute',
    top: 120,
    right: -100,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(233,200,107,0.22)',
  },
  glowGreen: {
    position: 'absolute',
    bottom: 80,
    left: -110,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(23,119,63,0.07)',
  },

  listContent: { paddingHorizontal: 18, paddingBottom: 40 },
  columns: { justifyContent: 'space-between' },

  /* Title */
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 16,
  },
  titleLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleBar: { width: 5, height: 44, borderRadius: 3, backgroundColor: GOLD_BTN },
  eyebrow: { fontSize: 13, fontWeight: '600', color: TEXT_MUTED },
  title: { fontSize: 28, fontWeight: '800', color: GREEN, marginTop: 1, letterSpacing: 0.3 },
  countPill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: MINT,
  },
  countValue: { fontSize: 15, fontWeight: '800', color: GREEN },
  countLabel: { fontSize: 11, fontWeight: '700', color: GREEN },

  /* Status tabs */
  tabsRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  tabOuter: { flex: 1 },
  tab: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  tabActive: {
    borderColor: 'rgba(233,200,107,0.55)',
    shadowColor: GREEN,
    shadowOpacity: 0.28,
  },
  tabText: { fontSize: 10.5, fontWeight: '800', color: TEXT_MUTED },
  tabTextActive: { color: '#FFFFFF' },

  /* Reward card */
  cardWrap: { width: '48.5%', marginBottom: 14 },
  card: {
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  imgWrap: { height: 140, backgroundColor: '#F8F5EA' },
  cardImg: { width: '100%', height: '100%' },
  imgFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 56 },
  ptsBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: GOLD_BTN,
  },
  ptsBadgeValue: { fontSize: 14, fontWeight: '800', color: GREEN_DEEP },
  ptsBadgeUnit: { fontSize: 9, fontWeight: '800', letterSpacing: 0.8, color: GREEN_DEEP },
  statusChip: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#FFF6D6',
    borderWidth: 1,
    borderColor: GOLD_SOFT,
  },
  statusChipText: { fontSize: 10, fontWeight: '800', color: '#7A5F14' },
  cardBody: { padding: 12 },
  cardName: { fontSize: 13, fontWeight: '800', color: TEXT_DARK, minHeight: 34, lineHeight: 17 },
  cancelBtn: {
    marginTop: 10,
    height: 38,
    borderRadius: 19,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: DANGER_SOFT,
    borderWidth: 1,
    borderColor: '#F5B5B0',
  },
  cancelText: { fontSize: 13, fontWeight: '800', color: DANGER },

  /* Skeleton */
  skelWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  skelCard: {
    width: '48.5%',
    padding: 10,
    borderRadius: 22,
    marginBottom: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  skelImg: { height: 120, borderRadius: 14, backgroundColor: TRACK },
  skelLineLong: { height: 12, width: '80%', borderRadius: 6, marginTop: 12, backgroundColor: TRACK },
  skelLineShort: { height: 10, width: '50%', borderRadius: 5, marginTop: 8, backgroundColor: '#F5EDCB' },
  skelBtn: { height: 34, borderRadius: 17, marginTop: 14, backgroundColor: TRACK },

  /* Empty state */
  emptyWrap: { alignItems: 'center', marginTop: 30 },
  emptyHalo: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(233,200,107,0.25)',
    marginBottom: 14,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: MINT,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: GREEN },
  emptySub: { fontSize: 12.5, color: TEXT_MUTED, marginTop: 4, textAlign: 'center' },
  emptyBtnWrap: {
    marginTop: 18,
    borderRadius: 16,
    shadowColor: GREEN,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  emptyBtn: {
    height: 46,
    paddingHorizontal: 24,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBtnText: { fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' },

  /* Notification sheet */
  dialogOverlay: { backgroundColor: 'rgba(0,0,0,0.5)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 34,
    alignItems: 'center',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: BORDER,
    marginBottom: 20,
  },
  sheetIconHalo: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 14,
  },
  sheetIconCore: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: GREEN,
    textAlign: 'center',
    marginBottom: 6,
  },
  sheetMsg: {
    color: TEXT_MUTED,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
    paddingHorizontal: 8,
  },
  detailBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    marginBottom: 20,
    borderRadius: 16,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  detailName: { flex: 1, fontSize: 13.5, fontWeight: '800', color: TEXT_DARK },
  detailPts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: GOLD_BTN,
  },
  detailPtsText: { fontSize: 11.5, fontWeight: '800', color: GREEN_DEEP },

  btnRow: { width: '100%', flexDirection: 'row', gap: 10 },
  ghostBtn: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  ghostBtnText: { color: TEXT_DARK, fontSize: 14, fontWeight: '800' },
  dangerBtn: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DANGER,
  },
  dangerBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  mainBtn: {
    width: '100%',
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
});