// src/app/type_code.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
    Keyboard,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Navbar from './components/navbar';
import Sidebar from './components/sidebar';

/* ───────────── Theme (KRI-FIT, same as scan.tsx) ───────────── */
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
const DANGER = '#DC2626';
const DANGER_SOFT = '#FDECEA';
const GOLD_SHEET_SOFT = '#F7EBC4';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (same as Gentech) ───────────── */
const API = 'https://app.loyaltyiz.com/functions/';
const COMPANY_ID = '40'; // KRI-FIT

type SheetType = 'error' | 'success' | 'info';

/* ───────────── Helpers ───────────── */
async function postForm(fn: string, data: Record<string, any>, timeoutMs = 15000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const body = Object.entries(data)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v ?? ''))}`)
      .join('&');
    const res = await fetch(`${API}?f=${fn}`, {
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
  return v && v !== '0' && v !== 'null' && v !== 'undefined' ? v : fallback;
};

/* ───────────── Screen ───────────── */
export default function type_code() {
  const router = useRouter();

  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [sheet, setSheet] = useState<{
    visible: boolean;
    type: SheetType;
    title: string;
    msg: string;
    btn: string;
  }>({ visible: false, type: 'error', title: '', msg: '', btn: 'OK, Got it' });

  const sheetAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : ''));
  }, []);

  /* ───── Bottom sheet ───── */
  const showSheet = (type: SheetType, title: string, msg: string, btn = 'OK, Got it') => {
    setSheet({ visible: true, type, title, msg, btn });
    sheetAnim.setValue(0);
    Animated.spring(sheetAnim, { toValue: 1, friction: 9, tension: 70, useNativeDriver: true }).start();
  };

  const closeSheet = () => {
    Animated.timing(sheetAnim, {
      toValue: 0,
      duration: 220,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => setSheet((s) => ({ ...s, visible: false })));
  };

  const sheetTranslate = sheetAnim.interpolate({ inputRange: [0, 1], outputRange: [380, 0] });
  const overlayOpacity = sheetAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  /* ───── Check code (same flow as the scan page) ───── */
  const checkCode = async () => {
    if (loading) return;
    Keyboard.dismiss();

    const redeem_code = code.trim();
    if (!redeem_code) {
      showSheet('error', 'Code Required', 'Please enter a valid redeem code to continue.', 'Try Again');
      return;
    }

    const user_type = await getStored('user_type', '1');
    const id = await getStored('id', '');

    if (!id) {
      showSheet('error', 'Session Expired', 'Your session has expired. Please log in again.', 'OK');
      return;
    }

    setLoading(true);
    try {
      // 1) does the code exist?
      const htm = await postForm('WASAppreadscandetails', {
        code: redeem_code,
        user_type,
        company_id: COMPANY_ID,
        user_id: id,
        id,
        scan_type: 'single',
      });
      const cleanHtm = (htm || '').trim();

      if (!cleanHtm || cleanHtm === '0') {
        router.push({ pathname: '/reddemstts_fail', params: { htm: '', code: redeem_code } } as any);
        return;
      }

      // 2) is it still redeemable?
      const result = await postForm('WASappreadredeemstts', {
        datas: cleanHtm,
        user_type,
        id,
        company_id: COMPANY_ID,
      });
      const cleanResult = (result || '').trim();
      const resArr = cleanResult.split(',');

      if (cleanResult && cleanResult !== '0' && resArr.length >= 2) {
        setCode('');
        router.push({ pathname: '/redeem_statusPoint', params: { datas: cleanHtm } } as any);
      } else {
        // already redeemed / invalid -> fail page decides which message to show
        router.push({
          pathname: '/reddemstts_fail',
          params: { htm: cleanHtm, code: redeem_code },
        } as any);
      }
    } catch {
      showSheet(
        'error',
        'Connection Error',
        'Unable to reach the server. Please check your internet connection and try again.',
        'Retry',
      );
    } finally {
      setLoading(false);
    }
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/dashboard' as any);
  };

  const sheetColor = sheet.type === 'error' ? DANGER : sheet.type === 'success' ? GREEN_LIGHT : GOLD;
  const sheetSoft =
    sheet.type === 'error' ? DANGER_SOFT : sheet.type === 'success' ? MINT : GOLD_SHEET_SOFT;
  const sheetIcon =
    sheet.type === 'error' ? 'close-circle' : sheet.type === 'success' ? 'checkmark-circle' : 'alert-circle';
  const sheetBtnColor = sheet.type === 'error' ? DANGER : GREEN_LIGHT;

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

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Title row */}
          <View style={styles.titleRow}>
            <View style={styles.titleLeft}>
              <View style={styles.titleBar} />
              <View>
                <Text style={styles.eyebrow}>Enter manually</Text>
                <Text style={styles.title}>Type QR Code</Text>
              </View>
            </View>
            <TouchableOpacity activeOpacity={0.85} style={styles.backPill} onPress={goBack}>
              <Ionicons name="arrow-back" size={15} color={GREEN} />
              <Text style={styles.backPillText}>Back</Text>
            </TouchableOpacity>
          </View>

          {/* Banner */}
          <View style={styles.banner}>
            <View style={styles.avatar}>
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.avatarInner}
              >
                <Ionicons name="qr-code-outline" size={36} color={GOLD_BTN} />
              </LinearGradient>
              <View style={styles.checkBadge}>
                <Ionicons name="checkmark" size={12} color={GREEN_DEEP} />
              </View>
            </View>
            <Text style={styles.bannerTitle}>Have a coupon code?</Text>
            <Text style={styles.bannerSub}>Enter your coupon code below to claim points</Text>
          </View>

          {/* Form card */}
          <View style={styles.card}>
            <View style={styles.labelRow}>
              <View style={styles.labelIcon}>
                <Ionicons name="key-outline" size={14} color={GREEN_DEEP} />
              </View>
              <Text style={styles.sectionLabel}>ENTER YOUR CODE</Text>
            </View>

            <View style={[styles.inputWrap, focused && styles.inputWrapFocus]}>
              <Ionicons
                name="qr-code-outline"
                size={20}
                color={focused ? GREEN_LIGHT : GOLD}
                style={{ marginRight: 10 }}
              />
              <TextInput
                style={styles.input}
                value={code}
                onChangeText={setCode}
                placeholder="Please enter redeem code"
                placeholderTextColor="#9AA79E"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                returnKeyType="done"
                onSubmitEditing={checkCode}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                selectionColor={GREEN_LIGHT}
              />
              {code.length > 0 && (
                <TouchableOpacity onPress={() => setCode('')} hitSlop={10}>
                  <Ionicons name="close-circle" size={18} color={TEXT_MUTED} />
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={checkCode}
              disabled={loading}
              style={[styles.btnWrap, loading && { opacity: 0.8 }]}
            >
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.primaryBtn}
              >
                {loading ? (
                  <ActivityIndicator color={GOLD_BTN} />
                ) : (
                  <>
                    <Ionicons name="search" size={17} color={GOLD_BTN} style={{ marginRight: 8 }} />
                    <Text style={styles.primaryBtnText}>Check Code</Text>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={styles.ghostBtn} activeOpacity={0.85} onPress={goBack}>
              <Ionicons name="close" size={16} color={TEXT_DARK} style={{ marginRight: 6 }} />
              <Text style={styles.ghostBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* ───── Side drawer ───── */}
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* ───── Bottom sheet alert ───── */}
      <Modal visible={sheet.visible} transparent animationType="none" onRequestClose={closeSheet}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { opacity: overlayOpacity, backgroundColor: 'rgba(0,0,0,0.5)' }]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={closeSheet} />
        </Animated.View>

        <View style={styles.sheetWrap} pointerEvents="box-none">
          <Animated.View style={[styles.sheet, { transform: [{ translateY: sheetTranslate }] }]}>
            <View style={styles.sheetHandle} />
            <View
              style={[
                styles.sheetIcon,
                { backgroundColor: sheetSoft, borderColor: `${sheetColor}55` },
              ]}
            >
              <Ionicons name={sheetIcon as any} size={32} color={sheetColor} />
            </View>
            <Text style={styles.sheetTitle}>{sheet.title}</Text>
            <Text style={styles.sheetMsg}>{sheet.msg}</Text>
            <TouchableOpacity
              style={[styles.sheetBtn, { backgroundColor: sheetBtnColor }]}
              activeOpacity={0.85}
              onPress={closeSheet}
            >
              <Text style={styles.sheetBtnText}>{sheet.btn}</Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </Modal>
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

  scroll: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 40 },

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
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  backPillText: { fontSize: 13, fontWeight: '800', color: GREEN },

  /* Banner */
  banner: { alignItems: 'center', marginTop: 10, marginBottom: 24 },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: GOLD_BTN,
    backgroundColor: CREAM,
    marginBottom: 14,
    shadowColor: GOLD,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  avatarInner: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBadge: {
    position: 'absolute',
    right: 0,
    bottom: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  bannerTitle: { color: GREEN, fontSize: 22, fontWeight: '800' },
  bannerSub: {
    color: TEXT_MUTED,
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
    maxWidth: 290,
    lineHeight: 18,
  },

  /* Form card */
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    padding: 20,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 5,
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  labelIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  sectionLabel: { color: GREEN, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  inputWrapFocus: { borderColor: GREEN_LIGHT, backgroundColor: '#FFFFFF' },
  input: {
    flex: 1,
    color: TEXT_DARK,
    fontSize: 15,
    fontWeight: '700',
    paddingVertical: 0,
  },

  /* Buttons */
  btnWrap: {
    marginTop: 18,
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
  ghostBtn: {
    marginTop: 10,
    height: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  ghostBtnText: { fontSize: 13.5, fontWeight: '800', color: TEXT_DARK },

  /* Bottom sheet */
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 34,
    alignItems: 'center',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: BORDER,
    marginBottom: 18,
  },
  sheetIcon: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 14,
  },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: GREEN, marginBottom: 6, textAlign: 'center' },
  sheetMsg: {
    fontSize: 13.5,
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
    paddingHorizontal: 12,
  },
  sheetBtn: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 16,
  },
  sheetBtnText: { fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' },
});