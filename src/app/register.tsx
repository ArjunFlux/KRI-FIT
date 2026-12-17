import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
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
const USER_TYPES_COMPANY_ID = COMPANY_ID;
const COMPANY_ID_B64 = 'NDA='; // base64 of "40" (used in the Terms / Privacy links)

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

/* ───────────── Types ───────────── */
type UserType = { id: string; user_type: string };
type StateItem = { id: string; state_name: string };
type CityItem = { id: string; city_name: string };

/* ───────────── Toast notification ───────────── */
const TOAST_DURATION = 3200;
const TOAST_HIDDEN_Y = -200;

type ToastType = 'success' | 'error' | 'warning';
type ToastState = { id: number; visible: boolean; type: ToastType; title: string; message: string };

const TOAST_THEME: Record<
  ToastType,
  { icon: keyof typeof Ionicons.glyphMap; color: string; border: string; bg: string }
> = {
  success: { icon: 'checkmark-circle', color: GREEN, border: 'rgba(15,90,46,0.28)', bg: '#E6F2EA' },
  error: { icon: 'alert-circle', color: DANGER, border: 'rgba(220,38,38,0.30)', bg: '#FDECEA' },
  warning: { icon: 'warning', color: AMBER, border: 'rgba(201,138,0,0.35)', bg: '#FFF4D6' },
};

function Toast({ id, visible, type, title, message, onHide }: ToastState & { onHide: () => void }) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(TOAST_HIDDEN_Y)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);
  const theme = TOAST_THEME[type];

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.stopAnimation();
      progress.setValue(0);

      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, speed: 14, bounciness: 7 }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start();

      // countdown bar → auto hide
      Animated.timing(progress, {
        toValue: 1,
        duration: TOAST_DURATION,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) onHide();
      });
    } else if (mounted) {
      progress.stopAnimation();
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: TOAST_HIDDEN_Y,
          duration: 260,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
      ]).start(() => setMounted(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, id]);

  if (!mounted) return null;

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['100%', '0%'] });

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.toastWrap, { top: insets.top + 8, opacity, transform: [{ translateY }] }]}
    >
      <TouchableOpacity activeOpacity={0.92} onPress={onHide} style={styles.toastOuter}>
        <View style={[styles.toast, { borderColor: theme.border }]}>
          <View style={[styles.toastStripe, { backgroundColor: theme.color }]} />

          <View style={styles.toastBody}>
            <View style={[styles.toastIcon, { backgroundColor: theme.bg, borderColor: theme.border }]}>
              <Ionicons name={theme.icon} size={22} color={theme.color} />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.toastTitle}>{title}</Text>
              <Text style={styles.toastMsg}>{message}</Text>
            </View>

            <View style={styles.toastClose}>
              <Ionicons name="close" size={14} color={TEXT_MUTED} />
            </View>
          </View>

          <View style={styles.toastTrack}>
            <Animated.View style={[styles.toastProgress, { width: barWidth, backgroundColor: theme.color }]} />
          </View>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

/* ───────────── Confirm dialog (replaces the Cancel / OK Alert) ───────────── */
function ConfirmDialog({
  visible,
  title,
  message,
  confirmText,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmText: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.dialogBackdrop}>
        <View style={styles.dialog}>
          <View style={styles.dialogIcon}>
            <Ionicons name="person-add-outline" size={30} color={GREEN} />
          </View>
          <Text style={styles.dialogTitle}>{title}</Text>
          <Text style={styles.dialogMsg}>{message}</Text>

          <View style={styles.dialogBtns}>
            <TouchableOpacity style={[styles.dialogBtn, styles.dialogCancel]} activeOpacity={0.85} onPress={onCancel}>
              <Text style={styles.dialogCancelText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.dialogConfirmWrap} activeOpacity={0.85} onPress={onConfirm}>
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.dialogBtn, { flex: 0, width: '100%' }]}
              >
                <Text style={styles.dialogConfirmText}>{confirmText}</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* ───────────── Reusable UI pieces ───────────── */

function Field({
  label,
  required,
  icon,
  error,
  valid,
  right,
  left,
  ...props
}: TextInputProps & {
  label?: string;
  required?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  error?: boolean;
  valid?: boolean;
  right?: ReactNode;
  left?: ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<any>(null);
  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      style={[
        styles.fieldBox,
        !icon && styles.fieldBoxPlain,
        valid && styles.fieldBoxValid,
        error && styles.fieldBoxError,
        focused && styles.fieldBoxOn,
      ]}
    >
      {left}
      {icon ? (
        <View style={[styles.fieldIcon, focused && styles.fieldIconOn]}>
          <Ionicons name={icon} size={18} color={focused ? '#FFFFFF' : GOLD} />
        </View>
      ) : null}
      <View style={styles.fieldBody}>
        {label ? (
          <Text style={[styles.label, focused && styles.labelOn]}>
            {label.toUpperCase()}
            {required ? <Text style={{ color: DANGER }}> *</Text> : null}
          </Text>
        ) : null}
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
      {right}
    </Pressable>
  );
}

