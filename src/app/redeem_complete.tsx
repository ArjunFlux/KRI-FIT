// src/app/redeem_complete.tsx  (KRI-FIT)  – "Complete" tab of the redeem status screens
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, FlatList, Image, Modal, RefreshControl, ScrollView, StatusBar, StyleSheet,
    Text, TouchableOpacity, View,
} from 'react-native';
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

/* ───────── Backend (same as Gentech redeem complete) ───────── */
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

type Reward = { id: number | string; name: string; gift_img: string; gift_points: number | string };
type Details = { company_name: string; tracking_id: string; recieved_date: string; remark: string };

const getSession = async () => {
  const id = (await AsyncStorage.getItem('id')) ?? '';
  const stored = await AsyncStorage.getItem('company_id');
  const company_id = stored && stored !== 'null' ? stored : DEFAULT_COMPANY_ID;
  return { id, company_id };
};

async function postJson(fn: string, body: string): Promise<any> {
  const res = await fetch(`${API}?f=${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const text = (await res.text()).trim();
  if (!text) return 0;
  try {
    return JSON.parse(text);
  } catch {
    return 0;
  }
}

// accepts { complete: [...] } or a plain array
const extractList = (result: any): Reward[] | null => {
  if (result && result != 0 && result != '0' && Array.isArray(result.complete)) return result.complete;
  if (Array.isArray(result)) return result;
  return null;
};

// next page cursor is in result[1]; ignore it if it is a reward object
const nextCursor = (result: any): string | null => {
  const c = result?.[1];
  return c && typeof c !== 'object' ? String(c) : null;
};

const fetchPage = async (cursor: string) => {
  const { id, company_id } = await getSession();
  return postJson('WASappreadcompletestts', new URLSearchParams({ id, company_id, page_next_cursor: cursor }).toString());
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
      <Ionicons name="checkmark-circle" size={120} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '34%', right: -24 }]} />
      <Ionicons name="gift" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10, transform: [{ rotate: '-12deg' }] }]} />
      <Ionicons name="cube" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 120, right: 90, transform: [{ rotate: '18deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '62%', left: 30 }]} />
    </View>
  );
}

function Field({ label, value }: { label: string; value?: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <View style={s.fieldBox}>
        <Text style={s.fieldValue}>{value && value.length ? value : '-'}</Text>
      </View>
    </View>
  );
}

/* ───────── Screen ───────── */
export default function RedeemCompleteScreen() {
  const router = useRouter();

  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failedImgs, setFailedImgs] = useState<Record<string, boolean>>({});
  const [loadingMore, setLoadingMore] = useState(false);

  // pagination
  const cursorRef = useRef<string | null>(null);
  const lastRef = useRef('0');
  const busyRef = useRef(false);
  const requestRef = useRef(0); // drops replies that arrive after a reload

  const [modalVisible, setModalVisible] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [details, setDetails] = useState<Details | null>(null);

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : 'User'));
  }, []);

  /* ───── WASappreadcompletestts (first page) ───── */
  const loadFirstPage = useCallback(async (silent = false) => {
    const request = ++requestRef.current;
    if (!silent) setLoading(true);
    setLoadingMore(false);
    busyRef.current = true;
    cursorRef.current = null;
    lastRef.current = '0';
    try {
      const result = await fetchPage('0');
      if (request !== requestRef.current) return;
      const list = extractList(result);
      setRewards(list && list.length > 0 ? list : []);
      cursorRef.current = nextCursor(result);
    } catch (e) {
      console.log('Complete error:', e);
      if (request === requestRef.current) setRewards([]);
    } finally {
      if (request === requestRef.current) {
        busyRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => { loadFirstPage(); }, [loadFirstPage]));

  /* ───── next page on scroll ───── */
  const loadMore = async () => {
    const cursor = cursorRef.current;
    if (busyRef.current || loading || !cursor || cursor === lastRef.current) return;

    const request = requestRef.current;
    const previous = lastRef.current;
    busyRef.current = true;
    lastRef.current = cursor;
    setLoadingMore(true);
    try {
      const result = await fetchPage(cursor);
      if (request !== requestRef.current) return;
      const list = extractList(result);
      if (list && list.length > 0) {
        setRewards((prev) => [...prev, ...list]);
        cursorRef.current = nextCursor(result) ?? cursor;
      }
    } catch (e) {
      console.log('Load more error:', e);
      if (request === requestRef.current) lastRef.current = previous; // allow retry
    } finally {
      if (request === requestRef.current) {
        busyRef.current = false;
        setLoadingMore(false);
      }
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    setFailedImgs({});
    loadFirstPage(true);
  };

  /* ───── WASviewdetailsshipp ───── */
  const viewDetails = async (comp_id: number | string) => {
    setDetails(null);
    setDetailsLoading(true);
    setModalVisible(true);
    try {
      const { id, company_id } = await getSession();
      const result = await postJson(
        'WASviewdetailsshipp',
        new URLSearchParams({ comp_id: String(comp_id), id, company_id }).toString(),
      );

      if (result != 0 && Array.isArray(result) && result.length > 0) {
        setDetails({
          company_name: result[0].company_name ?? '',
          tracking_id: result[0].tracking_id ?? '',
          recieved_date: result[0].recieved_date ?? '',
          remark: result[0].remark ?? '',
        });
      } else {
        setDetails(null);
      }
    } catch (e) {
      console.log('Details error:', e);
      setDetails(null);
    } finally {
      setDetailsLoading(false);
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
        <TouchableOpacity activeOpacity={0.85} style={s.viewOuter} onPress={() => viewDetails(item.id)}>
          <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.viewBtn}>
            <Ionicons name="eye-outline" size={14} color={GOLD} />
            <Text style={s.viewText}>View</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>
    );
  };

  const header = (
    <View>
      <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <View style={s.heroIcon}>
          <Ionicons name="checkmark-circle" size={24} color={GREEN_DEEP} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>REWARD STATUS</Text>
          <Text style={s.heroTitle}>Complete</Text>
        </View>
        <View style={s.countBadge}>
          <Text style={s.countNum}>{rewards.length}</Text>
          <Text style={s.countLabel}>REWARDS</Text>
        </View>
      </LinearGradient>

      <View style={s.tabs}>
        {TABS.map((t) => {
          const active = t.key === 'complete';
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

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={loading ? [] : rewards}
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
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={GREEN} style={{ marginVertical: 20 }} /> : undefined}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* Details modal */}
      <Modal visible={modalVisible} transparent animationType="fade" onRequestClose={() => setModalVisible(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <View style={s.modalHeader}>
              <View style={s.modalTitleRow}>
                <View style={s.modalTitleIcon}>
                  <Ionicons name="information-circle" size={18} color={GREEN_LIGHT} />
                </View>
                <Text style={s.modalTitle}>Reward Status Details</Text>
              </View>
              <TouchableOpacity onPress={() => setModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={MUTED} />
              </TouchableOpacity>
            </View>

            {detailsLoading ? (
              <ActivityIndicator color={GREEN} style={{ marginVertical: 30 }} />
            ) : details ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <Field label="Company Name" value={details.company_name} />
                <Field label="Tracking ID" value={details.tracking_id} />
                <Field label="Received Date" value={details.recieved_date} />
                <Field label="Remark" value={details.remark} />
              </ScrollView>
            ) : (
              <Text style={s.noDetails}>No details available.</Text>
            )}

            <TouchableOpacity style={s.closeBtn} onPress={() => setModalVisible(false)} activeOpacity={0.8}>
              <Text style={s.closeText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  viewOuter: { marginTop: 10, width: '100%', borderRadius: 12 },
  viewBtn: { ...row, justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: GOLD },
  viewText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },

  /* Details modal */
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,40,25,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxHeight: '80%', borderRadius: 22, padding: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitleRow: { ...row, gap: 10, flex: 1 },
  modalTitleIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT },
  modalTitle: { color: DARK, fontSize: 17, fontWeight: '800' },
  fieldLabel: { color: GREEN, fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: 6 },
  fieldBox: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: '#FFFDF4', borderWidth: 1, borderColor: BORDER },
  fieldValue: { color: DARK, fontSize: 14 },
  noDetails: { color: MUTED, textAlign: 'center', marginVertical: 24 },
  closeBtn: { marginTop: 8, paddingVertical: 12, borderRadius: 14, alignItems: 'center', backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)' },
  closeText: { color: GREEN, fontWeight: '800' },
});