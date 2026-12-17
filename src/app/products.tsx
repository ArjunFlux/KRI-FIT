// src/app/products.tsx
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
    Keyboard,
    RefreshControl,
    StatusBar,
    StyleProp,
    StyleSheet,
    Text,
    TextInput,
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
const TRACK = '#EFE3B6';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (same as Gentech) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const COMING_SOON = `${IMG_BASE}image_coming_soon.jpeg`;
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id

const toForm = (obj: Record<string, string>) =>
  Object.keys(obj)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&');

// Empty / non-JSON responses become 0 ("no data")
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
    if (!text) {
      console.log(`[${fn}] empty response (HTTP ${res.status}) | body sent: ${body}`);
      return 0;
    }
    try {
      return JSON.parse(text);
    } catch {
      console.log(`[${fn}] not JSON (HTTP ${res.status}):`, text.slice(0, 300));
      return 0;
    }
  } finally {
    clearTimeout(timer);
  }
}

/* ───────────── Types / mapping ───────────── */
type Product = { id: string; name: string; points: string; image: string };
type ViewMode = 'grid' | 'list';

const num = (v: any) => (v == null || v == 0 ? '0' : String(v));

// Points by user type (same as our_product.js: defultfunction / scrollfunction)
function listPoints(p: any, userType: string): string {
  switch (parseInt(userType, 10)) {
    case 1: return num(p.electrician_points);
    case 2: return num(p.retailer_point);
    case 3: return num(p.dealer_point);
    case 4: return num(p.distributor_point);
    default: return '0';
  }
}

// Points in search results (same as searchproductname)
function searchPoints(p: any, userType: string): string {
  if (parseInt(userType, 10) === 1) {
    return p.electrician_points == null ? '0' : String(p.electrician_points);
  }
  return p.product_points == null ? '0' : String(p.product_points);
}

function mapProduct(p: any, i: number, points: string): Product {
  return {
    id: p.id != null ? String(p.id) : `${p.product_name}_${i}`,
    name: String(p.product_name ?? ''),
    points,
    image:
      p.product_image_1 == null
        ? COMING_SOON
        : encodeURI(`${IMG_BASE}product/${p.product_image_1}`),
  };
}

/* ───────────── UI helpers ───────────── */
// Fade + slide-up entrance for each card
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
function SkeletonGrid({ mode }: { mode: ViewMode }) {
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
      {Array.from({ length: 6 }).map((_, i) =>
        mode === 'grid' ? (
          <View key={i} style={styles.skelCard}>
            <View style={styles.skelImg} />
            <View style={styles.skelLineLong} />
            <View style={styles.skelLineShort} />
          </View>
        ) : (
          <View key={i} style={styles.skelRow}>
            <View style={styles.skelThumb} />
            <View style={{ flex: 1, marginHorizontal: 12 }}>
              <View style={styles.skelLineLong} />
              <View style={styles.skelLineShort} />
            </View>
            <View style={styles.skelPill} />
          </View>
        ),
      )}
    </Animated.View>
  );
}

