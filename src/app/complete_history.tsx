import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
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
const GOLD_BTN = '#E9C86B';
const CREAM = '#FFFBEF';
const BORDER = '#EADFBF';
const TEXT_DARK = '#1F2A22';
const TEXT_MUTED = '#6B7A6F';
const MINT = '#DDF2E5';
const TRACK = '#EFE3B6';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (from the Cordova app) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const COMPANY_ID = '40'; // KRI-FIT company id

const STATUS_TABS: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string | null;
}[] = [
  { label: 'Pending', icon: 'time-outline', route: '/history' },
  { label: 'Processing', icon: 'settings-outline', route: '/processing_history' },
  { label: 'Dispatch', icon: 'car-outline', route: '/dispatch_history' },
  { label: 'Complete', icon: 'checkmark-circle-outline', route: null },
];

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

type RewardItem = {
  key: string;
  id: string;
  name: string;
  points: string;
  image: string;
};

type Details = {
  companyName: string;
  trackingId: string;
  receivedDate: string;
  remark: string;
};

function mapReward(r: any, i: number, offset: number): RewardItem {
  return {
    key: `${str(r.id)}-${offset + i}`,
    id: str(r.id),
    name: str(r.name),
    points: str(r.gift_points),
    image: r.gift_img ? encodeURI(`${IMG_BASE}Gift Image/${r.gift_img}`) : '',
  };
}

// Same parsing as complete.js: { complete: [...], 1: nextCursor } or a plain array
function parseList(result: any): { list: any[] | null; cursor: string | null } {
  if (!result || result === 0 || result === '0') return { list: null, cursor: null };
  if (Array.isArray(result.complete)) {
    return { list: result.complete, cursor: result[1] != null ? String(result[1]) : null };
  }
  if (Array.isArray(result)) return { list: result, cursor: null };
  return { list: null, cursor: null };
}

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

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIcon}>
        <Ionicons name={icon} size={16} color={GREEN_DEEP} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value !== '' ? value : '-'}</Text>
      </View>
    </View>
  );
}

