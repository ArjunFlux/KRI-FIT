// src/app/bank_details.tsx  (KRI-FIT)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, Animated, Easing, Image, KeyboardAvoidingView, Modal, PanResponder, Platform,
    ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View,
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
const RED = '#C0392B';
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (same as Gentech bank details) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT

type Icon = keyof typeof Ionicons.glyphMap;
type FormKey = 'beneficiaryname' | 'bankname' | 'ifsccode' | 'beneficiaryacno' | 'branch';

const FIELDS: { key: FormKey; label: string; icon: Icon; placeholder: string; numeric?: boolean; caps?: boolean }[] = [
  { key: 'beneficiaryname', label: 'Beneficiary Name', icon: 'person-outline', placeholder: 'Name as per bank account' },
  { key: 'bankname', label: 'Bank Name', icon: 'business-outline', placeholder: 'Enter bank name' },
  { key: 'ifsccode', label: 'IFSC Code', icon: 'barcode-outline', placeholder: 'e.g. SBIN0001234', caps: true },
  { key: 'beneficiaryacno', label: 'Beneficiary AC No', icon: 'card-outline', placeholder: 'Enter account number', numeric: true },
  { key: 'branch', label: 'Branch', icon: 'location-outline', placeholder: 'Enter branch name' },
];

const EMPTY_FORM: Record<FormKey, string> = {
  beneficiaryname: '', bankname: '', ifsccode: '', beneficiaryacno: '', branch: '',
};

const toForm = (obj: Record<string, string>) =>
  Object.keys(obj).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`).join('&');

async function postForm(fn: string, body: string, timeoutMs = 15000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}?f=${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: controller.signal,
    });
    const text = (await res.text()).trim();
    if (!text) return 0;
    try {
      return JSON.parse(text);
    } catch {
      return 0;
    }
  } finally {
    clearTimeout(timer);
  }
}

// multipart (same as jQuery FormData). Returns the raw trimmed response text.
function postMultipart(fn: string, form: FormData, timeoutMs = 60000): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}?f=${fn}`);
    xhr.timeout = timeoutMs;
    xhr.onload = () => resolve((xhr.responseText ?? '').trim());
    xhr.onerror = () => reject(new Error('Network request failed'));
    xhr.ontimeout = () => reject(new Error('Request timed out'));
    xhr.send(form); // no manual Content-Type: XHR adds the multipart boundary
  });
}

const str = (v: any) => String(v ?? '');
const isOne = (v: any) => v == 1 || v === '1';

function resolveProofUrl(raw: string): string {
  const p = raw.trim();
  if (!p) return '';
  if (p.startsWith('http://') || p.startsWith('https://')) return p;
  if (p.startsWith('User Document/')) return IMG_BASE + encodeURI(p);
  return IMG_BASE + 'User%20Document/' + encodeURIComponent(p);
}

/* ───────── Background design ───────── */
function DotGrid({ style }: { style: object }) {
  return (
    <View style={[s.dotGrid, style]}>
      {Array.from({ length: 36 }).map((_, i) => <View key={i} style={s.dot} />)}
    </View>
  );
}

function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[s.blob, { top: 70, right: -120, backgroundColor: 'rgba(233,200,107,0.32)' }]} />
      <View style={[s.blob, { top: '48%', left: -160, backgroundColor: 'rgba(23,119,63,0.10)' }]} />
      <View style={[s.blob, { bottom: -100, right: -80, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(233,200,107,0.22)' }]} />
      <View style={[s.ring, { top: 40, left: -90 }]} />
      <View style={[s.ringSmall, { top: 80, left: -50 }]} />
      <View style={[s.ring, { bottom: 60, right: -110 }]} />
      <View style={[s.band, { top: 240, right: -60, transform: [{ rotate: '-28deg' }] }]} />
      <View style={[s.band, { bottom: 240, left: -90, backgroundColor: 'rgba(23,119,63,0.07)', transform: [{ rotate: '-28deg' }] }]} />
      <DotGrid style={{ top: 150, left: 14 }} />
      <DotGrid style={{ bottom: 140, right: 14 }} />
      <Ionicons name="card" size={110} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '32%', right: -20, transform: [{ rotate: '-12deg' }] }]} />
      <Ionicons name="shield-checkmark" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10 }]} />
      <Ionicons name="cash" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 110, right: 90, transform: [{ rotate: '20deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '60%', left: 30 }]} />
    </View>
  );
}