function PrimaryButton({
  title,
  onPress,
  loading,
  disabled,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: object;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      disabled={disabled || loading}
      style={[styles.primaryWrap, { opacity: disabled ? 0.45 : 1 }, style]}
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

function Stepper({ step }: { step: number }) {
  const items = ['Account', 'Verify', 'Details'];
  return (
    <View style={styles.stepper}>
      {items.map((label, i) => {
        const n = i + 1;
        const done = step > n;
        const active = step === n;
        return (
          <View key={label} style={styles.stepItem}>
            <View style={styles.stepTrack}>
              <View style={[styles.stepLine, i === 0 && { opacity: 0 }, step >= n && styles.stepLineOn]} />
              <View style={[styles.stepCircle, (active || done) && styles.stepCircleOn]}>
                {done ? (
                  <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                ) : (
                  <Text style={[styles.stepNum, active && { color: '#FFFFFF' }]}>{n}</Text>
                )}
              </View>
              <View
                style={[styles.stepLine, i === items.length - 1 && { opacity: 0 }, step > n && styles.stepLineOn]}
              />
            </View>
            <Text style={[styles.stepLabel, (active || done) && { color: GREEN, fontWeight: '800' }]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

function SectionTitle({ icon, title }: { icon: keyof typeof Ionicons.glyphMap; title: string }) {
  return (
    <View style={styles.sectionTitle}>
      <View style={styles.sectionIcon}>
        <Ionicons name={icon} size={14} color={GREEN} />
      </View>
      <Text style={styles.sectionText}>{title}</Text>
      <View style={styles.sectionLine} />
    </View>
  );
}

/* ───────────── Simple dropdown (modal) ───────────── */
function SelectField({
  label,
  placeholder,
  value,
  options,
  onSelect,
  hasError,
}: {
  label: string;
  placeholder: string;
  value: string;
  options: { id: string; name: string }[];
  onSelect: (id: string) => void;
  hasError?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.id === value);
  return (
    <>
      <Pressable
        style={[styles.fieldBox, styles.fieldBoxPlain, hasError && styles.fieldBoxError, open && styles.fieldBoxOn]}
        onPress={() => setOpen(true)}
      >
        <View style={styles.fieldBody}>
          <Text style={[styles.label, open && styles.labelOn]}>
            {label.toUpperCase()}
            <Text style={{ color: DANGER }}> *</Text>
          </Text>
          <Text style={[styles.selectText, !selected && { color: '#9AA39C' }]} numberOfLines={1}>
            {selected ? selected.name : placeholder}
          </Text>
        </View>
        <Ionicons name="chevron-down" size={18} color={TEXT_MUTED} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={() => setOpen(false)}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>{placeholder}</Text>
              <TouchableOpacity onPress={() => setOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={GREEN} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={options}
              keyExtractor={(i) => i.id}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={<Text style={styles.modalEmpty}>No options available</Text>}
              renderItem={({ item }) => {
                const isSel = item.id === value;
                return (
                  <TouchableOpacity
                    style={[styles.modalItem, isSel && styles.modalItemSel]}
                    onPress={() => {
                      onSelect(item.id);
                      setOpen(false);
                    }}
                  >
                    <Text style={[styles.modalItemText, isSel && { color: GREEN, fontWeight: '800' }]}>
                      {item.name}
                    </Text>
                    {isSel && <Ionicons name="checkmark-circle" size={18} color={GREEN} />}
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

export default function RegisterScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  /* ───── Step control: 1 = role, 2 = verify phone, 3 = details, 4 = success ───── */
  const [step, setStep] = useState<number>(1);

  /* ───── Notifications (toast + confirm dialog) ───── */
  const [toast, setToast] = useState<ToastState>({
    id: 0,
    visible: false,
    type: 'success',
    title: '',
    message: '',
  });
  const [confirmVisible, setConfirmVisible] = useState<boolean>(false);

  const showToast = (type: ToastType, title: string, message: string) =>
    setToast({ id: Date.now(), visible: true, type, title, message });
  const hideToast = () => setToast((t) => ({ ...t, visible: false }));

  /* ───── Step 1: role / dealer ───── */
  const [userTypes, setUserTypes] = useState<UserType[]>([]);
  const [ruoptdiv, setRuoptdiv] = useState<string>('0');
  const [points, setPoints] = useState<string>('');
  const [dealer_code, setDealerCode] = useState<string>('');
  const [dealerdiv, setDealerdiv] = useState<string>('');
  const [dealerdivmsg, setDealerdivmsg] = useState<string>('');
  const [dealerdivmsg_valid, setDealerdivmsgValid] = useState<string>('');

  /* ───── Step 2: mobile + OTP ───── */
  const [mobileno, setMobileno] = useState<string>('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpFocus, setOtpFocus] = useState<number>(-1);
  const [sendOtpValue, setSendOtpValue] = useState<string>('');
  const [showMsg, setShowMsg] = useState<{ text: string; color: string }>({ text: '', color: 'green' });
  const [mobilenomsg, setMobilenomsg] = useState<string>(''); // 'Mobile number Verified'
  const [mobilenopartmsg, setMobilenopartmsg] = useState<string>('');
  const [sendingOtp, setSendingOtp] = useState<boolean>(false);
  const otpRefs = useRef<any[]>([]);
  const otpdiv = otpDigits.join('');

  /* ───── Step 3: details ───── */
  const [company_name, setCompanyName] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [addressdiv, setAddressdiv] = useState<string>('');
  const [pindiv, setPindiv] = useState<string>('');
  const [states, setStates] = useState<StateItem[]>([]);
  const [cities, setCities] = useState<CityItem[]>([]);
  const [state, setState] = useState<string>('0');
  const [city_id, setCityId] = useState<string>('0');
  const [enterpassword, setEnterpassword] = useState<string>('');
  const [re_enterpassword, setReEnterpassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showReferral, setShowReferral] = useState<boolean>(false);
  const [referraldiv, setReferraldiv] = useState<string>('');
  const [user_id_referred_code, setUserIdReferredCode] = useState<string>('0');
  const [terms, setTerms] = useState<boolean>(false);
  const [privacy, setPrivacy] = useState<boolean>(false);
  const [submitted, setSubmitted] = useState<boolean>(false); // for red borders
  const [msg, setMsg] = useState<{ text: string; color: string }>({ text: '', color: 'green' });
  const [saving, setSaving] = useState<boolean>(false);

  const mobileVerified = mobilenomsg === 'Mobile number Verified';

  /* ───── Load user types + states on mount ───── */
  useEffect(() => {
    (async () => {
      try {
        const t = await postForm('FatchAllUserTypes', { company_id: USER_TYPES_COMPANY_ID });
        const j = tryJson(t);
        if (Array.isArray(j)) setUserTypes(j);
      } catch (e) {
        console.log('FatchAllUserTypes error', e);
      }
      try {
        const t = await postForm('appreadstatedetails', { company_id: COMPANY_ID });
        const j = tryJson(t);
        if (Array.isArray(j)) setStates(j);
      } catch (e) {
        console.log('appreadstatedetails error', e);
      }
    })();
  }, []);

  /* ───────────── Handlers (same logic as Gentech) ───────────── */

  // Role card selected
  const handleSelectRole = async (id: string) => {
    setRuoptdiv(id);
    setCompanyName(Number(id) === 1 ? 'NONE' : '');
    setDealerCode('');
    setDealerdiv('');
    setDealerdivmsg('');
    setDealerdivmsgValid('');
    try {
      const t = await postForm('WASappreadrudetails', { ruoptdiv: id, company_id: COMPANY_ID });
      const j = tryJson(t);
      if (Array.isArray(j) && j[0]) setPoints(String(j[0].point));
    } catch (e) {
      console.log('WASappreadrudetails error', e);
    }
  };

  const showDealerBox = [2, 3, 4].includes(Number(ruoptdiv));

  // Dealer code check
  const handleDealerCheck = async () => {
    if (dealer_code.trim().length === 0) {
      setDealerdivmsg('Please enter dealer code');
      return;
    }
    try {
      const t = await postForm('WASappreaddealecode', { dealer_code });
      const j = tryJson(t);
      if (j && j !== 0 && Array.isArray(j) && j[0]) {
        setDealerdivmsgValid('Valid Code ' + j[0].name);
        setDealerdiv(String(j[0].id));
        setDealerdivmsg('');
      } else {
        setDealerdivmsg('');
        setDealerdiv('');
        setDealerdivmsgValid('Invalid Code');
      }
    } catch (e) {
      setDealerdivmsg('Server connection error.');
    }
  };

  // Send OTP
  const handleSendOtp = async () => {
    const firstDigitNumber = Number(String(mobileno)[0]);
    if (mobileno.length !== 10) {
      showToast('error', 'Invalid!', 'Please enter a 10 digit number.');
      return;
    }
    if (!(firstDigitNumber > 4)) {
      showToast('error', 'Invalid!', 'First digit must be at least 5.');
      return;
    }

    try {
      setSendingOtp(true);
      setShowMsg({ text: 'Please wait..', color: 'red' });
      const result = await postForm('WASappreadmobileotp', {
        company_id: COMPANY_ID,
        create_mobileno: mobileno,
      });
      console.log(result);
      if (Number(result) > 1) {
        setShowMsg({ text: 'OTP Send Successfully', color: 'green' });
        setSendOtpValue(result.replace(/\s+/g, ''));
      } else if (Number(result) === 0) {
        setShowMsg({ text: 'Please check your Phone no', color: 'red' });
      } else {
        setShowMsg({ text: 'Phone No already exists.', color: 'red' });
      }
    } catch (e) {
      setShowMsg({ text: 'Server connection error.', color: 'red' });
    } finally {
      setSendingOtp(false);
    }
  };

  // OTP box typing (moves focus to the next / previous box)
  const handleOtpChange = (val: string, idx: number) => {
    const digit = val.replace(/[^0-9]/g, '').slice(-1);
    const next = [...otpDigits];
    next[idx] = digit;
    setOtpDigits(next);
    if (digit && idx < 5) otpRefs.current[idx + 1]?.focus();
  };

  const handleOtpKey = (key: string, idx: number) => {
    if (key === 'Backspace' && otpDigits[idx] === '' && idx > 0) {
      const next = [...otpDigits];
      next[idx - 1] = '';
      setOtpDigits(next);
      otpRefs.current[idx - 1]?.focus();
    }
  };

  // Verify OTP
  const handleConfirmOtp = () => {
    setShowMsg({ text: '', color: 'green' });
    if (otpdiv.trim().length === 6) {
      if (otpdiv === sendOtpValue.trim().replace(/\s+/g, '')) {
        setMobilenopartmsg('');
        setMobilenomsg('Mobile number Verified');
        setSendOtpValue('');
      } else {
        setMobilenopartmsg('Invalid OTP');
        setMobilenomsg('');
      }
    } else {
      setMobilenopartmsg('Please enter the 6 digit OTP');
    }
  };

  // State change -> load cities
  const handleStateChange = async (id: string) => {
    setState(id);
    setCityId('0');
    setCities([]);
    try {
      const t = await postForm('WASappreadcitydetails', {
        id,
        company_id: '&company_id=' + COMPANY_ID, // same format as Gentech
      });
      const j = tryJson(t);
      if (Array.isArray(j)) setCities(j);
    } catch (e) {
      console.log('WASappreadcitydetails error', e);
    }
  };

  // Referral code check
  const handleReferralCheck = async () => {
    if (referraldiv.trim().length === 0) {
      showToast('warning', 'Required!', 'Please enter a referral code.');
      return;
    }
    try {
      const t = await postForm('WASappreadreferralcode', {
        referraldiv,
        company_id: COMPANY_ID,
      });
      const j = tryJson(t);
      if (j != null && Array.isArray(j) && j[0]) {
        showToast('success', 'Valid!', 'Referral code applied successfully.');
        setUserIdReferredCode(String(j[0].id));
      } else {
        showToast('error', 'Invalid!', 'Referral code not found.');
        setReferraldiv('');
        setUserIdReferredCode('0');
      }
    } catch (e) {
      showToast('error', 'Error!', 'Unable to connect to server.');
    }
  };

  // Terms / Privacy links
  const openTerms = () =>
    Linking.openURL('https://app.loyaltyiz.com/Term%20And%20Condition.php?cid=' + encodeURIComponent(COMPANY_ID_B64));
  const openPrivacy = () =>
    Linking.openURL('https://app.loyaltyiz.com/Privacy%20Policy.php?cid=' + encodeURIComponent(COMPANY_ID_B64));

  // Actual submit to server
  const submitAccount = async () => {
    const form_data = new FormData();
    form_data.append('name', name);
    form_data.append('mobileno', mobileno);
    form_data.append('addressdiv', addressdiv);
    form_data.append('pindiv', pindiv);
    form_data.append('state', state);
    form_data.append('city_id', city_id);
    form_data.append('referraldiv', referraldiv);
    form_data.append('re_enterpassword', re_enterpassword);
    form_data.append('customer_user_id', '0');
    form_data.append('company_id', String(COMPANY_ID));
    form_data.append('status', '0');
    form_data.append('isActive', '1');
    form_data.append('ruoptdiv', ruoptdiv);
    form_data.append('dealerdiv', dealerdiv);
    form_data.append('company_name', company_name);
    form_data.append('user_id_referred_code', user_id_referred_code || '0');

    try {
      setSaving(true);
      setMsg({ text: 'Connecting with server..', color: 'green' });
      const res = await fetch(API_BASE + 'WASCreateaccountAppWtihBonous', {
        method: 'POST',
        body: form_data,
      });
      const htm = (await res.text()).trim();
      console.log('Account Creation Server Response:', htm);
      if (htm === '1') {
        // save address / state / city for the profile page
        const stateName = states.find((s) => String(s.id) === state)?.state_name ?? '';
        const cityName = cities.find((c) => String(c.id) === city_id)?.city_name ?? '';

        await AsyncStorage.setItem(
          `user_address_${mobileno}`,
          JSON.stringify({
            address: addressdiv,
            pincode: pindiv,
            state: stateName,
            city: cityName,
          })
        );

        setUserIdReferredCode('0');
        setMsg({ text: '', color: 'green' });
        setStep(4);
      } else {
        setMsg({ text: 'Please Try Again', color: 'red' });
      }
    } catch (e) {
      setMsg({ text: 'Server connection error. Please try again.', color: 'red' });
      showToast('error', 'Error!', 'Unable to connect to server.');
    } finally {
      setSaving(false);
    }
  };

  // Create account (validation)
  const handleCreateAccount = () => {
    setSubmitted(true);
    let status_val = 0;

    if (ruoptdiv === '0') status_val = 1;
    if (company_name.trim() === '') status_val = 1;
    if (!mobileVerified) status_val = 1;
    if (name.trim().length === 0) status_val = 1;
    if (mobileno.trim().length !== 10) status_val = 1;
    if (otpdiv.trim().length === 0) status_val = 1;
    if (addressdiv.trim().length === 0) status_val = 1;
    if (pindiv.trim().length === 0) status_val = 1;
    if (re_enterpassword.trim().length === 0) status_val = 1;
    if (enterpassword.trim().length === 0) status_val = 1;
    if (enterpassword !== re_enterpassword) status_val = 1;
    if (!privacy) status_val = 1;
    if (!terms) status_val = 1;
    if (state === '0') status_val = 1;
    if (city_id === '0') status_val = 1;

    // only ONE notification: the first important error
    if (status_val === 1) {
      if (company_name.trim() === '') {
        showToast('warning', 'Required!', 'Company Name cannot be empty.');
      } else if (!mobileVerified) {
        showToast('warning', 'Verify Mobile!', 'Please verify your mobile number first.');
      } else if (!privacy) {
        showToast('error', 'Error!', 'Please accept Privacy and Policies.');
      } else if (!terms) {
        showToast('error', 'Error!', 'Please accept Terms and Conditions.');
      } else if (enterpassword !== re_enterpassword) {
        showToast('error', 'Error!', 'Passwords do not match!');
      } else {
        showToast('warning', 'Oops!', 'Please fill all required fields correctly.');
      }
      return;
    }

    // all good: ask for confirmation, then submit
    setConfirmVisible(true);
  };

  const handleConfirmCreate = () => {
    setConfirmVisible(false);
    submitAccount();
  };

  const handleBack = (): void => {
    if (step > 1 && step < 4) {
      setStep(step - 1);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const handleBackToSignIn = (): void => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const err = (cond: boolean) => submitted && cond;

  /* ───── Password strength (UI only) ───── */
  let pwScore = 0;
  if (enterpassword.length >= 6) pwScore++;
  if (/[a-z]/.test(enterpassword) && /[A-Z]/.test(enterpassword)) pwScore++;
  if (/\d/.test(enterpassword)) pwScore++;
  if (/[^A-Za-z0-9]/.test(enterpassword)) pwScore++;
  const pwLabels = ['Too short', 'Weak', 'Okay', 'Good', 'Strong'];
  const pwColors = [DANGER, DANGER, '#E0952B', '#7DB534', GREEN_LIGHT];
  const passwordsMatch = re_enterpassword.length > 0 && enterpassword === re_enterpassword;

  const stepMeta: Record<number, { title: string; subtitle: string }> = {
    1: { title: 'Join KRI-FIT', subtitle: 'Choose how you will use the app' },
    2: { title: 'Verify your phone', subtitle: 'We will send a 6-digit code by SMS' },
    3: { title: 'Your details', subtitle: 'Almost there. Tell us a little about you' },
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
            {step < 4 && <Stepper step={step} />}
          </View>

          {/* White bottom sheet */}
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 26 }]}>
            <View style={styles.handle} />

            {step < 4 && (
              <>
                <Text style={styles.title}>{stepMeta[step].title}</Text>
                <Text style={styles.subtitle}>{stepMeta[step].subtitle}</Text>
              </>
            )}

            {/* ═════════ STEP 1: ACCOUNT TYPE ═════════ */}
            {step === 1 && (
              <View>
                {userTypes.length === 0 ? (
                  <ActivityIndicator color={GREEN} style={{ marginVertical: 30 }} />
                ) : (
                  userTypes.map((ut) => {
                    const lower = ut.user_type.toLowerCase();
                    const isTrade =
                      lower.includes('partner') ||
                      lower.includes('dealer') ||
                      lower.includes('retail') ||
                      lower.includes('distributor');
                    const selected = ruoptdiv === String(ut.id);
                    return (
                      <TouchableOpacity
                        key={ut.id}
                        activeOpacity={0.85}
                        style={[styles.roleCard, selected && styles.roleCardSelected]}
                        onPress={() => handleSelectRole(String(ut.id))}
                      >
                        <View style={[styles.roleIcon, selected && styles.roleIconSelected]}>
                          <Ionicons
                            name={isTrade ? 'storefront-outline' : 'construct-outline'}
                            size={22}
                            color={selected ? '#FFFFFF' : GOLD}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.roleTitle}>{ut.user_type}</Text>
                          <Text style={styles.roleDesc}>
                            {isTrade
                              ? 'Trade Partner / Retail account for channel operations'
                              : 'Promoter account to earn scanning rewards'}
                          </Text>
                        </View>
                        <View style={[styles.radio, selected && styles.radioSelected]}>
                          {selected && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}

                {ruoptdiv === '0' && submitted && <Text style={styles.error}>Please select Are You</Text>}

                {ruoptdiv !== '0' && points !== '' && Number(points) > 0 && (
                  <View style={styles.pointsChip}>
                    <Ionicons name="gift-outline" size={16} color={GOLD} />
                    <Text style={styles.pointsText}>
                      Joining bonus: <Text style={styles.pointsVal}>{points} pts</Text>
                    </Text>
                  </View>
                )}

                {/* Dealer code */}
                {showDealerBox && (
                  <View style={{ marginTop: 18 }}>
                    <Field
                      label="Dealer code"
                      icon="ribbon-outline"
                      placeholder="Enter dealer code"
                      value={dealer_code}
                      onChangeText={setDealerCode}
                      autoCapitalize="none"
                      valid={dealerdivmsg_valid.startsWith('Valid')}
                      error={dealerdivmsg_valid === 'Invalid Code'}
                      right={
                        <TouchableOpacity style={styles.smallBtn} onPress={handleDealerCheck}>
                          <Text style={styles.smallBtnText}>Check</Text>
                        </TouchableOpacity>
                      }
                    />
                    {dealerdivmsg !== '' && <Text style={styles.error}>{dealerdivmsg}</Text>}
                    {dealerdivmsg_valid !== '' && (
                      <Text
                        style={[styles.msgText, { color: dealerdivmsg_valid === 'Invalid Code' ? DANGER : GREEN }]}
                      >
                        {dealerdivmsg_valid}
                      </Text>
                    )}
                  </View>
                )}

                <PrimaryButton
                  title="Continue"
                  icon="arrow-forward"
                  disabled={ruoptdiv === '0'}
                  onPress={() => setStep(2)}
                />
              </View>
            )}

            {/* ═════════ STEP 2: VERIFY PHONE ═════════ */}
            {step === 2 && (
              <View>
                <Field
                  label="Mobile number"
                  required
                  placeholder="10-digit mobile number"
                  value={mobileno}
                  onChangeText={(t) => setMobileno(t.replace(/[^0-9]/g, '').slice(0, 10))}
                  keyboardType="number-pad"
                  maxLength={10}
                  editable={!mobileVerified}
                  valid={mobileVerified}
                  left={
                    <View style={styles.codeBox}>
                      <Text style={styles.codeText}>+91</Text>
                    </View>
                  }
                  right={
                    mobileVerified ? (
                      <Ionicons name="checkmark-circle" size={22} color={GREEN_LIGHT} />
                    ) : (
                      <TouchableOpacity style={styles.smallBtn} onPress={handleSendOtp} disabled={sendingOtp}>
                        {sendingOtp ? (
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                          <Text style={styles.smallBtnText}>{sendOtpValue !== '' ? 'Resend' : 'Send OTP'}</Text>
                        )}
                      </TouchableOpacity>
                    )
                  }
                />

                {showMsg.text !== '' && (
                  <Text style={[styles.msgText, { color: showMsg.color === 'red' ? DANGER : GREEN }]}>
                    {showMsg.text}
                  </Text>
                )}

                {!mobileVerified && (
                  <View style={styles.hintRow}>
                    <Ionicons name="chatbubble-ellipses-outline" size={14} color={TEXT_MUTED} />
                    <Text style={styles.hintText}>Tap "Send OTP" to receive your verification code</Text>
                  </View>
                )}

                <View style={{ marginTop: 22 }}>
                  <Text style={styles.otpLabel}>
                    {sendOtpValue !== '' ? `ENTER OTP  ·  SENT TO +91 ${mobileno}` : 'ENTER OTP'}
                    <Text style={{ color: DANGER }}> *</Text>
                  </Text>
                  <View style={styles.otpRow}>
                    {otpDigits.map((d, i) => (
                      <TextInput
                        key={i}
                        ref={(r) => {
                          otpRefs.current[i] = r;
                        }}
                        style={[
                          styles.otpBox,
                          otpFocus === i && styles.otpBoxFocus,
                          d !== '' && styles.otpBoxFilled,
                          mobileVerified && { borderColor: GREEN_LIGHT },
                        ]}
                        value={d}
                        onChangeText={(v) => handleOtpChange(v, i)}
                        onKeyPress={({ nativeEvent }) => handleOtpKey(nativeEvent.key, i)}
                        onFocus={() => setOtpFocus(i)}
                        onBlur={() => setOtpFocus(-1)}
                        keyboardType="number-pad"
                        maxLength={1}
                        editable={!mobileVerified}
                      />
                    ))}
                  </View>
                </View>

                {mobilenopartmsg !== '' && (
                  <Text style={[styles.error, { textAlign: 'center', fontWeight: '700' }]}>{mobilenopartmsg}</Text>
                )}

                {mobileVerified && (
                  <View style={styles.verifiedBadge}>
                    <Ionicons name="shield-checkmark" size={18} color={GREEN_LIGHT} />
                    <Text style={styles.verifiedText}>{mobilenomsg}</Text>
                  </View>
                )}

                {!mobileVerified ? (
                  <PrimaryButton title="Verify OTP" icon="shield-checkmark-outline" onPress={handleConfirmOtp} />
                ) : (
                  <PrimaryButton title="Continue" icon="arrow-forward" onPress={() => setStep(3)} />
                )}
              </View>
            )}

            {/* ═════════ STEP 3: YOUR DETAILS ═════════ */}
            {step === 3 && (
              <View>
                <SectionTitle icon="person-circle-outline" title="About you" />

                <Field
                  label="Company name"
                  required
                  icon="business-outline"
                  placeholder="Your company name"
                  value={company_name}
                  onChangeText={setCompanyName}
                  error={err(company_name.trim() === '')}
                />
                <View style={styles.gap} />
                <Field
                  label="Full name"
                  required
                  icon="person-outline"
                  placeholder="Your full name"
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                  error={err(name.trim() === '')}
                />

                <SectionTitle icon="location-outline" title="Address" />

                <Field
                  label="Address"
                  required
                  icon="home-outline"
                  placeholder="House no, street, area"
                  value={addressdiv}
                  onChangeText={setAddressdiv}
                  error={err(addressdiv.trim() === '')}
                />
                <View style={styles.gap} />
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <SelectField
                      label="State"
                      placeholder="Select state"
                      value={state}
                      options={states.map((s) => ({ id: String(s.id), name: s.state_name }))}
                      onSelect={handleStateChange}
                      hasError={err(state === '0')}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <SelectField
                      label="City"
                      placeholder="Select city"
                      value={city_id}
                      options={cities.map((c) => ({ id: String(c.id), name: c.city_name }))}
                      onSelect={setCityId}
                      hasError={err(city_id === '0')}
                    />
                  </View>
                </View>
                <View style={styles.gap} />
                <Field
                  label="Pin code"
                  required
                  icon="pin-outline"
                  placeholder="6-digit pin code"
                  value={pindiv}
                  onChangeText={(t) => setPindiv(t.replace(/[^0-9]/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                  error={err(pindiv.trim() === '')}
                />

                <SectionTitle icon="lock-closed-outline" title="Security" />

                <Field
                  label="Password"
                  required
                  icon="lock-closed-outline"
                  placeholder="Create a strong password"
                  value={enterpassword}
                  onChangeText={setEnterpassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  error={err(enterpassword.trim() === '')}
                  right={
                    <TouchableOpacity
                      onPress={() => setShowPassword((p) => !p)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons
                        name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                        size={19}
                        color={TEXT_MUTED}
                      />
                    </TouchableOpacity>
                  }
                />
                {enterpassword.length > 0 && (
                  <View style={styles.strengthWrap}>
                    <View style={styles.strengthBars}>
                      {[1, 2, 3, 4].map((n) => (
                        <View
                          key={n}
                          style={[styles.strengthBar, pwScore >= n && { backgroundColor: pwColors[pwScore] }]}
                        />
                      ))}
                    </View>
                    <Text style={[styles.strengthText, { color: pwColors[pwScore] }]}>{pwLabels[pwScore]}</Text>
                  </View>
                )}
                <View style={styles.gap} />
                <Field
                  label="Confirm password"
                  required
                  icon="shield-checkmark-outline"
                  placeholder="Re-enter password"
                  value={re_enterpassword}
                  onChangeText={setReEnterpassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  valid={passwordsMatch}
                  error={err(re_enterpassword.trim() === '' || enterpassword !== re_enterpassword)}
                  right={passwordsMatch ? <Ionicons name="checkmark-circle" size={20} color={GREEN_LIGHT} /> : undefined}
                />
                {re_enterpassword.length > 0 && !passwordsMatch && (
                  <Text style={styles.error}>Passwords do not match</Text>
                )}

                {/* Referral */}
                <TouchableOpacity style={styles.referralHeader} onPress={() => setShowReferral((p) => !p)}>
                  <Ionicons name="gift-outline" size={16} color={GOLD} />
                  <Text style={styles.referralText}>Have a referral code? (optional)</Text>
                  <Ionicons name={showReferral ? 'chevron-up' : 'chevron-down'} size={16} color={GOLD} />
                </TouchableOpacity>
                {showReferral && (
                  <Field
                    icon="people-outline"
                    placeholder="Enter referral code"
                    value={referraldiv}
                    onChangeText={setReferraldiv}
                    autoCapitalize="none"
                    valid={user_id_referred_code !== '0'}
                    right={
                      <TouchableOpacity style={styles.smallBtn} onPress={handleReferralCheck}>
                        <Text style={styles.smallBtnText}>Apply</Text>
                      </TouchableOpacity>
                    }
                  />
                )}

                {/* Terms & Privacy */}
                <View style={styles.consentBox}>
                  <TouchableOpacity style={styles.checkRow} activeOpacity={0.8} onPress={() => setTerms((p) => !p)}>
                    <Ionicons
                      name={terms ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={err(!terms) ? DANGER : GREEN}
                    />
                    <Text style={styles.checkText}>
                      I agree to{' '}
                      <Text style={styles.linkText} onPress={openTerms}>
                        Terms & Conditions
                      </Text>
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.checkRow, { marginTop: 12 }]}
                    activeOpacity={0.8}
                    onPress={() => setPrivacy((p) => !p)}
                  >
                    <Ionicons
                      name={privacy ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={err(!privacy) ? DANGER : GREEN}
                    />
                    <Text style={styles.checkText}>
                      I agree to{' '}
                      <Text style={styles.linkText} onPress={openPrivacy}>
                        Privacy Policy
                      </Text>
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Buttons */}
                <View style={styles.actionRow}>
                  <TouchableOpacity style={styles.cancelBtn} activeOpacity={0.85} onPress={handleBackToSignIn}>
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <PrimaryButton
                    title="Create account"
                    loading={saving}
                    onPress={handleCreateAccount}
                    style={{ flex: 1.5, marginTop: 0 }}
                  />
                </View>

                <Text style={styles.noteText}>* Required fields</Text>
                {msg.text !== '' && (
                  <Text style={[styles.msgText, { textAlign: 'center', color: msg.color === 'red' ? DANGER : GREEN }]}>
                    {msg.text}
                  </Text>
                )}
              </View>
            )}

            {/* ═════════ STEP 4: SUCCESS ═════════ */}
            {step === 4 && (
              <View style={{ paddingTop: 10 }}>
                <View style={styles.successRingOuter}>
                  <View style={styles.successRingInner}>
                    <View style={styles.successCircle}>
                      <Ionicons name="checkmark" size={46} color="#FFFFFF" />
                    </View>
                  </View>
                </View>
                <Text style={[styles.title, { textAlign: 'center', marginBottom: 8 }]}>Welcome to KRI-FIT!</Text>
                <Text style={[styles.subtitle, { textAlign: 'center', marginBottom: 22 }]}>
                  Your account has been created. Start scanning products to earn points right away.
                </Text>

                <View style={styles.kycBanner}>
                  <View style={styles.kycIcon}>
                    <Ionicons name="alert-circle-outline" size={22} color={AMBER} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.kycTitle}>Complete KYC to redeem points</Text>
                    <Text style={styles.kycDesc}>
                      You can scan and earn now, but KYC verification is required before redeeming point rewards.
                    </Text>
                  </View>
                </View>

                <PrimaryButton title="Go to Login" icon="arrow-forward" onPress={() => router.replace('/')} />
              </View>
            )}

            {/* Links */}
            {step < 4 && (
              <View style={styles.linksWrap}>
                <TouchableOpacity onPress={handleBackToSignIn}>
                  <Text style={styles.backLink}>
                    Already a member? <Text style={styles.signInLink}>Sign in</Text>
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Back button (floats over the top area) */}
      {step < 4 && (
        <TouchableOpacity
          style={[styles.backButton, { top: insets.top + 10 }]}
          onPress={handleBack}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="chevron-back" size={22} color={GREEN} />
        </TouchableOpacity>
      )}

      {/* Confirm dialog + toast (float above everything) */}
      <ConfirmDialog
        visible={confirmVisible}
        title="Create Account"
        message="Are you sure you want to create your account with these details?"
        confirmText="Yes, Create"
        onConfirm={handleConfirmCreate}
        onCancel={() => setConfirmVisible(false)}
      />
      <Toast {...toast} onHide={hideToast} />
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
  top: { alignItems: 'center', paddingBottom: 26 },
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

  // Small logo with rings
  ringOuter: {
    width: 124,
    height: 124,
    borderRadius: 62,
    backgroundColor: 'rgba(214,190,110,0.26)',
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: 102,
    height: 102,
    borderRadius: 51,
    backgroundColor: 'rgba(214,190,110,0.36)',
    borderWidth: 1,
    borderColor: 'rgba(184,144,43,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: GOLD,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  logoImg: { width: 54, height: 58 },

  // Stepper
  stepper: { flexDirection: 'row', marginTop: 18, alignSelf: 'stretch', paddingHorizontal: 28 },
  stepItem: { flex: 1, alignItems: 'center' },
  stepTrack: { flexDirection: 'row', alignItems: 'center', width: '100%' },
  stepLine: { flex: 1, height: 2, backgroundColor: 'rgba(184,144,43,0.3)' },
  stepLineOn: { backgroundColor: GREEN },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.8)',
    borderWidth: 1.5,
    borderColor: 'rgba(184,144,43,0.4)',
  },
  stepCircleOn: { backgroundColor: GREEN, borderColor: GREEN },
  stepNum: { fontSize: 12, fontWeight: '800', color: GOLD },
  stepLabel: { fontSize: 11, color: '#8A6D1F', marginTop: 6, letterSpacing: 0.4, fontWeight: '600' },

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
  title: { fontSize: 26, fontWeight: '800', color: GREEN, letterSpacing: -0.3 },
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
  fieldBoxPlain: { paddingLeft: 14 },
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
  selectText: { fontSize: 15, color: TEXT_DARK, paddingVertical: 8 },
  gap: { height: 14 },
  twoCol: { flexDirection: 'row', gap: 12 },

  // Section title
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24, marginBottom: 14 },
  sectionIcon: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E6F2EA',
  },
  sectionText: { fontSize: 15, fontWeight: '800', color: GREEN, letterSpacing: 0.3 },
  sectionLine: { flex: 1, height: 1, backgroundColor: BORDER },

  // Small button
  smallBtn: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 62,
  },
  smallBtnText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF' },

  // Role cards
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: CREAM,
    marginBottom: 12,
  },
  roleCardSelected: { borderColor: GREEN, backgroundColor: '#F1F8F3' },
  roleIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#F7EBC4',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  roleIconSelected: { backgroundColor: GREEN },
  roleTitle: { fontSize: 16.5, fontWeight: '800', color: GREEN },
  roleDesc: { fontSize: 11.5, color: TEXT_MUTED, marginTop: 2, lineHeight: 16 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#D9CFA8',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  radioSelected: { borderColor: GREEN, backgroundColor: GREEN },

  pointsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 8,
    marginTop: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#FFF6DB',
    borderWidth: 1,
    borderColor: GOLD_SOFT,
  },
  pointsText: { fontSize: 12, color: TEXT_MUTED },
  pointsVal: { color: GREEN, fontWeight: '800' },

  // Phone / OTP
  codeBox: {
    paddingRight: 12,
    marginRight: -2,
    borderRightWidth: 1,
    borderRightColor: BORDER,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  codeText: { color: GREEN, fontWeight: '800', fontSize: 14 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  hintText: { fontSize: 11.5, color: TEXT_MUTED },
  otpLabel: { fontSize: 10.5, color: GOLD, fontWeight: '800', letterSpacing: 0.9, marginBottom: 10 },
  otpRow: { flexDirection: 'row', justifyContent: 'space-between' },
  otpBox: {
    width: 46,
    height: 56,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: CREAM,
    color: GREEN,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  otpBoxFocus: { borderColor: GREEN, backgroundColor: '#FFFFFF' },
  otpBoxFilled: { borderColor: GOLD },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#E6F2EA',
    borderWidth: 1,
    borderColor: 'rgba(15,90,46,0.25)',
  },
  verifiedText: { color: GREEN, fontWeight: '800', fontSize: 13 },

  // Password strength
  strengthWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  strengthBars: { flex: 1, flexDirection: 'row', gap: 6 },
  strengthBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: BORDER },
  strengthText: { fontSize: 11, fontWeight: '700', minWidth: 58, textAlign: 'right' },

  // Referral
  referralHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 22,
    marginBottom: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: GOLD_SOFT,
    borderStyle: 'dashed',
  },
  referralText: { flex: 1, fontSize: 13, color: '#7A5F14', fontWeight: '700' },

  // Consent
  consentBox: {
    marginTop: 20,
    padding: 14,
    borderRadius: 18,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkText: { fontSize: 13, color: TEXT_DARK, flex: 1 },
  linkText: { color: GREEN, fontWeight: '800', textDecorationLine: 'underline' },

  // Actions
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  cancelBtn: {
    flex: 1,
    height: 56,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: GOLD_SOFT,
    backgroundColor: CREAM,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontSize: 15.5, fontWeight: '800', color: GREEN },
  noteText: { fontSize: 11.5, color: TEXT_MUTED, textAlign: 'center', marginTop: 14 },

  // Messages
  error: { marginTop: 8, fontSize: 12, color: DANGER },
  msgText: { marginTop: 10, fontSize: 12.5 },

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

  // Success
  successRingOuter: {
    width: 128,
    height: 128,
    borderRadius: 64,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,90,46,0.07)',
    marginBottom: 20,
  },
  successRingInner: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,90,46,0.13)',
  },
  successCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kycBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 18,
    backgroundColor: '#FFF6DB',
    borderWidth: 1,
    borderColor: GOLD_SOFT,
  },
  kycIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFEAB0',
  },
  kycTitle: { fontSize: 13.5, fontWeight: '800', color: '#7A5F14' },
  kycDesc: { fontSize: 11.5, color: TEXT_MUTED, marginTop: 3, lineHeight: 16 },

  // Links
  linksWrap: { alignItems: 'center', marginTop: 24 },
  backLink: { fontSize: 13, color: TEXT_MUTED },
  signInLink: { color: GOLD, fontWeight: '800' },

  // Dropdown modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  modalSheet: {
    maxHeight: '65%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingVertical: 14,
  },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: GREEN },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 20,
  },
  modalItemSel: { backgroundColor: '#F1F8F3' },
  modalItemText: { fontSize: 15, color: TEXT_DARK },
  modalEmpty: { color: TEXT_MUTED, textAlign: 'center', padding: 20, fontSize: 13 },

  // Toast
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 999,
    elevation: 20,
  },
  toastOuter: {
    borderRadius: 18,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  toast: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  toastStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  toastBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingLeft: 18,
    paddingRight: 14,
  },
  toastIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  toastTitle: { fontSize: 15.5, fontWeight: '800', color: TEXT_DARK },
  toastMsg: { fontSize: 12.5, color: TEXT_MUTED, marginTop: 2, lineHeight: 17 },
  toastClose: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3EFE0',
  },
  toastTrack: { height: 3, backgroundColor: '#F3EFE0' },
  toastProgress: { height: 3 },

  // Confirm dialog
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  dialog: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 16,
  },
  dialogIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E6F2EA',
  },
  dialogTitle: { fontSize: 21, fontWeight: '800', color: GREEN, marginTop: 16 },
  dialogMsg: { fontSize: 13.5, color: TEXT_MUTED, textAlign: 'center', lineHeight: 20, marginTop: 8 },
  dialogBtns: { flexDirection: 'row', gap: 10, marginTop: 22, width: '100%' },
  dialogBtn: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCancel: {
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: GOLD_SOFT,
  },
  dialogCancelText: { color: GREEN, fontWeight: '800', fontSize: 15 },
  dialogConfirmWrap: { flex: 1.3 },
  dialogConfirmText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
});