/* ───────────── Screen ───────────── */
export default function CompleteScreen() {
  const router = useRouter();

  const [ready, setReady] = useState<boolean>(false);
  const [userName, setUserName] = useState<string>('');
  const [items, setItems] = useState<RewardItem[]>([]);
  const [loadingFirst, setLoadingFirst] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalLoading, setModalLoading] = useState<boolean>(false);
  const [details, setDetails] = useState<Details | null>(null);
  const [modalTitle, setModalTitle] = useState<string>('');

  const userId = useRef('');
  const detailReq = useRef<number>(0);

  // pagination (page_next_cursor, same as complete.js)
  const cursor = useRef<string | null>(null);
  const lastCursor = useRef<string | null>(null);
  const hasMore = useRef<boolean>(true);
  const busy = useRef<boolean>(false);
  const count = useRef<number>(0);

  /* ───── WASappreadcompletestts – first page ───── */
  const loadFirst = useCallback(async () => {
    try {
      const r = await postForm(
        'WASappreadcompletestts',
        toForm({ id: userId.current, company_id: COMPANY_ID, page_next_cursor: '0' }),
      );
      const { list, cursor: next } = parseList(r);
      if (list && list.length > 0) {
        const mapped = list.map((row: any, i: number) => mapReward(row, i, 0));
        count.current = mapped.length;
        setItems(mapped);
        cursor.current = next;
        lastCursor.current = null;
        hasMore.current = !!next;
      } else {
        count.current = 0;
        setItems([]);
        hasMore.current = false;
      }
    } catch (e) {
      console.log('Complete error:', e);
      count.current = 0;
      setItems([]);
      hasMore.current = false;
    }
  }, []);

  /* ───── WASappreadcompletestts – next pages ───── */
  const loadMore = useCallback(async () => {
    if (busy.current || !hasMore.current || !cursor.current) return;
    if (cursor.current === lastCursor.current) return;
    busy.current = true;
    setLoadingMore(true);
    const requested = cursor.current;
    lastCursor.current = requested;
    try {
      const r = await postForm(
        'WASappreadcompletestts',
        toForm({ id: userId.current, company_id: COMPANY_ID, page_next_cursor: requested }),
      );
      const { list, cursor: next } = parseList(r);
      if (list && list.length > 0) {
        const offset = count.current;
        count.current += list.length;
        setItems((prev) => [...prev, ...list.map((row: any, i: number) => mapReward(row, i, offset))]);
        cursor.current = next;
        hasMore.current = !!next && next !== requested;
      } else {
        hasMore.current = false;
      }
    } catch (e) {
      console.log('Complete load more error:', e);
      lastCursor.current = null; // allow retry
    } finally {
      busy.current = false;
      setLoadingMore(false);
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
      const storedName = await AsyncStorage.getItem('name');
      userId.current = id;
      if (cancelled) return;
      setUserName(storedName && storedName !== 'null' ? storedName : 'User');
      setReady(true);
      await loadFirst();
      if (!cancelled) setLoadingFirst(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadFirst();
    setRefreshing(false);
  };

  /* ───── WASviewdetailsshipp ───── */
  const viewDetails = async (item: RewardItem) => {
    const my = ++detailReq.current;
    setModalTitle(item.name);
    setDetails(null);
    setModalLoading(true);
    setModalOpen(true);
    try {
      const r = await postForm(
        'WASviewdetailsshipp',
        toForm({ comp_id: item.id, id: userId.current, company_id: COMPANY_ID }),
      );
      if (my !== detailReq.current) return;
      if (r != 0 && Array.isArray(r) && r[0]) {
        setDetails({
          companyName: str(r[0].company_name),
          trackingId: str(r[0].tracking_id),
          receivedDate: str(r[0].recieved_date),
          remark: str(r[0].remark),
        });
      } else {
        setDetails(null);
      }
    } catch (e) {
      if (my !== detailReq.current) return;
      console.log('Details error:', e);
      setDetails(null);
    } finally {
      if (my === detailReq.current) setModalLoading(false);
    }
  };

  const closeModal = () => {
    detailReq.current++;
    setModalOpen(false);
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
            <Text style={styles.title}>Complete</Text>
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
              onPress={() => t.route && router.replace(t.route as any)}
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

  const renderItem = ({ item, index }: { item: RewardItem; index: number }) => (
    <FadeIn index={index} style={styles.cardWrap}>
      <View style={styles.card}>
        <View style={styles.imgWrap}>
          {item.image ? (
            <Image source={{ uri: item.image }} style={styles.cardImg} resizeMode="cover" />
          ) : (
            <View style={[styles.cardImg, styles.center]}>
              <Ionicons name="gift-outline" size={34} color={GOLD} />
            </View>
          )}
          <LinearGradient colors={['rgba(10,64,36,0)', 'rgba(10,64,36,0.7)']} style={styles.imgFade} />
          <View style={styles.ptsBadge}>
            <Ionicons name="diamond" size={11} color={GREEN_DEEP} />
            <Text style={styles.ptsBadgeValue}>{item.points}</Text>
            <Text style={styles.ptsBadgeUnit}>PTS</Text>
          </View>
          <View style={styles.statusChip}>
            <Ionicons name="checkmark-circle" size={10} color={GREEN_LIGHT} />
            <Text style={styles.statusChipText}>Completed</Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <Text style={styles.cardName} numberOfLines={2}>
            {item.name}
          </Text>

          <TouchableOpacity activeOpacity={0.85} onPress={() => viewDetails(item)} style={styles.viewWrap}>
            <LinearGradient
              colors={[GREEN_LIGHT, GREEN_DEEP]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.viewBtn}
            >
              <Ionicons name="eye-outline" size={16} color={GOLD_BTN} style={{ marginRight: 6 }} />
              <Text style={styles.viewText}>View</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </FadeIn>
  );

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
                  <Ionicons name="checkmark-done-outline" size={30} color={GREEN_LIGHT} />
                </View>
              </View>
              <Text style={styles.emptyTitle}>No Data Found..</Text>
              <Text style={styles.emptySub}>Rewards that are completed will show up here.</Text>
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator size="small" color={GREEN} style={{ marginVertical: 16 }} /> : undefined
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      {/* ───── Side drawer ───── */}
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* ───── Details popup ───── */}
      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={closeModal}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalEyebrow}>Reward status details</Text>
                <Text style={styles.modalTitle} numberOfLines={2}>
                  {modalTitle}
                </Text>
              </View>
              <TouchableOpacity style={styles.modalX} activeOpacity={0.8} onPress={closeModal}>
                <Ionicons name="close" size={16} color={GREEN} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 360 }}>
              {modalLoading ? (
                <ActivityIndicator size="small" color={GREEN} style={{ marginVertical: 30 }} />
              ) : details ? (
                <View>
                  <DetailRow icon="business-outline" label="Company name" value={details.companyName} />
                  <DetailRow icon="barcode-outline" label="Tracking ID" value={details.trackingId} />
                  <DetailRow icon="calendar-outline" label="Received date" value={details.receivedDate} />
                  <DetailRow icon="chatbubble-ellipses-outline" label="Remark" value={details.remark} />
                </View>
              ) : (
                <Text style={styles.modalEmpty}>No details found</Text>
              )}
            </ScrollView>

            <TouchableOpacity activeOpacity={0.85} onPress={closeModal} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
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
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: '#BFE3CB',
  },
  statusChipText: { fontSize: 10, fontWeight: '800', color: GREEN_LIGHT },
  cardBody: { padding: 12 },
  cardName: { fontSize: 13, fontWeight: '800', color: TEXT_DARK, minHeight: 34, lineHeight: 17 },
  viewWrap: { marginTop: 10 },
  viewBtn: {
    height: 38,
    borderRadius: 19,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },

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
  emptySub: {
    fontSize: 12.5,
    color: TEXT_MUTED,
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 30,
  },

  /* Details popup */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    borderRadius: 26,
    padding: 20,
    backgroundColor: '#FFFFFF',
  },
  modalHead: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
  modalEyebrow: { fontSize: 12, fontWeight: '700', color: TEXT_MUTED, marginBottom: 2 },
  modalTitle: { fontSize: 20, lineHeight: 25, fontWeight: '800', color: GREEN },
  modalX: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3EFE0',
    marginLeft: 10,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    marginBottom: 8,
    borderRadius: 16,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  detailIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
    marginRight: 12,
  },
  detailLabel: { fontSize: 11, fontWeight: '700', color: TEXT_MUTED },
  detailValue: { fontSize: 14, fontWeight: '800', color: TEXT_DARK, marginTop: 2 },
  modalEmpty: { textAlign: 'center', color: TEXT_MUTED, fontSize: 13, marginVertical: 30 },
  closeBtn: {
    marginTop: 8,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  closeBtnText: { fontSize: 14, fontWeight: '800', color: TEXT_DARK },
});