/* ───────── Animated toast ───────── */
type ToastType = 'success' | 'error' | 'info';
type ToastData = { id: number; type: ToastType; title: string; message?: string };

const TOAST_DURATION = 3500;
const TOAST_HIDDEN_Y = -220;
const TOAST_THEME: Record<ToastType, { accent: string; icon: Icon }> = {
  success: { accent: GREEN_LIGHT, icon: 'checkmark' },
  error: { accent: RED, icon: 'close' },
  info: { accent: '#B8902B', icon: 'information' },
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
      Animated.timing(translateY, { toValue: TOAST_HIDDEN_Y, duration: 260, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start(({ finished }) => finished && onHide());
  }, [onHide, opacity, progress, translateY]);

  useEffect(() => {
    if (!toast) return;
    translateY.setValue(TOAST_HIDDEN_Y);
    opacity.setValue(0);
    iconScale.setValue(0);
    progress.setValue(1);

    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, friction: 7, tension: 70, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.sequence([
        Animated.delay(150),
        Animated.spring(iconScale, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
      ]),
    ]).start();

    Animated.timing(progress, { toValue: 0, duration: TOAST_DURATION, easing: Easing.linear, useNativeDriver: false })
      .start(({ finished }) => finished && dismiss());

    return () => progress.stopAnimation();
  }, [toast?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // swipe up to dismiss
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderMove: (_, g) => { if (g.dy < 0) translateY.setValue(g.dy); },
      onPanResponderRelease: (_, g) => {
        if (g.dy < -30 || g.vy < -0.5) dismiss();
        else Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  if (!toast) return null;
  const theme = TOAST_THEME[toast.type];

  return (
    <Animated.View
      {...pan.panHandlers}
      style={[s.toast, { top: insets.top + 10, borderColor: theme.accent, opacity, transform: [{ translateY }] }]}
    >
      <View style={s.toastRow}>
        <Animated.View style={[s.toastIcon, { backgroundColor: theme.accent, transform: [{ scale: iconScale }] }]}>
          <Ionicons name={theme.icon} size={18} color="#FFFFFF" />
        </Animated.View>
        <View style={{ flex: 1 }}>
          <Text style={s.toastTitle}>{toast.title}</Text>
          {!!toast.message && <Text style={s.toastMessage}>{toast.message}</Text>}
        </View>
        <TouchableOpacity onPress={dismiss} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="close" size={16} color={MUTED} />
        </TouchableOpacity>
      </View>
      <Animated.View
        style={[s.toastProgress, {
          backgroundColor: theme.accent,
          width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }]}
      />
    </Animated.View>
  );
}

type DialogData = {
  title: string; text: string; icon: Icon; cancelLabel: string; confirmLabel: string;
  danger?: boolean; onConfirm: () => void;
};

/* ───────── Screen ───────── */
export default function BankDetailsScreen() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(true);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [form, setForm] = useState<Record<FormKey, string>>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<FormKey, boolean>>>({});
  const [verified, setVerified] = useState(false);
  const [hasData, setHasData] = useState<0 | 1>(0);
  const [serverImage, setServerImage] = useState('');
  const [pickedUri, setPickedUri] = useState('');
  const [pickedMime, setPickedMime] = useState('image/jpeg');
  const [pickedName, setPickedName] = useState('bank_proof.jpg');
  const [proofMsg, setProofMsg] = useState('');

  const [dialog, setDialog] = useState<DialogData | null>(null);
  const [dialogVisible, setDialogVisible] = useState(false);
  const openDialog = (d: DialogData) => { setDialog(d); setDialogVisible(true); };
  const closeDialog = () => setDialogVisible(false);

  const [toast, setToast] = useState<ToastData | null>(null);
  const showToast = (type: ToastType, title: string, message?: string) =>
    setToast({ id: Date.now(), type, title, message });
  const hideToast = useCallback(() => setToast(null), []);

  const shakeAnim = useRef(new Animated.Value(0)).current;
  const shake = () => {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 1, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -1, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 1, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  };
  const shakeStyle = {
    transform: [{ translateX: shakeAnim.interpolate({ inputRange: [-1, 1], outputRange: [-8, 8] }) }],
  };

  const session = useRef({ id: '', companyId: '' });
  const loadedAcNo = useRef('');

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : 'User'));
  }, []);

  /* ───── WASappuserbankdetails ───── */
  const loadBankDetails = useCallback(async () => {
    const { id, companyId } = session.current;
    setBusy(true);
    try {
      const result = await postForm('WASappuserbankdetails', toForm({ id, company_id: companyId }));

      if (result != 0 && result != null) {
        const bankData = Array.isArray(result)
          ? result[0]
          : result.bank_details ? result.bank_details[0] : result;

        if (bankData) {
          setHasData(1);
          const next: Record<FormKey, string> = {
            beneficiaryname: str(bankData.bank_Beneficiary_name || bankData.beneficiary_name || bankData.bank_beneficiary_name),
            bankname: str(bankData.bank_name || bankData.bankname),
            ifsccode: str(bankData.bank_ifsc_code || bankData.ifsc_code || bankData.ifsccode),
            beneficiaryacno: str(bankData.bank_actno || bankData.bank_account_no || bankData.account_no),
            branch: str(bankData.bank_branch || bankData.branch),
          };
          setForm(next);
          setErrors({});
          loadedAcNo.current = next.beneficiaryacno;

          // Verified check (API status + stored session flags)
          const bStatus = bankData.status || bankData.verify || bankData.is_verify || bankData.bank_status || bankData.kyc_status || '';
          const [sStatus, sVerify] = await Promise.all([
            AsyncStorage.getItem('status'),
            AsyncStorage.getItem('verification_select'),
          ]);
          setVerified(
            bStatus == 1 || bStatus == '1' || bStatus == 'verified' || bStatus == 'Approved' ||
            isOne(sStatus || '') || isOne(sVerify || ''),
          );

          const cancelCheck = str(bankData.cancel_check || bankData.cancel_cheque || bankData.bank_proof);
          setServerImage(cancelCheck.trim() ? resolveProofUrl(cancelCheck) : '');
          setPickedUri('');
        }
      } else {
        setHasData(0);
        setServerImage('');
      }
    } catch (e) {
      console.log('Error loading bank details:', e);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const id = await AsyncStorage.getItem('id');
      if (!id || id === 'null' || id === 'undefined') {
        router.replace('/');
        return;
      }
      const stored = await AsyncStorage.getItem('company_id');
      const companyId = stored && stored !== 'null' ? stored : FALLBACK_COMPANY_ID;
      session.current = { id, companyId };
      if (cancelled) return;
      setReady(true);
      await loadBankDetails();
    })();
    return () => { cancelled = true; };
  }, []);

  /* ───── Form ───── */
  const setField = (key: FormKey, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (value.trim().length > 0) setErrors((prev) => ({ ...prev, [key]: false }));
  };

  // WASreadbankaccountno: runs when the account number field loses focus
  const checkBankAccount = async () => {
    const acno = form.beneficiaryacno.trim();
    if (verified || !acno || acno === loadedAcNo.current) return;
    try {
      const fd = new FormData();
      fd.append('beneficiaryacno', acno);
      fd.append('id', session.current.id);
      fd.append('company_id', session.current.companyId);
      const result = await postMultipart('WASreadbankaccountno', fd);
      if (!isOne(result)) {
        setErrors((prev) => ({ ...prev, beneficiaryacno: true }));
        shake();
        showToast('error', 'Account Exists', 'This account number is already registered.');
        setField('beneficiaryacno', '');
      }
    } catch (e) {
      console.log('Check account error:', e);
    }
  };

  // WASUpdateappbankdetails
  const submitBankDetails = async () => {
    const fd = new FormData();
    fd.append('beneficiaryname', form.beneficiaryname.trim());
    fd.append('bankname', form.bankname.trim());
    fd.append('ifsccode', form.ifsccode.trim());
    fd.append('beneficiaryacno', form.beneficiaryacno.trim());
    fd.append('branch', form.branch.trim());
    fd.append('fatechdata', String(hasData));
    fd.append('id', session.current.id);
    fd.append('company_id', session.current.companyId);
    fd.append('status', '0'); // 0 = pending approval

    setBusy(true);
    try {
      const htm = await postMultipart('WASUpdateappbankdetails', fd);
      setBusy(false);
      showToast('success', isOne(htm) ? 'Success!' : 'Updated',
        isOne(htm) ? 'Bank details updated successfully.' : 'Bank details saved successfully.');
      loadBankDetails();
    } catch {
      setBusy(false);
      showToast('error', 'Error!', 'Unable to connect to server. Please try again.');
    }
  };

  const handleUpdate = () => {
    const nextErrors: Partial<Record<FormKey, boolean>> = {};
    let invalid = false;
    FIELDS.forEach((f) => {
      if (form[f.key].trim().length === 0) {
        nextErrors[f.key] = true;
        invalid = true;
      }
    });
    setErrors(nextErrors);
    if (invalid) {
      shake();
      showToast('error', 'Incomplete Form', 'Please fill all required bank details.');
      return;
    }
    openDialog({
      title: 'Update Bank Details?',
      text: 'Are you sure you want to update your bank information?',
      icon: 'save-outline', cancelLabel: 'Cancel', confirmLabel: 'Update', onConfirm: submitBankDetails,
    });
  };

  /* ───── Bank proof image ───── */
  const pickImage = async () => {
    if (verified) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('info', 'Permission Needed', 'Please allow photo access to select a bank proof image.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const asset = res.assets[0];
      setPickedUri(asset.uri);
      setPickedMime(asset.mimeType || 'image/jpeg');
      setPickedName(asset.fileName || `bank_proof_${Date.now()}.jpg`);
      setProofMsg('');
    } catch (e) {
      console.log('Image pick error:', e);
    }
  };

  // WASUpdateappbankcheckdetails
  const submitProof = async () => {
    const fd = new FormData();
    fd.append('file_div', { uri: pickedUri, name: pickedName, type: pickedMime } as any);
    fd.append('id', session.current.id);
    fd.append('status', '0');
    fd.append('company_id', session.current.companyId);

    setBusy(true);
    try {
      const htm = await postMultipart('WASUpdateappbankcheckdetails', fd);
      setBusy(false);
      showToast('success', isOne(htm) ? 'Success!' : 'Uploaded',
        isOne(htm) ? 'Bank proof uploaded successfully.' : 'Bank proof document saved successfully.');
      loadBankDetails();
    } catch {
      setBusy(false);
      showToast('error', 'Error!', 'Upload failed. Please try again.');
    }
  };

  const handleProofUpdate = () => {
    if (!pickedUri) {
      showToast('info', 'Image Required', 'Please tap the box to select a bank proof image first.');
      setProofMsg('Please select an image first.');
      return;
    }
    setProofMsg('');
    openDialog({
      title: 'Upload Bank Proof?',
      text: 'Are you sure you want to upload this bank proof document?',
      icon: 'cloud-upload-outline', cancelLabel: 'Cancel', confirmLabel: 'Upload', onConfirm: submitProof,
    });
  };

  // WASDeleteChacImage
  const removeProofImage = async () => {
    const { id, companyId } = session.current;
    setBusy(true);
    try {
      await postForm('WASDeleteChacImage', toForm({ id, user_id: id, company_id: companyId }));
      showToast('success', 'Photo Removed', 'Your bank proof photo has been removed.');
    } catch (e) {
      console.log('Delete image error:', e);
      showToast('error', 'Error!', 'Unable to remove photo. Please try again.');
    } finally {
      setBusy(false);
    }
    setPickedUri('');
    setServerImage('');
  };

  const askRemoveProof = () =>
    openDialog({
      title: 'Remove Photo?',
      text: 'Are you sure you want to remove this bank proof photo? You can upload a new one anytime.',
      icon: 'trash-outline', cancelLabel: 'Keep It', confirmLabel: 'Yes, Remove', danger: true,
      onConfirm: removeProofImage,
    });

  const displayImage = pickedUri || serverImage;

  if (!ready) {
    return (
      <LinearGradient colors={BG} style={[s.fill, s.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={GREEN} />
      </LinearGradient>
    );
  }

  const dialogAccent = dialog?.danger ? RED : GREEN_LIGHT;

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {/* Hero */}
          <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
            <View style={s.heroIcon}>
              <Ionicons name="card" size={22} color={GREEN_DEEP} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.eyebrow}>SECURE PAYOUTS</Text>
              <Text style={s.heroTitle}>Bank Details</Text>
              <Text style={s.heroSub}>Add the account where your rewards are paid</Text>
            </View>
          </LinearGradient>

          {verified && (
            <View style={s.verified}>
              <View style={s.verifiedIcon}>
                <Ionicons name="checkmark" size={20} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.verifiedTitle}>Bank Account Verified</Text>
                <Text style={s.verifiedSub}>Your bank details are approved and locked for secure payouts.</Text>
              </View>
            </View>
          )}

          {/* Account info */}
          <View style={s.card}>
            <Text style={s.cardHeading}>Account Information</Text>

            {FIELDS.map((f) => (
              <View key={f.key} style={s.fieldWrap}>
                <Text style={s.label}>{f.label}</Text>
                <Animated.View
                  style={[s.inputBox, errors[f.key] && s.inputBoxError, verified && s.inputBoxLocked, errors[f.key] && shakeStyle]}
                >
                  <Ionicons name={f.icon} size={18} color={errors[f.key] ? RED : MUTED} />
                  <TextInput
                    value={form[f.key]}
                    onChangeText={(t) => setField(f.key, t)}
                    onBlur={f.key === 'beneficiaryacno' ? checkBankAccount : undefined}
                    editable={!verified}
                    placeholder={f.placeholder}
                    placeholderTextColor="#A5AFA7"
                    keyboardType={f.numeric ? 'number-pad' : 'default'}
                    autoCapitalize={f.caps ? 'characters' : 'words'}
                    autoCorrect={false}
                    style={s.input}
                  />
                  {verified && <Ionicons name="lock-closed" size={14} color={MUTED} />}
                </Animated.View>
              </View>
            ))}

            {!verified && (
              <TouchableOpacity activeOpacity={0.85} style={s.primaryOuter} onPress={handleUpdate}>
                <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.primaryBtn}>
                  <Ionicons name="save-outline" size={18} color={GOLD} />
                  <Text style={s.primaryBtnText}>Update</Text>
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>

          {/* Bank proof */}
          <View style={s.card}>
            <Text style={s.cardHeading}>Bank Proof</Text>
            <Text style={s.cardSub}>Upload bank proof document</Text>

            <TouchableOpacity
              activeOpacity={verified ? 1 : 0.85}
              onPress={pickImage}
              style={[s.proofBox, !displayImage && s.proofBoxEmpty]}
            >
              {displayImage ? (
                <Image source={{ uri: displayImage }} style={s.proofImage} resizeMode="cover" />
              ) : (
                <View style={s.proofPlaceholder}>
                  <View style={s.proofIconCircle}>
                    <Ionicons name="cloud-upload-outline" size={28} color={GREEN_LIGHT} />
                  </View>
                  <Text style={s.proofPlaceholderTitle}>Tap to select image</Text>
                  <Text style={s.proofPlaceholderSub}>Passbook or cancelled cheque photo</Text>
                </View>
              )}

              {!!displayImage && !verified && (
                <TouchableOpacity activeOpacity={0.85} style={s.removeBtn} onPress={askRemoveProof}>
                  <Ionicons name="close" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              )}
            </TouchableOpacity>

            {!!proofMsg && <Text style={s.proofMsg}>{proofMsg}</Text>}

            {!verified && (
              <TouchableOpacity activeOpacity={0.85} style={s.primaryOuter} onPress={handleProofUpdate}>
                <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.primaryBtn}>
                  <Ionicons name="cloud-upload-outline" size={18} color={GOLD} />
                  <Text style={s.primaryBtnText}>Update</Text>
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* Confirm dialog */}
      <Modal visible={dialogVisible} transparent animationType="fade" onRequestClose={closeDialog}>
        <TouchableOpacity activeOpacity={1} style={s.modalOverlay} onPress={closeDialog}>
          <TouchableOpacity activeOpacity={1} style={s.modalBox}>
            <View style={[s.modalIconRing, { borderColor: dialogAccent, backgroundColor: dialog?.danger ? 'rgba(192,57,43,0.08)' : MINT }]}>
              <Ionicons name={dialog?.icon ?? 'help-outline'} size={30} color={dialogAccent} />
            </View>
            <Text style={s.modalTitle}>{dialog?.title}</Text>
            <Text style={s.modalText}>{dialog?.text}</Text>
            <View style={s.modalBtnRow}>
              <TouchableOpacity activeOpacity={0.85} style={s.modalCancel} onPress={closeDialog}>
                <Text style={s.modalCancelText}>{dialog?.cancelLabel}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                style={[s.modalOk, { backgroundColor: dialog?.danger ? RED : GREEN }]}
                onPress={() => {
                  const run = dialog?.onConfirm;
                  closeDialog();
                  run && run();
                }}
              >
                <Text style={s.modalOkText}>{dialog?.confirmLabel}</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Loading overlay */}
      {busy && (
        <View style={s.loadingOverlay}>
          <View style={s.loadingBox}>
            <ActivityIndicator size="small" color={GREEN} />
          </View>
        </View>
      )}

      <Toast toast={toast} onHide={hideToast} />
    </LinearGradient>
  );
}

