// src/app/gift_rewards.tsx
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
    PanResponder,
    RefreshControl,
    StatusBar,
    StyleProp,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
const HEART = '#E11D48';
const TRACK = '#EFE3B6';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (same as Gentech) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id
const WISHLIST_ROUTE = '/wish_list';
const HOME_ROUTE = '/dashboard';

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
const isOk = (text: string) => text !== '' && text !== '0';

type GiftItem = {
  key: string;
  id: string;
  name: string;
  points: string;
  image: string;
  wished: boolean;
};

function mapGift(g: any, i: number): GiftItem {
  return {
    key: `${str(g.id)}-${i}`,
    id: str(g.id),
    name: str(g.name),
    points: str(g.point),
    image: encodeURI(`${IMG_BASE}Gift Image/${g.gift_img}`),
    wished: Number(g.gift_id) > 0,
  };
}

/* ───────────── Animated toast (light KRI-FIT style) ───────────── */
type ToastType = 'success' | 'error' | 'info';
type ToastData = { id: number; type: ToastType; title: string; message?: string };

const TOAST_DURATION = 3500;
const TOAST_HIDDEN_Y = -220;

const TOAST_THEME: Record<
  ToastType,
  { accent: string; soft: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  success: { accent: GREEN_LIGHT, soft: MINT, icon: 'checkmark' },
  error: { accent: DANGER, soft: DANGER_SOFT, icon: 'close' },
  info: { accent: GOLD, soft: '#F7EBC4', icon: 'information' },
};

