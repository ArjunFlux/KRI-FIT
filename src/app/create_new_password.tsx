// src/app/create_new_password.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
    Image,
    KeyboardAvoidingView,
    PanResponder,
    Pressable,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TextInputProps,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/* ───────────── Theme (KRI-FIT) ───────────── */
const GREEN = '#0F5A2E'; // dark green (buttons, headings)
const GREEN_LIGHT = '#17773F';
const GREEN_DEEP = '#0A4024';
const GOLD = '#B8902B'; // labels / links
const GOLD_SOFT = '#F3D98A';
const CREAM = '#FFFBEF'; // input background
const BORDER = '#EADFBF';
const TEXT_MUTED = '#6B7A6F';
const TEXT_DARK = '#1F2A22';
const DANGER = '#DC2626';
const AMBER = '#C98A00';

const LOGO_IMAGE = require('../../assets/images/kri-fit-logo.png'); // logo inside the circle
const MARK_IMAGE = require('../../assets/images/kri-fit-mark.png'); // small transparent mark for the top bar

const BG_COLORS = ['#E8D69A', '#F4EBC6', '#FCF8E8'] as const;

/* ───────────── API (same backend as Gentech) ───────────── */
const API_URL = 'https://app.loyaltyiz.com/functions/?f=WASupdatepassword';
const COMPANY_ID = 40; // KRI-FIT company id

const getStrength = (val: string) => {
  let score = 0;
  if (val.length >= 8) score++;
  if (/[A-Z]/.test(val)) score++;
  if (/[0-9]/.test(val)) score++;
  if (/[^A-Za-z0-9]/.test(val)) score++;
  return score; // 0 - 4
};

const STRENGTH_META = [
  { label: '', color: BORDER },
  { label: 'Weak', color: DANGER },
  { label: 'Medium', color: '#E0952B' },
  { label: 'Strong', color: '#7DB534' },
  { label: 'Very strong', color: GREEN_LIGHT },
];

/* ───────────── Animated Toast ───────────── */
type ToastType = 'success' | 'error' | 'info';
type ToastData = { id: number; type: ToastType; title: string; message?: string };

const TOAST_DURATION = 3500;
const TOAST_HIDDEN_Y = -220;

const TOAST_THEME: Record<ToastType, { accent: string; icon: keyof typeof Ionicons.glyphMap }> = {
  success: { accent: GREEN_LIGHT, icon: 'checkmark' },
  error: { accent: DANGER, icon: 'close' },
  info: { accent: AMBER, icon: 'information' },
};

