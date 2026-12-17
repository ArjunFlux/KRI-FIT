// src/app/profile.tsx  (KRI-FIT)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
    StatusBar, StyleSheet, Text, TextInput, TextInputProps, TouchableOpacity, View,
} from 'react-native';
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

/* ───────── Backend (same as Gentech profile) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const LEGACY_API_BASE = 'https://www.waviator.in/paraflexerp/functions/';
const DOC_IMG_BASE = 'https://app.loyaltyiz.com/img/User Document/';
const COMPANY_ID = '40'; // KRI-FIT
const COMPANY_NAME = 'KRI-FIT';

type Icon = keyof typeof Ionicons.glyphMap;
type Option = { id: string; label: string };
type Row = { label: string; icon: Icon; value: string };
type ToastKind = 'success' | 'error' | 'info';

type FormState = {
  name: string; email: string; pincode: string; address: string;
  stateId: string; stateName: string; cityId: string; cityName: string;
  dob: string; married: string; anniversary: string;
};

const EMPTY_FORM: FormState = {
  name: '', email: '', pincode: '', address: '', stateId: '', stateName: '',
  cityId: '', cityName: '', dob: '', married: '', anniversary: '',
};

const MARRIED_OPTIONS: Option[] = [
  { id: 'Single', label: 'Single' },
  { id: 'Married', label: 'Married' },
];

const TOAST_TONES: Record<ToastKind, { color: string; icon: Icon }> = {
  success: { color: GREEN_LIGHT, icon: 'checkmark-circle' },
  error: { color: RED, icon: 'close-circle' },
  info: { color: '#B8902B', icon: 'lock-closed' },
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ───────── Helpers ───────── */
const has = (v: any) => v != null && String(v).trim() !== '' && String(v) !== 'null' && String(v) !== 'undefined';
const show = (s: string) => (has(s) ? s : '—');

const toForm = (obj: Record<string, string>) =>
  Object.keys(obj).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`).join('&');

async function postForm(fn: string, body: string, base: string = API_BASE): Promise<any> {
  const res = await fetch(`${base}?f=${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  return JSON.parse(await res.text());
}

async function postMultipart(fn: string, form: FormData): Promise<string> {
  const res = await fetch(`${API_BASE}?f=${fn}`, { method: 'POST', body: form });
  return (await res.text()).trim();
}

const cleanDate = (v: any) => (has(v) && !String(v).startsWith('0000') ? String(v).slice(0, 10) : '');

const formatDateInput = (raw: string) => {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  if (d.length > 6) return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
  if (d.length > 4) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return d;
};

const isValidDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return y >= 1900 && dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d && dt.getTime() <= Date.now();
};

const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'U';

/* ───────── Small components ───────── */
function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[s.blob, { top: 90, right: -110, backgroundColor: 'rgba(233,200,107,0.30)' }]} />
      <View style={[s.blob, { top: '50%', left: -150, backgroundColor: 'rgba(23,119,63,0.09)' }]} />
      <View style={[s.ring, { top: 60, left: -80 }]} />
      <View style={[s.ring, { bottom: 80, right: -100 }]} />
      <Ionicons name="person" size={100} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '36%', right: -16 }]} />
      <Ionicons name="leaf" size={80} color="rgba(184,144,43,0.14)" style={[s.abs, { bottom: 60, left: 8 }]} />
    </View>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <View style={s.sectionRow}>
      <View style={s.sectionBar} />
      <Text style={s.sectionTitle}>{title}</Text>
    </View>
  );
}

