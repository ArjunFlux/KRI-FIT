// src/app/addtobank.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    RefreshControl,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Navbar from './components/navbar';
import Sidebar from './components/sidebar';

/* ───────────── Config (change these routes to match your app) ───────────── */
const API = 'https://app.loyaltyiz.com/functions/?f=';
const COMPANY_ID = '40'; // KRI-FIT
const PAYMENT_ROUTE = '/paymentdetails';
const LOGIN_ROUTE = '/'; // where to go if the session is missing
const BACK_ROUTE = '/dashboard';

/* ───────────── Theme (KRI-FIT, same as scan.tsx) ───────────── */
const GREEN = '#0F5A2E';
const GREEN_LIGHT = '#17773F';
const GREEN_DEEP = '#0A4024';
const GOLD = '#B8902B';
const GOLD_SOFT = '#F3D98A';
const GOLD_BTN = '#E9C86B';
const GOLD_TINT = '#F7EBC4';
const CREAM = '#FFFBEF';
const BORDER = '#EADFBF';
const TEXT_DARK = '#1F2A22';
const TEXT_MUTED = '#6B7A6F';
const MINT = '#DDF2E5';
const DANGER = '#DC2626';
const DANGER_SOFT = '#FDECEA';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

// Wireholic search filter values (input_value): Amount=0, Month=1, Status=2, Transaction Id=3
const FILTERS = [
  { label: 'Amount', value: '0', placeholder: 'Enter amount...' },
  { label: 'Status', value: '2', placeholder: 'Enter status...' },
  { label: 'Transaction Id', value: '3', placeholder: 'Enter transaction id...' },
  { label: 'Month', value: '1', placeholder: 'Enter date...' },
];

type Option = { amount: number; points: number };

type HistoryItem = {
  payment_mode: string;
  user_transaction_id: string;
  point_value: string | number;
  status: string;
  date: string;
  amount: string | number;
};