function Toast({ toast, onHide }: { toast: ToastData | null; onHide: () => void }) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(TOAST_HIDDEN_Y)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const iconScale = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(1)).current;

  const dismiss = useCallback(() => {
    progress.stopAnimation();
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: TOAST_HIDDEN_Y,
        duration: 260,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start(({ finished }) => finished && onHide());
  }, [onHide, opacity, progress, translateY]);

  // Run the entrance animation whenever a new toast arrives
  useEffect(() => {
    if (!toast) return;

    translateY.setValue(TOAST_HIDDEN_Y);
    opacity.setValue(0);
    iconScale.setValue(0);
    progress.setValue(1);

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        friction: 7,
        tension: 70,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.sequence([
        Animated.delay(150),
        Animated.spring(iconScale, {
          toValue: 1,
          friction: 4,
          tension: 120,
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    Animated.timing(progress, {
      toValue: 0,
      duration: TOAST_DURATION,
      easing: Easing.linear,
      useNativeDriver: false, // animating width
    }).start(({ finished }) => finished && dismiss());

    return () => progress.stopAnimation();
  }, [toast?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Swipe up to dismiss
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderMove: (_, g) => {
        if (g.dy < 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy < -30 || g.vy < -0.5) {
          dismiss();
        } else {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    })
  ).current;

  if (!toast) return null;
  const theme = TOAST_THEME[toast.type];

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        styles.toast,
        { top: insets.top + 8, borderColor: theme.accent, opacity, transform: [{ translateY }] },
      ]}
    >
      <View style={styles.toastRow}>
        <Animated.View
          style={[styles.toastIcon, { backgroundColor: theme.accent, transform: [{ scale: iconScale }] }]}
        >
          <Ionicons name={theme.icon} size={18} color="#FFFFFF" />
        </Animated.View>

        <View style={{ flex: 1 }}>
          <Text style={styles.toastTitle}>{toast.title}</Text>
          {!!toast.message && <Text style={styles.toastMessage}>{toast.message}</Text>}
        </View>

        <TouchableOpacity onPress={dismiss} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="close" size={16} color={TEXT_MUTED} />
        </TouchableOpacity>
      </View>

      <Animated.View
        style={[
          styles.toastProgress,
          {
            backgroundColor: theme.accent,
            width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          },
        ]}
      />
    </Animated.View>
  );
}

/* ───────────── Reusable UI pieces ───────────── */
function Field({
  label,
  icon,
  error,
  valid,
  right,
  ...props
}: TextInputProps & {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  error?: boolean;
  valid?: boolean;
  right?: ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<any>(null);
  const readOnly = props.editable === false;
  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      style={[
        styles.fieldBox,
        readOnly && styles.fieldBoxReadOnly,
        valid && styles.fieldBoxValid,
        error && styles.fieldBoxError,
        focused && styles.fieldBoxOn,
      ]}
    >
      <View style={[styles.fieldIcon, focused && styles.fieldIconOn]}>
        <Ionicons name={icon} size={18} color={focused ? '#FFFFFF' : GOLD} />
      </View>
      <View style={styles.fieldBody}>
        <Text style={[styles.label, focused && styles.labelOn]}>{label.toUpperCase()}</Text>
        <TextInput
          {...props}
          ref={inputRef}
          style={[styles.fieldInput, readOnly && { color: TEXT_MUTED }]}
          placeholderTextColor="#9AA39C"
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
        />
      </View>
      {right}
    </Pressable>
  );
}

function BrandBar() {
  return (
    <View style={styles.brandBar}>
      <Image source={MARK_IMAGE} style={styles.brandIcon} resizeMode="contain" />
      <Text style={styles.brandText}>KRI-FIT</Text>
    </View>
  );
}

function SmallLogo() {
  return (
    <View style={styles.ringOuter}>
      <View style={styles.ringInner}>
        <View style={styles.logoCircle}>
          <Image source={LOGO_IMAGE} style={styles.logoImg} resizeMode="contain" />
        </View>
      </View>
    </View>
  );
}

/* ───────────── Screen ───────────── */
export default function CreateNewPassword() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { number: paramNumber } = useLocalSearchParams<{ number?: string }>();

  const [phoneno, setPhoneno] = useState(paramNumber ? String(paramNumber) : '');
  const [password, setPassword] = useState('');
  const [rePassword, setRePassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showRePw, setShowRePw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pwError, setPwError] = useState(false);
  const [rePwError, setRePwError] = useState(false);

  /* ───── Toast + shake ───── */
  const [toast, setToast] = useState<ToastData | null>(null);
  const shakeAnim = useRef(new Animated.Value(0)).current;

  const showToast = (type: ToastType, title: string, message?: string) => {
    setToast({ id: Date.now(), type, title, message });
  };

  const hideToast = useCallback(() => setToast(null), []);

  const shake = () => {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 1, duration: 60, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: -1, duration: 60, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: 1, duration: 60, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: false }),
    ]).start();
  };

  const shakeStyle = {
    transform: [{ translateX: shakeAnim.interpolate({ inputRange: [-1, 1], outputRange: [-8, 8] }) }],
  };

  // Gentech: var number = sessionStorage.getItem('number'); $("#phoneno").val(number);
  useEffect(() => {
    AsyncStorage.getItem('number').then((n) => {
      if (n) setPhoneno(n);
    });
  }, []);

  const strength = useMemo(() => (password ? getStrength(password) : 0), [password]);
  const meta = STRENGTH_META[strength];
  const matches = rePassword.length > 0 && password === rePassword;
  const mismatch = rePassword.length > 0 && password !== rePassword;

  // Update password (same logic as Gentech: myreseetpassfun)
  const handleUpdate = async () => {
    if (loading) return;

    if (password === '') {
      setPwError(true);
      setRePwError(false);
      shake();
      showToast('error', 'Password Required', 'Please enter your new password.');
      return;
    }
    if (rePassword === '') {
      setPwError(false);
      setRePwError(true);
      shake();
      showToast('info', 'Confirm Password', 'Please re-enter your password.');
      return;
    }
    if (password !== rePassword) {
      setPwError(false);
      setRePwError(true);
      shake();
      showToast('error', "Passwords Don't Match", 'New password and confirm password must be the same.');
      return;
    }

    setPwError(false);
    setRePwError(false);

    const form_data = new FormData();
    form_data.append('password', password);
    form_data.append('phone_no', phoneno);
    form_data.append('company_id', String(COMPANY_ID));

    console.log('phone_no:', phoneno);

    try {
      setLoading(true);
      const res = await fetch(API_URL, {
        method: 'POST',
        body: form_data,
      });
      const htm = await res.text();
      console.log(htm);

      // Gentech: if (htm == 1)
      if (Number(htm) === 1) {
        showToast('success', 'Good job!', 'Password updated successfully!');
        setTimeout(() => router.replace('/'), 1500); // login route
      } else {
        shake();
        showToast('error', 'Update Failed', 'Please try again.');
      }
    } catch (e) {
      showToast('error', 'Network error', 'Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  /* ───────────── UI ───────────── */
  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* decorative background rings */}
      <View pointerEvents="none" style={styles.bgDisc} />
      <View pointerEvents="none" style={styles.bgRingA} />
      <View pointerEvents="none" style={styles.bgRingB} />

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Top area */}
          <View style={[styles.top, { paddingTop: insets.top + 14 }]}>
            <BrandBar />
            <SmallLogo />
          </View>

          {/* White bottom sheet */}
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 26 }]}>
            <View style={styles.handle} />

            <Text style={styles.title}>Create new password</Text>
            <Text style={styles.subtitle}>Set a strong password to secure your account</Text>

            {/* Mobile (read only) */}
            <Field
              label="Mobile no / Username"
              icon="person-outline"
              value={phoneno}
              editable={false}
              placeholder="Mobile No / Username"
              right={<Ionicons name="lock-closed" size={16} color="#B9B49C" />}
            />

            <View style={styles.gap} />

            {/* New password */}
            <Animated.View style={pwError ? shakeStyle : undefined}>
              <Field
                label="New password"
                icon="lock-closed-outline"
                value={password}
                onChangeText={setPassword}
                placeholder="Enter new password"
                secureTextEntry={!showPw}
                autoCapitalize="none"
                autoCorrect={false}
                error={pwError}
                right={
                  <TouchableOpacity onPress={() => setShowPw((s) => !s)} hitSlop={10}>
                    <Ionicons name={showPw ? 'eye-outline' : 'eye-off-outline'} size={20} color={TEXT_MUTED} />
                  </TouchableOpacity>
                }
              />
            </Animated.View>

            {/* Strength bar */}
            <View style={styles.strengthRow}>
              {[1, 2, 3, 4].map((i) => (
                <View
                  key={i}
                  style={[styles.strengthSeg, { backgroundColor: i <= strength ? meta.color : BORDER }]}
                />
              ))}
            </View>
            <Text style={[styles.hint, { color: meta.color }]}>{password ? meta.label : ' '}</Text>

            {/* Confirm password */}
            <Animated.View style={rePwError ? shakeStyle : undefined}>
              <Field
                label="Confirm password"
                icon="shield-checkmark-outline"
                value={rePassword}
                onChangeText={setRePassword}
                placeholder="Re-enter new password"
                secureTextEntry={!showRePw}
                autoCapitalize="none"
                autoCorrect={false}
                error={rePwError || mismatch}
                valid={matches}
                right={
                  <TouchableOpacity onPress={() => setShowRePw((s) => !s)} hitSlop={10}>
                    <Ionicons name={showRePw ? 'eye-outline' : 'eye-off-outline'} size={20} color={TEXT_MUTED} />
                  </TouchableOpacity>
                }
              />
            </Animated.View>
            <Text style={[styles.hint, { color: matches ? GREEN_LIGHT : DANGER }]}>
              {matches ? '✓ Passwords match' : mismatch ? '✕ Passwords do not match' : ' '}
            </Text>

            {/* Update button */}
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={handleUpdate}
              disabled={loading}
              style={styles.primaryWrap}
            >
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.primary}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.primaryText}>Update Password</Text>
                    <View style={styles.primaryIcon}>
                      <Ionicons name="checkmark" size={16} color={GREEN} />
                    </View>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>

            {/* Back link */}
            <View style={styles.linksWrap}>
              <TouchableOpacity onPress={() => router.replace('/')}>
                <Text style={styles.backLink}>
                  Back to <Text style={styles.signInLink}>Login</Text>
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Animated toast (last child so it sits on top) */}
      <Toast toast={toast} onHide={hideToast} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, overflow: 'hidden' },
  scroll: { flexGrow: 1 },

  // Background decoration
  bgDisc: {
    position: 'absolute',
    top: -110,
    right: -90,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  bgRingA: {
    position: 'absolute',
    top: -60,
    right: -50,
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.28)',
  },
  bgRingB: {
    position: 'absolute',
    top: 150,
    left: -100,
    width: 210,
    height: 210,
    borderRadius: 105,
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.22)',
  },

  // Top area
  top: { alignItems: 'center', paddingBottom: 28 },
  brandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
    paddingVertical: 6,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.25)',
  },
  brandIcon: { width: 22, height: 24 },
  brandText: { color: GOLD, fontWeight: '800', fontSize: 14, letterSpacing: 3 },

  // Logo with rings
  ringOuter: {
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(214,190,110,0.26)',
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: 124,
    height: 124,
    borderRadius: 62,
    backgroundColor: 'rgba(214,190,110,0.36)',
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoCircle: {
    width: 102,
    height: 102,
    borderRadius: 51,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: GOLD,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  logoImg: { width: 66, height: 70 },

  // Sheet
  sheet: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 38,
    borderTopRightRadius: 38,
    paddingHorizontal: 24,
    paddingTop: 12,
    shadowColor: '#5A4510',
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
    elevation: 14,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E3DBC0',
    marginBottom: 20,
  },
  title: { fontSize: 28, fontWeight: '800', color: GREEN, letterSpacing: -0.3 },
  subtitle: { fontSize: 14, color: TEXT_MUTED, marginTop: 4, marginBottom: 22, lineHeight: 20 },

  // Fields
  fieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: CREAM,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: BORDER,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 14,
  },
  fieldBoxReadOnly: { backgroundColor: '#F6F1DD' },
  fieldBoxValid: { borderColor: GREEN_LIGHT },
  fieldBoxError: { borderColor: DANGER, backgroundColor: '#FFF5F4' },
  fieldBoxOn: {
    borderColor: GREEN,
    backgroundColor: '#FFFFFF',
    shadowColor: GREEN,
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  fieldIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F7EBC4',
  },
  fieldIconOn: { backgroundColor: GREEN },
  fieldBody: { flex: 1 },
  label: { fontSize: 10.5, color: GOLD, fontWeight: '800', letterSpacing: 0.9 },
  labelOn: { color: GREEN },
  fieldInput: { fontSize: 15.5, color: TEXT_DARK, minHeight: 34, paddingVertical: 4, paddingHorizontal: 0 },
  gap: { height: 14 },

  // Strength
  strengthRow: { flexDirection: 'row', gap: 6, marginTop: 12 },
  strengthSeg: { flex: 1, height: 4, borderRadius: 99 },
  hint: { fontSize: 12, marginTop: 6, marginBottom: 12, minHeight: 16, fontWeight: '700' },

  // Primary button
  primaryWrap: {
    marginTop: 8,
    borderRadius: 18,
    shadowColor: GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 7 },
    elevation: 7,
  },
  primary: {
    height: 56,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#FFFFFF', fontSize: 16.5, fontWeight: '800', letterSpacing: 0.4 },
  primaryIcon: {
    position: 'absolute',
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_SOFT,
  },

  // Links
  linksWrap: { alignItems: 'center', marginTop: 26 },
  backLink: { fontSize: 13, color: TEXT_MUTED },
  signInLink: { color: GOLD, fontWeight: '800' },

  // Toast
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 100,
    elevation: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  toastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 16,
  },
  toastIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastTitle: { fontSize: 15.5, fontWeight: '800', color: TEXT_DARK },
  toastMessage: { fontSize: 12.5, color: TEXT_MUTED, marginTop: 1, lineHeight: 17 },
  toastProgress: { position: 'absolute', bottom: 0, left: 0, height: 3 },
});