function InfoCard({ rows }: { rows: Row[] }) {
  return (
    <View style={s.card}>
      {rows.map((r, i) => (
        <View key={r.label} style={[s.row, i < rows.length - 1 && s.rowDivider]}>
          <View style={s.rowIcon}>
            <Ionicons name={r.icon} size={18} color={GREEN_LIGHT} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowLabel}>{r.label}</Text>
            <Text style={s.rowValue}>{r.value}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function FormField({
  label, icon, error, ...inputProps
}: { label: string; icon: Icon; error?: string } & TextInputProps) {
  return (
    <View style={s.fieldWrap}>
      <Text style={s.fieldLabel}>{label}</Text>
      <View style={[s.fieldBox, inputProps.multiline && { alignItems: 'flex-start' }, !!error && s.fieldBoxError]}>
        <Ionicons name={icon} size={18} color={error ? RED : MUTED} style={inputProps.multiline ? { marginTop: 12 } : undefined} />
        <TextInput
          {...inputProps}
          placeholderTextColor="#A5AFA7"
          style={[s.fieldInput, inputProps.multiline && s.fieldInputMulti]}
        />
      </View>
      {!!error && <Text style={s.fieldError}>{error}</Text>}
    </View>
  );
}

function SelectField({
  label, icon, value, placeholder, error, disabled, loading, onPress,
}: {
  label: string; icon: Icon; value: string; placeholder: string;
  error?: string; disabled?: boolean; loading?: boolean; onPress: () => void;
}) {
  return (
    <View style={s.fieldWrap}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TouchableOpacity
        activeOpacity={disabled ? 1 : 0.8}
        onPress={disabled ? undefined : onPress}
        style={[s.fieldBox, !!error && s.fieldBoxError, disabled && { opacity: 0.5 }]}
      >
        <Ionicons name={icon} size={18} color={error ? RED : MUTED} />
        <Text style={[s.selectText, !value && { color: '#A5AFA7' }]} numberOfLines={1}>
          {value || placeholder}
        </Text>
        {loading ? <ActivityIndicator size="small" color={GREEN} /> : <Ionicons name="chevron-down" size={18} color={MUTED} />}
      </TouchableOpacity>
      {!!error && <Text style={s.fieldError}>{error}</Text>}
    </View>
  );
}

function PickerSheet({
  visible, title, options, selectedId, onSelect, onClose,
}: {
  visible: boolean; title: string; options: Option[]; selectedId: string;
  onSelect: (o: Option) => void; onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.sheetOverlay} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}}>
          <Text style={s.sheetTitle}>{title}</Text>
          <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
            {options.length === 0 ? (
              <Text style={s.sheetEmpty}>No options available</Text>
            ) : (
              options.map((o) => {
                const active = o.id === selectedId;
                return (
                  <TouchableOpacity
                    key={o.id}
                    activeOpacity={0.8}
                    style={[s.sheetItem, active && s.sheetItemActive]}
                    onPress={() => onSelect(o)}
                  >
                    <Text style={[s.sheetItemText, active && { color: GREEN, fontWeight: '800' }]}>{o.label}</Text>
                    {active && <Ionicons name="checkmark" size={18} color={GREEN_LIGHT} />}
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/* ───────── Screen ───────── */
export default function ProfileScreen() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [referCode, setReferCode] = useState('');
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('');
  const [stateName, setStateName] = useState('');
  const [cityName, setCityName] = useState('');
  const [stateId, setStateId] = useState('');
  const [cityId, setCityId] = useState('');
  const [dob, setDob] = useState('');
  const [marriedStatus, setMarriedStatus] = useState('');
  const [anniversary, setAnniversary] = useState('');
  const [profileImg, setProfileImg] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const [stateList, setStateList] = useState<Option[]>([]);
  const [cityList, setCityList] = useState<Option[]>([]);

  // Verified users cannot change their details
  const [verified, setVerified] = useState(false);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [picker, setPicker] = useState<null | 'state' | 'city' | 'married'>(null);
  const [citiesLoading, setCitiesLoading] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  /* Toast */
  const [toast, setToast] = useState<{ title: string; message: string; kind: ToastKind } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (title: string, message: string, kind: ToastKind = 'info') => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ title, message, kind });
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const lockedToast = () =>
    showToast('Account Verified', 'Your profile details are locked and cannot be changed.', 'info');

  /* Auth guard */
  useEffect(() => {
    (async () => {
      const id = await AsyncStorage.getItem('id');
      if (!id || id === 'null' || id === 'undefined') {
        router.replace('/');
        return;
      }
      setReady(true);
    })();
  }, []);

  const getCompanyId = async () => {
    const stored = await AsyncStorage.getItem('company_id');
    return stored && stored !== 'null' ? stored : COMPANY_ID;
  };

  /* ───── Load details (every time the screen is focused) ───── */
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      (async () => {
        // 1) Instant: what is already saved on the phone
        const data = await AsyncStorage.multiGet([
          'name', 'mobile_no', 'refer_code', 'profile_img', 'id', 'company_id', 'status',
        ]);
        const v = (i: number) => data[i][1] ?? '';
        if (cancelled) return;
        setName(v(0));
        setMobile(v(1));
        setReferCode(v(2));
        if (v(6) === '1') setVerified(true);
        if (has(v(3))) {
          setProfileImg(encodeURI(DOC_IMG_BASE + v(3)));
          setImgFailed(false);
        }

        const mobileNo = v(1);
        if (mobileNo) {
          const raw = await AsyncStorage.getItem(`user_address_${mobileNo}`);
          if (raw && !cancelled) {
            try {
              const a = JSON.parse(raw);
              setAddress(a.address ?? '');
              setPincode(a.pincode ?? '');
              setStateName(a.state ?? '');
              setCityName(a.city ?? '');
            } catch {
              // ignore bad data
            }
          }
        }

        // 2) Fresh from the server
        try {
          const id = v(4);
          const stored = v(5);
          const companyId = stored && stored !== 'null' ? stored : COMPANY_ID;
          if (!id || id === 'null') return;

          const r = await postForm('WASappreaddetails', toForm({ id, company_id: companyId }));
          const m = r && r !== 0 && r.main ? r.main[0] : null;
          if (!m || cancelled) return;

          if (has(m.name)) setName(String(m.name));
          if (has(m.mobile_no)) setMobile(String(m.mobile_no));
          if (has(m.refer_code)) setReferCode(String(m.refer_code));
          setEmail(has(m.email_id) ? String(m.email_id) : '');
          setAddress(has(m.customer_address) ? String(m.customer_address) : '');
          setPincode(has(m.pin_code) ? String(m.pin_code) : '');
          setStateName(has(m.state_name) ? String(m.state_name) : '');
          setCityName(has(m.city_name) ? String(m.city_name) : '');
          setStateId(has(m.state) ? String(m.state) : '');
          setCityId(has(m.city_id) ? String(m.city_id) : '');
          setDob(cleanDate(m.date_of_birth));
          setMarriedStatus(has(m.married_status) ? String(m.married_status) : '');
          setAnniversary(cleanDate(m.anniversary_date));

          if (Array.isArray(r.state)) {
            setStateList(r.state.map((x: any) => ({ id: String(x.id), label: String(x.state_name) })));
          }
          if (Array.isArray(r.city)) {
            setCityList(r.city.map((c: any) => ({ id: String(c.id), label: String(c.city_name) })));
          }

          const isVerified = String(m.status) === '1' || v(6) === '1';
          setVerified(isVerified);
          if (isVerified) {
            await AsyncStorage.setItem('status', '1');
            setEditing(false);
          }

          if (has(m.profile_img)) {
            setProfileImg(encodeURI(DOC_IMG_BASE + m.profile_img));
            setImgFailed(false);
            await AsyncStorage.setItem('profile_img', String(m.profile_img));
          } else {
            setProfileImg('');
            await AsyncStorage.removeItem('profile_img');
          }

          if (has(m.mobile_no)) {
            await AsyncStorage.setItem(
              `user_address_${m.mobile_no}`,
              JSON.stringify({
                address: has(m.customer_address) ? String(m.customer_address) : '',
                pincode: has(m.pin_code) ? String(m.pin_code) : '',
                state: has(m.state_name) ? String(m.state_name) : '',
                city: has(m.city_name) ? String(m.city_name) : '',
              }),
            );
          }
        } catch (e) {
          console.log('Profile load error:', e);
        }
      })();

      return () => { cancelled = true; };
    }, [reloadTick]),
  );

  /* ───── Edit form logic ───── */
  const startEditing = () => {
    if (verified) return lockedToast();
    setForm({
      name, email, pincode, address, stateId, stateName, cityId, cityName,
      dob, married: marriedStatus, anniversary,
    });
    setErrors({});
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setErrors({});
  };

  const setField = (key: keyof FormState, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };

  // WASappreadcitydetails: cities for the chosen state (with legacy host fallback)
  const loadCities = async (sid: string) => {
    setCitiesLoading(true);
    setCityList([]);
    const toOptions = (r: any): Option[] =>
      Array.isArray(r) ? r.map((c: any) => ({ id: String(c.id), label: String(c.city_name) })) : [];
    try {
      const companyId = await getCompanyId();
      let list: Option[] = [];
      try {
        list = toOptions(await postForm('WASappreadcitydetails', toForm({ id: sid, company_id: companyId })));
      } catch {
        // fall through to legacy host
      }
      if (list.length === 0) {
        try {
          list = toOptions(
            await postForm(
              'WASappreadcitydetails',
              toForm({ id: sid, company_id: `&company_id=${companyId}` }),
              LEGACY_API_BASE,
            ),
          );
        } catch {
          // ignore
        }
      }
      setCityList(list);
    } finally {
      setCitiesLoading(false);
    }
  };

  const onPickState = (o: Option) => {
    setPicker(null);
    if (o.id === form.stateId) return;
    setForm((f) => ({ ...f, stateId: o.id, stateName: o.label, cityId: '', cityName: '' }));
    setErrors((e) => ({ ...e, state: '', city: '' }));
    loadCities(o.id);
  };

  const onPickCity = (o: Option) => {
    setPicker(null);
    setForm((f) => ({ ...f, cityId: o.id, cityName: o.label }));
    setErrors((e) => ({ ...e, city: '' }));
  };

  const onPickMarried = (o: Option) => {
    setPicker(null);
    setForm((f) => ({ ...f, married: o.id }));
    setErrors((e) => ({ ...e, married: '' }));
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Full name is required';
    if (form.email.trim() && !EMAIL_REGEX.test(form.email.trim())) e.email = 'Enter a valid email address';
    if (!/^\d{6}$/.test(form.pincode.trim())) e.pincode = 'Enter a valid 6-digit pin code';
    if (!form.address.trim()) e.address = 'Address is required';
    if (!form.stateId) e.state = 'Please select a state';
    if (!form.cityId) e.city = 'Please select a city';
    if (!form.dob) e.dob = 'Date of birth is required';
    else if (!isValidDate(form.dob)) e.dob = 'Enter a valid date (YYYY-MM-DD)';
    if (!form.married || form.married === '0') e.married = 'Please select relationship status';
    if (form.married === 'Married') {
      if (!form.anniversary) e.anniversary = 'Anniversary date is required';
      else if (!isValidDate(form.anniversary)) e.anniversary = 'Enter a valid date (YYYY-MM-DD)';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSave = () => {
    if (verified) return lockedToast();
    if (!validate()) {
      showToast('Check Details', 'Please fix the highlighted fields.', 'error');
      return;
    }
    setConfirmVisible(true);
  };

  // WASUpdateappaccount: same fields as the web "Update" button
  const submitUpdate = async () => {
    setConfirmVisible(false);
    if (verified) return;
    setSaving(true);
    try {
      const id = (await AsyncStorage.getItem('id')) ?? '';
      const companyId = await getCompanyId();
      const married = form.married;

      const fd = new FormData();
      fd.append('name_user', form.name.trim());
      fd.append('emailid', form.email.trim());
      fd.append('pincode', form.pincode.trim());
      fd.append('state', form.stateId);
      fd.append('city_id', form.cityId);
      fd.append('address', form.address.trim());
      fd.append('id', id);
      fd.append('status', '0');
      fd.append('isActive', '1');
      fd.append('company_id', companyId);
      fd.append('date_of_birth', form.dob);
      fd.append('married_status', married);
      fd.append('anniversary_date', married === 'Married' ? form.anniversary : '');

      const htm = await postMultipart('WASUpdateappaccount', fd);
      if (htm === '1') {
        await AsyncStorage.setItem('name', form.name.trim());
        setEditing(false);
        showToast('Profile Updated', 'Your details were updated successfully.', 'success');
        setReloadTick((t) => t + 1);
      } else {
        showToast('Error', 'Something went wrong. Please try again.', 'error');
      }
    } catch (e) {
      console.log('Profile update error:', e);
      showToast('Error', 'Unable to connect to server.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!ready) {
    return (
      <LinearGradient colors={BG} style={[s.fill, s.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={GREEN} />
      </LinearGradient>
    );
  }

  /* ───── Rows ───── */
  const accountRows: Row[] = [
    { label: 'Company Name', icon: 'business-outline', value: COMPANY_NAME },
    { label: 'Full Name', icon: 'person-outline', value: show(name) },
  ];
  const contactRows: Row[] = [
    { label: 'Mobile Number', icon: 'call-outline', value: mobile ? '+91 ' + mobile : '—' },
    { label: 'Email ID', icon: 'mail-outline', value: show(email) },
  ];
  const locationRows: Row[] = [
    { label: 'Address', icon: 'location-outline', value: show(address) },
    { label: 'Pin Code', icon: 'pin-outline', value: show(pincode) },
    { label: 'State', icon: 'map-outline', value: show(stateName) },
    { label: 'City', icon: 'navigate-outline', value: show(cityName) },
  ];
  const personalRows: Row[] = [
    { label: 'Date of Birth', icon: 'calendar-outline', value: show(dob) },
    { label: 'Relationship Status', icon: 'heart-outline', value: show(marriedStatus) },
    ...(marriedStatus === 'Married'
      ? [{ label: 'Anniversary Date', icon: 'gift-outline', value: show(anniversary) } as Row]
      : []),
  ];

  const showUploaded = profileImg !== '' && !imgFailed;

  const renderEditForm = () => (
    <View>
      <SectionHeader title="Edit Details" />
      <View style={[s.card, { paddingVertical: 14 }]}>
        <FormField label="Full Name" icon="person-outline" value={form.name}
          onChangeText={(t) => setField('name', t)} placeholder="Enter your name"
          autoCapitalize="words" error={errors.name} />
        <FormField label="Email ID" icon="mail-outline" value={form.email}
          onChangeText={(t) => setField('email', t)} placeholder="Enter your email"
          keyboardType="email-address" autoCapitalize="none" autoCorrect={false} error={errors.email} />
        <FormField label="Pin Code" icon="pin-outline" value={form.pincode}
          onChangeText={(t) => setField('pincode', t.replace(/\D/g, '').slice(0, 6))}
          placeholder="6-digit pin code" keyboardType="number-pad" maxLength={6} error={errors.pincode} />
        <FormField label="Registered Address" icon="location-outline" value={form.address}
          onChangeText={(t) => setField('address', t)} placeholder="Enter your address"
          multiline error={errors.address} />
        <SelectField label="State" icon="map-outline" value={form.stateName}
          placeholder="Select state" error={errors.state} onPress={() => setPicker('state')} />
        <SelectField label="City" icon="navigate-outline" value={form.cityName}
          placeholder={form.stateId ? 'Select city' : 'Select state first'} error={errors.city}
          disabled={!form.stateId} loading={citiesLoading} onPress={() => setPicker('city')} />
        <FormField label="Date of Birth" icon="calendar-outline" value={form.dob}
          onChangeText={(t) => setField('dob', formatDateInput(t))} placeholder="YYYY-MM-DD"
          keyboardType="number-pad" maxLength={10} error={errors.dob} />
        <SelectField label="Relationship Status" icon="heart-outline" value={form.married}
          placeholder="Select status" error={errors.married} onPress={() => setPicker('married')} />
        {form.married === 'Married' && (
          <FormField label="Anniversary Date" icon="gift-outline" value={form.anniversary}
            onChangeText={(t) => setField('anniversary', formatDateInput(t))} placeholder="YYYY-MM-DD"
            keyboardType="number-pad" maxLength={10} error={errors.anniversary} />
        )}
      </View>

      <View style={s.actionRow}>
        <TouchableOpacity activeOpacity={0.85} style={s.cancelBtn} onPress={cancelEditing} disabled={saving}>
          <Text style={s.cancelText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.85} style={[s.saveOuter, saving && { opacity: 0.7 }]}
          onPress={handleSave} disabled={saving}>
          <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.saveBtn}>
            {saving ? (
              <ActivityIndicator size="small" color={GOLD} />
            ) : (
              <>
                <Ionicons name="save-outline" size={18} color={GOLD} />
                <Text style={s.saveText}>Update</Text>
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={s.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ───── Hero ───── */}
          <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
            <View style={s.avatarWrap}>
              <View style={s.avatarRing}>
                {showUploaded ? (
                  <Image source={{ uri: profileImg }} style={s.avatar} resizeMode="cover" onError={() => setImgFailed(true)} />
                ) : (
                  <View style={[s.avatar, s.avatarFallback]}>
                    <Text style={s.avatarInitials}>{initials(name)}</Text>
                  </View>
                )}
              </View>
              <TouchableOpacity style={s.avatarEdit} activeOpacity={0.85} onPress={() => router.push('/kyc_details' as any)}>
                <Ionicons name="camera" size={13} color={GREEN_DEEP} />
              </TouchableOpacity>
            </View>

            <View style={{ flex: 1 }}>
              <Text style={s.heroName} numberOfLines={1}>{show(name)}</Text>
              <View style={s.pill}>
                <Ionicons name={verified ? 'shield-checkmark' : 'shield-outline'} size={12} color={GOLD} />
                <Text style={s.pillText}>{verified ? `${COMPANY_NAME} · Verified` : COMPANY_NAME}</Text>
              </View>
              <View style={s.chipRow}>
                {mobile !== '' && (
                  <View style={s.chip}>
                    <Ionicons name="call" size={11} color={GOLD} />
                    <Text style={s.chipText}>+91 {mobile}</Text>
                  </View>
                )}
                {has(cityName) && (
                  <View style={s.chip}>
                    <Ionicons name="location" size={11} color={GOLD} />
                    <Text style={s.chipText}>{cityName}</Text>
                  </View>
                )}
              </View>
            </View>
          </LinearGradient>

          {/* ───── Referral code ───── */}
          {has(referCode) && (
            <View style={s.refer}>
              <View style={s.referIcon}>
                <Ionicons name="gift-outline" size={20} color="#7A5F14" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.referLabel}>Your referral code</Text>
                <Text style={s.referCode}>{referCode}</Text>
              </View>
            </View>
          )}

          {/* ───── Details ───── */}
          {editing ? (
            renderEditForm()
          ) : (
            <>
              <SectionHeader title="Account" />
              <InfoCard rows={accountRows} />
              <SectionHeader title="Contact" />
              <InfoCard rows={contactRows} />
              <SectionHeader title="Location" />
              <InfoCard rows={locationRows} />
              <SectionHeader title="Personal" />
              <InfoCard rows={personalRows} />

              {verified ? (
                <View style={s.lockedPanel}>
                  <View style={s.lockedIcon}>
                    <Ionicons name="lock-closed" size={20} color={GREEN_LIGHT} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.lockedTitle}>Account Verified</Text>
                    <Text style={s.lockedText}>Your details are verified and locked. They can no longer be changed.</Text>
                  </View>
                </View>
              ) : (
                <TouchableOpacity activeOpacity={0.85} style={s.updateOuter} onPress={startEditing}>
                  <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.updateBtn}>
                    <View style={s.updateIcon}>
                      <Ionicons name="create-outline" size={16} color={GREEN_DEEP} />
                    </View>
                    <Text style={s.updateBtnText}>Update Details</Text>
                    <Ionicons name="arrow-forward-circle" size={26} color={GOLD} />
                  </LinearGradient>
                </TouchableOpacity>
              )}
            </>
          )}

          {/* ───── Logout ───── */}
          <TouchableOpacity style={s.logoutBtn} activeOpacity={0.85} onPress={() => router.push('/logout' as any)}>
            <Ionicons name="log-out-outline" size={20} color={RED} style={{ marginRight: 8 }} />
            <Text style={s.logoutText}>Logout</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={name || 'User'} />

      {/* Pickers */}
      <PickerSheet visible={picker === 'state'} title="Select State" options={stateList}
        selectedId={form.stateId} onSelect={onPickState} onClose={() => setPicker(null)} />
      <PickerSheet visible={picker === 'city'} title="Select City" options={cityList}
        selectedId={form.cityId} onSelect={onPickCity} onClose={() => setPicker(null)} />
      <PickerSheet visible={picker === 'married'} title="Relationship Status" options={MARRIED_OPTIONS}
        selectedId={form.married} onSelect={onPickMarried} onClose={() => setPicker(null)} />

      {/* Confirm update */}
      <Modal visible={confirmVisible} transparent animationType="fade" onRequestClose={() => setConfirmVisible(false)}>
        <View style={s.confirmOverlay}>
          <View style={s.confirmBox}>
            <View style={s.confirmIcon}>
              <Ionicons name="save-outline" size={30} color={GREEN_LIGHT} />
            </View>
            <Text style={s.confirmTitle}>Update Profile?</Text>
            <Text style={s.confirmText}>Are you sure you want to update your profile details?</Text>
            <View style={s.confirmRow}>
              <TouchableOpacity activeOpacity={0.85} style={s.confirmCancel} onPress={() => setConfirmVisible(false)}>
                <Text style={s.confirmCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity activeOpacity={0.85} style={s.confirmOk} onPress={submitUpdate}>
                <Text style={s.confirmOkText}>Yes, Update</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Toast */}
      {toast && (
        <TouchableOpacity activeOpacity={0.9} onPress={() => setToast(null)} style={s.toast}>
          <View style={[s.toastStripe, { backgroundColor: TOAST_TONES[toast.kind].color }]} />
          <Ionicons name={TOAST_TONES[toast.kind].icon} size={22} color={TOAST_TONES[toast.kind].color} />
          <View style={{ flex: 1 }}>
            <Text style={s.toastTitle}>{toast.title}</Text>
            <Text style={s.toastMsg}>{toast.message}</Text>
          </View>
        </TouchableOpacity>
      )}
    </LinearGradient>
  );
}

/* ───────── Styles ───────── */
const cardBase = {
  backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER, shadowColor: '#5A4510',
  shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
};
const rowStyle = { flexDirection: 'row', alignItems: 'center' } as const;

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 22, borderColor: 'rgba(184,144,43,0.10)' },
  scroll: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 50 },

  /* Hero */
  hero: { ...rowStyle, gap: 14, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: GOLD, marginBottom: 16 },
  avatarWrap: { width: 84, height: 84 },
  avatarRing: { width: 84, height: 84, borderRadius: 42, borderWidth: 2.5, borderColor: GOLD, padding: 3 },
  avatar: { width: '100%', height: '100%', borderRadius: 40 },
  avatarFallback: { backgroundColor: MINT, alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { fontSize: 26, fontWeight: '800', color: GREEN_DEEP },
  avatarEdit: {
    position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD, borderWidth: 2, borderColor: GREEN_DEEP,
  },
  heroName: { fontSize: 20, fontWeight: '800', color: GOLD },
  pill: { ...rowStyle, alignSelf: 'flex-start', gap: 5, marginTop: 5, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.14)' },
  pillText: { fontSize: 11.5, fontWeight: '700', color: '#FFFFFF' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip: { ...rowStyle, gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(233,200,107,0.5)' },
  chipText: { fontSize: 11, fontWeight: '600', color: '#FFFFFF' },

  /* Referral */
  refer: { ...cardBase, ...rowStyle, gap: 14, padding: 14, borderRadius: 20, marginBottom: 18, backgroundColor: '#FBF3D3', borderColor: GOLD },
  referIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7EBC4' },
  referLabel: { fontSize: 11.5, fontWeight: '600', color: MUTED },
  referCode: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontWeight: '800', fontSize: 22, letterSpacing: 3, color: '#7A5F14', marginTop: 1,
  },

  /* Sections + cards */
  sectionRow: { ...rowStyle, gap: 8, marginBottom: 10, marginTop: 4 },
  sectionBar: { width: 4, height: 16, borderRadius: 2, backgroundColor: GREEN_LIGHT },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: DARK },
  card: { ...cardBase, borderRadius: 20, paddingHorizontal: 16, marginBottom: 18 },
  row: { ...rowStyle, paddingVertical: 13 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: BORDER },
  rowIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 12, backgroundColor: MINT },
  rowLabel: { fontSize: 11, fontWeight: '700', color: MUTED },
  rowValue: { fontSize: 14.5, fontWeight: '700', color: DARK, marginTop: 2 },

  /* Buttons */
  updateOuter: { marginTop: 2, borderRadius: 18, shadowColor: GREEN, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  updateBtn: { height: 58, borderRadius: 18, paddingHorizontal: 14, ...rowStyle, gap: 12, borderWidth: 1, borderColor: GOLD },
  updateIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  updateBtnText: { flex: 1, fontSize: 16.5, fontWeight: '800', color: '#FFFFFF' },
  logoutBtn: { marginTop: 16, height: 52, borderRadius: 16, ...rowStyle, justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(192,57,43,0.4)', backgroundColor: 'rgba(192,57,43,0.06)' },
  logoutText: { fontSize: 15.5, fontWeight: '800', color: RED },

  /* Locked panel */
  lockedPanel: { ...rowStyle, gap: 12, padding: 14, borderRadius: 18, backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)' },
  lockedIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  lockedTitle: { fontSize: 14, fontWeight: '800', color: GREEN },
  lockedText: { fontSize: 12, color: MUTED, lineHeight: 17, marginTop: 1 },

  /* Edit form */
  fieldWrap: { marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '800', color: GREEN, marginBottom: 6, marginLeft: 2 },
  fieldBox: { ...rowStyle, gap: 10, minHeight: 50, paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  fieldBoxError: { borderColor: RED, backgroundColor: 'rgba(192,57,43,0.05)' },
  fieldInput: { flex: 1, fontSize: 14.5, color: DARK, paddingVertical: 0, height: 50 },
  fieldInputMulti: { height: undefined, minHeight: 80, paddingTop: 12, textAlignVertical: 'top' },
  fieldError: { fontSize: 11.5, fontWeight: '600', color: RED, marginTop: 4, marginLeft: 2 },
  selectText: { flex: 1, fontSize: 14.5, color: DARK },
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 4 },
  cancelBtn: { flex: 1, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: BORDER, backgroundColor: '#FFFFFF' },
  cancelText: { fontSize: 16, fontWeight: '800', color: MUTED },
  saveOuter: { flex: 1.4, borderRadius: 18 },
  saveBtn: { height: 54, borderRadius: 18, ...rowStyle, justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: GOLD },
  saveText: { fontSize: 16.5, fontWeight: '800', color: '#FFFFFF' },

  /* Picker sheet */
  sheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,40,25,0.55)' },
  sheet: { backgroundColor: '#FCF8E8', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 30, borderTopWidth: 1, borderColor: BORDER },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: DARK, marginBottom: 10 },
  sheetItem: { ...rowStyle, justifyContent: 'space-between', paddingVertical: 13, paddingHorizontal: 12, borderRadius: 12 },
  sheetItemActive: { backgroundColor: MINT },
  sheetItemText: { fontSize: 15, fontWeight: '600', color: DARK },
  sheetEmpty: { fontSize: 13, color: MUTED, textAlign: 'center', paddingVertical: 20 },

  /* Confirm dialog */
  confirmOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15,40,25,0.6)' },
  confirmBox: { width: '86%', maxWidth: 340, padding: 24, borderRadius: 24, alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  confirmIcon: { width: 66, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: GREEN_LIGHT, backgroundColor: MINT, marginBottom: 14 },
  confirmTitle: { fontSize: 20, fontWeight: '800', color: DARK, marginBottom: 6 },
  confirmText: { fontSize: 13, color: MUTED, textAlign: 'center', lineHeight: 19, marginBottom: 20 },
  confirmRow: { flexDirection: 'row', gap: 10, width: '100%' },
  confirmCancel: { flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: BORDER },
  confirmCancelText: { fontSize: 14, fontWeight: '700', color: MUTED },
  confirmOk: { flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: GREEN },
  confirmOkText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },

  /* Toast */
  toast: {
    ...rowStyle, position: 'absolute', top: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 70 : 110,
    left: 16, right: 16, gap: 12, paddingVertical: 14, paddingLeft: 20, paddingRight: 14, borderRadius: 18,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER, overflow: 'hidden', elevation: 12, zIndex: 999,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  toastStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  toastTitle: { fontSize: 14.5, fontWeight: '800', color: DARK },
  toastMsg: { fontSize: 12.5, color: MUTED, marginTop: 2, lineHeight: 17 },
});