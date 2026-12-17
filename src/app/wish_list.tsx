// src/app/wish_list.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    FlatList,
    Image,
    Modal,
    RefreshControl,
    StatusBar,
    StyleProp,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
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
const HEART = '#E11D48';
const TRACK = '#EFE3B6';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (same as Gentech) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const GIFT_IMG_BASE = 'https://app.loyaltyiz.com/img/Gift Image/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id
const GIFT_REWARDS_ROUTE = '/gift_rewards';

/* ───────────── API helpers ───────────── */
const toForm = (obj: Record<string, string>) =>
  Object.keys(obj)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&');

// JSON endpoints. Returns 0 when the response is empty / not JSON.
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

// Endpoints that answer with plain text (dataType: "text" in the web code).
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

const str = (v: any) => String(v ?? '');
const num = (v: any) => {
  const n = parseFloat(String(v ?? '0'));
  return Number.isFinite(n) ? n : 0;
};
const giftImageUrl = (file: any) =>
  str(file).trim() ? encodeURI(GIFT_IMG_BASE + str(file).trim()) : '';

/* ───────────── Types ───────────── */
type Gift = {
  gift_id: any;
  gift_name: any;
  gift_point: any;
  gift_image: any;
};

type DialogType = 'confirm' | 'success' | 'error' | 'info';
type DialogData = {
  type: DialogType;
  title: string;
  text: string;
  icon: keyof typeof Ionicons.glyphMap;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm?: () => void;
};

const DIALOG_COLOR: Record<DialogType, string> = {
  confirm: GREEN_LIGHT,
  success: GREEN_LIGHT,
  error: DANGER,
  info: GOLD,
};

/* ───────────── UI helpers ───────────── */
function FadeInCard({
  index,
  children,
  style,
}: {
  index: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 360,
      delay: (index % 6) * 70,
      useNativeDriver: true,
    }).start();
  }, []);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