/* ───────────── Helpers ───────────── */
// POST form-encoded (same as the Wireholic $.ajax calls). Returns parsed JSON, or null if the reply is not JSON.
async function postForm(fn: string, data: Record<string, any>, timeoutMs = 15000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const body = Object.entries(data)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v ?? ''))}`)
      .join('&');
    const res = await fetch(API + fn, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body,
      signal: controller.signal,
    });
    const text = (await res.text()).trim();
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  } finally {
    clearTimeout(timer);
  }
}

const isSet = (v: string | null) => !!v && v !== '0' && v !== 'null' && v !== 'undefined';

async function getIds() {
  const id = await AsyncStorage.getItem('id');
  if (!isSet(id)) return null;
  return { id: id as string, company_id: COMPANY_ID };
}

// tiny btoa (Wireholic uses btoa(amount) when building requested_amount)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function toBase64(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 3) {
    const a = input.charCodeAt(i);
    const b = i + 1 < input.length ? input.charCodeAt(i + 1) : NaN;
    const c = i + 2 < input.length ? input.charCodeAt(i + 2) : NaN;
    const n = (a << 16) | ((b || 0) << 8) | (c || 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += isNaN(b) ? '=' : B64[(n >> 6) & 63];
    out += isNaN(c) ? '=' : B64[n & 63];
  }
  return out;
}

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function randomString(length: number) {
  let result = '';
  for (let i = 0; i < length; i++) result += CHARS.charAt(Math.floor(Math.random() * CHARS.length));
  return result;
}

function statusTone(status: string) {
  const s = String(status || '').toLowerCase();
  if (/(success|approve|paid|complete|credit)/.test(s))
    return { color: GREEN_LIGHT, bg: MINT, border: '#BFE3CB' };
  if (/(reject|fail|cancel|declin)/.test(s))
    return { color: DANGER, bg: DANGER_SOFT, border: '#F5B5B0' };
  return { color: GOLD, bg: GOLD_TINT, border: GOLD_SOFT };
}

/* ───────────── Screen ───────────── */
export default function addtobank() {
  const router = useRouter();

  const [userPoints, setUserPoints] = useState('0.00');
  const [options, setOptions] = useState<Option[]>([]);
  const [minBalance, setMinBalance] = useState(0);

  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [searchText, setSearchText] = useState('');
  const [filterIdx, setFilterIdx] = useState(0);
  const [searchFocused, setSearchFocused] = useState(false);

  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [sheet, setSheet] = useState<{
    visible: boolean;
    type: 'warning' | 'error';
    title: string;
    message: string;
  }>({
    visible: false,
    type: 'error',
    title: '',
    message: '',
  });

  // refs so focus / debounce callbacks always see the latest values
  const searchRef = useRef('');
  const filterRef = useRef(0);
  const cursorRef = useRef<any>(null);
  const lastCursorRef = useRef<any>(null);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const reqId = useRef(0);
  const firstRun = useRef(true);

  const showSheet = (type: 'warning' | 'error', title: string, message: string) =>
    setSheet({ visible: true, type, title, message });
  const closeSheet = () => setSheet((s) => ({ ...s, visible: false }));

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(BACK_ROUTE as any);
  };

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : ''));
  }, []);

  /* ───── data loading (same endpoints as Wireholic) ───── */
  const loadTop = async (ids: { id: string; company_id: string }) => {
    // WASReadpointvalue -> redeem options + minimum balance, WASReadpointsinusers -> available points
    const [pv, pu] = await Promise.all([
      postForm('WASReadpointvalue', ids),
      postForm('WASReadpointsinusers', ids),
    ]);

    const cfg = Array.isArray(pv) ? pv[0] : null;
    if (cfg) {
      const pointVal = Number(cfg.point_value) || 0;
      const opts = [cfg.target1, cfg.target2, cfg.target3, cfg.target4, cfg.target5]
        .map((t) => Number(t) || 0)
        .filter((a) => a > 0)
        .map((a) => ({ amount: a, points: a * pointVal }));
      setOptions(opts);
      setMinBalance(Number(cfg.minimum_balnce) || 0);
    }

    const up = Array.isArray(pu) ? pu[0] : null;
    if (up && up.point != null) setUserPoints(String(up.point));
  };

  const loadHistory = async (ids: { id: string; company_id: string }) => {
    const my = ++reqId.current;
    const text = searchRef.current.trim();
    try {
      if (text) {
        // search mode: WASReadsearchtyperedeem returns the full list
        const res = await postForm('WASReadsearchtyperedeem', {
          id: ids.id,
          serach_box: text,
          input_value: FILTERS[filterRef.current].value,
          company_id: ids.company_id,
        });
        if (my !== reqId.current) return;
        setHistory(Array.isArray(res) ? res : []);
        cursorRef.current = null;
        hasMoreRef.current = false;
      } else {
        // default: WASReadpaymenthistory (first page), cursor comes back in result[1]
        const res = await postForm('WASReadpaymenthistory', { ...ids, page_next_cursor: 0 });
        if (my !== reqId.current) return;
        const list: HistoryItem[] = Array.isArray(res?.payment) ? res.payment : [];
        const next = res?.[1];
        setHistory(list);
        cursorRef.current = next ?? null;
        lastCursorRef.current = null;
        hasMoreRef.current = list.length > 0 && next != null && String(next) !== '';
      }
    } catch {
      if (my === reqId.current)
        showSheet(
          'error',
          'Connection Problem',
          'Unable to load history. Check your internet and pull down to retry.',
        );
    }
  };

  const refreshAll = async (initial = false) => {
    if (initial) setInitialLoading(true);
    const ids = await getIds();
    if (!ids) {
      router.replace(LOGIN_ROUTE as any);
      return;
    }
    try {
      await Promise.all([loadTop(ids), loadHistory(ids)]);
    } catch {
      showSheet(
        'error',
        'Connection Problem',
        'Unable to reach the server. Check your internet and pull down to retry.',
      );
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  };

  // load (and reload) every time the screen is focused, so points update after a payment
  useFocusEffect(
    useCallback(() => {
      refreshAll(true);
    }, []),
  );

  // debounce search / filter changes (Wireholic runs the search on change)
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const t = setTimeout(async () => {
      const ids = await getIds();
      if (ids) loadHistory(ids);
    }, 500);
    return () => clearTimeout(t);
  }, [searchText, filterIdx]);

  // infinite scroll: WASReadpaymenthistoryscroll
  const loadMore = async () => {
    if (loadingMoreRef.current || !hasMoreRef.current || searchRef.current.trim()) return;
    const cursor = cursorRef.current;
    if (cursor == null || String(cursor) === String(lastCursorRef.current)) return;
    const ids = await getIds();
    if (!ids) return;

    lastCursorRef.current = cursor;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await postForm('WASReadpaymenthistoryscroll', {
        id: ids.id,
        page_next_cursor: cursor,
        serach_box: '',
        input_value: FILTERS[filterRef.current].value,
        company_id: ids.company_id,
      });
      const list: HistoryItem[] = Array.isArray(res?.payment) ? res.payment : [];
      const next = res?.[1];
      if (list.length === 0) {
        hasMoreRef.current = false;
      } else {
        setHistory((prev) => [...prev, ...list]);
        cursorRef.current = next ?? null;
        hasMoreRef.current = next != null && String(next) !== '' && String(next) !== String(cursor);
      }
    } catch {
      lastCursorRef.current = null; // allow retry
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  /* ───── redeem (same checks and order as Wireholic send_request_payment) ───── */
  const onRedeem = async (opt: Option) => {
    const status = await AsyncStorage.getItem('status');
    const points = parseFloat(userPoints) || 0;

    if (status === '0') {
      showSheet('error', 'Error', 'Please Verify Your Account');
    } else if (points < minBalance) {
      showSheet('error', 'Error', `Please maintain balance should be more than ${minBalance}`);
    } else if (points >= opt.points) {
      const amt = randomString(3) + toBase64(String(opt.amount)) + randomString(4);
      await AsyncStorage.multiSet([
        ['requested_amount', amt],
        ['requested_point', String(opt.points)],
      ]);
      router.push(PAYMENT_ROUTE as any);
    } else {
      showSheet('error', 'Error', 'Insufficient Points');
    }
  };

  /* ───── UI pieces ───── */
  const header = (
    <View>
      {/* Title row */}
      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          <View style={styles.titleBar} />
          <View>
            <Text style={styles.eyebrow}>Your rewards</Text>
            <Text style={styles.title}>Add to Bank</Text>
          </View>
        </View>
        <TouchableOpacity activeOpacity={0.85} style={styles.backPill} onPress={goBack}>
          <Ionicons name="arrow-back" size={15} color={GREEN} />
          <Text style={styles.backPillText}>Back</Text>
        </TouchableOpacity>
      </View>

      {/* Balance card */}
      <View style={styles.balanceShadow}>
        <LinearGradient
          colors={[GREEN_LIGHT, GREEN_DEEP]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.balanceCard}
        >
          <View style={styles.balanceGlow} />
          <View style={styles.balanceTop}>
            <View style={styles.walletIcon}>
              <Ionicons name="wallet" size={20} color={GREEN_DEEP} />
            </View>
            <Text style={styles.balanceLabel}>AVAILABLE POINTS</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <Text style={styles.balanceValue}>{userPoints}</Text>
            <Text style={styles.balanceUnit}>PTS</Text>
          </View>
          {minBalance > 0 && (
            <Text style={styles.minText}>Minimum balance to maintain: {minBalance} pts</Text>
          )}
        </LinearGradient>
      </View>

      {/* Redeem options */}
      <View style={styles.sectionHead}>
        <View style={styles.sectionIcon}>
          <Ionicons name="gift-outline" size={14} color={GREEN_DEEP} />
        </View>
        <Text style={styles.sectionTitle}>Redeem Points</Text>
      </View>

      {options.length === 0 ? (
        <Text style={styles.emptyText}>No redeem options available.</Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingRight: 8, paddingBottom: 6 }}
        >
          {options.map((opt, i) => {
            const enough = (parseFloat(userPoints) || 0) >= opt.points;
            return (
              <View key={i} style={[styles.optCard, !enough && { opacity: 0.7 }]}>
                <View style={styles.optIcon}>
                  <Ionicons name="cash-outline" size={22} color={GREEN_LIGHT} />
                </View>
                <Text style={styles.optAmount}>₹{opt.amount}</Text>
                <Text style={styles.optSub}>Add to your account</Text>
                <TouchableOpacity
                  activeOpacity={0.88}
                  onPress={() => onRedeem(opt)}
                  style={styles.optBtnWrap}
                >
                  {enough ? (
                    <LinearGradient
                      colors={[GREEN_LIGHT, GREEN_DEEP]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.optBtn}
                    >
                      <Text style={styles.optBtnText}>{opt.points} Points</Text>
                    </LinearGradient>
                  ) : (
                    <View style={[styles.optBtn, styles.optBtnOff]}>
                      <Text style={[styles.optBtnText, { color: TEXT_MUTED }]}>{opt.points} Points</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* History header + filters */}
      <View style={styles.historyHead}>
        <View style={styles.sectionHeadInline}>
          <View style={styles.sectionIcon}>
            <Ionicons name="time-outline" size={14} color={GREEN_DEEP} />
          </View>
          <Text style={styles.sectionTitle}>History</Text>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{history.length} entries</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
        {FILTERS.map((f, i) => {
          const active = filterIdx === i;
          return (
            <TouchableOpacity
              key={f.value + f.label}
              activeOpacity={0.85}
              style={styles.chipOuter}
              onPress={() => {
                filterRef.current = i;
                setFilterIdx(i);
              }}
            >
              {active ? (
                <LinearGradient
                  colors={[GREEN_LIGHT, GREEN_DEEP]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.chip}
                >
                  <Text style={[styles.chipText, { color: '#FFFFFF' }]}>{f.label}</Text>
                </LinearGradient>
              ) : (
                <View style={[styles.chip, styles.chipIdle]}>
                  <Text style={styles.chipText}>{f.label}</Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={[styles.searchBox, searchFocused && styles.searchBoxFocus]}>
        <Ionicons name="search" size={16} color={searchFocused ? GREEN_LIGHT : GOLD} />
        <TextInput
          style={styles.searchInput}
          placeholder={FILTERS[filterIdx].placeholder}
          placeholderTextColor="#9AA79E"
          value={searchText}
          onChangeText={(t) => {
            searchRef.current = t;
            setSearchText(t);
          }}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          returnKeyType="search"
          autoCapitalize="none"
          selectionColor={GREEN_LIGHT}
        />
        {searchText.length > 0 && (
          <TouchableOpacity
            hitSlop={10}
            onPress={() => {
              searchRef.current = '';
              setSearchText('');
            }}
          >
            <Ionicons name="close-circle" size={18} color={TEXT_MUTED} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const renderItem = ({ item }: { item: HistoryItem }) => {
    const tone = statusTone(item.status);
    return (
      <View style={styles.hCard}>
        <View style={styles.hIcon}>
          <Ionicons name="business-outline" size={20} color={GREEN_LIGHT} />
        </View>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.hTitle} numberOfLines={1}>
            Transfer To: {item.payment_mode}
          </Text>
          <Text style={styles.hSub} numberOfLines={1}>
            Txn: {item.user_transaction_id}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 8 }}>
            <View style={[styles.tag, { backgroundColor: tone.bg, borderColor: tone.border }]}>
              <Text style={[styles.tagText, { color: tone.color }]}>
                {String(item.status || '').toUpperCase()}
              </Text>
            </View>
            <Text style={styles.hDate} numberOfLines={1}>
              {item.date}
            </Text>
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.hAmount}>₹{item.amount}</Text>
          <Text style={styles.hPts}>{item.point_value} PTS</Text>
        </View>
      </View>
    );
  };

  const sheetIsError = sheet.type === 'error';
  const sheetColor = sheetIsError ? DANGER : GOLD;

  /* ───── Render ───── */
  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* Soft glows behind the content */}
      <View pointerEvents="none" style={styles.glowGold} />
      <View pointerEvents="none" style={styles.glowGreen} />

      {/* Navbar (menu, company name, notifications, logout) */}
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      {initialLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={GREEN_LIGHT} size="large" />
        </View>
      ) : (
        <FlatList
          data={history}
          keyExtractor={(item, i) => `${i}-${item.user_transaction_id}`}
          renderItem={renderItem}
          ListHeaderComponent={header}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="receipt-outline" size={28} color={GOLD_SOFT} />
              <Text style={styles.emptyText}>No Data Found..</Text>
            </View>
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color={GREEN_LIGHT} style={{ marginVertical: 16 }} />
            ) : (
              <View style={{ height: 24 }} />
            )
          }
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 20, paddingBottom: 20 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                refreshAll();
              }}
              tintColor={GREEN_LIGHT}
              colors={[GREEN_LIGHT]}
            />
          }
        />
      )}

      {/* ───── Side drawer ───── */}
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* ───── Bottom sheet message ───── */}
      <Modal visible={sheet.visible} transparent animationType="slide" onRequestClose={closeSheet}>
        <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={closeSheet}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View
              style={[
                styles.sheetIcon,
                {
                  backgroundColor: sheetIsError ? DANGER_SOFT : GOLD_TINT,
                  borderColor: `${sheetColor}55`,
                },
              ]}
            >
              <Ionicons name={sheetIsError ? 'close-circle' : 'warning'} size={30} color={sheetColor} />
            </View>
            <Text style={styles.sheetTitle}>{sheet.title}</Text>
            <Text style={styles.sheetMsg}>{sheet.message}</Text>
            <TouchableOpacity
              style={[styles.sheetBtn, { backgroundColor: sheetIsError ? DANGER : GREEN_LIGHT }]}
              activeOpacity={0.85}
              onPress={closeSheet}
            >
              <Text style={styles.sheetBtnText}>Got It</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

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

  /* Title */
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  titleLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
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

  /* Balance card */
  balanceShadow: {
    borderRadius: 24,
    marginBottom: 24,
    shadowColor: GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
  balanceCard: {
    borderRadius: 24,
    padding: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(233,200,107,0.35)',
  },
  balanceGlow: {
    position: 'absolute',
    top: -50,
    right: -40,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(233,200,107,0.16)',
  },
  balanceTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  walletIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: GOLD_BTN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  balanceLabel: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
  },
  balanceValue: { color: GOLD_BTN, fontSize: 44, fontWeight: '900' },
  balanceUnit: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', marginLeft: 8, marginBottom: 9 },
  minText: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 6 },

  /* Section heads */
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  sectionHeadInline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  sectionTitle: { color: GREEN, fontSize: 18, fontWeight: '800' },

  emptyBox: { alignItems: 'center', paddingVertical: 20, gap: 6 },
  emptyText: { color: TEXT_MUTED, fontSize: 13, textAlign: 'center', paddingVertical: 6 },

  /* Redeem option cards */
  optCard: {
    width: 150,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
    marginRight: 12,
    alignItems: 'center',
    shadowColor: '#5A4510',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  optIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: MINT,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  optAmount: { color: GREEN, fontSize: 22, fontWeight: '900' },
  optSub: { color: TEXT_MUTED, fontSize: 11, marginTop: 2, marginBottom: 12, textAlign: 'center' },
  optBtnWrap: { alignSelf: 'stretch' },
  optBtn: {
    borderRadius: 50,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optBtnOff: { backgroundColor: CREAM, borderWidth: 1.5, borderColor: BORDER },
  optBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },

  /* History header + filters */
  historyHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 12,
  },
  countBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: MINT,
  },
  countText: { color: GREEN, fontSize: 11, fontWeight: '800' },

  chipOuter: { marginRight: 8 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipIdle: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  chipText: { color: TEXT_DARK, fontSize: 12, fontWeight: '800' },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 50,
    borderWidth: 1.5,
    borderColor: BORDER,
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  searchBoxFocus: { borderColor: GREEN_LIGHT },
  searchInput: { flex: 1, color: TEXT_DARK, fontSize: 13.5, fontWeight: '600', paddingVertical: 11 },

  /* History rows */
  hCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginBottom: 10,
    shadowColor: '#5A4510',
    shadowOpacity: 0.07,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  hIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: MINT,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  hTitle: { color: TEXT_DARK, fontSize: 13.5, fontWeight: '800' },
  hSub: { color: TEXT_MUTED, fontSize: 11, marginTop: 2 },
  hDate: { color: TEXT_MUTED, fontSize: 10, flexShrink: 1 },
  hAmount: { color: GREEN, fontSize: 17, fontWeight: '900' },
  hPts: { color: TEXT_MUTED, fontSize: 10.5, fontWeight: '700', marginTop: 2 },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, borderWidth: 1 },
  tagText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },

  /* Bottom sheet */
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 34,
    alignItems: 'center',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: BORDER,
    marginBottom: 18,
  },
  sheetIcon: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    borderWidth: 1,
  },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: GREEN, marginBottom: 6, textAlign: 'center' },
  sheetMsg: {
    fontSize: 13.5,
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
    paddingHorizontal: 12,
  },
  sheetBtn: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 16,
  },
  sheetBtnText: { fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' },
});