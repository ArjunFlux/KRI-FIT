// src/app/catalogue.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    FlatList,
    Image,
    Linking,
    RefreshControl,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import Navbar from './components/navbar';
import Sidebar from './components/sidebar';

/* ───────── Theme (KRI-FIT) ───────── */
const GREEN = '#0F5A2E';
const GREEN_LIGHT = '#17773F';
const GREEN_DEEP = '#0A4024';
const GOLD_BTN = '#E9C86B';
const BORDER = '#EADFBF';
const TEXT_DARK = '#1F2A22';
const TEXT_MUTED = '#6B7A6F';
const MINT = '#DDF2E5';
const DANGER = '#DC2626';
const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (same as Gentech catalogue) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const COMING_SOON = `${IMG_BASE}image_coming_soon.jpeg`;
const PAGE_SIZE = 10;
const COMPANY_ID = '40'; // KRI-FIT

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

type CatalogueItem = { key: string; id: string; name: string; image: string; pdf: string };
type ToastData = { type: 'success' | 'error' | 'info'; title: string; message: string };

function mapItem(c: any, i: number): CatalogueItem {
  const img = str(c.pdf_img).trim();
  const noImg = img === '' || img === 'null';
  return {
    key: `${str(c.id)}-${i}`,
    id: str(c.id),
    name: str(c.cat_name),
    image: noImg ? COMING_SOON : encodeURI(`${IMG_BASE}Catalogue/images/${c.pdf_img}`),
    pdf: str(c.cat_pdf),
  };
}