/* ───────── Styles ───────── */
const row = { flexDirection: 'row', alignItems: 'center' } as const;

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 22, borderColor: 'rgba(184,144,43,0.10)' },
  ringSmall: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: 'rgba(23,119,63,0.18)' },
  band: { position: 'absolute', width: 320, height: 46, borderRadius: 23, backgroundColor: 'rgba(233,200,107,0.16)' },
  dotGrid: { position: 'absolute', width: 96, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(15,90,46,0.16)' },

  scroll: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 50 },

  hero: { ...row, gap: 12, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: GOLD, marginBottom: 14 },
  heroIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 2.2, color: 'rgba(255,255,255,0.75)' },
  heroTitle: { fontSize: 21, fontWeight: '800', color: GOLD, marginTop: 1 },
  heroSub: { fontSize: 11.5, color: '#FFFFFF', marginTop: 2 },

  verified: { ...row, gap: 12, padding: 14, borderRadius: 20, marginBottom: 14, backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)' },
  verifiedIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: GREEN_LIGHT },
  verifiedTitle: { fontSize: 14, fontWeight: '800', color: GREEN },
  verifiedSub: { fontSize: 11.5, color: MUTED, lineHeight: 16, marginTop: 1 },

  card: {
    padding: 16, borderRadius: 22, marginBottom: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
    shadowColor: '#5A4510', shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  cardHeading: { fontSize: 17, fontWeight: '800', color: DARK, marginBottom: 12 },
  cardSub: { fontSize: 12.5, color: MUTED, marginTop: -6, marginBottom: 12 },

  fieldWrap: { marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '800', color: GREEN, marginBottom: 6, marginLeft: 2 },
  inputBox: { ...row, gap: 10, height: 50, paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#FFFDF4', borderWidth: 1, borderColor: BORDER },
  inputBoxError: { borderColor: RED, backgroundColor: 'rgba(192,57,43,0.05)' },
  inputBoxLocked: { backgroundColor: '#F3F0E2' },
  input: { flex: 1, fontSize: 14.5, color: DARK, paddingVertical: 0 },

  primaryOuter: { marginTop: 8, borderRadius: 25, shadowColor: GREEN, shadowOpacity: 0.28, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 5 },
  primaryBtn: { ...row, justifyContent: 'center', gap: 8, height: 50, borderRadius: 25, borderWidth: 1, borderColor: GOLD },
  primaryBtnText: { fontSize: 16, fontWeight: '800', color: '#FFFFFF' },

  proofBox: { height: 200, borderRadius: 18, overflow: 'hidden', marginBottom: 12, backgroundColor: '#FFFDF4' },
  proofBoxEmpty: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(23,119,63,0.45)' },
  proofImage: { width: '100%', height: '100%' },
  proofPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  proofIconCircle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, marginBottom: 10 },
  proofPlaceholderTitle: { fontSize: 15.5, fontWeight: '800', color: DARK },
  proofPlaceholderSub: { fontSize: 11.5, color: MUTED, marginTop: 2 },
  proofMsg: { fontSize: 12, color: RED, marginBottom: 8, marginLeft: 2 },
  removeBtn: { position: 'absolute', top: 8, right: 8, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: RED },

  /* Dialog */
  modalOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15,40,25,0.6)' },
  modalBox: { width: '86%', maxWidth: 340, padding: 24, borderRadius: 24, alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  modalIconRing: { width: 66, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center', borderWidth: 2, marginBottom: 14 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: DARK, marginBottom: 6 },
  modalText: { fontSize: 13, color: MUTED, textAlign: 'center', lineHeight: 19, marginBottom: 20 },
  modalBtnRow: { flexDirection: 'row', gap: 10 },
  modalCancel: { flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: BORDER },
  modalCancelText: { fontSize: 14, fontWeight: '700', color: MUTED },
  modalOk: { flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  modalOkText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },

  /* Loading */
  loadingOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15,40,25,0.35)' },
  loadingBox: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },

  /* Toast */
  toast: {
    position: 'absolute', left: 16, right: 16, zIndex: 100, elevation: 20, backgroundColor: '#FFFFFF',
    borderRadius: 16, borderWidth: 1, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  toastRow: { ...row, gap: 12, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 16 },
  toastIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  toastTitle: { fontSize: 15, fontWeight: '800', color: DARK },
  toastMessage: { fontSize: 12, color: MUTED, marginTop: 1 },
  toastProgress: { position: 'absolute', bottom: 0, left: 0, height: 3 },
});