/* ───────────── Screen ───────────── */
export default function ProductsScreen() {
  const router = useRouter();

  const [ready, setReady] = useState<boolean>(false);
  const [userName, setUserName] = useState<string>('');
  const [items, setItems] = useState<Product[]>([]);
  const [loadingFirst, setLoadingFirst] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [message, setMessage] = useState<string>('');
  const [query, setQuery] = useState<string>('');
  const [activeTerm, setActiveTerm] = useState<string>(''); // term currently shown
  const [mode, setMode] = useState<ViewMode>('grid');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [searchFocused, setSearchFocused] = useState<boolean>(false);

  const session = useRef({ id: '', companyId: '', userType: '' });
  const renderedIds = useRef<Set<string>>(new Set()); // rendered_product_ids
  const cursorRef = useRef<string | null>(null);
  const lastCursorRef = useRef<string | null>('0');
  const busyRef = useRef<boolean>(false);
  const searchMode = useRef<boolean>(false);
  const reqId = useRef<number>(0); // ignore stale responses

  const pushUnique = (list: Product[]) => {
    const fresh: Product[] = [];
    list.forEach((p) => {
      if (renderedIds.current.has(p.id)) return;
      renderedIds.current.add(p.id);
      fresh.push(p);
    });
    return fresh;
  };

  /* ───── WASappreadproductDesOrder (first page) ───── */
  const loadFirstPage = useCallback(async () => {
    const my = ++reqId.current;
    searchMode.current = false;
    setActiveTerm('');
    const { id, companyId, userType } = session.current;
    renderedIds.current = new Set();
    cursorRef.current = null;
    lastCursorRef.current = '0';
    setMessage('');

    try {
      const r = await postForm(
        'WASappreadproductDesOrder',
        toForm({ id, page_next_cursor: '0', company_id: companyId, user_type: userType }),
      );
      if (my !== reqId.current) return;
      if (r != 0 && r && Array.isArray(r.main)) {
        const list = r.main.map((p: any, i: number) => mapProduct(p, i, listPoints(p, userType)));
        setItems(pushUnique(list));
        const next = r.next_cursor != null ? r.next_cursor : r[1];
        cursorRef.current = next != null ? String(next) : null;
        if (r.main.length === 0) setMessage('No Product Found');
      } else {
        setItems([]);
        setMessage('No Product Found');
      }
    } catch (e) {
      if (my !== reqId.current) return;
      console.log('Products error:', e);
      setItems([]);
      setMessage('Something went wrong');
    }
  }, []);

  /* ───── WASappreadproductDesOrder (next pages) ───── */
  const loadMore = useCallback(async () => {
    if (searchMode.current) return;
    const cursor = cursorRef.current;
    if (cursor == null || cursor === lastCursorRef.current || busyRef.current) return;

    busyRef.current = true;
    lastCursorRef.current = cursor;
    setLoadingMore(true);

    const my = reqId.current;
    const { id, companyId, userType } = session.current;
    try {
      const r = await postForm(
        'WASappreadproductDesOrder',
        toForm({ id, page_next_cursor: cursor, company_id: companyId, user_type: userType }),
      );
      if (my !== reqId.current) return;
      if (r != 0 && r && Array.isArray(r.main)) {
        const list = r.main.map((p: any, i: number) => mapProduct(p, i, listPoints(p, userType)));
        const fresh = pushUnique(list);
        setItems((prev) => [...prev, ...fresh]);
        const next = r.next_cursor != null ? r.next_cursor : r[1];
        cursorRef.current = next != null ? String(next) : null;
      } else {
        cursorRef.current = null;
      }
    } catch (e) {
      console.log('Products scroll error:', e);
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  }, []);

  /* ───── WASappreadproductname (search) ───── */
  const runSearch = useCallback(
    async (text?: string) => {
      const term = (text ?? query).trim();
      Keyboard.dismiss();

      if (term === '') {
        setLoadingFirst(true);
        await loadFirstPage();
        setLoadingFirst(false);
        return;
      }

      const my = ++reqId.current;
      searchMode.current = true;
      setActiveTerm(term);
      setLoadingFirst(true);
      setMessage('');
      const { id, companyId, userType } = session.current;
      renderedIds.current = new Set();

      try {
        const r = await postForm(
          'WASappreadproductname',
          toForm({ id, search_name: term, company_id: companyId }),
        );
        if (my !== reqId.current) return;
        if (r != 0 && r && Array.isArray(r.main) && r.main.length > 0) {
          const list = r.main.map((p: any, i: number) =>
            mapProduct(p, i, searchPoints(p, userType)),
          );
          setItems(pushUnique(list));
        } else {
          setItems([]);
          setMessage('No Product Found');
        }
      } catch (e) {
        if (my !== reqId.current) return;
        console.log('Product search error:', e);
        setItems([]);
        setMessage('Something went wrong');
      } finally {
        if (my === reqId.current) setLoadingFirst(false);
      }
    },
    [query, loadFirstPage],
  );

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
      const userType = (await AsyncStorage.getItem('user_type')) ?? '';
      const storedName = (await AsyncStorage.getItem('name')) ?? '';
      session.current = { id, companyId, userType };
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

  const onChangeText = (t: string) => {
    setQuery(t);
    if (t === '' && searchMode.current) runSearch('');
  };

  const clearSearch = () => {
    setQuery('');
    if (searchMode.current) runSearch('');
  };

  const onRefresh = async () => {
    setRefreshing(true);
    if (searchMode.current && query.trim() !== '') await runSearch();
    else await loadFirstPage();
    setRefreshing(false);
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

  /* ───── Cards ───── */
  const renderItem = ({ item, index }: { item: Product; index: number }) => {
    if (mode === 'list') {
      return (
        <FadeIn index={index} style={styles.rowWrap}>
          <View style={styles.rowCard}>
            <View style={styles.rowAccent} />
            <Image source={{ uri: item.image }} style={styles.rowImg} resizeMode="cover" />
            <View style={styles.rowInfo}>
              <Text style={styles.rowName} numberOfLines={2}>{item.name}</Text>
              <View style={styles.rowChip}>
                <Text style={styles.rowChipText}>Reward points</Text>
              </View>
            </View>
            <View style={styles.rowPts}>
              <Ionicons name="diamond" size={11} color={GREEN_DEEP} />
              <Text style={styles.rowPtsValue}>{item.points}</Text>
            </View>
          </View>
        </FadeIn>
      );
    }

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
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.cardName} numberOfLines={2}>{item.name}</Text>
            <View style={styles.cardFoot}>
              <View style={styles.dot} />
              <Text style={styles.cardSub}>Reward points</Text>
            </View>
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
      <Navbar onMenuPress={() => { Keyboard.dismiss(); setSidebarOpen(true); }} />

      {/* Title block */}
      <View style={styles.headWrap}>
        <View style={styles.titleRow}>
          <View style={styles.titleLeft}>
            <View style={styles.titleBar} />
            <View>
              <Text style={styles.eyebrow}>Catalogue</Text>
              <Text style={styles.title}>Our Products</Text>
            </View>
          </View>
          <View style={styles.titleActions}>
            {/* Grid / list toggle */}
            <TouchableOpacity
              style={styles.viewBtn}
              activeOpacity={0.8}
              onPress={() => setMode((m) => (m === 'grid' ? 'list' : 'grid'))}
            >
              <Ionicons
                name={mode === 'grid' ? 'list-outline' : 'grid-outline'}
                size={18}
                color={GREEN}
              />
            </TouchableOpacity>
            <View style={styles.countPill}>
              <Text style={styles.countValue}>{items.length}</Text>
              <Text style={styles.countLabel}>items</Text>
            </View>
          </View>
        </View>

        {/* Search */}
        <View style={styles.searchRow}>
          <View style={[styles.searchBox, searchFocused && styles.searchBoxFocused]}>
            <Ionicons name="search-outline" size={17} color={GREEN_LIGHT} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search products..."
              placeholderTextColor="#A8A38A"
              value={query}
              onChangeText={onChangeText}
              returnKeyType="search"
              onSubmitEditing={() => runSearch()}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              autoCorrect={false}
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={clearSearch} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={TEXT_MUTED} />
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity activeOpacity={0.85} onPress={() => runSearch()} style={styles.searchBtnWrap}>
            <LinearGradient
              colors={[GREEN_LIGHT, GREEN_DEEP]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.searchBtn}
            >
              <Ionicons name="arrow-forward" size={20} color={GOLD_BTN} />
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {/* What's being shown */}
        <View style={styles.metaRow}>
          <View style={styles.metaDot} />
          <Text style={styles.metaText} numberOfLines={1}>
            {activeTerm ? `Results for “${activeTerm}”` : 'All products'}
          </Text>
          {activeTerm !== '' && (
            <TouchableOpacity onPress={clearSearch} style={styles.metaClear} activeOpacity={0.8}>
              <Text style={styles.metaClearText}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <FlatList
        key={mode} // numColumns can't change on the fly, so remount when the view changes
        data={items}
        keyExtractor={(it) => it.id}
        renderItem={renderItem}
        numColumns={mode === 'grid' ? 2 : 1}
        columnWrapperStyle={mode === 'grid' ? styles.columns : undefined}
        ListEmptyComponent={
          loadingFirst ? (
            <SkeletonGrid mode={mode} />
          ) : (
            <View style={styles.emptyWrap}>
              <View style={styles.emptyHalo}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="cube-outline" size={30} color={GREEN_LIGHT} />
                </View>
              </View>
              <Text style={styles.emptyTitle}>{message || 'No Product Found'}</Text>
              <Text style={styles.emptySub}>
                {activeTerm !== '' ? 'Try a different name or clear the search.' : 'Pull down to refresh.'}
              </Text>
              {activeTerm !== '' && (
                <TouchableOpacity style={styles.emptyBtn} activeOpacity={0.8} onPress={clearSearch}>
                  <Text style={styles.emptyBtnText}>Clear search</Text>
                </TouchableOpacity>
              )}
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
        keyboardShouldPersistTaps="handled"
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

  /* Title block */
  headWrap: { paddingHorizontal: 18, paddingTop: 20 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  titleLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titleBar: { width: 5, height: 44, borderRadius: 3, backgroundColor: GOLD_BTN },
  eyebrow: { fontSize: 13, fontWeight: '600', color: TEXT_MUTED },
  title: { fontSize: 28, fontWeight: '800', color: GREEN, marginTop: 1, letterSpacing: 0.3 },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  viewBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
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
  countLabel: { fontSize: 11, color: GREEN, fontWeight: '700' },

  /* Search */
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 50,
    paddingHorizontal: 16,
    borderRadius: 25,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  searchBoxFocused: { borderColor: GOLD_BTN },
  searchInput: { flex: 1, fontSize: 14, color: TEXT_DARK, paddingVertical: 0 },
  searchBtnWrap: {
    borderRadius: 25,
    shadowColor: GREEN,
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  searchBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    marginBottom: 10,
  },
  metaDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: GOLD },
  metaText: { flex: 1, fontSize: 12, fontWeight: '700', color: TEXT_MUTED },
  metaClear: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#F7EBC4',
  },
  metaClearText: { fontSize: 11, fontWeight: '800', color: '#7A5F14' },

  /* List container */
  listContent: { paddingHorizontal: 18, paddingBottom: 40 },
  columns: { justifyContent: 'space-between' },

  /* Grid card */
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
  cardBody: { padding: 12 },
  cardName: { fontSize: 13, fontWeight: '800', color: TEXT_DARK, minHeight: 34, lineHeight: 17 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: GREEN_LIGHT },
  cardSub: { fontSize: 10.5, fontWeight: '600', color: TEXT_MUTED },

  /* List row */
  rowWrap: { width: '100%', marginBottom: 12 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingRight: 10,
    paddingLeft: 16,
    borderRadius: 20,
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
  rowAccent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: GOLD_BTN,
  },
  rowImg: {
    width: 68,
    height: 68,
    borderRadius: 16,
    backgroundColor: '#F8F5EA',
    borderWidth: 2,
    borderColor: GOLD_SOFT,
  },
  rowInfo: { flex: 1, marginHorizontal: 12 },
  rowName: { fontSize: 13.5, fontWeight: '800', color: TEXT_DARK, lineHeight: 18 },
  rowChip: {
    alignSelf: 'flex-start',
    marginTop: 5,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  rowChipText: { fontSize: 10, fontWeight: '700', color: '#7A5F14' },
  rowPts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: GOLD_BTN,
  },
  rowPtsValue: { fontSize: 15, fontWeight: '800', color: GREEN_DEEP },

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
  skelImg: { height: 110, borderRadius: 14, backgroundColor: TRACK },
  skelRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    height: 88,
    paddingHorizontal: 12,
    borderRadius: 20,
    marginBottom: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  skelThumb: { width: 62, height: 62, borderRadius: 16, backgroundColor: TRACK },
  skelLineLong: { height: 12, width: '80%', borderRadius: 6, marginTop: 12, backgroundColor: TRACK },
  skelLineShort: { height: 10, width: '50%', borderRadius: 5, marginTop: 8, backgroundColor: '#F5EDCB' },
  skelPill: { width: 54, height: 30, borderRadius: 12, backgroundColor: TRACK },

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
  emptyBtn: {
    marginTop: 16,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  emptyBtnText: { fontSize: 13, fontWeight: '800', color: GREEN },
});