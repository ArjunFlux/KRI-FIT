// src/app/navbar.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/* ───────────── Theme (KRI-FIT) ───────────── */
const GREEN = '#0F5A2E';
const GOLD = '#B8902B';
const CREAM = '#FFFBEF';
const BORDER = '#EADFBF';
const DANGER = '#DC2626';

const MARK_IMAGE = require('../../../assets/images/kri-fit-mark.png'); // small transparent logo mark

/* ───────────── Backend config (same as Gentech dashboard) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id
const READ_NOTIF_KEY = 'wireholic_read_notif_ids'; // same key the notifications page uses

const ROUTES = {
  notifications: '/notifications',
  logout: '/logout',
};

const toForm = (obj: Record<string, string>) =>
  Object.keys(obj)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&');

async function postForm(fn: string, body: string, timeoutMs = 10000): Promise<any> {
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

type NavbarProps = {
  /** Company name shown on the left. */
  title?: string;
  onMenuPress?: () => void;
};

export default function Navbar({ title = 'KRI-FIT', onMenuPress }: NavbarProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [notifCount, setNotifCount] = useState<number>(0);

  /* ───── Unread notification count (same logic as the Gentech dashboard) ───── */
  const loadNotifCount = useCallback(async () => {
    try {
      const id = await AsyncStorage.getItem('id');
      const storedCompany = await AsyncStorage.getItem('company_id');
      const companyId =
        storedCompany && storedCompany !== 'null' ? storedCompany : FALLBACK_COMPANY_ID;
      if (!id || id === 'null' || id === 'undefined') return;

      const r = await postForm('WASReadnotifications', toForm({ id, company_id: companyId }));
      if (r && Array.isArray(r) && r.length > 0) {
        let readIds: string[] = [];
        try {
          readIds = (
            JSON.parse((await AsyncStorage.getItem(READ_NOTIF_KEY)) || '[]') as any[]
          ).map(String);
        } catch {}
        const unread = r.filter((n: any) => !readIds.includes(String(n.id))).length;
        setNotifCount(unread);
      } else {
        setNotifCount(0);
      }
    } catch (e) {
      setNotifCount(0);
    }
  }, []);

  // Refresh the badge every time the screen comes back into focus
  useFocusEffect(
    useCallback(() => {
      loadNotifCount();
    }, [loadNotifCount]),
  );

  return (
    <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
      {/* Left: (optional menu) + company name */}
      <View style={styles.left}>
        {onMenuPress && (
          <TouchableOpacity style={styles.iconBtn} activeOpacity={0.8} onPress={onMenuPress}>
            <Ionicons name="menu-outline" size={20} color={GREEN} />
          </TouchableOpacity>
        )}
        <Image source={MARK_IMAGE} style={styles.mark} resizeMode="contain" />
        <Text style={styles.brand} numberOfLines={1}>
          {title}
        </Text>
      </View>

      {/* Right: notifications + logout */}
      <View style={styles.right}>
        <TouchableOpacity
          style={styles.iconBtn}
          activeOpacity={0.8}
          onPress={() => router.push(ROUTES.notifications as any)}
        >
          <Ionicons name="notifications-outline" size={19} color={GREEN} />
          {notifCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{notifCount > 99 ? '99+' : notifCount}</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconBtn}
          activeOpacity={0.8}
          onPress={() => router.push(ROUTES.logout as any)}
        >
          <Ionicons name="power-outline" size={19} color={DANGER} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    shadowColor: '#5A4510',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  left: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  mark: { width: 28, height: 30 },
  brand: { color: GOLD, fontSize: 17, fontWeight: '800', letterSpacing: 3 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: DANGER,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 9.5, fontWeight: '700', color: '#FFFFFF' },
});