function SkeletonGrid({ cardWidth }: { cardWidth: number }) {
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
        <View key={i} style={[styles.skelCard, { width: cardWidth }]}>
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
export default function WishListScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const cardWidth = (width - 36 - 12) / 2; // 18px side padding, 12px gap

  const [ready, setReady] = useState<boolean>(false);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [points, setPoints] = useState<string>('0');
  const [firstLoading, setFirstLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [userName, setUserName] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  // Pagination (page_next_cursor, same as the web code)
  const cursorRef = useRef<string>('0');
  const hasMoreRef = useRef<boolean>(false);
  const loadingMoreRef = useRef<boolean>(false);

  const session = useRef({ id: '', companyId: '' });

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : ''));
  }, []);

  /* ───── Dialog (confirm / success / error / info) ───── */
  const [dialog, setDialog] = useState<DialogData | null>(null);
  const [dialogVisible, setDialogVisible] = useState<boolean>(false);

  const openDialog = (d: DialogData) => {
    setDialog(d);
    setDialogVisible(true);
  };
  const closeDialog = () => setDialogVisible(false);

  /* ───── Load a page of the wish list (WASappreadwishlist) ───── */
  const fetchPage = useCallback(async (cursor: string, reset: boolean) => {
    const { id, companyId } = session.current;
    try {
      const result = await postForm(
        'WASappreadwishlist',
        toForm({ id, page_next_cursor: cursor, company_id: companyId }),
      );

      if (!result || result === 0) {
        if (reset) setGifts([]);
        hasMoreRef.current = false;
        return;
      }

      // Available points
      if (result.point && result.point[0]) setPoints(str(result.point[0].point));

      const main: Gift[] = Array.isArray(result.main) ? result.main : [];
      if (main.length === 0) {
        if (reset) setGifts([]);
        hasMoreRef.current = false;
        return;
      }

      setGifts((prev) => (reset ? main : [...prev, ...main]));

      // The API returns the next cursor as result[1]
      const next = str(result[1] ?? result['1'] ?? result.page_next_cursor);
      hasMoreRef.current = next !== '' && next !== '0' && next !== 'null' && next !== cursor;
      cursorRef.current = next;
    } catch (e) {
      console.log('Wish list load error:', e);
      hasMoreRef.current = false;
    }
  }, []);

  const loadFirst = useCallback(async () => {
    cursorRef.current = '0';
    hasMoreRef.current = false;
    await fetchPage('0', true);
  }, [fetchPage]);

  // Reload every time the screen comes into focus
  useFocusEffect(
    useCallback(() => {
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
        await loadFirst();
        if (!cancelled) setFirstLoading(false);
      })();
      return () => {
        cancelled = true;
      };
    }, [loadFirst]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadFirst();
    setRefreshing(false);
  };

  // Infinite scroll (same idea as scrollfunction() in the web code)
  const onEndReached = async () => {
    if (loadingMoreRef.current || !hasMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    await fetchPage(cursorRef.current, false);
    loadingMoreRef.current = false;
    setLoadingMore(false);
  };

  /* ───── Remove from wish list (WASAppdeletegift) ───── */
  const deleteGift = async (giftId: any) => {
    setBusy(true);
    try {
      const htm = await postText(
        'WASAppdeletegift',
        toForm({ id: session.current.id, gift_id: str(giftId) }),
      );
      setBusy(false);
      if (htm !== '' && htm !== '0') {
        openDialog({
          type: 'success',
          title: 'Good job!',
          text: 'Successfully Deleted!',
          icon: 'checkmark-circle',
          confirmLabel: 'OK',
          cancelLabel: '',
        });
        await loadFirst();
      } else {
        console.log('something went wrong');
        openDialog({
          type: 'error',
          title: 'Error!',
          text: 'Something went wrong. Please try again.',
          icon: 'close-circle',
          confirmLabel: 'OK',
          cancelLabel: '',
        });
      }
    } catch (e) {
      setBusy(false);
      console.log('Delete gift error:', e);
      openDialog({
        type: 'error',
        title: 'Error!',
        text: 'Unable to connect to server. Please try again.',
        icon: 'cloud-offline-outline',
        confirmLabel: 'OK',
        cancelLabel: '',
      });
    }
  };

  const askRemove = (giftId: any) => {
    openDialog({
      type: 'confirm',
      title: 'Remove Gift?',
      text: 'Are you sure you want to remove this gift from wish list?',
      icon: 'heart-dislike-outline',
      confirmLabel: 'Yes, Remove',
      cancelLabel: 'Keep It',
      danger: true,
      onConfirm: () => deleteGift(giftId),
    });
  };

  /* ───── Redeem (WASAppcreategiftpoint) ───── */
  const redeemGift = async (gift: Gift) => {
    const status = await AsyncStorage.getItem('status');
    const giftPoint = num(gift.gift_point);
    const userPoint = num(points);

    // Account must be verified (status == 1), same as the web code
    if (status !== '1') {
      openDialog({
        type: 'error',
        title: 'Error!',
        text: 'Please Verify Your Account',
        icon: 'shield-outline',
        confirmLabel: 'OK',
        cancelLabel: '',
      });
      return;
    }
    if (giftPoint > userPoint) {
      openDialog({
        type: 'error',
        title: 'Error!',
        text: 'Please Check your Points',
        icon: 'wallet-outline',
        confirmLabel: 'OK',
        cancelLabel: '',
      });
      return;
    }

    setBusy(true);
    try {
      const htm = await postText(
        'WASAppcreategiftpoint',
        toForm({
          gift_point: str(gift.gift_point),
          id: session.current.id,
          gift_id: str(gift.gift_id),
          user_point: str(points),
          company_id: session.current.companyId,
        }),
      );
      setBusy(false);
      if (htm !== '' && htm !== '0') {
        openDialog({
          type: 'success',
          title: 'Good job!',
          text: 'Submitted Successfully!',
          icon: 'checkmark-circle',
          confirmLabel: 'OK',
          cancelLabel: '',
        });
        await loadFirst();
      } else {
        openDialog({
          type: 'error',
          title: 'Error!',
          text: 'Something went wrong. Please try again.',
          icon: 'close-circle',
          confirmLabel: 'OK',
          cancelLabel: '',
        });
      }
    } catch (e) {
      setBusy(false);
      console.log('Redeem error:', e);
      openDialog({
        type: 'error',
        title: 'Error!',
        text: 'Unable to connect to server. Please try again.',
        icon: 'cloud-offline-outline',
        confirmLabel: 'OK',
        cancelLabel: '',
      });
    }
  };

  const askRedeem = (gift: Gift) => {
    openDialog({
      type: 'confirm',
      title: 'Redeem Gift?',
      text: 'Are you sure you want to Redeem?',
      icon: 'gift-outline',
      confirmLabel: 'Yes, Redeem',
      cancelLabel: 'Cancel',
      onConfirm: () => redeemGift(gift),
    });
  };

  /* ───── Render pieces ───── */
  if (!ready) {
    return (
      <LinearGradient colors={BG_COLORS} style={[styles.container, styles.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="small" color={GREEN} />
      </LinearGradient>
    );
  }

  const renderHeader = () => (
    <View>
      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          <View style={styles.titleBar} />
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>Your favourites</Text>
            <Text style={styles.title} numberOfLines={1}>My Wish List</Text>
          </View>
        </View>
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.backPill}
          onPress={() => router.replace(GIFT_REWARDS_ROUTE as any)}
        >
          <Ionicons name="arrow-back" size={15} color={GREEN} />
          <Text style={styles.backPillText}>Back</Text>
        </TouchableOpacity>
      </View>

      {/* Available points */}
      <View style={styles.pointsOuter}>
        <LinearGradient
          colors={[GREEN_LIGHT, GREEN_DEEP]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.pointsCard}
        >
          <View pointerEvents="none" style={styles.pointsCircle} />
          <Ionicons
            name="heart"
            size={96}
            color="rgba(233,200,107,0.14)"
            style={styles.pointsWatermark}
          />

          <View style={styles.pointsIcon}>
            <Ionicons name="wallet" size={22} color={GREEN_DEEP} />
          </View>
          <View style={{ flex: 1 }}>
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

      {gifts.length > 0 && (
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Saved gifts</Text>
          <View style={styles.countPill}>
            <Text style={styles.countValue}>{gifts.length}</Text>
            <Text style={styles.countLabel}>gifts</Text>
          </View>
        </View>
      )}
    </View>
  );

  const renderEmpty = () => {
    if (firstLoading) return <SkeletonGrid cardWidth={cardWidth} />;
    return (
      <View style={styles.emptyWrap}>
        <View style={styles.emptyHalo}>
          <View style={styles.emptyIcon}>
            <Ionicons name="heart-outline" size={32} color={GREEN_LIGHT} />
          </View>
        </View>
        <Text style={styles.emptyTitle}>Your wish list is empty</Text>
        <Text style={styles.emptySub}>Tap the heart on a gift to save it here.</Text>
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => router.replace(GIFT_REWARDS_ROUTE as any)}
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
    );
  };

  const renderItem = ({ item, index }: { item: Gift; index: number }) => {
    const img = giftImageUrl(item.gift_image);
    const inWishList = num(item.gift_id) > 0;
    const userPts = num(points);
    const giftPts = num(item.gift_point);
    const affordable = giftPts <= userPts;
    const pct = giftPts > 0 ? Math.min(Math.max(userPts / giftPts, 0), 1) * 100 : 100;
    const remaining = Math.max(Math.ceil(giftPts - userPts), 0);

    return (
      <FadeInCard index={index} style={[styles.giftCard, { width: cardWidth }]}>
        <View style={styles.giftImgWrap}>
          {img ? (
            <Image source={{ uri: img }} style={styles.giftImg} resizeMode="contain" />
          ) : (
            <Ionicons name="gift-outline" size={40} color={GOLD_SOFT} />
          )}

          {/* Heart: filled = tap to remove (same as web) */}
          {inWishList ? (
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.heartBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => askRemove(item.gift_id)}
            >
              <Ionicons name="heart" size={18} color={HEART} />
            </TouchableOpacity>
          ) : (
            <View style={styles.heartBtn}>
              <Ionicons name="heart-outline" size={18} color={TEXT_MUTED} />
            </View>
          )}

          <View style={styles.ptsBadge}>
            <Ionicons name="diamond" size={11} color={GREEN_DEEP} />
            <Text style={styles.ptsBadgeValue}>{str(item.gift_point)}</Text>
            <Text style={styles.ptsBadgeUnit}>PTS</Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <Text style={styles.giftName} numberOfLines={2}>
            {str(item.gift_name)}
          </Text>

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

          <TouchableOpacity activeOpacity={0.85} onPress={() => askRedeem(item)} style={styles.redeemWrap}>
            {affordable ? (
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.redeemBtn}
              >
                <Ionicons name="gift" size={15} color={GOLD_BTN} style={{ marginRight: 6 }} />
                <Text style={styles.redeemText}>Redeem Now</Text>
              </LinearGradient>
            ) : (
              <View style={[styles.redeemBtn, styles.redeemBtnOff]}>
                <Ionicons name="lock-closed" size={13} color="#7A5F14" style={{ marginRight: 6 }} />
                <Text style={[styles.redeemText, { color: '#7A5F14' }]}>Redeem Now</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </FadeInCard>
    );
  };

  const dialogColor = dialog ? (dialog.danger ? DANGER : DIALOG_COLOR[dialog.type]) : GREEN_LIGHT;
  const dialogSoft = dialogColor === DANGER ? DANGER_SOFT : dialogColor === GOLD ? '#F7EBC4' : MINT;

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
        data={gifts}
        keyExtractor={(item, i) => `${str(item.gift_id)}-${i}`}
        renderItem={renderItem}
        numColumns={2}
        columnWrapperStyle={styles.columnWrap}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={
          loadingMore ? (
            <View style={{ paddingVertical: 16 }}>
              <ActivityIndicator size="small" color={GREEN} />
            </View>
          ) : undefined
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
      />

      {/* ───── Side drawer ───── */}
      <Sidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        userName={userName}
      />

      {/* ───── Dialog (confirm / success / error) ───── */}
      <Modal visible={dialogVisible} transparent animationType="fade" onRequestClose={closeDialog}>
        <TouchableOpacity activeOpacity={1} style={styles.modalOverlay} onPress={closeDialog}>
          <TouchableOpacity activeOpacity={1} style={styles.modalBox}>
            <View
              style={[
                styles.modalIconRing,
                { borderColor: dialogColor, backgroundColor: dialogSoft },
              ]}
            >
              <Ionicons name={dialog?.icon ?? 'help-outline'} size={30} color={dialogColor} />
            </View>
            <Text style={styles.modalTitle}>{dialog?.title}</Text>
            <Text style={styles.modalText}>{dialog?.text}</Text>

            {dialog?.type === 'confirm' ? (
              <View style={styles.modalBtnRow}>
                <TouchableOpacity activeOpacity={0.85} style={styles.modalCancel} onPress={closeDialog}>
                  <Text style={styles.modalCancelText}>{dialog.cancelLabel}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={[styles.modalOk, { backgroundColor: dialogColor }]}
                  onPress={() => {
                    const run = dialog.onConfirm;
                    closeDialog();
                    run && run();
                  }}
                >
                  <Text style={styles.modalOkText}>{dialog.confirmLabel}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                activeOpacity={0.85}
                style={[styles.modalOk, { backgroundColor: dialogColor, width: '100%', flex: 0 }]}
                onPress={closeDialog}
              >
                <Text style={styles.modalOkText}>{dialog?.confirmLabel ?? 'OK'}</Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Busy overlay */}
      {busy && (
        <View style={styles.loadingOverlay}>
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={GREEN} />
          </View>
        </View>
      )}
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

  listContent: { paddingHorizontal: 18, paddingBottom: 50 },
  columnWrap: { justifyContent: 'space-between', marginBottom: 12 },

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
  title: { fontSize: 28, fontWeight: '800', color: GREEN, marginTop: 1, letterSpacing: 0.3 },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  backPillText: { fontSize: 13, fontWeight: '800', color: GREEN },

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
    gap: 14,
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
    width: 46,
    height: 46,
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

  /* Gift cards */
  giftCard: {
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
  giftImgWrap: {
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8F5EA',
  },
  giftImg: { width: '100%', height: '100%' },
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
  cardBody: { padding: 12 },
  giftName: { fontSize: 13, fontWeight: '800', color: TEXT_DARK, minHeight: 34, lineHeight: 17 },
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
    padding: 10,
    borderRadius: 22,
    marginBottom: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  skelImg: { height: 120, borderRadius: 14, backgroundColor: TRACK },
  skelLineLong: { height: 12, width: '80%', borderRadius: 6, marginTop: 12, backgroundColor: TRACK },
  skelLineShort: { height: 10, width: '50%', borderRadius: 5, marginTop: 8, backgroundColor: '#F5EDCB' },
  skelBtn: { height: 36, borderRadius: 18, marginTop: 14, backgroundColor: TRACK },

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

  /* Dialog */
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
  modalBtnRow: { flexDirection: 'row', gap: 10, width: '100%' },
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

  /* Busy overlay */
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  loadingBox: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
});