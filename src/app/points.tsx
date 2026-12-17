// src/app/points.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (same as Gentech wallet) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const COMING_SOON = `${IMG_BASE}image_coming_soon.jpeg`;
const REDEEM_ROUTE = '/addtobank'; // redeempointspage.html
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id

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
    const text = await res.text();
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

/* ───────────── Types ───────────── */
type HistoryItem = {
  key: string;
  date: string;
  name: string;
  mode: string;
  points: string;
  sign: string; // '' or '-'
  image: string | null; // null -> icon
};

type Filter = 'all' | 'earned' | 'spent';

type DialogState = {
  visible: boolean;
  tone: 'info' | 'error';
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  confirmText: string;
};

const DIALOG_CLOSED: DialogState = {
  visible: false,
  tone: 'info',
  icon: 'alert-circle',
  title: '',
  message: '',
  confirmText: 'OK',
};

const FILTERS: { key: Filter; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'all', label: 'All', icon: 'apps' },
  { key: 'earned', label: 'Earned', icon: 'arrow-down-circle' },
  { key: 'spent', label: 'Spent', icon: 'arrow-up-circle' },
];

// Same type -> name / mode / image / sign mapping as the Gentech wallet
function mapRow(row: any, index: number): HistoryItem {
  let name = '';
  let mode = '';
  let image: string | null = null;
  let sign = '';

  switch (row.type) {
    case 'scheme':
      name = row.name;
      mode = 'Scheme';
      image = `${IMG_BASE}Scheme/${row.img}`;
      break;
    case 'Qr Code':
      name = row.product_name;
      mode = 'Qr Code';
      image = row.product_image_1 != null ? `${IMG_BASE}product/${row.product_image_1}` : COMING_SOON;
      break;
    case 'Gift Purchase':
      name = row.gift_name;
      mode = row.type;
      image = row.gift_img != null ? `${IMG_BASE}product/${row.gift_img}` : COMING_SOON;
      sign = '-';
      break;
    case 'Money transfer':
      name = 'Money Transfer';
      mode = row.type;
      sign = '-';
      break;
    case 'Refer by':
    case 'Refer to':
      name = 'Refer points';
      mode = row.type;
      break;
    case 'Refund Points':
      name = 'Refund Points';
      mode = row.type;
      break;
    case 'Points Add':
      name = row.user_name;
      mode = row.type;
      break;
    default:
      name = 'Bonus Points';
      mode = row.type;
      image = row.bonous_img != null ? `${IMG_BASE}product/${row.bonous_img}` : COMING_SOON;
  }

  return {
    key: `${index}-${row.redeem_date}-${row.points}`,
    date: String(row.redeem_date ?? ''),
    name: String(name ?? ''),
    mode: String(mode ?? ''),
    points: String(row.points ?? ''),
    sign,
    image: image ? encodeURI(image) : null,
  };
}

/* ───────────── UI helpers ───────────── */
// Icon shown when a row has no image
function modeIcon(mode: string): keyof typeof Ionicons.glyphMap {
  switch (mode) {
    case 'Money transfer': return 'swap-horizontal';
    case 'Refer by':
    case 'Refer to': return 'people';
    case 'Refund Points': return 'return-down-back';
    case 'Points Add': return 'add-circle';
    default: return 'person';
  }
}

// Fade + slide-up entrance for each row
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

// Pulsing placeholders while the first page loads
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
        <View key={i} style={styles.skelRow}>
          <View style={styles.skelThumb} />
          <View style={{ flex: 1, marginHorizontal: 12 }}>
            <View style={styles.skelLineLong} />
            <View style={styles.skelLineShort} />
          </View>
          <View style={styles.skelPill} />
        </View>
      ))}
    </Animated.View>
  );
}

