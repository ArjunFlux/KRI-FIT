import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { Stack, useRouter } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View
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
const DANGER = '#DC2626';

const LOGO_IMAGE = require('../../assets/images/kri-fit-logo.png'); // big logo inside the circle
const MARK_IMAGE = require('../../assets/images/kri-fit-mark.png'); // small transparent mark for the top bar

/* ───────────── API (same backend as Gentech) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/?f=';
const COMPANY_ID = 40; // KRI-FIT company id

async function postForm(fn: string, fields: Record<string, string | number>): Promise<string> {
  const body = new FormData();
  Object.keys(fields).forEach((k) => body.append(k, String(fields[k])));
  const res = await fetch(API_BASE + fn, { method: 'POST', body });
  return (await res.text()).trim();
}

function tryJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/* ───────────── Save session (uses setItem, works on every AsyncStorage version) ───────────── */
async function saveSession(data: any): Promise<void> {
  const s = (v: any) => (v === undefined || v === null ? '' : String(v));

  const entries: [string, string][] = [
    ['mobile_no', s(data.mobile_no)],
    ['name', s(data.name)],
    ['id', s(data.id)],
    ['company_id', s(data.company_id)],
    ['verification_select', s(data.verification_select)],
    ['aadhar_check', s(data.aadhar_check)],
    ['pan_check', s(data.pan_check)],
    ['bank_check', s(data.bank_check)],
    ['status', s(data.status)],
    ['profile_img', s(data.profile_img)],
    ['user_type', s(data.user_type)],
    ['point_percentage', s(data.user_point_prc)],
    ['banner_section', '1'],
    ['refer_code', s(data.refer_code)],
    ['display_logo', s(data.display_logo)],
    ['type_executive', s(data.type_executive)],
    ['company_name', s(data.company_name)],
    ['play_store_link', s(data.play_store_link)],
    ['Mobile_no', s(data.mobile_no)], // auto-login key
  ];

  await Promise.all(entries.map(([k, v]) => AsyncStorage.setItem(k, v)));

  if (data.address || data.state_name || data.city_name) {
    await AsyncStorage.setItem(
      `user_address_${s(data.mobile_no)}`,
      JSON.stringify({
        address: s(data.address),
        pincode: s(data.pincode),
        state: s(data.state_name),
        city: s(data.city_name),
      })
    );
  }
}

