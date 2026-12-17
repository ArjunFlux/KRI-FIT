// src/app/find_executive.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, FlatList, Image, Linking, RefreshControl, StatusBar,
    StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

/* ───────── Backend (same as Gentech find executive) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const COMING_SOON = `${IMG_BASE}image_coming_soon.jpeg`;
const COMPANY_ID = '40'; // KRI-FIT

type Icon = keyof typeof Ionicons.glyphMap;
type FilterKey = 'name' | 'state' | 'mobile';
const FILTERS: { key: FilterKey; label: string; value: string; hint: string; icon: Icon }[] = [
  { key: 'name', label: 'Name', value: '1', hint: 'Enter name', icon: 'person-outline' },
  { key: 'state', label: 'State', value: '0', hint: 'Enter state', icon: 'location-outline' },
  { key: 'mobile', label: 'Mobile No', value: '3', hint: 'Enter mobile number', icon: 'call-outline' },
];

// type_executive: 1 Executive, 2 Retailer, 3 Dealer, 4 Distributor
const TYPES: Record<number, string> = { 1: 'Executive', 2: 'Retailer', 3: 'Dealer', 4: 'Distributor' };

type Person = { key: string; name: string; mobile: string; whatsapp: string; image: string | null };

async function postForm(fn: string, data: Record<string, string>): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${API_BASE}?f=${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: Object.entries(data)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join('&'),
      signal: controller.signal,
    });
    const text = (await res.text()).trim();
    try {
      return text ? JSON.parse(text) : 0;
    } catch {
      return 0;
    }
  } finally {
    clearTimeout(timer);
  }
}

const str = (v: any) => String(v ?? '');
const formatPhone = (n: string) => n.replace(/[^0-9]/g, '').slice(-10);

function mapPerson(d: any, type: number, i: number): Person {
  const key = `${str(d.id)}-${i}`;
  if (type === 1) {
    return {
      key, name: str(d.dealer_name), mobile: str(d.mobile_no),
      whatsapp: str(d.whatsapp_no || d.mobile_no), image: null,
    };
  }
  const image = !d.profile_img || d.product_image == null
    ? COMING_SOON
    : `${IMG_BASE}User%20Document/${encodeURIComponent(str(d.profile_img))}`;
  return { key, name: str(d.name), mobile: str(d.mobile_no), whatsapp: str(d.mobile_no), image };
}

function Avatar({ uri, name }: { uri: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={s.avatar}>
      {uri && !failed ? (
        <Image source={{ uri }} style={s.avatarImg} onError={() => setFailed(true)} />
      ) : (
        <Text style={s.initial}>{name.trim().charAt(0).toUpperCase() || '?'}</Text>
      )}
    </View>
  );
}

function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[s.blob, { top: 90, right: -110, backgroundColor: 'rgba(233,200,107,0.30)' }]} />
      <View style={[s.blob, { top: '50%', left: -150, backgroundColor: 'rgba(23,119,63,0.09)' }]} />
      <View style={[s.ring, { top: 60, left: -80 }]} />
      <View style={[s.ring, { bottom: 80, right: -100 }]} />
      <Ionicons name="location" size={100} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '36%', right: -14 }]} />
      <Ionicons name="people" size={80} color="rgba(184,144,43,0.14)" style={[s.abs, { bottom: 60, left: 8 }]} />
    </View>
  );
}

export default function FindExecutiveScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [ready, setReady] = useState(false);
  const [type, setType] = useState(0);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [items, setItems] = useState<Person[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('state');
  const [searching, setSearching] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState('');

  const userId = useRef('');
  const reqRef = useRef(0);
  const active = FILTERS.find((f) => f.key === filter)!;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchDeals = async () => {
    const req = ++reqRef.current;
    const q = search.trim();
    setSearching(true);
    try {
      let r: any = 0;
      if (TYPES[type]) {
        const base = { id: userId.current, company_id: COMPANY_ID };
        r = !q
          ? await postForm('WSPappreadfinddeals', { ...base, find_type: String(type) })
          : await postForm(type === 1 ? 'WSPReadexutivefilter' : 'WSPReadexutivefiltertype', {
              ...base, serach_box: q, input_value: active.value, type_executive: String(type),
            });
      }
      if (req !== reqRef.current) return; // a newer request replaced this one
      const list = r != 0 && Array.isArray(r?.dealer_details) ? r.dealer_details : [];
      setItems(list.map((d: any, i: number) => mapPerson(d, type, i)));
    } catch (e) {
      console.log('Find deals error:', e);
      if (req !== reqRef.current) return;
      setItems([]);
      setToast('Unable to load the list. Please try again.');
    }
    setSearching(false);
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
      setType(Number(await AsyncStorage.getItem('type_executive')) || 0);
      setUserName(name && name !== 'null' ? name : 'User');
      setReady(true);
    })();
  }, []);

  // Debounced search (280 ms). Empty search loads the full list at once.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(fetchDeals, search.trim() ? 280 : 0);
    return () => clearTimeout(t);
  }, [ready, search, filter]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchDeals();
    setRefreshing(false);
  };

  const open = async (kind: 'whatsapp' | 'call', number: string) => {
    const clean = formatPhone(number);
    if (!clean) {
      setToast(kind === 'call' ? 'Mobile number is not available.' : 'WhatsApp number is not available.');
      return;
    }
    try {
      await Linking.openURL(kind === 'call' ? `tel:${clean}` : `https://api.whatsapp.com/send?phone=91${clean}`);
    } catch {
      setToast(kind === 'call' ? 'Unable to open the dialer.' : 'Unable to open WhatsApp.');
    }
  };

  if (!ready) {
    return (
      <LinearGradient colors={BG} style={[s.fill, s.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={GREEN} />
      </LinearGradient>
    );
  }

  const role = TYPES[type] ?? 'Executive';

  const header = (
    <View>
      <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <View style={s.heroIcon}>
          <Ionicons name="navigate" size={24} color={GREEN_DEEP} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Find {role}</Text>
          <Text style={s.sub}>Find your nearest {role.toLowerCase()}</Text>
        </View>
      </LinearGradient>

      <View style={s.search}>
        <Ionicons name="search" size={18} color={GREEN_LIGHT} />
        <TextInput
          style={s.input} value={search} onChangeText={setSearch}
          placeholder={active.hint} placeholderTextColor={MUTED}
          keyboardType={filter === 'mobile' ? 'phone-pad' : 'default'}
          returnKeyType="search" autoCorrect={false}
        />
        {searching ? (
          <ActivityIndicator size="small" color={GREEN} />
        ) : !!search && (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={MUTED} />
          </TouchableOpacity>
        )}
      </View>

      <View style={s.chips}>
        {FILTERS.map((f) => {
          const on = f.key === filter;
          return (
            <TouchableOpacity
              key={f.key}
              style={[s.chip, on && s.chipOn]}
              onPress={() => { if (!on) { setSearch(''); setFilter(f.key); } }}
            >
              <Ionicons name={f.icon} size={14} color={on ? GOLD : MUTED} />
              <Text style={[s.chipText, on && { color: '#FFFFFF' }]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <FlatList
        data={items}
        keyExtractor={(it) => it.key}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <View style={s.card}>
            <View style={s.cardTop}>
              <Avatar uri={item.image} name={item.name} />
              <View style={{ flex: 1 }}>
                <Text style={s.name} numberOfLines={1}>{item.name || '-'}</Text>
                <Text style={s.mobile}>{item.mobile || '-'}</Text>
              </View>
            </View>
            <View style={s.actions}>
              <TouchableOpacity style={s.wa} activeOpacity={0.85} onPress={() => open('whatsapp', item.whatsapp)}>
                <Ionicons name="logo-whatsapp" size={16} color={GREEN_LIGHT} />
                <Text style={s.waText}>WhatsApp</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.call} activeOpacity={0.85} onPress={() => open('call', item.mobile)}>
                <Ionicons name="call" size={15} color={GOLD} />
                <Text style={s.callText}>Call now</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        ListEmptyComponent={
          searching ? undefined : (
            <View style={s.empty}>
              <Ionicons name="search-outline" size={38} color={GREEN_LIGHT} />
              <Text style={s.name}>No data found</Text>
              <Text style={s.mobile}>Try a different {active.label.toLowerCase()} or clear the search box.</Text>
            </View>
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      />

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {!!toast && (
        <TouchableOpacity style={[s.toast, { top: insets.top + 10 }]} onPress={() => setToast('')}>
          <Ionicons name="information-circle" size={24} color={GREEN} />
          <Text style={s.toastText}>{toast}</Text>
        </TouchableOpacity>
      )}
    </LinearGradient>
  );
}

const card = {
  backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER, shadowColor: '#5A4510',
  shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
};
const row = { flexDirection: 'row', alignItems: 'center' } as const;
const button = { ...row, flex: 1, justifyContent: 'center', gap: 7, height: 42, borderRadius: 21 } as const;

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 22, borderColor: 'rgba(184,144,43,0.10)' },
  list: { paddingHorizontal: 18, paddingBottom: 50 },

  hero: { ...row, gap: 14, padding: 18, borderRadius: 24, borderWidth: 1, borderColor: GOLD, marginTop: 20, marginBottom: 16 },
  heroIcon: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  title: { fontSize: 24, fontWeight: '800', color: GOLD },
  sub: { fontSize: 13, color: '#FFFFFF', marginTop: 2 },

  search: { ...card, ...row, gap: 10, height: 52, borderRadius: 26, paddingHorizontal: 16 },
  input: { flex: 1, color: DARK, fontSize: 14.5, paddingVertical: 0 },
  chips: { ...row, gap: 8, marginTop: 12, marginBottom: 14 },
  chip: { ...row, gap: 6, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12.5, fontWeight: '700', color: MUTED },

  card: { ...card, borderRadius: 22, padding: 14, marginBottom: 12 },
  cardTop: { ...row, gap: 14 },
  avatar: { width: 66, height: 66, borderRadius: 33, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, borderWidth: 2, borderColor: GOLD },
  avatarImg: { width: '100%', height: '100%' },
  initial: { fontSize: 26, fontWeight: '800', color: GREEN },
  name: { fontSize: 16, fontWeight: '800', color: DARK },
  mobile: { fontSize: 13, color: MUTED, marginTop: 3, textAlign: 'left' },
  actions: { ...row, gap: 10, marginTop: 12 },
  wa: { ...button, backgroundColor: MINT, borderWidth: 1, borderColor: GREEN_LIGHT },
  waText: { fontSize: 13, fontWeight: '800', color: GREEN_LIGHT },
  call: { ...button, backgroundColor: GREEN },
  callText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  empty: { alignItems: 'center', gap: 8, marginTop: 30 },

  toast: { ...card, ...row, position: 'absolute', left: 16, right: 16, gap: 12, padding: 14, borderRadius: 16, elevation: 20, zIndex: 99 },
  toastText: { flex: 1, fontSize: 13, fontWeight: '700', color: DARK },
});