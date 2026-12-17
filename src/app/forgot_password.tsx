import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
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
const API_BASE = 'https://app.loyaltyiz.com/functions/?f=';
const COMPANY_ID = 40; // KRI-FIT company id

async function postForm(fn: string, fields: Record<string, string | number>): Promise<string> {
  const body = new FormData();
  Object.keys(fields).forEach((k) => body.append(k, String(fields[k])));
  const res = await fetch(API_BASE + fn, { method: 'POST', body });
  return (await res.text()).trim();
}

/* ───────────── Animated Toast ───────────── */
type ToastType = 'success' | 'error' | 'info';
type ToastData = { id: number; type: ToastType; title: string; message?: string };

const TOAST_DURATION = 3500;
const TOAST_HIDDEN_Y = -180;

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
  ...props
}: TextInputProps & {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  error?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<any>(null);
  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      style={[styles.fieldBox, error && styles.fieldBoxError, focused && styles.fieldBoxOn]}
    >
      <View style={[styles.fieldIcon, focused && styles.fieldIconOn]}>
        <Ionicons name={icon} size={18} color={focused ? '#FFFFFF' : GOLD} />
      </View>
      <View style={styles.fieldBody}>
        <Text style={[styles.label, focused && styles.labelOn]}>{label.toUpperCase()}</Text>
        <TextInput
          {...props}
          ref={inputRef}
          style={styles.fieldInput}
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
    </Pressable>
  );
}