/* ───────────── Screen ───────────── */
export default function PointsScreen() {
  const router = useRouter();

  const [ready, setReady] = useState<boolean>(false);
  const [points, setPoints] = useState<string>('0');
  const [shownPoints, setShownPoints] = useState<string>('0'); // animated count-up value
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [loadingFirst, setLoadingFirst] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [userName, setUserName] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  // session values + pagination (same as sessionStorage "page_next_cursor" / "last")
  const session = useRef({ id: '', redeemId: '', companyId: '' });
  const cursorRef = useRef<string | null>(null);
  const lastCursorRef = useRef<string | null>('0');
  const busyRef = useRef<boolean>(false);

  /* ───── Hero entrance + points count-up ───── */
  const heroAnim = useRef(new Animated.Value(0)).current;
  const countAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!ready) return;
    Animated.spring(heroAnim, {
      toValue: 1,
      friction: 8,
      tension: 60,
      useNativeDriver: true,
    }).start();
  }, [ready]);

  useEffect(() => {
    const target = parseFloat(String(points).replace(/,/g, ''));
    if (!isFinite(target)) {
      setShownPoints(String(points));
      return;
    }
    const decimals = Number.isInteger(target) ? 0 : 2;
    const id = countAnim.addListener(({ value }) => {
      setShownPoints(
        value.toLocaleString('en-IN', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        }),
      );
    });
    countAnim.setValue(0);
    Animated.timing(countAnim, {
      toValue: target,
      duration: 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) setShownPoints(String(points)); // end on the exact backend value
    });
    return () => countAnim.removeListener(id);
  }, [points]);

  /* ───── Notification dialog (bottom sheet) ───── */
  const [dialog, setDialog] = useState<DialogState>(DIALOG_CLOSED);
  const dialogAnim = useRef(new Animated.Value(0)).current;

  const showDialog = (cfg: Partial<DialogState> & { title: string; message: string }) => {
    setDialog({ ...DIALOG_CLOSED, ...cfg, visible: true });
    dialogAnim.setValue(0);
    Animated.spring(dialogAnim, {
      toValue: 1,
      friction: 9,
      tension: 70,
      useNativeDriver: true,
    }).start();
  };

  const closeDialog = () => {
    Animated.timing(dialogAnim, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => setDialog((d) => ({ ...d, visible: false })));
  };

  const dialogTranslate = dialogAnim.interpolate({ inputRange: [0, 1], outputRange: [380, 0] });
  const dialogOverlay = dialogAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const dialogColor = dialog.tone === 'error' ? DANGER : GOLD;

  /* ───── WASappreadwalletpoints ───── */
  const loadPoints = useCallback(async () => {
    const { id, redeemId, companyId } = session.current;
    try {
      const r = await postForm(
        'WASappreadwalletpoints',
        toForm({ id, redeem_id: redeemId, company_id: companyId }),
      );
      if (r != 0 && r && r.point && r.point[0]) {
        setPoints(String(r.point[0].point ?? '0'));
      } else {
        console.log('Please Try Again');
      }
    } catch (e) {
      console.log('Wallet points error:', e);
    }
  }, []);

  /* ───── WASappreadwallet (first page) ───── */
  const loadFirstPage = useCallback(async () => {
    const { id, redeemId, companyId } = session.current;
    try {
      const r = await postForm(
        'WASappreadwallet',
        toForm({ id, redeem_id: redeemId, page_next_cursor: '0', company_id: companyId }),
      );
      if (r != 0 && r && Array.isArray(r.main)) {
        setItems(r.main.map((row: any, i: number) => mapRow(row, i)));
        cursorRef.current = r[1] != null ? String(r[1]) : null;
        lastCursorRef.current = '0';
      } else {
        setItems([]);
        cursorRef.current = null;
      }
    } catch (e) {
      console.log('Wallet history error (or the user may not have any history yet):', e);
      setItems([]);
    }
  }, []);

  /* ───── WASappreadwalletscroll (next pages) ───── */
  const loadMore = useCallback(async () => {
    const cursor = cursorRef.current;
    // Don't request the same cursor twice
    if (cursor == null || cursor === lastCursorRef.current || busyRef.current) return;

    busyRef.current = true;
    lastCursorRef.current = cursor;
    setLoadingMore(true);

    const { id, redeemId, companyId } = session.current;
    try {
      const r = await postForm(
        'WASappreadwalletscroll',
        toForm({ id, redeem_id: redeemId, page_next_cursor: cursor, company_id: companyId }),
      );
      if (r != 0 && r && Array.isArray(r.main)) {
        setItems((prev) => [
          ...prev,
          ...r.main.map((row: any, i: number) => mapRow(row, prev.length + i)),
        ]);
        cursorRef.current = r[1] != null ? String(r[1]) : null;
      } else {
        cursorRef.current = null;
      }
    } catch (e) {
      console.log('Wallet scroll error:', e);
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  }, []);

  /* ───── Init ───── */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const id = await AsyncStorage.getItem('id');
      if (!id || id === 'null' || id === 'undefined') {
        router.replace('/');
        return;
      }
      const redeemId = await AsyncStorage.getItem('redeem_code_id');
      const storedCompany = await AsyncStorage.getItem('company_id');
      const companyId =
        storedCompany && storedCompany !== 'null' ? storedCompany : FALLBACK_COMPANY_ID;
      const storedName = await AsyncStorage.getItem('name');
      session.current = { id, redeemId: redeemId ?? '', companyId };
      if (cancelled) return;
      setUserName(storedName && storedName !== 'null' ? storedName : 'User');
      setReady(true);
      await Promise.all([loadPoints(), loadFirstPage()]);
      if (!cancelled) setLoadingFirst(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadPoints(), loadFirstPage()]);
    setRefreshing(false);
  };

  /* ───── addtobankpage() ───── */
  const addToBank = async () => {
    const status = await AsyncStorage.getItem('status');
    if (status == '0') {
      showDialog({
        tone: 'info',
        icon: 'shield-checkmark',
        title: 'Verification Required',
        message: 'Please verify your account to add points to your bank.',
        confirmText: 'OK',
      });
    } else if (parseFloat(points) > 0) {
      router.push(REDEEM_ROUTE as any);
    } else {
      showDialog({
        tone: 'error',
        icon: 'wallet',
        title: 'Balance Too Low',
        message: 'Your account balance is less. Earn more points to add them to your bank.',
        confirmText: 'OK',
      });
    }
  };

  /* ───── Filter (applies to the entries loaded so far) ───── */
  const counts = useMemo(() => {
    const spent = items.filter((i) => i.sign === '-').length;
    return { all: items.length, earned: items.length - spent, spent };
  }, [items]);

  const visibleItems = useMemo(() => {
    if (filter === 'earned') return items.filter((i) => i.sign !== '-');
    if (filter === 'spent') return items.filter((i) => i.sign === '-');
    return items;
  }, [items, filter]);

  if (!ready) {
    return (
      <LinearGradient colors={BG_COLORS} style={[styles.container, styles.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar barStyle="dark-content" />
        <ActivityIndicator size="small" color={GREEN} />
      </LinearGradient>
    );
  }

  /* ───── Header (title + hero card + "Recents" + filters) ───── */
  const ListHeader = (
    <View>
      <View style={styles.titleBlock}>
        <View style={styles.titleBar} />
        <View>
          <Text style={styles.eyebrow}>Your rewards</Text>
          <Text style={styles.title}>My Wallet</Text>
        </View>
      </View>

      <Animated.View
        style={[
          styles.heroOuter,
          {
            opacity: heroAnim,
            transform: [
              { scale: heroAnim.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
              { translateY: heroAnim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
            ],
          },
        ]}
      >
        <LinearGradient
          colors={[GREEN_LIGHT, GREEN_DEEP]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View pointerEvents="none" style={styles.heroCircleA} />
          <View pointerEvents="none" style={styles.heroCircleB} />
          <Ionicons
            name="key"
            size={130}
            color="rgba(233,200,107,0.14)"
            style={styles.heroKey}
          />

          <View style={styles.heroTop}>
            <View style={styles.heroIcon}>
              <Ionicons name="wallet" size={18} color={GREEN_DEEP} />
            </View>
            <Text style={styles.heroLabel}>Available points</Text>
            <View style={styles.heroBadge}>
              <Ionicons name="sparkles" size={11} color={GOLD_BTN} />
              <Text style={styles.heroBadgeText}>Rewards</Text>
            </View>
          </View>

          <View style={styles.heroValueRow}>
            <Text style={styles.heroValue} numberOfLines={1} adjustsFontSizeToFit>
              {shownPoints}
            </Text>
            <Text style={styles.heroPts}>PTS</Text>
          </View>

          <View style={styles.heroDivider} />

          <TouchableOpacity activeOpacity={0.88} onPress={addToBank} style={styles.bankBtn}>
            <View style={styles.bankIconWrap}>
              <Ionicons name="business" size={15} color={GOLD_BTN} />
            </View>
            <Text style={styles.bankBtnText}>Add to Bank</Text>
            <Ionicons name="arrow-forward" size={16} color={GREEN_DEEP} />
          </TouchableOpacity>
        </LinearGradient>
      </Animated.View>

      <View style={styles.recentsRow}>
        <Text style={styles.recents}>Recents</Text>
        <View style={styles.countPill}>
          <Text style={styles.countValue}>{visibleItems.length}</Text>
          <Text style={styles.countLabel}>entries</Text>
        </View>
      </View>

      <View style={styles.filterRow}>
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              activeOpacity={0.85}
              onPress={() => setFilter(f.key)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Ionicons name={f.icon} size={14} color={active ? GOLD_BTN : TEXT_MUTED} />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
              <View style={[styles.chipCount, active && styles.chipCountActive]}>
                <Text style={[styles.chipCountText, active && styles.chipCountTextActive]}>
                  {counts[f.key]}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const renderItem = ({ item, index }: { item: HistoryItem; index: number }) => {
    // show the date once per group
    const showDate = index === 0 || visibleItems[index - 1]?.date !== item.date;
    const isDebit = item.sign === '-';

    return (
      <FadeIn index={index}>
        {showDate && (
          <View style={styles.dateRow}>
            <View style={styles.datePill}>
              <Ionicons name="calendar-outline" size={11} color="#7A5F14" />
              <Text style={styles.dateText}>{item.date}</Text>
            </View>
            <View style={styles.dateLine} />
          </View>
        )}

        <View style={styles.row}>
          <View style={[styles.accentBar, { backgroundColor: isDebit ? DANGER : GREEN_LIGHT }]} />

          <View style={styles.thumbWrap}>
            {item.image ? (
              <Image source={{ uri: item.image }} style={styles.thumb} resizeMode="cover" />
            ) : (
              <Ionicons name={modeIcon(item.mode)} size={22} color={GREEN_LIGHT} />
            )}
          </View>

          <View style={styles.rowInfo}>
            <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
            <View style={styles.modeChip}>
              <Text style={styles.modeText} numberOfLines={1}>{item.mode}</Text>
            </View>
          </View>

          <View style={[styles.amountPill, { backgroundColor: isDebit ? DANGER_SOFT : MINT }]}>
            <View style={styles.valueLine}>
              <Ionicons
                name={isDebit ? 'arrow-up' : 'arrow-down'}
                size={12}
                color={isDebit ? DANGER : GREEN_LIGHT}
              />
              <Text style={[styles.rowPointsValue, isDebit && { color: DANGER }]}>
                {isDebit ? '- ' : '+ '}{item.points}
              </Text>
            </View>
            <Text style={[styles.rowPointsUnit, isDebit && { color: DANGER }]}>PTS</Text>
          </View>
        </View>
      </FadeIn>
    );
  };

  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* Soft gold glows behind the content */}
      <View pointerEvents="none" style={styles.glowGold} />
      <View pointerEvents="none" style={styles.glowGreen} />

      {/* Navbar (menu, company name, notifications, logout) */}
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={visibleItems}
        keyExtractor={(it) => it.key}
        renderItem={renderItem}
        ListHeaderComponent={ListHeader}
        ListEmptyComponent={
          loadingFirst ? (
            <SkeletonList />
          ) : (
            <View style={styles.emptyWrap}>
              <View style={styles.emptyHalo}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="receipt-outline" size={30} color={GREEN_LIGHT} />
                </View>
              </View>
              <Text style={styles.emptyTitle}>
                {filter === 'all' ? 'No data found' : `No ${filter} entries yet`}
              </Text>
              <Text style={styles.emptySub}>
                {filter === 'all'
                  ? 'Your points activity will show up here.'
                  : 'Try another filter or scroll to load more.'}
              </Text>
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

      {/* ───── Notification sheet ───── */}
      <Modal
        visible={dialog.visible}
        transparent
        animationType="none"
        onRequestClose={closeDialog}
      >
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.dialogOverlay, { opacity: dialogOverlay }]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={closeDialog} />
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
                <Ionicons name={dialog.icon} size={32} color={dialogColor} />
              </View>
            </View>

            <Text style={styles.sheetTitle}>{dialog.title}</Text>
            <Text style={styles.sheetMsg}>{dialog.message}</Text>

            <TouchableOpacity activeOpacity={0.88} onPress={closeDialog} style={styles.mainBtnWrap}>
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.mainBtn}
              >
                <Text style={styles.mainBtnText}>{dialog.confirmText}</Text>
              </LinearGradient>
            </TouchableOpacity>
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

  /* Title */
  titleBlock: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, marginBottom: 16 },
  titleBar: { width: 5, height: 44, borderRadius: 3, backgroundColor: GOLD_BTN },
  eyebrow: { fontSize: 13, fontWeight: '600', color: TEXT_MUTED },
  title: { fontSize: 30, fontWeight: '800', color: GREEN, marginTop: 1, letterSpacing: 0.3 },

  /* Hero card */
  heroOuter: {
    marginBottom: 26,
    borderRadius: 26,
    shadowColor: GREEN,
    shadowOpacity: 0.32,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  heroCard: {
    borderRadius: 26,
    padding: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(233,200,107,0.45)',
  },
  heroCircleA: {
    position: 'absolute',
    top: -50,
    right: -40,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(233,200,107,0.14)',
  },
  heroCircleB: {
    position: 'absolute',
    bottom: -60,
    left: -30,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  heroKey: {
    position: 'absolute',
    right: -14,
    bottom: 56,
    transform: [{ rotate: '-28deg' }],
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  heroLabel: { flex: 1, fontSize: 13, fontWeight: '700', color: 'rgba(255,255,255,0.85)' },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(233,200,107,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(233,200,107,0.4)',
  },
  heroBadgeText: { fontSize: 10.5, fontWeight: '800', color: GOLD_BTN },
  heroValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 18,
  },
  heroValue: {
    flexShrink: 1,
    fontSize: 52,
    lineHeight: 58,
    fontWeight: '800',
    color: GOLD_BTN,
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  heroPts: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: '#FFFFFF',
    marginLeft: 8,
  },
  heroDivider: {
    height: 1,
    marginTop: 16,
    marginBottom: 16,
    backgroundColor: 'rgba(233,200,107,0.28)',
  },
  bankBtn: {
    height: 52,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: GOLD_BTN,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  bankIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GREEN_DEEP,
  },
  bankBtnText: { fontSize: 15, fontWeight: '800', color: GREEN_DEEP },

  /* Recents + filters */
  recentsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recents: { fontSize: 20, fontWeight: '800', color: GREEN },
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
  filterRow: { flexDirection: 'row', gap: 8, marginTop: 12, marginBottom: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  chipActive: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12.5, fontWeight: '700', color: TEXT_MUTED },
  chipTextActive: { color: '#FFFFFF' },
  chipCount: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F7EBC4',
  },
  chipCountActive: { backgroundColor: GOLD_BTN },
  chipCountText: { fontSize: 10.5, fontWeight: '800', color: '#7A5F14' },
  chipCountTextActive: { color: GREEN_DEEP },

  /* Date divider */
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    marginBottom: 8,
  },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#F7EBC4',
  },
  dateText: { fontSize: 11.5, fontWeight: '800', color: '#7A5F14' },
  dateLine: { flex: 1, height: 1, backgroundColor: BORDER },

  /* Transaction row */
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingRight: 12,
    paddingLeft: 16,
    marginBottom: 8,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  accentBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  thumbWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8F5EA',
    borderWidth: 2,
    borderColor: GOLD_SOFT,
  },
  thumb: { width: '100%', height: '100%' },
  rowInfo: { flex: 1, marginHorizontal: 12 },
  rowName: { fontSize: 13.5, fontWeight: '800', color: TEXT_DARK },
  modeChip: {
    alignSelf: 'flex-start',
    marginTop: 5,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  modeText: { fontSize: 10, color: '#7A5F14', fontWeight: '700' },
  amountPill: {
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  valueLine: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  rowPointsValue: { fontSize: 16, fontWeight: '800', color: GREEN_LIGHT },
  rowPointsUnit: {
    fontSize: 9.5,
    letterSpacing: 1,
    color: GREEN_LIGHT,
    fontWeight: '800',
    marginTop: 1,
  },

  /* Skeleton */
  skelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 76,
    paddingHorizontal: 14,
    borderRadius: 18,
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  skelThumb: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#EFE3B6' },
  skelLineLong: { height: 12, width: '70%', borderRadius: 6, backgroundColor: '#EFE3B6' },
  skelLineShort: { height: 10, width: '40%', borderRadius: 5, marginTop: 8, backgroundColor: '#F5EDCB' },
  skelPill: { width: 62, height: 36, borderRadius: 14, backgroundColor: '#EFE3B6' },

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
    marginBottom: 22,
    paddingHorizontal: 8,
  },
  mainBtnWrap: {
    width: '100%',
    borderRadius: 16,
    shadowColor: GREEN,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  mainBtn: {
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBtnText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
});