// src/app/contact_us.tsx  (KRI-FIT)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, Animated, Easing, FlatList, KeyboardAvoidingView, Linking, Modal, PanResponder,
    Platform, RefreshControl, StatusBar, StyleProp, StyleSheet, Text, TextInput, TouchableOpacity,
    View, ViewStyle,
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
const AMBER = '#9A7A14';
const BLUE = '#1D5F8A';
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (same as Gentech contact us) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT
const PAGE_SIZE = 10;

type Icon = keyof typeof Ionicons.glyphMap;

const toForm = (obj: Record<string, string>) =>
  Object.keys(obj).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`).join('&');

// Raw response text (the web code uses dataType: "text" for create / delete)
async function postText(fn: string, body: string | FormData, isForm = true, timeoutMs = 15000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}?f=${fn}`, {
      method: 'POST',
      headers: isForm ? undefined : { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: controller.signal,
    });
    return (await res.text()).trim();
  } finally {
    clearTimeout(timer);
  }
}

async function postForm(fn: string, body: string, timeoutMs = 15000): Promise<any> {
  const text = await postText(fn, body, false, timeoutMs);
  if (!text) return 0;
  try {
    return JSON.parse(text);
  } catch {
    return 0;
  }
}

const str = (v: any) => String(v ?? '');
const isOne = (v: any) => v == 1 || v === '1';

type IssueStatus = 'PENDING' | 'PROCESSING' | 'RESOLVED';
type IssueItem = { key: string; id: string; date: string; queryId: string; status: IssueStatus };
type CompanyInfo = { name: string; address: string; email: string; phone: string; careEmail: string; careMobile: string };

const EMPTY_COMPANY: CompanyInfo = { name: '', address: '', email: '', phone: '', careEmail: '', careMobile: '' };

const STATUS_META: Record<IssueStatus, { color: string; bg: string }> = {
  PENDING: { color: AMBER, bg: '#FBF3D3' },
  PROCESSING: { color: BLUE, bg: '#E0F0FA' },
  RESOLVED: { color: GREEN_LIGHT, bg: MINT },
};

// Same filtering / de-duplication rules as the web code
function parsePage(result: any, existingIds: Set<string>): { rows: IssueItem[]; added: number } {
  const rows: IssueItem[] = [];
  if (!result || result == 0 || !result.contactus || result.contactus.length === 0) {
    return { rows, added: 0 };
  }

  const seen = new Set(existingIds);

  for (let i = 0; i < result.contactus.length; i++) {
    const item = result.contactus[i];
    if (!item) continue;

    const selectedId = item.id;
    const hasValidId = selectedId && selectedId != '0' && selectedId != 0 && String(selectedId).trim().length > 0;
    const hasValidQueryId = item.query_id && item.query_id !== 'none' && String(item.query_id).trim().length > 0;
    const hasValidCreatedOn = item.created_on && typeof item.created_on === 'string' && item.created_on.trim().length > 0;

    if (!hasValidId && !hasValidQueryId && !hasValidCreatedOn) continue;

    const idStr = str(selectedId);
    if (selectedId && seen.has(idStr)) continue;
    if (selectedId) seen.add(idStr);

    let createDate = '-';
    if (hasValidCreatedOn) createDate = item.created_on.split(' ')[0];
    else if (item.created_on) createDate = str(item.created_on);

    const displayQueryId = item.query_id && item.query_id !== 'none' ? str(item.query_id) : str(item.id || '-');

    let status: IssueStatus = 'RESOLVED';
    if (item.status == 0) status = 'PENDING';
    else if (item.status == 1) status = 'PROCESSING';

    rows.push({ key: `${idStr}-${rows.length}-${existingIds.size}`, id: idStr, date: createDate, queryId: displayQueryId, status });
  }

  return { rows, added: rows.length };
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
      <Ionicons name="chatbubbles" size={120} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '30%', right: -24 }]} />
      <Ionicons name="headset" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10 }]} />
      <Ionicons name="mail" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 110, right: 90, transform: [{ rotate: '-16deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '62%', left: 30 }]} />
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

/* ───────── Small components ───────── */
function FadeIn({ index, style, children }: { index: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 380, delay: (index % 8) * 60, useNativeDriver: true }).start();
  }, []);
  return (
    <Animated.View
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

function SkeletonList() {
  const v = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <Animated.View style={{ opacity: v }}>
      {Array.from({ length: 3 }).map((_, i) => <View key={i} style={s.skelRow} />)}
    </Animated.View>
  );
}