function Toast({ toast, onHide }: { toast: ToastData | null; onHide: () => void }) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(TOAST_HIDDEN_Y)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const iconScale = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(1)).current;

  const dismiss = useCallback(() => {
    progress.stopAnimation();
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: TOAST_HIDDEN_Y,
        duration: 260,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start(({ finished }) => finished && onHide());
  }, [onHide, opacity, progress, translateY]);

  // Run the entrance animation whenever a new toast arrives
  useEffect(() => {
    if (!toast) return;

    translateY.setValue(TOAST_HIDDEN_Y);
    opacity.setValue(0);
    iconScale.setValue(0);
    progress.setValue(1);

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        friction: 7,
        tension: 70,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.sequence([
        Animated.delay(150),
        Animated.spring(iconScale, {
          toValue: 1,
          friction: 4,
          tension: 120,
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    Animated.timing(progress, {
      toValue: 0,
      duration: TOAST_DURATION,
      easing: Easing.linear,
      useNativeDriver: false, // animating width
    }).start(({ finished }) => finished && dismiss());

    return () => progress.stopAnimation();
  }, [toast?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Swipe up to dismiss
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderMove: (_, g) => {
        if (g.dy < 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy < -30 || g.vy < -0.5) {
          dismiss();
        } else {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    }),
  ).current;

  if (!toast) return null;
  const theme = TOAST_THEME[toast.type];

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        styles.toast,
        {
          top: insets.top + 10,
          borderColor: theme.accent,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <View style={styles.toastRow}>
        <Animated.View
          style={[
            styles.toastIcon,
            { backgroundColor: theme.accent, transform: [{ scale: iconScale }] },
          ]}
        >
          <Ionicons name={theme.icon} size={18} color="#FFFFFF" />
        </Animated.View>

        <View style={{ flex: 1 }}>
          <Text style={styles.toastTitle}>{toast.title}</Text>
          {!!toast.message && <Text style={styles.toastMessage}>{toast.message}</Text>}
        </View>

        <TouchableOpacity onPress={dismiss} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="close" size={16} color={TEXT_MUTED} />
        </TouchableOpacity>
      </View>

      <Animated.View
        style={[
          styles.toastProgress,
          {
            backgroundColor: theme.accent,
            width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          },
        ]}
      />
    </Animated.View>
  );
}

/* ───────────── Confirm dialog data ───────────── */
type DialogData = {
  title: string;
  text: string;
  icon: keyof typeof Ionicons.glyphMap;
  cancelLabel: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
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
export default function GiftRewardsScreen() {
  const router = useRouter();

  const [ready, setReady] = useState<boolean>(false);
  const [userName, setUserName] = useState<string>('');
  const [points, setPoints] = useState<string>('0');
  const [items, setItems] = useState<GiftItem[]>([]);
  const [loadingFirst, setLoadingFirst] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  // Confirm dialog (replaces the Cancel/Yes style Alerts)
  const [dialog, setDialog] = useState<DialogData | null>(null);
  const [dialogVisible, setDialogVisible] = useState<boolean>(false);

  const openDialog = (d: DialogData) => {
    setDialog(d);
    setDialogVisible(true);
  };
  const closeDialog = () => setDialogVisible(false);

  /* ───── Toast (must stay above the early return) ───── */
  const [toast, setToast] = useState<ToastData | null>(null);

  const showToast = useCallback((type: ToastType, title: string, message?: string) => {
    setToast({ id: Date.now(), type, title, message });
  }, []);

  const hideToast = useCallback(() => setToast(null), []);

  const session = useRef({ id: '', companyId: '', status: '' });
  const cursorRef = useRef<string | null>(null);
  const lastCursorRef = useRef<string | null>('0');
  const busyRef = useRef<boolean>(false);
  const pointsRef = useRef<string>('0');

  /* ───── WASappreadgift (first page) ───── */
  const loadFirstPage = useCallback(async () => {
    const { id, companyId } = session.current;
    cursorRef.current = null;
    lastCursorRef.current = '0';
    try {
      const r = await postForm(
        'WASappreadgift',
        toForm({ id, page_next_cursor: '0', company_id: companyId }),
      );
      if (r != 0 && r) {
        if (r.point && r.point[0]) {
          const p = str(r.point[0].point);
          pointsRef.current = p;
          setPoints(p);
        }
        if (Array.isArray(r.main) && r.main.length > 0) {
          setItems(r.main.map((g: any, i: number) => mapGift(g, i)));
          cursorRef.current = r[1] != null ? String(r[1]) : null;
        } else {
          setItems([]);
        }
      } else {
        setItems([]);
      }
    } catch (e) {
      console.log('Gifts error:', e);
      setItems([]);
      showToast('error', 'Connection error', 'Unable to load gifts. Pull down to retry.');
    }
  }, [showToast]);

  /* ───── WASappreadgift (next pages) ───── */
  const loadMore = useCallback(async () => {
    const cursor = cursorRef.current;
    if (cursor == null || cursor === lastCursorRef.current || busyRef.current) return;

    busyRef.current = true;
    lastCursorRef.current = cursor;
    setLoadingMore(true);

    const { id, companyId } = session.current;
    try {
      const r = await postForm(
        'WASappreadgift',
        toForm({ id, page_next_cursor: cursor, company_id: companyId }),
      );
      if (r != 0 && r && Array.isArray(r.main) && r.main.length > 0) {
        setItems((prev) => {
          const ids = new Set(prev.map((p) => p.id));
          const fresh = r.main
            .map((g: any, i: number) => mapGift(g, prev.length + i))
            .filter((g: GiftItem) => !ids.has(g.id));
          return [...prev, ...fresh];
        });
        cursorRef.current = r[1] != null ? String(r[1]) : null;
      } else {
        cursorRef.current = null;
      }
    } catch (e) {
      console.log('Gifts scroll error:', e);
      showToast('error', 'Connection error', 'Unable to load more gifts.');
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  }, [showToast]);

  /* ───── Init ───── */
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
      const status = (await AsyncStorage.getItem('status')) ?? '';
      const storedName = (await AsyncStorage.getItem('name')) ?? '';
      session.current = { id, companyId, status };
      if (cancelled) return;
      setUserName(storedName && storedName !== 'null' ? storedName : 'User');
      setReady(true);
      await loadFirstPage();
      if (!cancelled) setLoadingFirst(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadFirstPage();
    setRefreshing(false);
  };

  /* ───── Wish list ───── */
  const addWish = async (item: GiftItem) => {
    const { id, companyId } = session.current;
    setBusyId(item.id);
    try {
      const text = await postText(
        'WASAppcreatewishlist',
        toForm({ gift_id: item.id, id, company_id: companyId }),
      );
      if (isOk(text)) {
        showToast('success', 'Added to Wish List', `${item.name} was added to your wish list.`);
        onRefresh();
      } else {
        showToast('error', 'Something went wrong', 'Please try again.');
      }
    } catch (e) {
      console.log('Wish error:', e);
      showToast('error', 'Connection error', 'Unable to update your wish list.');
    } finally {
      setBusyId('');
    }
  };

  const doRemoveWish = async (item: GiftItem) => {
    const { id } = session.current;
    setBusyId(item.id);
    try {
      const text = await postText('WASAppdeletegift', toForm({ id, gift_id: item.id }));
      if (isOk(text)) {
        showToast('success', 'Removed', 'Gift removed from your wish list.');
        onRefresh();
      } else {
        showToast('error', 'Something went wrong', 'Please try again.');
      }
    } catch (e) {
      console.log('Wish delete error:', e);
      showToast('error', 'Connection error', 'Unable to update your wish list.');
    } finally {
      setBusyId('');
    }
  };

  const removeWish = (item: GiftItem) => {
    openDialog({
      title: 'Remove from Wish List?',
      text: 'Are you sure you want to delete this gift from your wish list?',
      icon: 'heart-dislike-outline',
      cancelLabel: 'Cancel',
      confirmLabel: 'Yes, Remove',
      danger: true,
      onConfirm: () => doRemoveWish(item),
    });
  };

  const toggleWish = (item: GiftItem) => {
    if (busyId) return;
    if (item.wished) removeWish(item);
    else addWish(item);
  };

  /* ───── Redeem ───── */
  const doRedeem = async (item: GiftItem) => {
    const { id, companyId, status } = session.current;
    if (Number(status) !== 1) {
      showToast('error', 'Account Not Verified', 'Please verify your account first.');
      return;
    }
    const userPoint = parseFloat(pointsRef.current) || 0;
    const giftPoint = parseFloat(item.points) || 0;
    if (giftPoint > userPoint) {
      showToast('error', 'Not Enough Points', 'Please check your points balance.');
      return;
    }
    setBusyId(item.id);
    try {
      const text = await postText(
        'WASAppcreategiftpoint',
        toForm({
          gift_point: item.points,
          id,
          gift_id: item.id,
          user_point: pointsRef.current,
          company_id: companyId,
        }),
      );
      if (isOk(text)) {
        showToast('success', 'Redeemed!', 'Your gift request was submitted successfully.');
        onRefresh();
      } else {
        showToast('error', 'Something went wrong', 'Please try again.');
      }
    } catch (e) {
      console.log('Redeem error:', e);
      showToast('error', 'Connection error', 'Unable to redeem right now. Please try again.');
    } finally {
      setBusyId('');
    }
  };

  const redeem = (item: GiftItem) => {
    openDialog({
      title: 'Redeem Gift?',
      text: `Are you sure you want to redeem ${item.name} for ${item.points} points?`,
      icon: 'gift-outline',
      cancelLabel: 'Cancel',
      confirmLabel: 'Yes, Redeem',
      onConfirm: () => doRedeem(item),
    });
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

  const dialogAccent = dialog?.danger ? DANGER : GREEN_LIGHT;

  /* ───── Header (title + wish list + points card) ───── */
  const ListHeader = (
    <View>
      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          <View style={styles.titleBar} />
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>Redeem your points</Text>
            <Text style={styles.title} numberOfLines={1}>Gifts & Rewards</Text>
          </View>
        </View>
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.wishBtn}
          onPress={() => router.push(WISHLIST_ROUTE as any)}
        >
          <Ionicons name="heart" size={15} color={HEART} />
          <Text style={styles.wishBtnText}>Wish List</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.pointsOuter}>
        <LinearGradient
          colors={[GREEN_LIGHT, GREEN_DEEP]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.pointsCard}
        >
          <View pointerEvents="none" style={styles.pointsCircle} />
          <Ionicons
            name="gift"
            size={96}
            color="rgba(233,200,107,0.14)"
            style={styles.pointsWatermark}
          />

          <View style={styles.pointsIcon}>
            <Ionicons name="wallet" size={18} color={GREEN_DEEP} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.pointsLabel}>Available points</Text>
            <View style={styles.pointsRow}>
              <Text style={styles.pointsValue} numberOfLines={1} adjustsFontSizeToFit>
                {points}
              </Text>
              <Text style={styles.pointsUnit}>PTS</Text>
            </View>
          </View>
        </LinearGradient>
      </View>

      {items.length > 0 && (
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Choose a gift</Text>
          <View style={styles.countPill}>
            <Text style={styles.countValue}>{items.length}</Text>
            <Text style={styles.countLabel}>gifts</Text>
          </View>
        </View>
      )}
    </View>
  );

  const renderItem = ({ item, index }: { item: GiftItem; index: number }) => {
    const busy = busyId === item.id;
    const userPts = parseFloat(points) || 0;
    const giftPts = parseFloat(item.points) || 0;
    const affordable = giftPts <= userPts;
    const pct = giftPts > 0 ? Math.min(Math.max(userPts / giftPts, 0), 1) * 100 : 100;
    const remaining = Math.max(Math.ceil(giftPts - userPts), 0);

    return (
      <FadeIn index={index} style={styles.cardWrap}>
        <View style={styles.card}>
          <View style={styles.imgWrap}>
            <Image source={{ uri: item.image }} style={styles.cardImg} resizeMode="cover" />
            <LinearGradient
              colors={['rgba(10,64,36,0)', 'rgba(10,64,36,0.78)']}
              style={styles.imgFade}
            />
            <View style={styles.ptsBadge}>
              <Ionicons name="diamond" size={11} color={GREEN_DEEP} />
              <Text style={styles.ptsBadgeValue}>{item.points}</Text>
              <Text style={styles.ptsBadgeUnit}>PTS</Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={busy}
              onPress={() => toggleWish(item)}
              style={styles.heartBtn}
            >
              <Ionicons
                name={item.wished ? 'heart' : 'heart-outline'}
                size={18}
                color={item.wished ? HEART : TEXT_MUTED}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.cardBody}>
            <Text style={styles.cardName} numberOfLines={2}>{item.name}</Text>

            {/* How close the user is to this gift */}
            <View style={styles.track}>
              <View
                style={[
                  styles.trackFill,
                  { width: `${pct}%`, backgroundColor: affordable ? GREEN_LIGHT : GOLD_BTN },
                ]}
              />
            </View>
            <Text style={[styles.trackText, affordable && { color: GREEN_LIGHT }]}>
              {affordable ? 'Ready to redeem' : `${remaining} pts to go`}
            </Text>

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={busy}
              onPress={() => redeem(item)}
              style={styles.redeemWrap}
            >
              {affordable ? (
                <LinearGradient
                  colors={[GREEN_LIGHT, GREEN_DEEP]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.redeemBtn}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="gift" size={15} color={GOLD_BTN} style={{ marginRight: 6 }} />
                      <Text style={styles.redeemText}>Redeem Now</Text>
                    </>
                  )}
                </LinearGradient>
              ) : (
                <View style={[styles.redeemBtn, styles.redeemBtnOff]}>
                  {busy ? (
                    <ActivityIndicator size="small" color={GREEN} />
                  ) : (
                    <>
                      <Ionicons name="lock-closed" size={13} color="#7A5F14" style={{ marginRight: 6 }} />
                      <Text style={[styles.redeemText, { color: '#7A5F14' }]}>Redeem Now</Text>
                    </>
                  )}
                </View>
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
              <Text style={styles.emptyTitle}>No gifts found</Text>
              <Text style={styles.emptySub}>New rewards will show up here. Pull down to refresh.</Text>
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator size="small" color={GREEN} style={{ marginVertical: 16 }} />
          ) : undefined
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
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

      {/* ───── Confirm dialog (redeem / remove from wish list) ───── */}
      <Modal
        visible={dialogVisible}
        transparent
        animationType="fade"
        onRequestClose={closeDialog}
      >
        <TouchableOpacity activeOpacity={1} style={styles.modalOverlay} onPress={closeDialog}>
          <TouchableOpacity activeOpacity={1} style={styles.modalBox}>
            <View
              style={[
                styles.modalIconRing,
                {
                  borderColor: dialogAccent,
                  backgroundColor: dialog?.danger ? DANGER_SOFT : MINT,
                },
              ]}
            >
              <Ionicons name={dialog?.icon ?? 'help-outline'} size={30} color={dialogAccent} />
            </View>
            <Text style={styles.modalTitle}>{dialog?.title}</Text>
            <Text style={styles.modalText}>{dialog?.text}</Text>
            <View style={styles.modalBtnRow}>
              <TouchableOpacity activeOpacity={0.85} style={styles.modalCancel} onPress={closeDialog}>
                <Text style={styles.modalCancelText}>{dialog?.cancelLabel}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                style={[styles.modalOk, { backgroundColor: dialogAccent }]}
                onPress={() => {
                  const run = dialog?.onConfirm;
                  closeDialog();
                  run && run();
                }}
              >
                <Text style={styles.modalOkText}>{dialog?.confirmLabel}</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Animated toast (last child so it sits on top) */}
      <Toast toast={toast} onHide={hideToast} />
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
  titleLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, marginRight: 10 },
  titleBar: { width: 5, height: 44, borderRadius: 3, backgroundColor: GOLD_BTN },
  eyebrow: { fontSize: 13, fontWeight: '600', color: TEXT_MUTED },
  title: { fontSize: 26, fontWeight: '800', color: GREEN, marginTop: 1, letterSpacing: 0.3 },
  wishBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F5C2CC',
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  wishBtnText: { fontSize: 12.5, fontWeight: '800', color: TEXT_DARK },

  /* Points card */
  pointsOuter: {
    marginBottom: 22,
    borderRadius: 24,
    shadowColor: GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 7,
  },
  pointsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(233,200,107,0.45)',
  },
  pointsCircle: {
    position: 'absolute',
    top: -50,
    right: -30,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(233,200,107,0.14)',
  },
  pointsWatermark: {
    position: 'absolute',
    right: -8,
    bottom: -18,
    transform: [{ rotate: '-14deg' }],
  },
  pointsIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  pointsLabel: { fontSize: 12.5, fontWeight: '700', color: 'rgba(255,255,255,0.85)' },
  pointsRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2 },
  pointsValue: {
    flexShrink: 1,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    color: GOLD_BTN,
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  pointsUnit: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: '#FFFFFF',
    marginLeft: 6,
  },

  /* Section header */
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 20, fontWeight: '800', color: GREEN },
  countPill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: MINT,
  },
  countValue: { fontSize: 14, fontWeight: '800', color: GREEN },
  countLabel: { fontSize: 11, color: GREEN, fontWeight: '700' },

  /* Gift card */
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
  imgFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 64 },
  ptsBadge: {
    position: 'absolute',
    bottom: 10,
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
  heartBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardBody: { padding: 12 },
  cardName: { fontSize: 13, fontWeight: '800', color: TEXT_DARK, minHeight: 34, lineHeight: 17 },
  track: {
    height: 6,
    borderRadius: 3,
    marginTop: 10,
    overflow: 'hidden',
    backgroundColor: TRACK,
  },
  trackFill: { height: '100%', borderRadius: 3 },
  trackText: { fontSize: 10.5, fontWeight: '700', color: '#7A5F14', marginTop: 5 },
  redeemWrap: { marginTop: 10 },
  redeemBtn: {
    height: 40,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  redeemBtnOff: { backgroundColor: '#F7EBC4', borderWidth: 1, borderColor: GOLD_SOFT },
  redeemText: { fontSize: 13.5, fontWeight: '800', color: '#FFFFFF' },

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
  skelBtn: { height: 36, borderRadius: 18, marginTop: 14, backgroundColor: TRACK },

  /* Empty state */
  emptyWrap: { alignItems: 'center', marginTop: 36 },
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

  /* Confirm dialog */
  modalOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalBox: {
    width: '86%',
    maxWidth: 340,
    padding: 24,
    borderRadius: 26,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  modalIconRing: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    marginBottom: 14,
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: GREEN, marginBottom: 6, textAlign: 'center' },
  modalText: { fontSize: 13, color: TEXT_MUTED, textAlign: 'center', lineHeight: 19, marginBottom: 20 },
  modalBtnRow: { flexDirection: 'row', gap: 10 },
  modalCancel: {
    flex: 1,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  modalCancelText: { fontSize: 14, fontWeight: '800', color: TEXT_DARK },
  modalOk: {
    flex: 1,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOkText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },

  /* Toast */
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 100,
    elevation: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1.5,
    overflow: 'hidden',
    shadowColor: '#5A4510',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  toastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 16,
  },
  toastIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastTitle: { fontSize: 15, fontWeight: '800', color: TEXT_DARK },
  toastMessage: { fontSize: 12, color: TEXT_MUTED, marginTop: 1 },
  toastProgress: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    height: 3,
  },
});