// src/app/reddemstts_fail.tsx
// Shown by scan.tsx when a scanned QR code is invalid, damaged or already redeemed
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
const GOLD_SOFT = '#F3D98A';
const GOLD_BTN = '#E9C86B';
const CREAM = '#FFFBEF';
const BORDER = '#EADFBF';
const TEXT_DARK = '#1F2A22';
const TEXT_MUTED = '#6B7A6F';
const DANGER = '#DC2626';
const DANGER_SOFT = '#FDECEA';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (same as Gentech) ───────────── */
const API = 'https://app.loyaltyiz.com/functions/?f=';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id

async function postForm(fn: string, data: Record<string, any>, timeoutMs = 10000): Promise<string> {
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
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

const getStored = async (key: string, fallback: string) => {
  const v = await AsyncStorage.getItem(key);
  return v && v !== 'null' && v !== 'undefined' ? v : fallback;
};

const INVALID = {
  title: 'Invalid QR Code',
  desc: 'The QR Code is Invalid, Expired or Damaged.',
};
const REDEEMED = {
  title: 'Already Redeemed',
  desc: 'This QR Code has already been scanned and redeemed.',
};

/* ───────────── Screen ───────────── */
export default function RedeemFail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // htm  = scan id returned by WASAppreadscandetails (empty when the code was not found)
  // code = the raw code that was scanned (display only)
  const { htm, code } = useLocalSearchParams<{ htm?: string; code?: string }>();

  const [checking, setChecking] = useState(!!htm);
  const [msg, setMsg] = useState({
    title: 'Invalid QR Code',
    desc: 'The QR Code is Redeemed, Invalid or Damaged',
  });

  /* ───── Entrance: card slides in, icon pops then shakes ───── */
  const cardIn = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(cardIn, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(180),
        Animated.spring(pop, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }),
        Animated.sequence([
          Animated.timing(shake, { toValue: 1, duration: 70, useNativeDriver: true }),
          Animated.timing(shake, { toValue: -1, duration: 100, useNativeDriver: true }),
          Animated.timing(shake, { toValue: 1, duration: 100, useNativeDriver: true }),
          Animated.timing(shake, { toValue: 0, duration: 70, useNativeDriver: true }),
        ]),
      ]),
    ]).start();
  }, []);

  /* ───── Work out why the code failed (WASappreadredeemstts) ───── */
  useEffect(() => {
    let cancelled = false;

    // nothing to look up -> the code itself was not found
    if (!htm) {
      setMsg(INVALID);
      setChecking(false);
      return;
    }

    (async () => {
      const user_type = await getStored('user_type', '1');
      const id = await getStored('id', '');
      const company_id = await getStored('company_id', FALLBACK_COMPANY_ID);

      // no saved login -> keep the generic message, nothing to look up for
      if (!id) {
        if (!cancelled) setChecking(false);
        return;
      }

      try {
        const result = await postForm('WASappreadredeemstts', {
          datas: htm,
          user_type,
          id,
          company_id,
        });
        if (cancelled) return;

        const clean = (result || '').trim();
        if (clean) {
          const parts = clean.split(',');
          const second = (parts[1] || '').trim();
          if (!second || second === 'null' || second === '0') setMsg(INVALID);
          else setMsg(REDEEMED);
        }
      } catch {
        // keep the generic message if the status lookup fails
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [htm]);

  const goDashboard = () => router.replace('/dashboard' as any);
  const scanAgain = () => router.replace('/scan' as any);

  const shownCode = code || htm || 'N/A';
  const isRedeemed = msg.title === REDEEMED.title;

  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* Soft glows behind the content */}
      <View pointerEvents="none" style={styles.glowGold} />
      <View pointerEvents="none" style={styles.glowRed} />

      {/* Navbar (company name, notifications, logout) — no menu on this result screen */}
      <Navbar />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 16) + 30 }]}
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
          {/* Icon with a soft red halo */}
          <View style={styles.iconHalo}>
            <Animated.View
              style={[
                styles.iconCircle,
                {
                  transform: [
                    { scale: pop },
                    {
                      translateX: shake.interpolate({
                        inputRange: [-1, 1],
                        outputRange: [-7, 7],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Ionicons name={isRedeemed && !checking ? 'repeat' : 'close'} size={46} color="#FFFFFF" />
            </Animated.View>
          </View>

          <View style={styles.badge}>
            <Ionicons name="alert-circle" size={12} color={DANGER} />
            <Text style={styles.badgeText}>Redeem status</Text>
          </View>

          {checking ? (
            <ActivityIndicator color={DANGER} style={{ marginVertical: 24 }} />
          ) : (
            <>
              <Text style={styles.title}>{msg.title}</Text>
              <Text style={styles.desc}>{msg.desc}</Text>
            </>
          )}

          <View style={styles.codeBox}>
            <Text style={styles.codeLabel}>Scanned code</Text>
            <Text style={styles.codeValue} selectable>
              {shownCode}
            </Text>
          </View>

          <TouchableOpacity activeOpacity={0.88} onPress={scanAgain} style={styles.primaryWrap}>
            <LinearGradient
              colors={[GREEN_LIGHT, GREEN_DEEP]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryBtn}
            >
              <Ionicons name="scan" size={18} color={GOLD_BTN} style={{ marginRight: 8 }} />
              <Text style={styles.primaryBtnText}>Scan Again</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity style={styles.ghostBtn} onPress={goDashboard} activeOpacity={0.85}>
            <Ionicons name="home-outline" size={16} color={GREEN} style={{ marginRight: 8 }} />
            <Text style={styles.ghostBtnText}>Back to Dashboard</Text>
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
  glowRed: {
    position: 'absolute',
    bottom: 80,
    left: -110,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(220,38,38,0.06)',
  },

  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 18, paddingTop: 24 },

  card: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    alignItems: 'center',
    paddingTop: 32,
    paddingBottom: 24,
    paddingHorizontal: 22,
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
  iconHalo: {
    width: 116,
    height: 116,
    borderRadius: 58,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DANGER_SOFT,
    marginBottom: 18,
  },
  iconCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: DANGER,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: DANGER,
    shadowOpacity: 0.45,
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
    backgroundColor: DANGER_SOFT,
  },
  badgeText: { fontSize: 11.5, fontWeight: '800', color: DANGER, letterSpacing: 0.4 },

  title: { fontSize: 22, fontWeight: '800', color: GREEN, marginBottom: 6, textAlign: 'center' },
  desc: {
    fontSize: 13.5,
    lineHeight: 20,
    color: TEXT_MUTED,
    textAlign: 'center',
    marginBottom: 20,
  },

  /* Scanned code */
  codeBox: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: 24,
    borderRadius: 18,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: GOLD_SOFT,
    backgroundColor: CREAM,
  },
  codeLabel: { fontSize: 11.5, fontWeight: '700', color: TEXT_MUTED, marginBottom: 4 },
  codeValue: {
    fontSize: 15,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: TEXT_DARK,
    textAlign: 'center',
  },

  /* Buttons */
  primaryWrap: {
    width: '100%',
    borderRadius: 16,
    shadowColor: GREEN,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  primaryBtn: {
    height: 52,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
  ghostBtn: {
    width: '100%',
    height: 50,
    marginTop: 10,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  ghostBtnText: { fontSize: 14, fontWeight: '800', color: TEXT_DARK },
});