function PrimaryButton({
  title,
  onPress,
  loading,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: object;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      disabled={loading}
      style={[styles.primaryWrap, style]}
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
            <Text style={styles.primaryText}>{title}</Text>
            {icon ? (
              <View style={styles.primaryIcon}>
                <Ionicons name={icon} size={16} color={GREEN} />
              </View>
            ) : null}
          </>
        )}
      </LinearGradient>
    </TouchableOpacity>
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
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  /* ───── State (same flow as Gentech) ───── */
  // 'username' = #usernamediv (info), 'password' = #passworddiv (mobile + send OTP)
  const [mode, setMode] = useState<'username' | 'password'>('username');
  const [phoneno, setPhoneno] = useState<string>(''); // #phoneno
  const [otpSent, setOtpSent] = useState<boolean>(false); // #otpdiv visible
  const [sentOtp, setSentOtp] = useState<string>(''); // "Send_otp_for_reset_password"
  const [otpinboxdiv, setOtpinboxdiv] = useState<string>(''); // #otpinboxdiv
  const [phoneError, setPhoneError] = useState<boolean>(false);
  const [otpError, setOtpError] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);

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

  /* ───── Send OTP ───── */
  const handleSendOtp = async () => {
    if (busy) return;

    if (phoneno.length !== 10) {
      setPhoneError(true);
      shake();
      showToast('error', 'Invalid Number', 'Please enter a 10 digit mobile number');
      return;
    }
    setPhoneError(false);

    try {
      setBusy(true);
      const htm = await postForm('WASappreadmobileotpforget', {
        create_mobileno: phoneno,
        company_id: COMPANY_ID,
      });

      if (Number(htm) > 1) {
        // OTP sent -> show OTP section, hide the mobile section
        await AsyncStorage.setItem('Send_otp_for_reset_password', htm);
        setSentOtp(htm);
        setOtpinboxdiv('');
        setOtpError(false);
        setOtpSent(true);
        showToast('success', 'OTP Sent', `Verification code sent to ${phoneno}`);
      } else if (Number(htm) === 0) {
        showToast('error', 'Something went wrong', 'Please try again');
      } else {
        setPhoneError(true);
        shake();
        showToast('error', 'Invalid Number', 'Please check your mobile number');
      }
    } catch (e) {
      showToast('error', 'Connection error', 'Server connection error. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  /* ───── Confirm OTP ───── */
  const handleConfirmOtp = async () => {
    if (otpinboxdiv.trim().length === 0) {
      setOtpError(true);
      shake();
      showToast('info', 'Enter OTP', 'Please type the code we sent you');
      return;
    }
    setOtpError(false);

    const otps = sentOtp || (await AsyncStorage.getItem('Send_otp_for_reset_password')) || '';

    if (Number(otpinboxdiv) === Number(otps)) {
      showToast('success', 'Verified!', 'OTP verified successfully');
      await AsyncStorage.setItem('number', phoneno);
      await AsyncStorage.removeItem('Send_otp_for_reset_password');
      setTimeout(() => router.push('/create_new_password' as any), 1200);
    } else {
      setOtpError(true);
      shake();
      showToast('error', 'Wrong OTP', 'Please enter the correct OTP');
    }
  };

  const handleBackToSignIn = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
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

            <Text style={styles.title}>Forgot password?</Text>
            <Text style={styles.subtitle}>Select an option to recover your account</Text>

            {/* Option selector */}
            <View style={styles.optionRow}>
              <TouchableOpacity
                style={[styles.optionBtn, mode === 'username' && styles.optionBtnActive]}
                activeOpacity={0.85}
                onPress={() => {
                  setMode('username');
                  setOtpSent(false);
                }}
              >
                <Ionicons name="person-outline" size={16} color={mode === 'username' ? GREEN : GOLD} />
                <Text style={[styles.optionText, mode === 'username' && { color: GREEN }]}>Username</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.optionBtn, mode === 'password' && styles.optionBtnActive]}
                activeOpacity={0.85}
                onPress={() => setMode('password')}
              >
                <Ionicons name="key-outline" size={16} color={mode === 'password' ? GREEN : GOLD} />
                <Text style={[styles.optionText, mode === 'password' && { color: GREEN }]}>Reset Password</Text>
              </TouchableOpacity>
            </View>

            {/* ───── USERNAME INFO ───── */}
            {mode === 'username' && (
              <View style={styles.infoBox}>
                <View style={styles.infoIcon}>
                  <Ionicons name="information" size={16} color="#FFFFFF" />
                </View>
                <Text style={styles.infoText}>Your Mobile Number is your Username.</Text>
              </View>
            )}

            {/* ───── MOBILE NUMBER + SEND OTP ───── */}
            {mode === 'password' && !otpSent && (
              <View style={{ marginTop: 22 }}>
                <Animated.View style={phoneError ? shakeStyle : undefined}>
                  <Field
                    label="Mobile number"
                    icon="call-outline"
                    placeholder="Enter 10-digit mobile number"
                    value={phoneno}
                    onChangeText={(t) => setPhoneno(t.replace(/[^0-9]/g, '').slice(0, 10))}
                    keyboardType="number-pad"
                    maxLength={10}
                    error={phoneError}
                  />
                </Animated.View>

                <PrimaryButton title="Send OTP" icon="arrow-forward" loading={busy} onPress={handleSendOtp} />
              </View>
            )}

            {/* ───── OTP ───── */}
            {mode === 'password' && otpSent && (
              <View style={{ marginTop: 22 }}>
                <Animated.View style={otpError ? shakeStyle : undefined}>
                  <Field
                    label="Verification OTP"
                    icon="lock-closed-outline"
                    placeholder="Enter 6-digit OTP"
                    value={otpinboxdiv}
                    onChangeText={(t) => setOtpinboxdiv(t.replace(/[^0-9]/g, '').slice(0, 6))}
                    keyboardType="number-pad"
                    maxLength={6}
                    error={otpError}
                  />
                </Animated.View>
                <View style={styles.hintRow}>
                  <Ionicons name="chatbubble-ellipses-outline" size={14} color={TEXT_MUTED} />
                  <Text style={styles.hintText}>Code sent to +91 {phoneno}</Text>
                </View>

                <View style={styles.otpActions}>
                  <TouchableOpacity
                    style={styles.resendBtn}
                    activeOpacity={0.85}
                    onPress={handleSendOtp}
                    disabled={busy}
                  >
                    <Text style={styles.resendText}>Resend OTP</Text>
                  </TouchableOpacity>

                  <PrimaryButton
                    title="Confirm OTP"
                    onPress={handleConfirmOtp}
                    style={{ flex: 1.4, marginTop: 0 }}
                  />
                </View>
              </View>
            )}

            {/* Links */}
            <View style={styles.linksWrap}>
              <TouchableOpacity onPress={handleBackToSignIn}>
                <Text style={styles.backLink}>
                  Remembered it? <Text style={styles.signInLink}>Back to sign in</Text>
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Back button (floats over the top area) */}
      <TouchableOpacity
        style={[styles.backButton, { top: insets.top + 10 }]}
        onPress={handleBackToSignIn}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Ionicons name="chevron-back" size={22} color={GREEN} />
      </TouchableOpacity>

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

  backButton: {
    position: 'absolute',
    left: 18,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.3)',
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

  // Option selector
  optionRow: { flexDirection: 'row', gap: 10 },
  optionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: CREAM,
  },
  optionBtnActive: { borderColor: GREEN, backgroundColor: '#F1F8F3' },
  optionText: { fontSize: 13, fontWeight: '700', color: TEXT_MUTED },

  // Username info
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#E6F2EA',
    borderWidth: 1,
    borderColor: 'rgba(15,90,46,0.25)',
  },
  infoIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  infoText: { flex: 1, fontSize: 13.5, color: TEXT_DARK, lineHeight: 19 },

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
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  hintText: { fontSize: 11.5, color: TEXT_MUTED },

  // Primary button
  primaryWrap: {
    marginTop: 22,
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

  // OTP actions
  otpActions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  resendBtn: {
    flex: 1,
    height: 56,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: GOLD_SOFT,
    backgroundColor: CREAM,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resendText: { fontSize: 15, fontWeight: '800', color: GREEN },

  // Links
  linksWrap: { alignItems: 'center', marginTop: 28 },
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