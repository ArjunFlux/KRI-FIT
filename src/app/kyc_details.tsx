// src/app/kyc_details.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
// Native file upload (more reliable than FormData on Android).
// If your Expo SDK is 53 or older, change this to: import * as FileSystem from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect } from 'expo-router';
import { ReactNode, useCallback, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
    Image,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Navbar from './components/navbar';
import Sidebar from './components/sidebar';

/* ───────────── Theme (KRI-FIT) ───────────── */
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

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (same as Gentech) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const DOC_IMG_BASE = 'https://app.loyaltyiz.com/img/User Document/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id

/* ───────────── Types ───────────── */
type DocImage = {
  uri: string;
  local: boolean; // true = picked from gallery, not uploaded yet
  name?: string;
  mime?: string;
  size?: number;
} | null;

type FieldState = { state: 'idle' | 'ok' | 'err'; msg: string };

/* Notification dialog (replaces Alert.alert) */
type DialogType = 'confirm' | 'success' | 'error' | 'info';

type DialogState = {
  visible: boolean;
  type: DialogType;
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  destructive: boolean; // confirm button in red (remove actions)
  icon: keyof typeof Ionicons.glyphMap | '';
  previews: string[]; // small image thumbnails shown in the sheet
};

const DIALOG_CLOSED: DialogState = {
  visible: false,
  type: 'info',
  title: '',
  message: '',
  confirmText: 'OK',
  cancelText: 'Cancel',
  destructive: false,
  icon: '',
  previews: [],
};

/* ───────────── API helpers ───────────── */
const toForm = (obj: Record<string, string>) =>
  Object.keys(obj)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&');

async function postUrlEncoded(fn: string, body: string): Promise<any> {
  const res = await fetch(`${API_BASE}?f=${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text.trim();
  }
}

function postMultipart(fn: string, form: FormData, timeoutMs = 60000): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}?f=${fn}`);
    xhr.timeout = timeoutMs;
    xhr.onload = () => resolve((xhr.responseText ?? '').trim());
    xhr.onerror = () => reject(new Error('Network request failed'));
    xhr.ontimeout = () => reject(new Error('Request timed out'));
    xhr.send(form);
  });
}

/* ───────────── Validation (same rules as Gentech) ───────────── */
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

function validatePan(val: string): FieldState {
  if (val.length === 0) return { state: 'idle', msg: '' };
  if (val.length < 10) {
    if (val.length <= 5 && !/^[A-Z]+$/.test(val))
      return { state: 'err', msg: 'First 5 characters must be letters (A–Z)' };
    if (val.length > 5 && !/^[A-Z]{5}[0-9]+$/.test(val))
      return { state: 'err', msg: 'Characters 6–9 must be digits (0–9)' };
    return { state: 'idle', msg: '' };
  }
  if (PAN_REGEX.test(val)) return { state: 'ok', msg: 'Valid PAN number' };
  return { state: 'err', msg: 'Last character must be a letter (A–Z)' };
}

function isValidAadhar(d: string) {
  if (d.length !== 12) return false;
  if (d[0] === '0' || d[0] === '1') return false;
  if (/^(\d)\1{11}$/.test(d)) return false;
  return true;
}

function validateAadhar(digits: string): FieldState {
  if (digits.length === 0) return { state: 'idle', msg: '' };
  if (digits.length < 12) return { state: 'idle', msg: '' };
  if (isValidAadhar(digits)) return { state: 'ok', msg: 'Valid Aadhar number' };
  return { state: 'err', msg: 'Invalid Aadhar: cannot start with 0 or 1, or repeat one digit' };
}

const formatAadhar = (raw: string) => {
  const d = raw.replace(/\D/g, '').slice(0, 12);
  return d.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
};

const has = (v: any) => v != null && String(v).trim() !== '' && String(v) !== 'null';
const remoteDoc = (file: any): DocImage =>
  has(file) ? { uri: encodeURI(DOC_IMG_BASE + file), local: false } : null;

