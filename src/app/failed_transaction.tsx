// src/app/failed_transaction.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import Navbar from './components/navbar';
import Sidebar from './components/sidebar';

/* ───────────── Config (change these routes to match your app) ───────────── */
const API = 'https://app.loyaltyiz.com/functions/?f=';
const COMPANY_ID = '40'; // KRI-FIT
const LOGIN_ROUTE = '/'; // session missing
const DASHBOARD_ROUTE = '/dashboard'; // Wireholic: dashboard.html

/* ───────────── Theme (KRI-FIT, same as scan.tsx) ───────────── */
const GREEN = '#0F5A2E';
const GREEN_LIGHT = '#17773F';
const GREEN_DEEP = '#0A4024';
const GOLD = '#B8902B';
const GOLD_SOFT = '#F3D98A';
const GOLD_BTN = '#E9C86B';
const CREAM = '#FFFBEF';
const BORDER = '#EADFBF';
const TEXT_MUTED = '#6B7A6F';
const TEXT_DARK = '#1F2A22';
const DANGER = '#DC2626';
const DANGER_DEEP = '#991B1B';
const DANGER_SOFT = '#FDECEA';
const DANGER_BORDER = '#F5B5B0';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Helpers ───────────── */
const isSet = (v: string | null) => !!v && v !== '0' && v !== 'null' && v !== 'undefined';

// POST form-encoded, returns parsed JSON (or null if the reply is not JSON)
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

/* ───────────── Screen ───────────── */
export default function failed_transaction() {
  const router = useRouter();
  // the payment screen sends the new request id as ?id=<last_id>
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const lastId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [amount, setAmount] = useState('--');
  const [transactionId, setTransactionId] = useState('--');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const scale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : ''));
  }, []);

  // failure pop-in + haptic
  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    Animated.spring(scale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }).start();
  }, []);

  /* ───── load: WASReadtransactiondetails ───── */
  useEffect(() => {
    let alive = true;
    (async () => {
      const id = await AsyncStorage.getItem('id');
      if (!isSet(id)) {
        router.replace(LOGIN_ROUTE as any);
        return;
      }
      try {
        const res = await postForm('WASReadtransactiondetails', {
          id,
          last_id: lastId ?? '',
          company_id: COMPANY_ID,
        });
        if (!alive) return;
        const row = Array.isArray(res) ? res[0] : null;
        if (row) {
          setAmount(String(row.amount ?? '--'));
          setTransactionId(String(row.user_transaction_id ?? '--'));
        } else {
          setFailed(true);
        }
      } catch {
        if (alive) setFailed(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [lastId]);

  const goDashboard = () => router.replace(DASHBOARD_ROUTE as any);

  /* ───── UI ───── */
  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* Soft glows behind the content */}
      <View pointerEvents="none" style={styles.glowGold} />
      <View pointerEvents="none" style={styles.glowGreen} />

      {/* Navbar (menu, company name, notifications, logout) */}
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Title row */}
        <View style={styles.titleRow}>
          <View style={styles.titleLeft}>
            <View style={styles.titleBar} />
            <View>
              <Text style={styles.eyebrow}>Add to bank</Text>
              <Text style={styles.title}>Transaction</Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          {/* Failure icon */}
          <Animated.View style={[styles.iconRing, { transform: [{ scale }] }]}>
            <LinearGradient
              colors={[DANGER, DANGER_DEEP]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.iconCircle}
            >
              <Ionicons name="close" size={54} color="#FFFFFF" />
            </LinearGradient>
          </Animated.View>

          <View style={styles.badge}>
            <Ionicons name="alert-circle" size={13} color={DANGER} style={{ marginRight: 5 }} />
            <Text style={styles.badgeText}>TRANSACTION STATUS</Text>
          </View>
          <Text style={styles.subtitle}>Transaction Request Failed</Text>
          <Text style={styles.desc}>
            Something went wrong while submitting your request. Please check details and try again.
          </Text>

          {/* Details */}
          <View style={styles.detailsBox}>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={styles.rowLeft}>
                <View style={styles.rowIcon}>
                  <Ionicons name="cash-outline" size={14} color={GREEN_DEEP} />
                </View>
                <Text style={styles.label}>Amount</Text>
              </View>
              {loading ? (
                <ActivityIndicator color={GREEN_LIGHT} size="small" />
              ) : (
                <Text style={styles.valueAmount}>₹ {amount}</Text>
              )}
            </View>
            <View style={styles.row}>
              <View style={styles.rowLeft}>
                <View style={styles.rowIcon}>
                  <Ionicons name="receipt-outline" size={14} color={GREEN_DEEP} />
                </View>
                <Text style={styles.label}>Transaction ID</Text>
              </View>
              {loading ? (
                <ActivityIndicator color={GREEN_LIGHT} size="small" />
              ) : (
                <Text style={styles.value} numberOfLines={1}>
                  {transactionId}
                </Text>
              )}
            </View>
          </View>

          {failed && !loading && (
            <View style={styles.errBox}>
              <Ionicons name="warning" size={15} color={DANGER} style={{ marginRight: 8, marginTop: 1 }} />
              <Text style={styles.errText}>
                Unable to load the transaction details. Please check your payment history for the latest
                status.
              </Text>
            </View>
          )}

          <TouchableOpacity activeOpacity={0.88} onPress={goDashboard} style={styles.btnWrap}>
            <LinearGradient
              colors={[GREEN_LIGHT, GREEN_DEEP]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryBtn}
            >
              <Ionicons name="home-outline" size={18} color={GOLD_BTN} style={{ marginRight: 8 }} />
              <Text style={styles.primaryBtnText}>Back to Dashboard</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* ───── Side drawer ───── */}
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 40 },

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

  /* Card */
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 30,
    paddingBottom: 22,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 5,
  },

  /* Failure icon */
  iconRing: {
    width: 118,
    height: 118,
    borderRadius: 59,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: DANGER_BORDER,
    backgroundColor: DANGER_SOFT,
    marginBottom: 20,
    shadowColor: DANGER,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },

  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: DANGER_SOFT,
    borderRadius: 50,
    borderWidth: 1,
    borderColor: DANGER_BORDER,
    paddingHorizontal: 14,
    paddingVertical: 5,
    marginBottom: 12,
  },
  badgeText: { color: DANGER, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  subtitle: {
    color: DANGER,
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 8,
    textAlign: 'center',
  },
  desc: {
    color: TEXT_MUTED,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 22,
    paddingHorizontal: 6,
  },

  /* Details */
  detailsBox: {
    alignSelf: 'stretch',
    backgroundColor: CREAM,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginBottom: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    borderStyle: 'dashed',
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  label: { color: TEXT_MUTED, fontSize: 13, fontWeight: '700' },
  value: { color: TEXT_DARK, fontSize: 14, fontWeight: '800', flexShrink: 1, marginLeft: 12 },
  valueAmount: { color: DANGER, fontSize: 18, fontWeight: '900' },

  errBox: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    backgroundColor: DANGER_SOFT,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: DANGER_BORDER,
    padding: 10,
    marginBottom: 16,
  },
  errText: { flex: 1, color: DANGER, fontSize: 12, lineHeight: 17, fontWeight: '600' },

  /* Button */
  btnWrap: {
    alignSelf: 'stretch',
    borderRadius: 26,
    shadowColor: GREEN,
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    paddingHorizontal: 28,
    borderRadius: 26,
  },
  primaryBtnText: { fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' },
});