/* ───────────── Reusable UI pieces ───────────── */
function Field({
  label,
  icon,
  right,
  ...props
}: TextInputProps & {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  right?: ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<any>(null);
  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      style={[styles.fieldBox, focused && styles.fieldBoxOn]}
    >
      <View style={[styles.fieldIcon, focused && styles.fieldIconOn]}>
        <Ionicons name={icon} size={18} color={focused ? '#FFFFFF' : GOLD} />
      </View>
      <View style={styles.fieldBody}>
        <Text style={[styles.label, focused && styles.labelOn]}>{label}</Text>
        <TextInput
          {...props}
          ref={inputRef}
          editable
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

function BigLogo() {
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

const BG_COLORS = ['#E8D69A', '#F4EBC6', '#FCF8E8'] as const;


export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  /* ───── State ───── */
  const [userName, setUserName] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [customerCareMobile, setCustomerCareMobile] = useState<string>('');
  const [customerCareEmail, setCustomerCareEmail] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true); // splash (auto-login check)
  const [busy, setBusy] = useState<boolean>(false);
  const initAppCalled = useRef<boolean>(false);

  /* ───── Entrance animation (runs once when the login form appears) ───── */
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!loading) {
      Animated.timing(enter, {
        toValue: 1,
        duration: 750,
        easing: Easing.out(Easing.cubic),
        // JS driver on purpose: with the native driver, Android keeps the inputs'
        // touch area at their pre-animation position, so taps miss the fields.
        useNativeDriver: false,
      }).start();
    }
  }, [loading, enter]);

  const logoAnim = {
    opacity: enter,
    transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }],
  };

  /* ───── Toast alert ───── */
  const alertAnim = useRef(new Animated.Value(0)).current;
  const [alertMsg, setAlertMsg] = useState<string>('');
  const alertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showAlert = (message: string) => {
    if (alertTimer.current) clearTimeout(alertTimer.current);
    setAlertMsg(message);
    alertAnim.setValue(0);
    Animated.spring(alertAnim, { toValue: 1, useNativeDriver: true, friction: 7 }).start();
    alertTimer.current = setTimeout(() => {
      Animated.timing(alertAnim, { toValue: 0, duration: 350, useNativeDriver: true }).start();
    }, 3000);
  };

  /* ───── Account disabled bottom sheet ───── */
  const [disabledVisible, setDisabledVisible] = useState<boolean>(false);
  const disabledAnim = useRef(new Animated.Value(0)).current;

  const showDisabledNotice = () => {
    setDisabledVisible(true);
    disabledAnim.setValue(0);
    Animated.spring(disabledAnim, {
      toValue: 1,
      friction: 9,
      tension: 70,
      useNativeDriver: true,
    }).start();
  };

  const closeDisabledNotice = () => {
    Animated.timing(disabledAnim, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => setDisabledVisible(false));
  };

  const disabledTranslate = disabledAnim.interpolate({ inputRange: [0, 1], outputRange: [380, 0] });
  const disabledOverlay = disabledAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  const showLoginScreen = () => {
    setLoading(false);
    setBusy(false);
  };

  /* ───── Get Location (5s timeout, falls back to 0.0) ───── */
  const getLocation = async (): Promise<{ lat: string; lng: string }> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        console.log('Location Error: Permission Denied');
        return { lat: '0.0', lng: '0.0' };
      }
      const position = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);
      if (!position) {
        console.warn('Location timeout - proceeding with default location');
        return { lat: '0.0', lng: '0.0' };
      }
      const lat = String(position.coords.latitude);
      const lng = String(position.coords.longitude);
      await AsyncStorage.setItem('latitudes', lat);
      await AsyncStorage.setItem('longitudes', lng);
      return { lat, lng };
    } catch (e) {
      console.log('Location Error:', e);
      return { lat: '0.0', lng: '0.0' };
    }
  };

  /* ───── Auto login (10s timeout) ───── */
  const hitApi = async (latitude: string, longitude: string) => {
    const mobile_no = await AsyncStorage.getItem('Mobile_no');
    if (!mobile_no || mobile_no === '' || mobile_no === 'null') {
      showLoginScreen();
      return;
    }

    const fcm_token = (await AsyncStorage.getItem('fcm_token')) || '';

    let requestDone = false;
    const timeout = setTimeout(() => {
      if (!requestDone) {
        requestDone = true;
        showLoginScreen();
      }
    }, 10000);

    try {
      const t = await postForm('WASuserloginApplocal', {
        mobile_no,
        latitude,
        longitude,
        company_id: COMPANY_ID,
        fcm_token,
      });
      if (requestDone) return;
      requestDone = true;
      clearTimeout(timeout);

      const result = tryJson(t);
      if (result != 0 && Array.isArray(result) && result.length > 0) {
        await saveSession(result[0]);
        router.replace('/dashboard' as any); 
      } else {
        showLoginScreen();
      }
    } catch (e) {
      if (requestDone) return;
      requestDone = true;
      clearTimeout(timeout);
      showLoginScreen();
    }
  };

  /* ───── initApp: company details + auto-login ───── */
  useEffect(() => {
    if (initAppCalled.current) return;
    initAppCalled.current = true;

    (async () => {
      const mobile_no = await AsyncStorage.getItem('Mobile_no');

      postForm('WASreadcustomerdetails', { company_id: COMPANY_ID })
        .then((t) => {
          const result = tryJson(t);
          if (result && result[0]) {
            setCustomerCareMobile(String(result[0].customer_care_mobile ?? ''));
            setCustomerCareEmail(String(result[0].customer_care_email ?? ''));
          }
        })
        .catch((e) => console.log('WASreadcustomerdetails error', e));

      if (mobile_no && mobile_no !== '' && mobile_no !== 'null' && mobile_no !== 'undefined') {
        const { lat, lng } = await getLocation();
        hitApi(lat, lng);
      } else {
        showLoginScreen();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ───── Manual login ───── */
  const handleLogin = async () => {
    if (busy) return;

    if (userName.trim().length < 1) {
      showAlert('Please enter user name');
      return;
    }
    if (password.trim().length < 1) {
      showAlert('Please enter password');
      return;
    }

    const fcm_token = (await AsyncStorage.getItem('fcm_token')) || '';

    showAlert('Connecting with server please wait....');
    setBusy(true);

    try {
      const t = await postForm('WASuserloginApp', {
        username: userName,
        password: password,
        company_id: COMPANY_ID,
        fcm_token,
      });
      const result = tryJson(t);

      if (result == 2) {
        showDisabledNotice();
      } else if (result == 0) {
        showAlert('Please check your login details');
      } else if (Array.isArray(result) && result.length > 0) {
        await saveSession(result[0]);
        router.replace('/dashboard' as any); // TODO: your dashboard route
      } else {
        showAlert('Please check your login details');
      }
    } catch (e) {
      showAlert('Server error. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  /* ───────────── UI ───────────── */
  if (loading) {
    return (
      <LinearGradient colors={BG_COLORS} style={[styles.container, styles.splash]}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar barStyle="dark-content" />
        <View pointerEvents="none" style={styles.bgDisc} />
        <View pointerEvents="none" style={styles.bgRingA} />
        <BigLogo />
        <View style={styles.splashLoader}>
          <ActivityIndicator size="small" color={GREEN} />
          <Text style={styles.loadingText}>Connecting...</Text>
        </View>
      </LinearGradient>
    );
  }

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
          bounces={false}
          overScrollMode="never"
        >
          {/* Top area */}
          <View style={[styles.top, { paddingTop: insets.top + 22 }]}>
            <BrandBar />
            <Animated.View style={logoAnim}>
              <BigLogo />
            </Animated.View>
          </View>

          {/* White bottom sheet */}
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 26 }]}>
            <View style={styles.handle} />

            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.subtitle}>Sign in to your KRI-FIT account</Text>

            <Field
              label="USERNAME"
              icon="person-outline"
              placeholder="Enter your username"
              value={userName}
              onChangeText={setUserName}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <View style={styles.gap} />

            <Field
              label="PASSWORD"
              icon="lock-closed-outline"
              placeholder="Enter your password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              right={
                password.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => setShowPassword((p) => !p)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                      size={20}
                      color={TEXT_MUTED}
                    />
                  </TouchableOpacity>
                ) : undefined
              }
            />

            <TouchableOpacity style={styles.forgotWrap} onPress={() => router.push('/forgot_password' as any)}>
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>

            {/* Sign In */}
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={handleLogin}
              disabled={busy}
              style={styles.signInWrap}
            >
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.signIn}
              >
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.signInText}>Sign In</Text>
                    <View style={styles.signInArrow}>
                      <Ionicons name="arrow-forward" size={16} color={GREEN} />
                    </View>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>

            {/* Divider */}
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>New to KRI-FIT?</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Create account */}
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.createBtn}
              onPress={() => router.push('/register' as any)}
            >
              <Ionicons name="person-add-outline" size={18} color={GOLD} />
              <Text style={styles.createText}>Create account</Text>
            </TouchableOpacity>

            {/* Trust line */}
            <View style={styles.secureRow}>
              <Ionicons name="shield-checkmark-outline" size={14} color={TEXT_MUTED} />
              <Text style={styles.secureText}>Secure, encrypted sign in</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Toast */}
      {alertMsg !== '' && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.alertBox,
            {
              opacity: alertAnim,
              transform: [
                { translateY: alertAnim.interpolate({ inputRange: [0, 1], outputRange: [80, 0] }) },
              ],
            },
          ]}
        >
          <Ionicons name="alert-circle" size={20} color="#FFFFFF" />
          <Text style={styles.alertText}>{alertMsg}</Text>
        </Animated.View>
      )}

      {/* Account disabled sheet */}
      <Modal visible={disabledVisible} transparent animationType="none" onRequestClose={closeDisabledNotice}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.noticeOverlay, { opacity: disabledOverlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeDisabledNotice} />
        </Animated.View>

        <View style={styles.noticeWrap} pointerEvents="box-none">
          <Animated.View style={[styles.notice, { transform: [{ translateY: disabledTranslate }] }]}>
            <View style={styles.handle} />

            <View style={styles.noticeHalo}>
              <Ionicons name="ban" size={30} color={DANGER} />
            </View>

            <Text style={styles.noticeTitle}>Account Disabled</Text>
            <Text style={styles.noticeMsg}>
              Your account is currently disabled. Please contact customer care to get it reactivated.
            </Text>

            <View style={styles.contactBox}>
              <View style={styles.contactRow}>
                <View style={styles.contactIcon}>
                  <Ionicons name="call-outline" size={16} color={GREEN} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.contactLabel}>Phone</Text>
                  <Text style={styles.contactValue} selectable>
                    {customerCareMobile || 'Not available'}
                  </Text>
                </View>
              </View>
              <View style={styles.contactDivider} />
              <View style={styles.contactRow}>
                <View style={styles.contactIcon}>
                  <Ionicons name="mail-outline" size={16} color={GREEN} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.contactLabel}>Email</Text>
                  <Text style={styles.contactValue} selectable>
                    {customerCareEmail || 'Not available'}
                  </Text>
                </View>
              </View>
            </View>

            <TouchableOpacity style={styles.noticeBtn} activeOpacity={0.85} onPress={closeDisabledNotice}>
              <Text style={styles.noticeBtnText}>Got It</Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, overflow: 'hidden' },
  scroll: { flexGrow: 1 },

  // Splash
  splash: { alignItems: 'center', justifyContent: 'center' },
  splashLoader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 26 },
  loadingText: { fontSize: 13, color: GREEN, fontWeight: '600', letterSpacing: 0.8 },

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
  top: { alignItems: 'center', paddingBottom: 30 },
  brandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 22,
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

  // Big logo with rings
  ringOuter: {
    width: 216,
    height: 216,
    borderRadius: 108,
    backgroundColor: 'rgba(214,190,110,0.26)',
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: 176,
    height: 176,
    borderRadius: 88,
    backgroundColor: 'rgba(214,190,110,0.36)',
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoCircle: {
    width: 142,
    height: 142,
    borderRadius: 71,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: GOLD,
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  logoImg: { width: 94, height: 100 },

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
    marginBottom: 22,
  },
  title: { fontSize: 28, fontWeight: '800', color: GREEN, letterSpacing: -0.3 },
  subtitle: { fontSize: 14, color: TEXT_MUTED, marginTop: 4, marginBottom: 24 },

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
  fieldInput: { fontSize: 15.5, color: '#1F2A22', minHeight: 34, paddingVertical: 4, paddingHorizontal: 0 },
  gap: { height: 14 },

  forgotWrap: { alignSelf: 'flex-end', marginTop: 12 },
  forgotText: { fontSize: 12.5, color: GOLD, fontWeight: '700' },

  // Sign in
  signInWrap: {
    marginTop: 20,
    borderRadius: 18,
    shadowColor: GREEN,
    shadowOpacity: 0.34,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  signIn: {
    height: 56,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signInText: { color: '#FFFFFF', fontSize: 16.5, fontWeight: '800', letterSpacing: 0.4 },
  signInArrow: {
    position: 'absolute',
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_SOFT,
  },

  // Divider + create account
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 24, marginBottom: 16 },
  dividerLine: { flex: 1, height: 1, backgroundColor: BORDER },
  dividerText: { fontSize: 12, color: TEXT_MUTED },
  createBtn: {
    height: 52,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: GOLD_SOFT,
    backgroundColor: CREAM,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  createText: { color: GREEN, fontSize: 15, fontWeight: '800' },

  secureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 20,
  },
  secureText: { fontSize: 11.5, color: TEXT_MUTED },

  // Toast
  alertBox: {
    position: 'absolute',
    bottom: 50,
    left: 18,
    right: 18,
    alignSelf: 'center',
    maxWidth: 360,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: DANGER,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 18,
    shadowColor: DANGER,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
    zIndex: 999,
  },
  alertText: { flex: 1, color: '#FFFFFF', fontSize: 13.5, fontWeight: '600', lineHeight: 19 },

  // Account disabled sheet
  noticeOverlay: { backgroundColor: 'rgba(0,0,0,0.5)' },
  noticeWrap: { flex: 1, justifyContent: 'flex-end' },
  notice: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 34,
    alignItems: 'center',
  },
  noticeHalo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FDECEA',
    marginBottom: 14,
  },
  noticeTitle: { fontSize: 21, fontWeight: '800', color: GREEN, marginBottom: 6 },
  noticeMsg: {
    color: TEXT_MUTED,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
    paddingHorizontal: 8,
  },
  contactBox: {
    width: '100%',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginBottom: 20,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  contactIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E6F2EA',
  },
  contactLabel: { fontSize: 11, color: GOLD, fontWeight: '700', letterSpacing: 0.4 },
  contactValue: { fontSize: 14.5, color: '#1F2A22', fontWeight: '700', marginTop: 1 },
  contactDivider: { height: 1, backgroundColor: BORDER },
  noticeBtn: {
    width: '100%',
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GREEN,
  },
  noticeBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
});