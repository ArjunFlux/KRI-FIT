// src/app/latest_updates.tsx  (KRI-FIT)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator, FlatList, Image, RefreshControl, StatusBar, StyleSheet, Text, View,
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

/* ───────── Backend (same as Gentech latest updates) ───────── */
const API_URL = 'https://app.loyaltyiz.com/functions/?f=WASappreadlatestupdate';
const IMAGE_BASE = 'https://app.loyaltyiz.com/img/News/';
const COMPANY_ID = '40'; // KRI-FIT
const SHORT_LIMIT = 100;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type UpdateItem = {
  id: number | string;
  subject: string;
  detail: string;
  image?: string;
  created_on: string;
};

// "2026-12-17 10:30:00" → "17 Dec 2026"
function formatDate(value: string) {
  const m = (value ?? '').match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!m) return (value ?? '').split(' ')[0];
  return `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`;
}

/* ───────── Background design ───────── */
function DotGrid({ style }: { style: object }) {
  return (
    <View style={[s.dotGrid, style]}>
      {Array.from({ length: 36 }).map((_, i) => (
        <View key={i} style={s.dot} />
      ))}
    </View>
  );
}

function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* soft colour blobs */}
      <View style={[s.blob, { top: 70, right: -120, backgroundColor: 'rgba(233,200,107,0.32)' }]} />
      <View style={[s.blob, { top: '45%', left: -160, backgroundColor: 'rgba(23,119,63,0.10)' }]} />
      <View style={[s.blob, { bottom: -100, right: -80, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(233,200,107,0.22)' }]} />

      {/* concentric rings */}
      <View style={[s.ring, { top: 40, left: -90 }]} />
      <View style={[s.ringSmall, { top: 80, left: -50 }]} />
      <View style={[s.ring, { bottom: 60, right: -110 }]} />

      {/* diagonal bands */}
      <View style={[s.band, { top: 220, right: -60, transform: [{ rotate: '-28deg' }] }]} />
      <View style={[s.band, { bottom: 240, left: -90, width: 260, backgroundColor: 'rgba(23,119,63,0.07)', transform: [{ rotate: '-28deg' }] }]} />

      {/* dotted patterns */}
      <DotGrid style={{ top: 150, left: 14 }} />
      <DotGrid style={{ bottom: 140, right: 14 }} />

      {/* faded icons */}
      <Ionicons name="newspaper" size={110} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '30%', right: -20 }]} />
      <Ionicons name="megaphone" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10, transform: [{ rotate: '-14deg' }] }]} />
      <Ionicons name="leaf" size={56} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 110, right: 90, transform: [{ rotate: '25deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '58%', left: 30 }]} />
    </View>
  );
}