/* ───────────── UI pieces ───────────── */
// Card for one KYC section (icon + title + status pill)
function Section({
  icon,
  title,
  done,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  done: boolean;
  children: ReactNode;
}) {
  return (
    <View style={s.section}>
      <View style={s.sectionHead}>
        <View style={s.sectionIcon}>
          <Ionicons name={icon} size={18} color={GREEN_DEEP} />
        </View>
        <Text style={s.sectionTitle}>{title}</Text>
        <View style={[s.statusPill, done ? s.statusDone : s.statusPending]}>
          <Ionicons
            name={done ? 'checkmark-circle' : 'time-outline'}
            size={12}
            color={done ? GREEN_LIGHT : '#7A5F14'}
          />
          <Text style={[s.statusText, { color: done ? GREEN_LIGHT : '#7A5F14' }]}>
            {done ? 'Uploaded' : 'Pending'}
          </Text>
        </View>
      </View>
      <View style={s.sectionDivider} />
      {children}
    </View>
  );
}

function UploadButton({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity activeOpacity={0.88} onPress={onPress} style={s.uploadWrap}>
      <LinearGradient
        colors={[GREEN_LIGHT, GREEN_DEEP]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={s.uploadBtn}
      >
        <Ionicons name="cloud-upload" size={17} color={GOLD_BTN} style={{ marginRight: 8 }} />
        <Text style={s.uploadText}>Upload</Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

/* ───────────── Image box (documents) ───────────── */
function ImageBox({
  img,
  locked,
  onPick,
  onRemove,
}: {
  img: DocImage;
  locked: boolean;
  onPick: () => void;
  onRemove: () => void;
}) {
  return (
    <View style={s.imgBoxWrap}>
      <TouchableOpacity
        activeOpacity={locked ? 1 : 0.8}
        onPress={locked ? undefined : onPick}
        style={s.imgBox}
      >
        {img ? (
          <Image source={{ uri: img.uri }} style={s.imgPreview} resizeMode="cover" />
        ) : (
          <View style={{ alignItems: 'center' }}>
            <View style={s.plusCircle}>
              <Ionicons name="add" size={38} color={GOLD_BTN} />
            </View>
            <Text style={s.plusText}>Tap to choose a photo</Text>
          </View>
        )}
      </TouchableOpacity>
      {img && !locked && (
        <TouchableOpacity style={s.removeBtn} activeOpacity={0.85} onPress={onRemove}>
          <Ionicons name="close" size={16} color="#FFFFFF" />
        </TouchableOpacity>
      )}
    </View>
  );
}

/* ───────────── Avatar box (profile photo, round) ───────────── */
function AvatarBox({
  img,
  onPick,
  onRemove,
}: {
  img: DocImage;
  onPick: () => void;
  onRemove: () => void;
}) {
  return (
    <View style={s.avatarWrap}>
      <TouchableOpacity activeOpacity={0.85} onPress={onPick} style={s.avatarCircle}>
        {img ? (
          <Image source={{ uri: img.uri }} style={s.avatarImg} resizeMode="cover" />
        ) : (
          <Ionicons name="person" size={58} color={GOLD_SOFT} />
        )}
      </TouchableOpacity>

      {/* camera badge */}
      <TouchableOpacity style={s.cameraBadge} activeOpacity={0.85} onPress={onPick}>
        <Ionicons name="camera" size={16} color={GREEN_DEEP} />
      </TouchableOpacity>

      {/* remove */}
      {img && (
        <TouchableOpacity style={s.avatarRemove} activeOpacity={0.85} onPress={onRemove}>
          <Ionicons name="close" size={14} color="#FFFFFF" />
        </TouchableOpacity>
      )}
    </View>
  );
}

/* ───────────── Screen ───────────── */
export default function KycDetails() {
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [userName, setUserName] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  const [profileImg, setProfileImg] = useState<DocImage>(null);
  const [profileErr, setProfileErr] = useState('');

  const [panNo, setPanNo] = useState('');
  const [panImg, setPanImg] = useState<DocImage>(null);
  const [panErr, setPanErr] = useState('');
  const [panFocused, setPanFocused] = useState(false);

  const [aadharNo, setAadharNo] = useState('');
  const [aadharFront, setAadharFront] = useState<DocImage>(null);
  const [aadharBack, setAadharBack] = useState<DocImage>(null);
  const [aadharErr, setAadharErr] = useState('');
  const [aadharFocused, setAadharFocused] = useState(false);

  const panField = validatePan(panNo);
  const aadharDigits = aadharNo.replace(/\D/g, '');
  const aadharField = validateAadhar(aadharDigits);

  // A section counts as "uploaded" once its image is on the server (not just picked)
  const profileDone = !!profileImg && !profileImg.local;
  const panDone = !!panImg && !panImg.local;
  const aadharDone = !!aadharFront && !aadharFront.local && !!aadharBack && !aadharBack.local;
  const doneCount = [profileDone, panDone, aadharDone].filter(Boolean).length;

  /* ───── Notification dialog (replaces Alert.alert) ───── */
  const [dialog, setDialog] = useState<DialogState>(DIALOG_CLOSED);
  const dialogAnim = useRef(new Animated.Value(0)).current;
  const onConfirmRef = useRef<(() => void) | null>(null);

  const showDialog = (
    cfg: Partial<DialogState> & { type: DialogType; title: string; message: string },
    onConfirm?: () => void,
  ) => {
    onConfirmRef.current = onConfirm ?? null;
    setDialog({ ...DIALOG_CLOSED, ...cfg, visible: true });
    dialogAnim.setValue(0);
    Animated.spring(dialogAnim, {
      toValue: 1,
      friction: 9,
      tension: 70,
      useNativeDriver: true,
    }).start();
  };

  // closes the sheet, then (optionally) runs a callback once it is gone
  const closeDialog = (after?: () => void) => {
    Animated.timing(dialogAnim, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      setDialog((d) => ({ ...d, visible: false }));
      if (after) after();
    });
  };

  const onDialogConfirm = () => {
    const cb = onConfirmRef.current;
    onConfirmRef.current = null;
    closeDialog(cb ?? undefined);
  };

  const onDialogDismiss = () => {
    onConfirmRef.current = null;
    closeDialog();
  };

  const dialogTranslate = dialogAnim.interpolate({ inputRange: [0, 1], outputRange: [420, 0] });
  const dialogOverlay = dialogAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  const dialogColor =
    dialog.type === 'success'
      ? GREEN_LIGHT
      : dialog.type === 'error' || (dialog.type === 'confirm' && dialog.destructive)
        ? DANGER
        : dialog.type === 'confirm'
          ? GREEN_LIGHT
          : GOLD;

  const dialogIcon: keyof typeof Ionicons.glyphMap =
    dialog.icon !== ''
      ? dialog.icon
      : dialog.type === 'success'
        ? 'checkmark-circle'
        : dialog.type === 'error'
          ? 'close-circle'
          : dialog.type === 'confirm'
            ? dialog.destructive
              ? 'trash'
              : 'cloud-upload'
            : 'alert-circle';

  /* ───── Load existing details ───── */
  const load = useCallback(async () => {
    try {
      const id = await AsyncStorage.getItem('id');
      const stored = await AsyncStorage.getItem('company_id');
      const companyId = stored && stored !== 'null' ? stored : FALLBACK_COMPANY_ID;
      const storedName = await AsyncStorage.getItem('name');
      setUserName(storedName && storedName !== 'null' ? storedName : 'User');
      if (!id) return;

      const r = await postUrlEncoded('WASappreaddetails', toForm({ id, company_id: companyId }));
      const m = r && r !== 0 && r.main ? r.main[0] : null;
      if (!m) return;

      const isVerified = m.status == 1;
      setVerified(isVerified);
      if (isVerified) await AsyncStorage.setItem('status', '1');

      setPanNo(has(m.pan_no) ? String(m.pan_no).toUpperCase() : '');
      setAadharNo(has(m.addhar_no) ? formatAadhar(String(m.addhar_no)) : '');
      setPanImg(remoteDoc(m.pan_card));
      setAadharFront(remoteDoc(m.aadhar));
      setAadharBack(remoteDoc(m.aadhar_back));

      // Profile photo (also cached so the dashboard can show it)
      setProfileImg(remoteDoc(m.profile_img));
      if (has(m.profile_img)) await AsyncStorage.setItem('profile_img', String(m.profile_img));
      else await AsyncStorage.removeItem('profile_img');
    } catch (e) {
      console.log('KYC load error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  /* ───── Pick image (validates the number first) ───── */
  const pickImage = async (
    setter: (i: DocImage) => void,
    setErr: (m: string) => void,
    square = false,
  ) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showDialog({
        type: 'info',
        icon: 'images',
        title: 'Permission Needed',
        message: 'Please allow gallery access to upload photos.',
        confirmText: 'OK',
      });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      // profile photo: let the user crop it square
      allowsEditing: square,
      aspect: square ? [1, 1] : undefined,
    });
    if (res.canceled || !res.assets?.[0]) return;

    const a = res.assets[0];
    const name = a.fileName ?? a.uri.split('/').pop() ?? 'image.jpg';
    if (!/\.(png|jpeg|jpg)$/i.test(name)) {
      setErr('Please upload PNG, JPEG, or JPG files only.');
      return;
    }
    if (a.fileSize && a.fileSize / 1024 / 1024 >= 5) {
      setErr('File size must be less than 5MB.');
      return;
    }
    setErr('');
    setter({
      uri: a.uri,
      local: true,
      name,
      mime: a.mimeType ?? (/\.png$/i.test(name) ? 'image/png' : 'image/jpeg'),
      size: a.fileSize,
    });
  };

  const pickPan = () => {
    if (panNo.length === 0) return setPanErr('Please enter PAN number first.');
    if (!PAN_REGEX.test(panNo)) return setPanErr('Invalid PAN number. Please enter correct PAN first.');
    setPanErr('');
    pickImage(setPanImg, setPanErr);
  };

  const pickAadhar = (which: 'front' | 'back') => {
    if (aadharDigits.length === 0) return setAadharErr('Please enter Aadhar number first.');
    if (aadharDigits.length !== 12)
      return setAadharErr(`Aadhar must be 12 digits. You entered ${aadharDigits.length}.`);
    if (!isValidAadhar(aadharDigits)) return setAadharErr('Invalid Aadhar number.');
    setAadharErr('');
    pickImage(which === 'front' ? setAadharFront : setAadharBack, setAadharErr);
  };

  const pickProfile = () => {
    setProfileErr('');
    pickImage(setProfileImg, setProfileErr, true);
  };

  /* ───── Remove image (local = just clear, uploaded = call delete API) ───── */
  const removeImage = (
    img: DocImage,
    setter: (i: DocImage) => void,
    deleteFn: string,
    label: string,
    after?: () => void,
  ) => {
    if (!img) return;
    showDialog(
      {
        type: 'confirm',
        destructive: true,
        title: 'Remove Photo?',
        message: `Are you sure you want to remove this ${label}? You can upload a new one anytime.`,
        confirmText: 'Yes, Remove',
        cancelText: 'Keep It',
        previews: [img.uri],
      },
      async () => {
        if (img.local) {
          setter(null);
          return;
        }
        try {
          setBusy(true);
          const id = (await AsyncStorage.getItem('id')) ?? '';
          const stored = await AsyncStorage.getItem('company_id');
          const companyId = stored && stored !== 'null' ? stored : FALLBACK_COMPANY_ID;
          await postUrlEncoded(deleteFn, `&id=${id}&user_id=${id}&company_id=${companyId}`);
          setter(null);
          if (after) after();
        } catch {
          showDialog({
            type: 'error',
            title: 'Something Went Wrong',
            message: 'Unable to remove the image. Please try again.',
            confirmText: 'OK',
          });
        } finally {
          setBusy(false);
        }
      },
    );
  };

  /* ───── Upload Profile Photo ───── */
  const uploadProfile = () => {
    if (!profileImg || !profileImg.local) return setProfileErr('Please upload image.');
    setProfileErr('');

    showDialog(
      {
        type: 'confirm',
        title: 'Upload Profile Photo?',
        message: 'Are you sure you want to upload this profile photo?',
        confirmText: 'Yes, Upload',
        cancelText: 'Cancel',
        previews: [profileImg.uri],
      },
      async () => {
        try {
          setBusy(true);
          const id = (await AsyncStorage.getItem('id')) ?? '';
          const stored = await AsyncStorage.getItem('company_id');
          const companyId = stored && stored !== 'null' ? stored : FALLBACK_COMPANY_ID;

          // The server returns the new file name (or 0 on failure)
          const res = await FileSystem.uploadAsync(
            `${API_BASE}?f=WASUpdateappprofileimg`,
            profileImg.uri,
            {
              httpMethod: 'POST',
              uploadType: FileSystem.FileSystemUploadType.MULTIPART,
              fieldName: 'file_div',
              mimeType: profileImg.mime ?? 'image/jpeg',
              parameters: { id, company_id: companyId },
            },
          );
          const result = (res.body ?? '').trim();
          console.log('Profile upload response:', res.status, result);

          if (result !== '' && result !== '0') {
            await AsyncStorage.setItem('profile_img', result);
            showDialog({
              type: 'success',
              title: 'Photo Uploaded',
              message: 'Profile photo uploaded successfully!',
              confirmText: 'Done',
            });
            await load();
          } else {
            setProfileErr('Upload failed. Please try again.');
          }
        } catch (e: any) {
          console.log('Profile upload error:', e);
          setProfileErr('Unable to connect to server. ' + (e?.message ?? ''));
        } finally {
          setBusy(false);
        }
      },
    );
  };

  /* ───── Upload PAN ───── */
  const uploadPan = () => {
    if (panNo.length === 0) return setPanErr('PAN number is required');
    if (!PAN_REGEX.test(panNo)) return setPanErr('Invalid PAN format. Must be like ABCDE1234F');
    if (!panImg || !panImg.local) return setPanErr('Please upload an image.');
    setPanErr('');

    showDialog(
      {
        type: 'confirm',
        title: 'Upload PAN Card?',
        message: `Are you sure you want to upload this PAN card document for ${panNo}?`,
        confirmText: 'Yes, Upload',
        cancelText: 'Cancel',
        previews: [panImg.uri],
      },
      async () => {
        try {
          setBusy(true);
          const id = (await AsyncStorage.getItem('id')) ?? '';
          const stored = await AsyncStorage.getItem('company_id');
          const companyId = stored && stored !== 'null' ? stored : FALLBACK_COMPANY_ID;

          const res = await FileSystem.uploadAsync(
            `${API_BASE}?f=WASUpdateappPanimg`,
            panImg.uri,
            {
              httpMethod: 'POST',
              uploadType: FileSystem.FileSystemUploadType.MULTIPART,
              fieldName: 'file_div',
              mimeType: panImg.mime ?? 'image/jpeg',
              parameters: { pan_number: panNo, id, company_id: companyId },
            },
          );
          const result = (res.body ?? '').trim();
          console.log('PAN upload response:', res.status, result);

          if (result === '1') {
            showDialog({
              type: 'success',
              title: 'PAN Card Uploaded',
              message: 'PAN card uploaded successfully!',
              confirmText: 'Done',
            });
            await load();
          } else {
            setPanErr(result || 'Upload failed. Please try again.');
          }
        } catch (e: any) {
          console.log('PAN upload error:', e);
          setPanErr('Unable to connect to server. ' + (e?.message ?? ''));
        } finally {
          setBusy(false);
        }
      },
    );
  };

  /* ───── Upload Aadhar ───── */
  const uploadAadhar = () => {
    if (aadharDigits.length === 0) return setAadharErr('Aadhar number is required');
    if (aadharDigits.length !== 12)
      return setAadharErr(`Aadhar must be 12 digits. You entered ${aadharDigits.length}`);
    if (!isValidAadhar(aadharDigits)) return setAadharErr('Invalid Aadhar number.');
    if (!aadharFront || !aadharFront.local) return setAadharErr('Please upload Front Aadhar image.');
    if (!aadharBack || !aadharBack.local) return setAadharErr('Please upload Back Aadhar image.');
    setAadharErr('');

    showDialog(
      {
        type: 'confirm',
        title: 'Upload Aadhar Card?',
        message: 'Are you sure you want to upload these Aadhar card photos?',
        confirmText: 'Yes, Upload',
        cancelText: 'Cancel',
        previews: [aadharFront.uri, aadharBack.uri],
      },
      async () => {
        try {
          setBusy(true);
          const id = (await AsyncStorage.getItem('id')) ?? '';
          const stored = await AsyncStorage.getItem('company_id');
          const companyId = stored && stored !== 'null' ? stored : FALLBACK_COMPANY_ID;

          const form = new FormData();
          form.append('aadhar_no', aadharDigits);
          form.append('aadhar_front', {
            uri: aadharFront.uri,
            name: aadharFront.name ?? 'aadhar_front.jpg',
            type: aadharFront.mime ?? 'image/jpeg',
          } as any);
          form.append('aadhar_back', {
            uri: aadharBack.uri,
            name: aadharBack.name ?? 'aadhar_back.jpg',
            type: aadharBack.mime ?? 'image/jpeg',
          } as any);
          form.append('id', id);
          form.append('company_id', companyId);

          const result = await postMultipart('WASUpdateappAddharimg', form);
          if (result === '1') {
            showDialog({
              type: 'success',
              title: 'Aadhar Card Uploaded',
              message: 'Aadhar card uploaded successfully!',
              confirmText: 'Done',
            });
            await load();
          } else {
            setAadharErr(result || 'Upload failed. Please try again.');
          }
        } catch (e: any) {
          console.log('Aadhar upload error:', e);
          setAadharErr('Unable to connect to server. ' + (e?.message ?? ''));
        } finally {
          setBusy(false);
        }
      },
    );
  };

  const inputStyle = (f: FieldState, focused: boolean) => [
    s.input,
    focused && f.state === 'idle' && s.inputFocused,
    f.state === 'ok' && s.inputOk,
    f.state === 'err' && s.inputErr,
    verified && s.inputLocked,
  ];

  return (
    <LinearGradient colors={BG_COLORS} style={s.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* Soft glows behind the content */}
      <View pointerEvents="none" style={s.glowGold} />
      <View pointerEvents="none" style={s.glowGreen} />

      {/* Navbar (menu, company name, notifications, logout) */}
      <Navbar onMenuPress={() => { Keyboard.dismiss(); setSidebarOpen(true); }} />

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator color={GREEN} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[s.scroll, { paddingBottom: Math.max(insets.bottom, 16) + 40 }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Title + progress */}
            <View style={s.titleBlock}>
              <View style={s.titleBar} />
              <View style={{ flex: 1 }}>
                <Text style={s.eyebrow}>Verify your account</Text>
                <Text style={s.title}>KYC Details</Text>
              </View>
              <View style={s.progressPill}>
                <Text style={s.progressValue}>{doneCount}/3</Text>
                <Text style={s.progressLabel}>done</Text>
              </View>
            </View>

            {verified && (
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={s.verifiedBanner}
              >
                <View style={s.verifiedIcon}>
                  <Ionicons name="shield-checkmark" size={18} color={GREEN_DEEP} />
                </View>
                <Text style={s.verifiedText}>
                  Your account is verified. Document changes are locked.
                </Text>
              </LinearGradient>
            )}

            {/* ───── PROFILE PHOTO (always editable, even when verified) ───── */}
            <Section icon="person-circle" title="Profile photo" done={profileDone}>
              <AvatarBox
                img={profileImg}
                onPick={pickProfile}
                onRemove={() =>
                  removeImage(
                    profileImg,
                    setProfileImg,
                    'WASDeleteProfilePicture',
                    'profile photo',
                    () => AsyncStorage.removeItem('profile_img'),
                  )
                }
              />
              {!!profileErr && <Text style={[s.errText, { textAlign: 'center' }]}>{profileErr}</Text>}
              <UploadButton onPress={uploadProfile} />
            </Section>

            {/* ───── PAN CARD ───── */}
            <Section icon="card" title="PAN card" done={panDone}>
              <Text style={s.label}>PAN number</Text>
              <TextInput
                style={inputStyle(panField, panFocused)}
                value={panNo}
                onChangeText={(t) => {
                  setPanNo(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10));
                  setPanErr('');
                }}
                onFocus={() => setPanFocused(true)}
                onBlur={() => setPanFocused(false)}
                editable={!verified}
                placeholder="E.G. ABCDE1234F"
                placeholderTextColor="#A8A38A"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={10}
              />
              <View style={s.hintRow}>
                <Text
                  style={[
                    s.hintMsg,
                    panField.state === 'ok' && { color: GREEN_LIGHT },
                    panField.state === 'err' && { color: DANGER },
                  ]}
                >
                  {panField.msg}
                </Text>
                <Text style={s.charHint}>{panNo.length} / 10</Text>
              </View>

              <ImageBox
                img={panImg}
                locked={verified}
                onPick={pickPan}
                onRemove={() => removeImage(panImg, setPanImg, 'WASDeletePanImage', 'PAN card')}
              />
              {!!panErr && <Text style={s.errText}>{panErr}</Text>}

              {!verified && <UploadButton onPress={uploadPan} />}
            </Section>

            {/* ───── AADHAR ───── */}
            <Section icon="id-card" title="Aadhar card" done={aadharDone}>
              <Text style={s.label}>Aadhar number</Text>
              <TextInput
                style={inputStyle(aadharField, aadharFocused)}
                value={aadharNo}
                onChangeText={(t) => {
                  setAadharNo(formatAadhar(t));
                  setAadharErr('');
                }}
                onFocus={() => setAadharFocused(true)}
                onBlur={() => setAadharFocused(false)}
                editable={!verified}
                placeholder="XXXX XXXX XXXX"
                placeholderTextColor="#A8A38A"
                keyboardType="number-pad"
                maxLength={14}
              />
              <View style={s.hintRow}>
                <Text
                  style={[
                    s.hintMsg,
                    aadharField.state === 'ok' && { color: GREEN_LIGHT },
                    aadharField.state === 'err' && { color: DANGER },
                  ]}
                >
                  {aadharField.msg}
                </Text>
                <Text style={s.charHint}>{aadharDigits.length} / 12 digits</Text>
              </View>

              <Text style={s.label}>Front photo</Text>
              <ImageBox
                img={aadharFront}
                locked={verified}
                onPick={() => pickAadhar('front')}
                onRemove={() =>
                  removeImage(aadharFront, setAadharFront, 'WASDeleteAdharimage', 'Aadhar front photo')
                }
              />

              <Text style={s.label}>Back photo</Text>
              <ImageBox
                img={aadharBack}
                locked={verified}
                onPick={() => pickAadhar('back')}
                onRemove={() =>
                  removeImage(aadharBack, setAadharBack, 'WASDeleteAdharBackimage', 'Aadhar back photo')
                }
              />
              {!!aadharErr && <Text style={s.errText}>{aadharErr}</Text>}

              {!verified && <UploadButton onPress={uploadAadhar} />}
            </Section>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {busy && (
        <View style={s.busyOverlay}>
          <View style={s.busyBox}>
            <ActivityIndicator size="small" color={GREEN} />
          </View>
        </View>
      )}

      {/* ───── Side drawer ───── */}
      <Sidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        userName={userName}
      />

      {/* ───── Notification sheet (confirm / success / error / info) ───── */}
      <Modal
        visible={dialog.visible}
        transparent
        animationType="none"
        onRequestClose={onDialogDismiss}
      >
        <Animated.View
          style={[StyleSheet.absoluteFill, s.dialogOverlay, { opacity: dialogOverlay }]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onDialogDismiss} />
        </Animated.View>

        <View style={s.sheetWrap} pointerEvents="box-none">
          <Animated.View style={[s.sheet, { transform: [{ translateY: dialogTranslate }] }]}>
            <View style={s.sheetHandle} />

            <View
              style={[
                s.sheetIconHalo,
                { backgroundColor: `${dialogColor}1A`, borderColor: `${dialogColor}55` },
              ]}
            >
              <View style={[s.sheetIconCore, { backgroundColor: `${dialogColor}26` }]}>
                <Ionicons name={dialogIcon} size={32} color={dialogColor} />
              </View>
            </View>

            <Text style={s.sheetTitle}>{dialog.title}</Text>
            <Text style={s.sheetMsg}>{dialog.message}</Text>

            {dialog.previews.length > 0 && (
              <View style={s.previewRow}>
                {dialog.previews.map((uri) => (
                  <Image
                    key={uri}
                    source={{ uri }}
                    style={[s.previewImg, dialog.previews.length === 1 && s.previewImgSingle]}
                    resizeMode="cover"
                  />
                ))}
              </View>
            )}

            {dialog.type === 'confirm' ? (
              <View style={s.btnRow}>
                <TouchableOpacity style={s.ghostBtn} activeOpacity={0.85} onPress={onDialogDismiss}>
                  <Text style={s.ghostBtnText}>{dialog.cancelText}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.mainBtn, { flex: 1, backgroundColor: dialogColor }]}
                  activeOpacity={0.85}
                  onPress={onDialogConfirm}
                >
                  <Text style={s.mainBtnText}>{dialog.confirmText}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[s.mainBtn, { width: '100%', backgroundColor: dialogColor }]}
                activeOpacity={0.85}
                onPress={onDialogConfirm}
              >
                <Text style={s.mainBtnText}>{dialog.confirmText}</Text>
              </TouchableOpacity>
            )}
          </Animated.View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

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

  scroll: { paddingHorizontal: 18, paddingTop: 20 },

  /* Title */
  titleBlock: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  titleBar: { width: 5, height: 44, borderRadius: 3, backgroundColor: GOLD_BTN },
  eyebrow: { fontSize: 13, fontWeight: '600', color: TEXT_MUTED },
  title: { fontSize: 28, fontWeight: '800', color: GREEN, marginTop: 1, letterSpacing: 0.3 },
  progressPill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: MINT,
  },
  progressValue: { fontSize: 15, fontWeight: '800', color: GREEN },
  progressLabel: { fontSize: 11, fontWeight: '700', color: GREEN },

  verifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(233,200,107,0.45)',
  },
  verifiedIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  verifiedText: { flex: 1, fontSize: 12.5, fontWeight: '700', color: '#FFFFFF', lineHeight: 18 },

  /* Section card */
  section: {
    padding: 16,
    marginBottom: 16,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  sectionTitle: { flex: 1, fontSize: 17, fontWeight: '800', color: GREEN },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusDone: { backgroundColor: MINT },
  statusPending: { backgroundColor: '#F7EBC4' },
  statusText: { fontSize: 11, fontWeight: '800' },
  sectionDivider: { height: 1, backgroundColor: BORDER, marginTop: 12, marginBottom: 16 },

  /* Inputs */
  label: { fontSize: 12, fontWeight: '700', color: TEXT_MUTED, marginBottom: 8 },
  input: {
    height: 50,
    borderRadius: 14,
    paddingHorizontal: 16,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 2,
    color: TEXT_DARK,
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  inputFocused: { borderColor: GOLD_BTN, backgroundColor: '#FFFFFF' },
  inputOk: { borderColor: GREEN_LIGHT, backgroundColor: '#F0FAF4' },
  inputErr: { borderColor: DANGER, backgroundColor: '#FEF2F2' },
  inputLocked: { opacity: 0.7 },
  hintRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 14,
  },
  hintMsg: { flex: 1, fontSize: 11.5, fontWeight: '700', color: TEXT_MUTED },
  charHint: { fontSize: 11, fontWeight: '600', color: '#A8A38A' },

  /* Document image box */
  imgBoxWrap: { marginBottom: 16 },
  imgBox: {
    height: 170,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: GOLD_SOFT,
    backgroundColor: CREAM,
  },
  imgPreview: { width: '100%', height: '100%' },
  plusCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GREEN_LIGHT,
  },
  plusText: { fontSize: 12, fontWeight: '700', color: TEXT_MUTED, marginTop: 8 },
  removeBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DANGER,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },

  /* Profile photo avatar */
  avatarWrap: {
    alignSelf: 'center',
    width: 130,
    height: 130,
    marginBottom: 14,
  },
  avatarCircle: {
    width: 130,
    height: 130,
    borderRadius: 65,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: GOLD_BTN,
    backgroundColor: CREAM,
  },
  avatarImg: { width: '100%', height: '100%' },
  cameraBadge: {
    position: 'absolute',
    right: 2,
    bottom: 4,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  avatarRemove: {
    position: 'absolute',
    top: 2,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DANGER,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },

  errText: { fontSize: 12, fontWeight: '700', color: DANGER, marginBottom: 10 },

  /* Upload button */
  uploadWrap: {
    alignSelf: 'center',
    marginTop: 6,
    borderRadius: 16,
    shadowColor: GREEN,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  uploadBtn: {
    height: 48,
    paddingHorizontal: 40,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadText: { fontSize: 15, fontWeight: '800', letterSpacing: 0.5, color: '#FFFFFF' },

  /* Busy overlay */
  busyOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  busyBox: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },

  /* Notification sheet */
  dialogOverlay: { backgroundColor: 'rgba(0,0,0,0.5)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 34,
    alignItems: 'center',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: BORDER,
    marginBottom: 20,
  },
  sheetIconHalo: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 14,
  },
  sheetIconCore: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: GREEN,
    textAlign: 'center',
    marginBottom: 6,
  },
  sheetMsg: {
    color: TEXT_MUTED,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
    paddingHorizontal: 8,
  },
  previewRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginBottom: 20,
  },
  previewImg: {
    flex: 1,
    height: 96,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CREAM,
  },
  previewImgSingle: { height: 130 },
  btnRow: { width: '100%', flexDirection: 'row', gap: 10 },
  ghostBtn: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  ghostBtnText: { color: TEXT_DARK, fontSize: 14, fontWeight: '800' },
  mainBtn: {
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
});