function ContactRow({ icon, label, value, onPress }: { icon: Icon; label: string; value: string; onPress?: () => void }) {
  const content = (
    <View style={s.contactRow}>
      <View style={s.contactIcon}>
        <Ionicons name={icon} size={17} color={GREEN_LIGHT} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.contactLabel}>{label}</Text>
        <Text style={[s.contactValue, !value && { opacity: 0.5 }]}>{value || '-'}</Text>
      </View>
      {!!onPress && !!value && <Ionicons name="open-outline" size={15} color={MUTED} />}
    </View>
  );
  if (onPress && value) {
    return <TouchableOpacity activeOpacity={0.75} onPress={onPress}>{content}</TouchableOpacity>;
  }
  return content;
}

/* ───────── Screen ───────── */
export default function ContactUsScreen() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [items, setItems] = useState<IssueItem[]>([]);
  const [company, setCompany] = useState<CompanyInfo>(EMPTY_COMPANY);
  const [loadingFirst, setLoadingFirst] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState({ subject: false, message: false });

  const [dialog, setDialog] = useState<DialogData | null>(null);
  const [dialogVisible, setDialogVisible] = useState(false);
  const openDialog = (d: DialogData) => { setDialog(d); setDialogVisible(true); };
  const closeDialog = () => setDialogVisible(false);

  const [toast, setToast] = useState<ToastData | null>(null);
  const showToast = useCallback((type: ToastType, title: string, message?: string) => {
    setToast({ id: Date.now(), type, title, message });
  }, []);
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
  const itemsRef = useRef<IssueItem[]>([]);
  const cursorRef = useRef('0');
  const lastCursorRef = useRef<string | null>(null);
  const hasMoreRef = useRef(false);
  const loadingRef = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : 'User'));
  }, []);

  const setAllItems = (rows: IssueItem[]) => {
    itemsRef.current = rows;
    setItems(rows);
  };

  /* ───── First page (WASappreadissuestts, page_next_cursor=0) ───── */
  const loadFirst = useCallback(async () => {
    const { id, companyId } = session.current;
    hasMoreRef.current = false;
    lastCursorRef.current = null;
    loadingRef.current = true;

    try {
      const result = await postForm('WASappreadissuestts', toForm({ id, company_id: companyId, page_next_cursor: '0' }));

      if (result && result.companydtls && result.companydtls.length > 0) {
        const c = result.companydtls[0];
        setCompany({
          name: str(c.company_name),
          address: str(c.address1),
          email: str(c.email_address),
          phone: str(c.phone_num),
          careEmail: str(c.customer_care_email),
          careMobile: str(c.customer_care_mobile),
        });
      }

      const { rows, added } = parsePage(result, new Set());
      setAllItems(rows);

      if (added === 0) {
        cursorRef.current = '0';
        hasMoreRef.current = false;
      } else {
        const nextCur = result[1];
        if (result.contactus.length >= PAGE_SIZE && nextCur && nextCur != 0 && nextCur != '0') {
          cursorRef.current = String(nextCur);
          hasMoreRef.current = true;
        } else {
          cursorRef.current = '0';
          hasMoreRef.current = false;
        }
      }
    } catch (e) {
      console.log('Issues error:', e);
      setAllItems([]);
      cursorRef.current = '0';
      hasMoreRef.current = false;
      showToast('error', 'Connection error', 'Unable to load your issues. Pull down to retry.');
    } finally {
      loadingRef.current = false;
    }
  }, [showToast]);

  /* ───── Next pages (infinite scroll) ───── */
  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMoreRef.current) return;

    const currentCursor = cursorRef.current;
    if (!currentCursor || currentCursor === '0') {
      hasMoreRef.current = false;
      return;
    }
    if (currentCursor === lastCursorRef.current) return;
    lastCursorRef.current = currentCursor;

    const { id, companyId } = session.current;
    loadingRef.current = true;
    setLoadingMore(true);

    try {
      const result = await postForm('WASappreadissuestts', toForm({ id, page_next_cursor: currentCursor, company_id: companyId }));

      const existing = new Set(itemsRef.current.map((i) => i.id));
      const { rows, added } = parsePage(result, existing);

      if (result && result != 0 && result.contactus && result.contactus.length > 0) {
        if (rows.length > 0) setAllItems([...itemsRef.current, ...rows]);

        const nextCur = result[1];
        if (
          result.contactus.length >= PAGE_SIZE && nextCur && nextCur != 0 && nextCur != '0' &&
          nextCur != currentCursor && added > 0
        ) {
          cursorRef.current = String(nextCur);
          hasMoreRef.current = true;
        } else {
          cursorRef.current = '0';
          hasMoreRef.current = false;
        }
      } else {
        cursorRef.current = '0';
        hasMoreRef.current = false;
      }
    } catch (e) {
      console.log('Load more error:', e);
      lastCursorRef.current = null; // allow retry
      showToast('error', 'Connection error', 'Unable to load more issues.');
    } finally {
      loadingRef.current = false;
      setLoadingMore(false);
    }
  }, [showToast]);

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
      await loadFirst();
      if (!cancelled) setLoadingFirst(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadFirst();
    setRefreshing(false);
  };

  /* ───── Create issue (WASAppcreateissue) ───── */
  const submitIssue = async () => {
    const fd = new FormData();
    fd.append('msg_div', message);
    fd.append('Subjectdiv', subject);
    fd.append('company_id', session.current.companyId);
    fd.append('id', session.current.id);

    setBusy(true);
    try {
      const htm = await postText('WASAppcreateissue', fd, true);
      setBusy(false);
      if (isOne(htm)) {
        setSubject('');
        setMessage('');
        showToast('success', 'Good job!', 'Submitted successfully!');
        loadFirst();
      } else {
        showToast('error', 'Error!', 'Failed to send query!');
      }
    } catch {
      setBusy(false);
      showToast('error', 'Error!', 'Failed to send query!');
    }
  };

  const handleSave = () => {
    const next = { subject: subject.trim().length === 0, message: message.trim().length === 0 };
    setErrors(next);
    if (next.subject || next.message) {
      shake();
      showToast(
        'error', 'Incomplete Form',
        next.subject && next.message ? 'Please enter a subject and a message.'
          : next.subject ? 'Please enter a subject.' : 'Please write your message.',
      );
      return;
    }
    openDialog({
      title: 'Send Query?', text: 'Are you sure you want to submit this query?', icon: 'send-outline',
      cancelLabel: 'Cancel', confirmLabel: 'Yes, Send', onConfirm: submitIssue,
    });
  };

  /* ───── Delete issue (WASAppdeleteissue) ───── */
  const deleteIssue = async (issueId: string) => {
    setBusy(true);
    try {
      const htm = await postText('WASAppdeleteissue', toForm({ id: session.current.id, issue_id: issueId }), false);
      setBusy(false);
      if (isOne(htm)) {
        showToast('success', 'Deleted', 'Issue deleted successfully!');
        loadFirst();
      } else {
        showToast('error', 'Error!', 'Failed to delete issue!');
      }
    } catch {
      setBusy(false);
      showToast('error', 'Error!', 'Failed to delete issue!');
    }
  };

  const handleDelete = (issueId: string) =>
    openDialog({
      title: 'Delete Issue?', text: 'Are you sure you want to delete this issue?', icon: 'trash-outline',
      cancelLabel: 'Cancel', confirmLabel: 'Yes, Delete', danger: true, onConfirm: () => deleteIssue(issueId),
    });

  const openIssue = (issueId: string) => {
    router.push({ pathname: '/edit_issue', params: { id: issueId } } as any);
  };

  const openLink = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch (e) {
      console.log('Open link error:', e);
      showToast('error', 'Unable to open', 'No app found to handle this action.');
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

  const dialogAccent = dialog?.danger ? RED : GREEN_LIGHT;

  const ListHeader = (
    <View>
      <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <View style={s.heroIcon}>
          <Ionicons name="headset" size={22} color={GREEN_DEEP} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>WE ARE HERE TO HELP</Text>
          <Text style={s.heroTitle}>Contact Us</Text>
          <Text style={s.heroSub}>Send us a query and track its status</Text>
        </View>
      </LinearGradient>

      {/* Write us */}
      <View style={s.card}>
        <Text style={s.cardHeading}>Write Us</Text>
        <Text style={s.cardSub}>Write your issue here</Text>

        <Animated.View style={[s.inputBox, errors.subject && s.inputBoxError, errors.subject && shakeStyle]}>
          <TextInput
            value={subject}
            onChangeText={(t) => {
              setSubject(t);
              if (t.trim().length > 0) setErrors((p) => ({ ...p, subject: false }));
            }}
            placeholder="Subject"
            placeholderTextColor="#A5AFA7"
            multiline
            style={[s.input, { minHeight: 48 }]}
          />
        </Animated.View>

        <Animated.View style={[s.inputBox, { marginTop: 12 }, errors.message && s.inputBoxError, errors.message && shakeStyle]}>
          <TextInput
            value={message}
            onChangeText={(t) => {
              setMessage(t);
              if (t.trim().length > 0) setErrors((p) => ({ ...p, message: false }));
            }}
            placeholder="Write your message here"
            placeholderTextColor="#A5AFA7"
            multiline
            textAlignVertical="top"
            style={[s.input, { minHeight: 110 }]}
          />
        </Animated.View>

        <View style={s.btnRow}>
          <TouchableOpacity activeOpacity={0.85} style={s.cancelBtn} onPress={() => router.replace('/dashboard' as any)}>
            <Text style={s.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.85} style={s.saveOuter} onPress={handleSave}>
            <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.saveBtn}>
              <Ionicons name="send" size={16} color={GOLD} />
              <Text style={s.saveBtnText}>Save</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>

      <View style={s.sectionRow}>
        <View style={s.sectionBar} />
        <Text style={s.sectionHeading}>My Issues</Text>
      </View>
    </View>
  );

  const renderItem = ({ item, index }: { item: IssueItem; index: number }) => {
    const meta = STATUS_META[item.status];
    const pending = item.status === 'PENDING';
    return (
      <FadeIn index={index} style={s.issueWrap}>
        <View style={s.issueCard}>
          <View style={s.issueIndex}>
            <Text style={s.issueIndexText}>{index + 1}</Text>
          </View>

          <View style={{ flex: 1 }}>
            <View style={s.issueTop}>
              <Text style={s.issueId} numberOfLines={1}>{item.queryId}</Text>
              <View style={[s.statusPill, { backgroundColor: meta.bg }]}>
                <Text style={[s.statusText, { color: meta.color }]}>{item.status}</Text>
              </View>
            </View>
            <View style={s.dateRow}>
              <Ionicons name="calendar-outline" size={12} color={GREEN_LIGHT} />
              <Text style={s.dateText}>{item.date}</Text>
            </View>
          </View>

          <View style={s.actions}>
            <TouchableOpacity activeOpacity={0.8} style={[s.actionBtn, { backgroundColor: '#E0F0FA' }]} onPress={() => openIssue(item.id)}>
              <Ionicons name={pending ? 'create-outline' : 'eye-outline'} size={16} color={BLUE} />
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={pending ? 0.8 : 1}
              disabled={!pending}
              style={[s.actionBtn, pending ? { backgroundColor: 'rgba(192,57,43,0.1)' } : s.actionBtnDisabled]}
              onPress={() => handleDelete(item.id)}
            >
              <Ionicons name="trash-outline" size={16} color={pending ? RED : '#B9C0BA'} />
            </TouchableOpacity>
          </View>
        </View>
      </FadeIn>
    );
  };

  const ListFooter = (
    <View>
      {loadingMore && (
        <View style={{ paddingVertical: 14 }}>
          <ActivityIndicator size="small" color={GREEN} />
        </View>
      )}

      {!loadingFirst && <Text style={s.note}>Note : If it is pending then only you can delete it.</Text>}

      <View style={[s.card, { marginTop: 16 }]}>
        <Text style={s.cardHeading}>Direct Contacts</Text>

        <ContactRow icon="business-outline" label="Name" value={company.name} />
        <ContactRow icon="location-outline" label="Company Address" value={company.address} />
        <ContactRow icon="mail-outline" label="Company Email Address" value={company.email}
          onPress={() => openLink(`mailto:${company.email}`)} />
        <ContactRow icon="call-outline" label="Contact Number" value={company.phone}
          onPress={() => openLink(`tel:${company.phone}`)} />
        <ContactRow icon="mail-open-outline" label="Customer Care Email Address" value={company.careEmail}
          onPress={() => openLink(`mailto:${company.careEmail}`)} />
        <ContactRow icon="headset-outline" label="Customer Care Contact Number" value={company.careMobile}
          onPress={() => openLink(`tel:${company.careMobile}`)} />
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
        <FlatList
          data={items}
          keyExtractor={(it) => it.key}
          renderItem={renderItem}
          ListHeaderComponent={ListHeader}
          ListFooterComponent={ListFooter}
          ListEmptyComponent={
            loadingFirst ? (
              <SkeletonList />
            ) : (
              <View style={s.emptyWrap}>
                <View style={s.emptyIcon}>
                  <Ionicons name="chatbubbles-outline" size={28} color={GREEN_LIGHT} />
                </View>
                <Text style={s.emptyTitle}>No Data Found</Text>
                <Text style={s.emptySub}>Issues you send to us will show up here.</Text>
              </View>
            )
          }
          onEndReached={loadMore}
          onEndReachedThreshold={0.3}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
        />
      </KeyboardAvoidingView>

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* Confirm dialog (send / delete) */}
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
const cardShadow = {
  backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER, shadowColor: '#5A4510',
  shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
};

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

  listContent: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 50 },

  hero: { ...row, gap: 12, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: GOLD, marginBottom: 14 },
  heroIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 2.2, color: 'rgba(255,255,255,0.75)' },
  heroTitle: { fontSize: 21, fontWeight: '800', color: GOLD, marginTop: 1 },
  heroSub: { fontSize: 11.5, color: '#FFFFFF', marginTop: 2 },

  card: { ...cardShadow, padding: 16, borderRadius: 22 },
  cardHeading: { fontSize: 17, fontWeight: '800', color: DARK, marginBottom: 12 },
  cardSub: { fontSize: 12.5, color: MUTED, marginTop: -6, marginBottom: 12 },

  inputBox: { paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#FFFDF4', borderWidth: 1, borderColor: BORDER },
  inputBoxError: { borderColor: RED, backgroundColor: 'rgba(192,57,43,0.05)' },
  input: { fontSize: 14.5, color: DARK, paddingVertical: 12 },

  btnRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  cancelBtn: { flex: 1, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: BORDER, backgroundColor: '#FFFFFF' },
  cancelBtnText: { fontSize: 16, fontWeight: '800', color: MUTED },
  saveOuter: { flex: 1, borderRadius: 24 },
  saveBtn: { ...row, justifyContent: 'center', gap: 8, height: 48, borderRadius: 24, borderWidth: 1, borderColor: GOLD },
  saveBtnText: { fontSize: 16, fontWeight: '800', color: '#FFFFFF' },

  sectionRow: { ...row, gap: 8, marginTop: 22, marginBottom: 12 },
  sectionBar: { width: 4, height: 18, borderRadius: 2, backgroundColor: GREEN_LIGHT },
  sectionHeading: { fontSize: 19, fontWeight: '800', color: DARK },

  issueWrap: { marginBottom: 10 },
  issueCard: { ...cardShadow, ...row, padding: 14, borderRadius: 20 },
  issueIndex: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, marginRight: 12 },
  issueIndexText: { fontSize: 12, fontWeight: '800', color: GREEN },
  issueTop: { ...row, gap: 8 },
  issueId: { flexShrink: 1, fontSize: 14.5, fontWeight: '800', color: DARK },
  statusPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  statusText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
  dateRow: { ...row, gap: 5, marginTop: 5 },
  dateText: { fontSize: 11.5, fontWeight: '600', color: MUTED },

  actions: { flexDirection: 'row', gap: 8, marginLeft: 8 },
  actionBtn: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionBtnDisabled: { backgroundColor: '#F1EFE3' },

  note: { fontSize: 11.5, color: MUTED, marginTop: 6, marginLeft: 2 },

  contactRow: { ...row, gap: 12, paddingVertical: 9 },
  contactIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT },
  contactLabel: { fontSize: 11, fontWeight: '700', color: MUTED },
  contactValue: { fontSize: 13.5, fontWeight: '700', color: DARK, marginTop: 1, lineHeight: 19 },

  skelRow: { height: 70, borderRadius: 20, marginBottom: 10, backgroundColor: 'rgba(15,90,46,0.08)' },

  emptyWrap: { alignItems: 'center', paddingVertical: 24, paddingHorizontal: 20 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)', marginBottom: 12 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: DARK },
  emptySub: { fontSize: 12.5, color: MUTED, textAlign: 'center', marginTop: 6, lineHeight: 18 },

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