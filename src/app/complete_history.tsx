// src/app/complete_history.tsx
// "Complete Transaction" confirmation screen (opened with ?id=<last_id> after a payment request)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Navbar from './components/navbar';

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
const DANGER = '#DC2626';
const DANGER_SOFT = '#FDECEA';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Config (same as Gentech) ───────────── */
const API = 'https://app.loyaltyiz.com/functions/?f=';
const LOGIN_ROUTE = '/'; // session missing
const DASHBOARD_ROUTE = '/dashboard';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id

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
export default function CompleteTransaction() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // the payment screen sends the new request id as ?id=<last_id>
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const lastId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [amount, setAmount] = useState('--');
  const [transactionId, setTransactionId] = useState('--');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const scale = useRef(new Animated.Value(0)).current; // check icon pop-in
  const ring = useRef(new Animated.Value(0)).current; // expanding halo
  const cardIn = useRef(new Animated.Value(0)).current; // card entrance

  // success pop-in + haptic + halo pulse
  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    Animated.parallel([
      Animated.timing(cardIn, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(180),
        Animated.spring(scale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }),
      ]),
    ]).start();

    const loop = Animated.loop(
      Animated.timing(ring, {
        toValue: 1,
        duration: 1800,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, []);

  /* ───── Load: WASReadtransactiondetails ───── */
  useEffect(() => {
    let alive = true;
    (async () => {
      const id = await AsyncStorage.getItem('id');
      const storedCompany = await AsyncStorage.getItem('company_id');
      const company_id = isSet(storedCompany) ? storedCompany : FALLBACK_COMPANY_ID;
      if (!isSet(id)) {
        router.replace(LOGIN_ROUTE as any);
        return;
      }
      try {
        const res = await postForm('WASReadtransactiondetails', {
          id,
          last_id: lastId ?? '',
          company_id,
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

  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });

  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* Soft glows behind the content */}
      <View pointerEvents="none" style={styles.glowGold} />
      <View pointerEvents="none" style={styles.glowGreen} />

      {/* Navbar (company name, notifications, logout) — no menu on this confirmation screen */}
      <Navbar />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 16) + 30 }]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={[
            styles.card,
            {
              opacity: cardIn,
              transform: [
                { translateY: cardIn.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) },
              ],
            },
          ]}
        >
          {/* Success icon with pulsing halo */}
          <View style={styles.iconWrap}>
            <Animated.View
              pointerEvents="none"
              style={[styles.halo, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
            />
            <Animated.View style={{ transform: [{ scale }] }}>
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconCircle}
              >
                <Ionicons name="checkmark" size={50} color={GOLD_BTN} />
              </LinearGradient>
            </Animated.View>
          </View>

          <View style={styles.badge}>
            <Ionicons name="time" size={12} color="#7A5F14" />
            <Text style={styles.badgeText}>Transaction status</Text>
          </View>
          <Text style={styles.subtitle}>Request Sent Successfully</Text>
          <Text style={styles.desc}>
            Your transaction request has been submitted and is currently being processed.
          </Text>

          {/* Details */}
          <View style={styles.detailsBox}>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={styles.labelWrap}>
                <View style={styles.rowIcon}>
                  <Ionicons name="cash" size={15} color={GREEN_DEEP} />
                </View>
                <Text style={styles.label}>Amount</Text>
              </View>
              {loading ? (
                <ActivityIndicator color={GREEN} size="small" />
              ) : (
                <Text style={styles.valueAmount}>₹ {amount}</Text>
              )}
            </View>
            <View style={styles.row}>
              <View style={styles.labelWrap}>
                <View style={styles.rowIcon}>
                  <Ionicons name="receipt" size={15} color={GREEN_DEEP} />
                </View>
                <Text style={styles.label}>Transaction ID</Text>
              </View>
              {loading ? (
                <ActivityIndicator color={GREEN} size="small" />
              ) : (
                <Text style={styles.value} numberOfLines={1}>
                  {transactionId}
                </Text>
              )}
            </View>
          </View>

          {failed && !loading && (
            <View style={styles.errBox}>
              <Ionicons name="alert-circle" size={16} color={DANGER} />
              <Text style={styles.errText}>
                Unable to load the transaction details. Your request was submitted, you can check it
                under Pending payments.
              </Text>
            </View>
          )}

          <TouchableOpacity activeOpacity={0.88} onPress={goDashboard} style={styles.mainBtnWrap}>
            <LinearGradient
              colors={[GREEN_LIGHT, GREEN_DEEP]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.mainBtn}
            >
              <Ionicons name="home" size={18} color={GOLD_BTN} style={{ marginRight: 8 }} />
              <Text style={styles.mainBtnText}>Back to Dashboard</Text>
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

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

  scroll: { paddingHorizontal: 18, paddingTop: 28 },

  card: {
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 34,
    paddingBottom: 24,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 6,
  },

  /* Icon */
  iconWrap: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  halo: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: GOLD_BTN,
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: GOLD_BTN,
    shadowColor: GREEN,
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },

  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 5,
    marginBottom: 12,
    borderRadius: 14,
    backgroundColor: '#F7EBC4',
  },
  badgeText: { fontSize: 11.5, fontWeight: '800', color: '#7A5F14', letterSpacing: 0.4 },
  subtitle: { fontSize: 22, fontWeight: '800', color: GREEN, marginBottom: 8, textAlign: 'center' },
  desc: {
    fontSize: 13.5,
    lineHeight: 20,
    color: TEXT_MUTED,
    textAlign: 'center',
    marginBottom: 24,
  },

  /* Details */
  detailsBox: {
    alignSelf: 'stretch',
    paddingHorizontal: 16,
    paddingVertical: 4,
    marginBottom: 22,
    borderRadius: 20,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    borderStyle: 'dashed',
  },
  labelWrap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  label: { fontSize: 13, fontWeight: '700', color: TEXT_MUTED },
  value: { fontSize: 14, fontWeight: '800', color: TEXT_DARK, flexShrink: 1, marginLeft: 12 },
  valueAmount: { fontSize: 20, fontWeight: '800', color: GREEN_LIGHT },

  /* Error */
  errBox: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    marginBottom: 18,
    borderRadius: 14,
    backgroundColor: DANGER_SOFT,
    borderWidth: 1,
    borderColor: '#F5B5B0',
  },
  errText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: '600', color: DANGER },

  /* Button */
  mainBtnWrap: {
    alignSelf: 'stretch',
    borderRadius: 16,
    shadowColor: GREEN,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  mainBtn: {
    height: 52,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBtnText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
});