/* ───────── Screen ───────── */
export default function LatestUpdatesScreen() {
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [updates, setUpdates] = useState<UpdateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [failedImgs, setFailedImgs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : 'User'));
  }, []);

  /* ───── WASappreadlatestupdate ───── */
  const fetchUpdates = useCallback(async () => {
    try {
      setError(false);
      const id = await AsyncStorage.getItem('id');
      const stored = await AsyncStorage.getItem('company_id');
      const companyId = stored && stored !== 'null' ? stored : COMPANY_ID;

      const body = `&id=${encodeURIComponent(id ?? '')}&company_id=${encodeURIComponent(companyId)}`;

      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      const text = (await response.text()).trim();
      let result: any = 0;
      try {
        result = text ? JSON.parse(text) : 0;
      } catch {
        result = 0;
      }

      // Backend returns 0 when there are no updates
      setUpdates(Array.isArray(result) ? result : []);
    } catch (e) {
      console.log('Latest update error:', e);
      setError(true);
      setUpdates([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchUpdates();
  }, [fetchUpdates]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchUpdates();
  };

  const toggle = (id: number | string) =>
    setExpanded((prev) => ({ ...prev, [String(id)]: !prev[String(id)] }));

  const renderCard = ({ item }: { item: UpdateItem }) => {
    const key = String(item.id);
    const detail = item.detail ?? '';
    const isLong = detail.length > SHORT_LIMIT;
    const isOpen = !!expanded[key];
    const text = isOpen || !isLong ? detail : detail.substring(0, SHORT_LIMIT);
    const showImg = !!item.image && !failedImgs[key];

    return (
      <View style={s.card}>
        <View style={s.cardTop}>
          <View style={s.cardIcon}>
            <Ionicons name="newspaper" size={18} color={GREEN_LIGHT} />
          </View>
          <Text style={s.cardTitle}>{item.subject}</Text>
        </View>

        {showImg && (
          <Image
            source={{ uri: encodeURI(IMAGE_BASE + item.image) }}
            style={s.cardImage}
            resizeMode="cover"
            onError={() => setFailedImgs((p) => ({ ...p, [key]: true }))}
          />
        )}

        <Text style={s.cardText}>
          {text}
          {isLong && !isOpen ? '... ' : ' '}
          {isLong && (
            <Text style={s.readMore} onPress={() => toggle(item.id)}>
              {isOpen ? 'Read Less' : 'Read More..'}
            </Text>
          )}
        </Text>

        <View style={s.dateRow}>
          <View style={s.datePill}>
            <Ionicons name="calendar-outline" size={12} color={GREEN_LIGHT} />
            <Text style={s.dateText}>{formatDate(item.created_on)}</Text>
          </View>
        </View>
      </View>
    );
  };

  const header = (
    <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
      <View style={s.heroIcon}>
        <Ionicons name="megaphone" size={22} color={GREEN_DEEP} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.eyebrow}>STAY UPDATED</Text>
        <Text style={s.heroTitle}>Latest Updates</Text>
        <Text style={s.heroSub}>News, offers and new schemes from KRI-FIT</Text>
      </View>
      <View style={s.countBadge}>
        <Text style={s.countNum}>{updates.length}</Text>
        <Text style={s.countLabel}>NEW</Text>
      </View>
    </LinearGradient>
  );

  const empty = loading ? (
    <ActivityIndicator size="large" color={GREEN} style={{ marginTop: 60 }} />
  ) : (
    <View style={s.emptyWrap}>
      <View style={s.emptyIcon}>
        <Ionicons name={error ? 'cloud-offline-outline' : 'notifications-off-outline'} size={30} color={GREEN_LIGHT} />
      </View>
      <Text style={s.emptyTitle}>{error ? 'Something went wrong' : 'No Updates Found'}</Text>
      <Text style={s.emptySub}>
        {error
          ? 'We could not load the latest updates. Pull down to try again.'
          : "You're all caught up! Check back later for news, updates and new schemes."}
      </Text>
    </View>
  );

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={updates}
        keyExtractor={(it, i) => `${it.id}-${i}`}
        renderItem={renderCard}
        extraData={{ expanded, failedImgs }}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />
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

  list: { paddingHorizontal: 18, paddingBottom: 50 },

  hero: { ...row, gap: 12, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: GOLD, marginTop: 20, marginBottom: 6 },
  heroIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 2.2, color: 'rgba(255,255,255,0.75)' },
  heroTitle: { fontSize: 21, fontWeight: '800', color: GOLD, marginTop: 1 },
  heroSub: { fontSize: 11.5, color: '#FFFFFF', marginTop: 2 },
  countBadge: { alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: GOLD },
  countNum: { fontSize: 18, fontWeight: '800', color: GOLD },
  countLabel: { fontSize: 8.5, fontWeight: '800', letterSpacing: 1.5, color: '#FFFFFF' },

  card: {
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER, borderRadius: 20, padding: 14, marginTop: 14,
    shadowColor: '#5A4510', shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  cardTop: { ...row, gap: 10, marginBottom: 10 },
  cardIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT },
  cardTitle: { flex: 1, fontSize: 15.5, fontWeight: '800', color: DARK },
  cardImage: { width: '100%', height: 180, borderRadius: 14, marginBottom: 10, backgroundColor: '#F3EBCB' },
  cardText: { fontSize: 13, color: MUTED, lineHeight: 20 },
  readMore: { color: GREEN_LIGHT, fontWeight: '800' },
  dateRow: { ...row, marginTop: 12 },
  datePill: { ...row, gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: MINT },
  dateText: { fontSize: 11.5, fontWeight: '700', color: GREEN },

  emptyWrap: { alignItems: 'center', marginTop: 50, paddingHorizontal: 24 },
  emptyIcon: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', marginBottom: 18, backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)' },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: DARK },
  emptySub: { fontSize: 13, color: MUTED, textAlign: 'center', marginTop: 8, lineHeight: 19 },
});