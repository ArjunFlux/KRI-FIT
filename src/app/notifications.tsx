// src/app/notifications.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, FlatList, RefreshControl, ScrollView, StatusBar,
    StyleSheet, Text, TouchableOpacity, View,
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

/* ───────── Backend (same as Gentech notifications) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const COMPANY_ID = '40'; // KRI-FIT
const READ_KEY = 'wireholic_read_notif_ids';

type Icon = keyof typeof Ionicons.glyphMap;
type Category = 'points' | 'offers' | 'account' | 'system';
type Filter = 'all' | 'unread' | 'points' | 'offers' | 'account';

const META: Record<Category, { icon: Icon; tag: string; color: string; bg: string }> = {
  points: { icon: 'cash', tag: 'Points credit', color: '#17773F', bg: '#DDF2E5' },
  offers: { icon: 'gift', tag: 'Special scheme', color: '#7A5F14', bg: '#F7EBC4' },
  account: { icon: 'shield-checkmark', tag: 'Account KYC', color: '#1D5F8A', bg: '#E0F0FA' },
  system: { icon: 'notifications', tag: 'System notice', color: '#8A4B1D', bg: '#FBE8D8' },
};

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'points', label: 'Points & Cashback' },
  { key: 'offers', label: 'Offers & Schemes' },
  { key: 'account', label: 'Account & KYC' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Notif = { key: string; id: string; title: string; desc: string; time: string; category: Category };

const str = (v: any) => String(v ?? '');

function formatTime(value: string) {
  if (!value) return 'Recently';
  const m = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)) : new Date(value);
  if (isNaN(d.getTime())) return value;
  const now = new Date();
  const mins = Math.floor((now.getTime() - d.getTime()) / 60000);
  const clock = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins} mins ago`;
  if (mins < 1440 && now.getDate() === d.getDate()) return `${Math.floor(mins / 60)} hours ago`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${clock}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${clock}`;
}

function detectCategory(text: string): Category {
  if (/point|pts|cashback|wallet|transfer|credit|₹|\brs\b|balance|rupee/i.test(text)) return 'points';
  if (/reward|scheme|offer|festive|bonanza|gift|coupon|double|bonus/i.test(text)) return 'offers';
  if (/kyc|profile|bank|verify|verification|account|approved|electrician/i.test(text)) return 'account';
  return 'system';
}

function mapNotif(n: any, i: number): Notif {
  const title = str(n.title) || 'Notification Alert';
  const desc = str(n.message || n.description);
  return {
    key: `${str(n.id)}-${i}`, id: str(n.id), title, desc,
    time: formatTime(str(n.created_on)), category: detectCategory(`${title} ${desc}`),
  };
}

function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[s.blob, { top: 90, right: -110, backgroundColor: 'rgba(233,200,107,0.30)' }]} />
      <View style={[s.blob, { top: '50%', left: -150, backgroundColor: 'rgba(23,119,63,0.09)' }]} />
      <View style={[s.ring, { top: 60, left: -80 }]} />
      <View style={[s.ring, { bottom: 80, right: -100 }]} />
      <Ionicons name="notifications" size={100} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '36%', right: -16 }]} />
      <Ionicons name="mail-open" size={80} color="rgba(184,144,43,0.14)" style={[s.abs, { bottom: 60, left: 8 }]} />
    </View>
  );
}

export default function NotificationsScreen() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [items, setItems] = useState<Notif[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState(false);

  const userId = useRef('');

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(false), 1500);
    return () => clearTimeout(t);
  }, [toast]);

  /* ───── WASReadnotifications ───── */
  const load = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const saved = await AsyncStorage.getItem(READ_KEY);
      try {
        const ids = saved ? JSON.parse(saved) : [];
        setReadIds(Array.isArray(ids) ? ids.map(String) : []);
      } catch {
        setReadIds([]);
      }
      const res = await fetch(`${API_BASE}?f=WASReadnotifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `id=${encodeURIComponent(userId.current)}&company_id=${COMPANY_ID}`,
        signal: controller.signal,
      });
      const text = (await res.text()).trim();
      let r: any = 0;
      try {
        r = text ? JSON.parse(text) : 0;
      } catch {
        r = 0;
      }
      const list = Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : [];
      setItems(list.map(mapNotif));
    } catch (e) {
      console.log('Notifications error:', e);
      setItems([]);
    } finally {
      clearTimeout(timer);
    }
  };

  useEffect(() => {
    (async () => {
      const id = await AsyncStorage.getItem('id');
      if (!id || id === 'null' || id === 'undefined') {
        router.replace('/');
        return;
      }
      const name = await AsyncStorage.getItem('name');
      userId.current = id;
      setUserName(name && name !== 'null' ? name : 'User');
      setReady(true);
      await load();
      setLoading(false);
    })();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const saveRead = async (ids: string[]) => {
    setReadIds(ids);
    try {
      await AsyncStorage.setItem(READ_KEY, JSON.stringify(ids));
    } catch (e) {
      console.log('Save read ids error:', e);
    }
  };

  const isUnread = (n: Notif) => !readIds.includes(n.id);
  const unread = items.filter(isUnread).length;
  const visible = items.filter((n) =>
    filter === 'all' ? true : filter === 'unread' ? isUnread(n) : n.category === filter);

  const onPress = (n: Notif) => {
    setExpanded((prev) => (prev.includes(n.key) ? prev.filter((k) => k !== n.key) : [...prev, n.key]));
    if (n.id && isUnread(n)) saveRead([...readIds, n.id]);
  };

  const markAllRead = () => {
    saveRead(Array.from(new Set([...readIds, ...items.map((n) => n.id).filter(Boolean)])));
    setToast(true);
  };

  if (!ready) {
    return (
      <LinearGradient colors={BG} style={[s.fill, s.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={GREEN} />
      </LinearGradient>
    );
  }

  const header = (
    <View>
      <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <View style={s.bell}>
          <Ionicons name="notifications" size={24} color={GREEN_DEEP} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.heroTitle}>Notifications</Text>
          <Text style={s.heroSub}>{unread > 0 ? `${unread} unread` : "You're all caught up"}</Text>
        </View>
        {unread > 0 && (
          <TouchableOpacity style={s.markAll} onPress={markAllRead}>
            <Ionicons name="checkmark-done" size={15} color={GOLD} />
            <Text style={s.markAllText}>Mark all read</Text>
          </TouchableOpacity>
        )}
      </LinearGradient>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips}>
        {FILTERS.map((f) => {
          const on = f.key === filter;
          const count = f.key === 'all' ? items.length : f.key === 'unread' ? unread : null;
          return (
            <TouchableOpacity key={f.key} style={[s.chip, on && s.chipOn]} onPress={() => setFilter(f.key)}>
              <Text style={[s.chipText, on && { color: '#FFFFFF' }]}>{f.label}</Text>
              {count !== null && <Text style={s.chipBadge}>{count}</Text>}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={visible}
        extraData={{ readIds, expanded }}
        keyExtractor={(it) => it.key}
        ListHeaderComponent={header}
        renderItem={({ item }) => {
          const meta = META[item.category];
          const fresh = isUnread(item);
          return (
            <TouchableOpacity activeOpacity={0.9} onPress={() => onPress(item)} style={[s.card, fresh && s.cardUnread]}>
              <View style={[s.icon, { backgroundColor: meta.bg }]}>
                <Ionicons name={meta.icon} size={20} color={meta.color} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={s.metaRow}>
                  <Text style={[s.tag, { color: meta.color, backgroundColor: meta.bg }]}>{meta.tag}</Text>
                  <Text style={s.time}>{item.time}</Text>
                  {fresh && <View style={s.dot} />}
                </View>
                <Text style={s.cardTitle}>{item.title}</Text>
                {!!item.desc && (
                  <Text style={s.desc} numberOfLines={expanded.includes(item.key) ? undefined : 2}>{item.desc}</Text>
                )}
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} />
          ) : (
            <View style={s.empty}>
              <Ionicons name="notifications-off-outline" size={40} color={GREEN_LIGHT} />
              <Text style={s.cardTitle}>No notifications found</Text>
              <Text style={s.desc}>Check back later for points alerts and new schemes.</Text>
            </View>
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {toast && (
        <View pointerEvents="none" style={s.toast}>
          <Ionicons name="checkmark-circle" size={18} color={GOLD} />
          <Text style={s.toastText}>All notifications marked as read</Text>
        </View>
      )}
    </LinearGradient>
  );
}

const card = {
  backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER, shadowColor: '#5A4510',
  shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
};
const row = { flexDirection: 'row', alignItems: 'center' } as const;

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 22, borderColor: 'rgba(184,144,43,0.10)' },
  list: { paddingHorizontal: 18, paddingBottom: 50 },

  hero: { ...row, gap: 12, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: GOLD, marginTop: 20 },
  bell: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  heroTitle: { fontSize: 20, fontWeight: '800', color: GOLD },
  heroSub: { fontSize: 12.5, color: '#FFFFFF', marginTop: 2 },
  markAll: { ...row, gap: 5, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: GOLD },
  markAllText: { fontSize: 11.5, fontWeight: '800', color: GOLD },

  chips: { marginVertical: 14 },
  chip: { ...row, gap: 7, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, marginRight: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12.5, fontWeight: '700', color: MUTED },
  chipBadge: { fontSize: 10.5, fontWeight: '800', color: GREEN_DEEP, backgroundColor: MINT, paddingHorizontal: 6, borderRadius: 8, overflow: 'hidden' },

  card: { ...card, flexDirection: 'row', gap: 12, padding: 14, borderRadius: 20, marginBottom: 12 },
  cardUnread: { borderLeftWidth: 4, borderLeftColor: GREEN },
  icon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  metaRow: { ...row, gap: 8, marginBottom: 6 },
  tag: { fontSize: 10.5, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  time: { flex: 1, textAlign: 'right', fontSize: 11, color: MUTED },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: GREEN_LIGHT },
  cardTitle: { fontSize: 14.5, fontWeight: '800', color: DARK },
  desc: { fontSize: 12.5, color: MUTED, lineHeight: 18, marginTop: 4 },
  empty: { alignItems: 'center', gap: 6, marginTop: 36 },

  toast: { ...row, position: 'absolute', bottom: 40, alignSelf: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 22, backgroundColor: GREEN },
  toastText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
});