export default function CatalogueScreen() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [loadingFirst, setLoadingFirst] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);

  const userId = useRef('');
  const cursorRef = useRef<string | null>(null);
  const lastCursorRef = useRef<string | null>(null);
  const busyRef = useRef(false);

  /* ───── Toast ───── */
  const toastAnim = useRef(new Animated.Value(0)).current;

  const showToast = useCallback((type: ToastData['type'], title: string, message: string) => {
    setToast({ type, title, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    toastAnim.setValue(0);
    const anim = Animated.sequence([
      Animated.spring(toastAnim, { toValue: 1, friction: 8, useNativeDriver: true }),
      Animated.delay(3000),
      Animated.timing(toastAnim, { toValue: 0, duration: 250, useNativeDriver: true }),
    ]);
    anim.start(({ finished }) => finished && setToast(null));
    return () => anim.stop();
  }, [toast]);

  /* ───── WASappreadcatalogue ───── */
  const fetchPage = (cursor: string) =>
    postForm(
      'WASappreadcatalogue',
      toForm({ id: userId.current, page_next_cursor: cursor, company_id: COMPANY_ID }),
    );

  const saveCursor = (r: any) => {
    const next = r[1];
    cursorRef.current = r.main.length >= PAGE_SIZE && next && next != '0' ? String(next) : null;
  };

  const loadFirstPage = useCallback(async () => {
    cursorRef.current = null;
    lastCursorRef.current = null;
    busyRef.current = true;
    try {
      const r = await fetchPage('0');
      if (r != 0 && r && Array.isArray(r.main) && r.main.length > 0) {
        setItems(r.main.map((c: any, i: number) => mapItem(c, i)));
        saveCursor(r);
      } else {
        setItems([]);
      }
    } catch (e) {
      console.log('Catalogue error:', e);
      setItems([]);
      showToast('error', 'Connection error', 'Unable to load catalogues. Pull down to retry.');
    } finally {
      busyRef.current = false;
    }
  }, [showToast]);

  const loadMore = async () => {
    const cursor = cursorRef.current;
    if (busyRef.current || cursor == null || cursor === lastCursorRef.current) return;

    busyRef.current = true;
    lastCursorRef.current = cursor;
    setLoadingMore(true);
    try {
      const r = await fetchPage(cursor);
      if (r != 0 && r && Array.isArray(r.main) && r.main.length > 0) {
        setItems((prev) => {
          const ids = new Set(prev.map((p) => p.id));
          const fresh = r.main
            .map((c: any, i: number) => mapItem(c, prev.length + i))
            .filter((c: CatalogueItem) => !c.id || !ids.has(c.id));
          return [...prev, ...fresh];
        });
        saveCursor(r);
      } else {
        cursorRef.current = null;
      }
    } catch (e) {
      console.log('Catalogue scroll error:', e);
      lastCursorRef.current = null; // allow retry
      showToast('error', 'Connection error', 'Unable to load more catalogues.');
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  };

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

  const download = async (item: CatalogueItem) => {
    const name = item.pdf.trim();
    if (!name || name === 'null' || name === 'undefined') {
      showToast('info', 'Not available', 'Catalogue file is not available for download.');
      return;
    }
    const url = /^https?:\/\//.test(name) ? name : `${IMG_BASE}Catalogue/${name}`;
    try {
      await Linking.openURL(encodeURI(url));
      showToast('success', 'Opening catalogue', 'Your download is starting...');
    } catch (e) {
      console.log('Open catalogue error:', e);
      showToast('error', 'Not available', 'Catalogue file is not available for download.');
    }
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

  const ListHeader = (
    <View style={styles.titleRow}>
      <View style={styles.titleBar} />
      <View style={{ flex: 1 }}>
        <Text style={styles.eyebrow}>Browse and download</Text>
        <Text style={styles.title}>Catalogue</Text>
      </View>
      <View style={styles.countPill}>
        <Text style={styles.countValue}>{items.length}</Text>
        <Text style={styles.countLabel}>files</Text>
      </View>
    </View>
  );

  const renderItem = ({ item }: { item: CatalogueItem }) => (
    <View style={styles.card}>
      <View style={styles.imgWrap}>
        <Image source={{ uri: item.image }} style={styles.img} resizeMode="contain" />
        <View style={styles.pdfBadge}>
          <Ionicons name="document-text" size={11} color={GREEN_DEEP} />
          <Text style={styles.pdfText}>PDF</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardName} numberOfLines={2}>{item.name}</Text>
        <TouchableOpacity activeOpacity={0.85} onPress={() => download(item)}>
          <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} style={styles.downloadBtn}>
            <Ionicons name="download-outline" size={16} color={GOLD_BTN} />
            <Text style={styles.downloadText}>Download</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <View pointerEvents="none" style={styles.glowGold} />
      <View pointerEvents="none" style={styles.glowGreen} />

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
            <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} />
          ) : (
            <View style={styles.emptyWrap}>
              <View style={styles.emptyIcon}>
                <Ionicons name="document-outline" size={30} color={GREEN_LIGHT} />
              </View>
              <Text style={styles.emptyTitle}>No catalogues found</Text>
              <Text style={styles.emptySub}>Pull down to check again.</Text>
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? <ActivityIndicator color={GREEN} style={{ marginVertical: 16 }} /> : undefined
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {toast && (
        <Animated.View
          style={[
            styles.toast,
            {
              borderLeftColor: toast.type === 'error' ? DANGER : toast.type === 'info' ? GOLD_BTN : GREEN,
              opacity: toastAnim,
              transform: [
                { translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) },
              ],
            },
          ]}
        >
          <Text style={styles.toastTitle}>{toast.title}</Text>
          <Text style={styles.toastMsg}>{toast.message}</Text>
        </Animated.View>
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  glowGold: {
    position: 'absolute', top: 120, right: -100, width: 240, height: 240,
    borderRadius: 120, backgroundColor: 'rgba(233,200,107,0.22)',
  },
  glowGreen: {
    position: 'absolute', bottom: 80, left: -110, width: 260, height: 260,
    borderRadius: 130, backgroundColor: 'rgba(23,119,63,0.07)',
  },
  listContent: { paddingHorizontal: 18, paddingBottom: 40 },
  columns: { justifyContent: 'space-between' },

  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, marginBottom: 18 },
  titleBar: { width: 5, height: 44, borderRadius: 3, backgroundColor: GOLD_BTN },
  eyebrow: { fontSize: 13, fontWeight: '600', color: TEXT_MUTED },
  title: { fontSize: 30, fontWeight: '800', color: GREEN },
  countPill: {
    flexDirection: 'row', alignItems: 'baseline', gap: 5,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: MINT,
  },
  countValue: { fontSize: 15, fontWeight: '800', color: GREEN },
  countLabel: { fontSize: 11, fontWeight: '700', color: GREEN },

  card: {
    width: '48.5%', marginBottom: 14, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: BORDER, shadowColor: '#5A4510', shadowOpacity: 0.08,
    shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  imgWrap: {
    height: 140, padding: 10, backgroundColor: '#F8F5EA',
    borderTopLeftRadius: 19, borderTopRightRadius: 19,
  },
  img: { width: '100%', height: '100%' },
  pdfBadge: {
    position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: GOLD_BTN,
  },
  pdfText: { fontSize: 10, fontWeight: '800', color: GREEN_DEEP },
  cardBody: { padding: 12 },
  cardName: {
    fontSize: 13.5, lineHeight: 18, minHeight: 36, marginBottom: 10,
    fontWeight: '800', color: TEXT_DARK,
  },
  downloadBtn: {
    height: 40, borderRadius: 20, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  downloadText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },

  emptyWrap: { alignItems: 'center', marginTop: 40 },
  emptyIcon: {
    width: 72, height: 72, borderRadius: 36, alignItems: 'center',
    justifyContent: 'center', backgroundColor: MINT, marginBottom: 12,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: GREEN },
  emptySub: { fontSize: 12.5, color: TEXT_MUTED, marginTop: 4 },

  toast: {
    position: 'absolute', left: 16, right: 16, bottom: 28, padding: 14, borderRadius: 14,
    backgroundColor: '#FFFFFF', borderLeftWidth: 4, shadowColor: '#000', shadowOpacity: 0.18,
    shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  toastTitle: { fontSize: 14, fontWeight: '800', color: TEXT_DARK },
  toastMsg: { fontSize: 12, color: TEXT_MUTED, marginTop: 2 },
});