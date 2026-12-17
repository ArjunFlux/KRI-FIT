// src/app/redeem_statusPoint.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Modal,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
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

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Backend config (same as Gentech) ───────────── */
const API = 'https://app.loyaltyiz.com/functions/?f=';
const COMPANY_ID = '40'; // KRI-FIT

// bulk redeem endpoint per user type
const BULK_ENDPOINTS: Record<string, string> = {
  '1': 'AppupdatepointsBulkElce',
  '2': 'AppupdatepointsBulkret',
  '3': 'AppupdatepointsBulkdealer',
  '4': 'AppupdatepointsBulkdis',
};

type BulkItem = {
  code: string;
  name: string;
  points: number;
  redeem_code_id: string;
  isValid: boolean;
  isAlreadyRedeemed: boolean;
  time?: string;
};

type BulkSummary = {
  count: number;
  validCount: number;
  totalPoints: number;
  items: BulkItem[];
};

type SingleData = { name: string; points: string; redeemCodeId: string };

/* ───────────── Helpers ───────────── */
async function postForm(fn: string, data: Record<string, any>, timeoutMs = 15000): Promise<string> {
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

const isItemValid = (i: BulkItem) =>
  i.isValid !== false &&
  i.isAlreadyRedeemed !== true &&
  Number(i.points) > 0 &&
  !!i.redeem_code_id &&
  i.redeem_code_id !== '0';

/* ───────────── Screen ───────────── */
export default function redeem_statusPoint() {
  const router = useRouter();
  const { datas, scan_type, mode } = useLocalSearchParams<{
    datas?: string;
    scan_type?: string;
    mode?: string;
  }>();
  const isBulk = scan_type === 'bulk' || mode === 'bulk';

  const [loading, setLoading] = useState(true);
  const [networkError, setNetworkError] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [single, setSingle] = useState<SingleData | null>(null);
  const [bulk, setBulk] = useState<BulkSummary | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [popup, setPopup] = useState<{
    visible: boolean;
    type: 'success' | 'error';
    title: string;
    message: string;
  }>({
    visible: false,
    type: 'success',
    title: '',
    message: '',
  });
  const popupCallback = useRef<(() => void) | null>(null);

  const goDashboard = () => router.replace('/dashboard' as any);

  const showPopup = (type: 'success' | 'error', title: string, message: string, onClose?: () => void) => {
    popupCallback.current = onClose || null;
    setPopup({ visible: true, type, title, message });
  };

  const closePopup = () => {
    setPopup((p) => ({ ...p, visible: false }));
    const cb = popupCallback.current;
    popupCallback.current = null;
    if (cb) cb();
  };

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : ''));
  }, []);

  /* ───── load data ───── */
  useEffect(() => {
    let cancelled = false;

    const loadBulk = async () => {
      try {
        const raw = await AsyncStorage.getItem('bulk_scan_summary');
        if (!raw) {
          router.replace('/scan' as any);
          return;
        }
        const parsed: BulkSummary = JSON.parse(raw);
        if (!cancelled) setBulk(parsed);
      } catch {
        router.replace('/scan' as any);
        return;
      }
      if (!cancelled) setLoading(false);
    };

    const loadSingle = async () => {
      if (!datas) {
        router.replace({ pathname: '/reddemstts_fail', params: { htm: '' } } as any);
        return;
      }
      const user_type = await getStored('user_type', '1');
      const id = await getStored('id', '1');

      try {
        const result = await postForm(
          'WASappreadredeemstts',
          { datas, user_type, id, company_id: COMPANY_ID },
          10000,
        );
        if (cancelled) return;

        const clean = (result || '').trim();
        const htm = clean ? clean.split(',') : [];

        if (clean && clean !== '0' && htm.length >= 3) {
          setSingle({ name: htm[0], points: htm[1], redeemCodeId: htm[2] });
          setLoading(false);
        } else if (clean && clean !== '0' && htm.length === 2) {
          setSingle({ name: htm[0] || 'Scanned Product', points: htm[1] || '0', redeemCodeId: datas });
          setLoading(false);
        } else {
          router.replace({ pathname: '/reddemstts_fail', params: { htm: datas } } as any);
        }
      } catch {
        if (cancelled) return;
        setNetworkError(true);
        setLoading(false);
      }
    };

    setLoading(true);
    setNetworkError(false);
    if (isBulk) loadBulk();
    else loadSingle();

    return () => {
      cancelled = true;
    };
  }, [datas, isBulk, reloadKey]);

  /* ───── redeem ───── */
  const redeemSingle = async () => {
    if (!single) return;

    const statusVerify = await AsyncStorage.getItem('status');
    const status = await AsyncStorage.getItem('verification_select');
    if (!(statusVerify === '1' || status === '0')) {
      showPopup('error', 'Verify Account', 'Please verify your account to redeem points.');
      return;
    }

    const id = await getStored('id', '1');

    setRedeeming(true);
    try {
      const res = await postForm('Appupdatepoints', {
        points: single.points,
        redeem_code_id: single.redeemCodeId,
        comapny_id: COMPANY_ID, // (sic) spelling is what the backend expects
        id,
      });
      const clean = (res || '').trim();
      if (clean && clean !== '0') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showPopup('success', 'Success!', 'Points credited to your wallet!', goDashboard);
      } else {
        showPopup('error', 'Error!', 'Something went wrong.');
      }
    } catch {
      showPopup('error', 'Error!', 'Unable to connect to server.');
    } finally {
      setRedeeming(false);
    }
  };

  const redeemBulk = async () => {
    if (!bulk) return;
    const validItems = (bulk.items || []).filter(isItemValid);

    if (validItems.length === 0) {
      showPopup('error', 'Nothing to Redeem', 'There are no valid QR codes in this batch.', goDashboard);
      return;
    }

    const user_type = await getStored('user_type', '1');
    const id = await getStored('id', '1');

    const endpoint = BULK_ENDPOINTS[user_type];
    if (!endpoint) {
      showPopup('error', 'Error!', 'Invalid User Type');
      return;
    }

    setRedeeming(true);
    try {
      const res = await postForm(endpoint, {
        user_id: id,
        id,
        user_type,
        company_id: COMPANY_ID,
        comapny_id: COMPANY_ID, // (sic) spelling is what the backend expects
        scan_type: 'bulk',
        code: validItems.map((i) => i.code).join(','),
        redeem_code_id: validItems.map((i) => i.redeem_code_id).join(','),
      });
      const clean = (res || '').trim();
      if (clean && clean !== '0') {
        await AsyncStorage.removeItem('bulk_scan_summary');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showPopup('success', 'Success!', 'Batch scan points credited to your wallet!', goDashboard);
      } else {
        showPopup('error', 'Error!', 'Failed to process bulk scan points.');
      }
    } catch {
      showPopup('error', 'Error!', 'Unable to connect to server. Please try again.');
    } finally {
      setRedeeming(false);
    }
  };

  const onRedeem = () => (isBulk ? redeemBulk() : redeemSingle());

  /* ───── derived ───── */
  const totalPoints = isBulk ? bulk?.totalPoints ?? 0 : Number(single?.points ?? 0);
  const title = isBulk
    ? `${bulk?.count ?? bulk?.items?.length ?? 0} Barcode(s) Scanned`
    : single?.name ?? '';
  const subDesc = isBulk
    ? `Total ${totalPoints} points from valid QR code(s) ready to credit into your wallet.`
    : `${single?.points ?? 0} points ready to credit into your wallet.`;

  const isSuccess = popup.type === 'success';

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

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={GREEN_LIGHT} size="large" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Title row */}
          <View style={styles.titleRow}>
            <View style={styles.titleLeft}>
              <View style={styles.titleBar} />
              <View>
                <Text style={styles.eyebrow}>Almost there</Text>
                <Text style={styles.title}>Redeem Points</Text>
              </View>
            </View>
            <TouchableOpacity activeOpacity={0.85} style={styles.backPill} onPress={() => router.back()}>
              <Ionicons name="arrow-back" size={15} color={GREEN} />
              <Text style={styles.backPillText}>Back</Text>
            </TouchableOpacity>
          </View>

          {networkError ? (
            /* ───── Connection error card ───── */
            <View style={styles.card}>
              <View style={[styles.statusIcon, { backgroundColor: DANGER_SOFT, borderColor: '#F5B5B0' }]}>
                <Ionicons name="cloud-offline-outline" size={32} color={DANGER} />
              </View>
              <Text style={styles.cardTitle}>Connection Problem</Text>
              <Text style={styles.desc}>
                Unable to reach the server. Check your internet and try again.
              </Text>

              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => setReloadKey((k) => k + 1)}
                style={styles.btnWrap}
              >
                <LinearGradient
                  colors={[GREEN_LIGHT, GREEN_DEEP]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.primaryBtn}
                >
                  <Ionicons name="refresh" size={18} color={GOLD_BTN} style={{ marginRight: 8 }} />
                  <Text style={styles.primaryBtnText}>Try Again</Text>
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity style={styles.ghostBtn} onPress={goDashboard} activeOpacity={0.85}>
                <Text style={styles.ghostBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          ) : (
            /* ───── Redeem status card ───── */
            <View style={styles.card}>
              <View style={styles.badge}>
                <Ionicons name="flash" size={12} color={GOLD} style={{ marginRight: 5 }} />
                <Text style={styles.badgeText}>REDEEM STATUS</Text>
              </View>

              <Text style={styles.itemName} numberOfLines={2}>
                {title}
              </Text>

              {/* Points circle */}
              <View style={styles.pointsRing}>
                <LinearGradient
                  colors={[GREEN_LIGHT, GREEN_DEEP]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.pointsCircle}
                >
                  <Text style={styles.pointsValue}>{totalPoints}</Text>
                  <Text style={styles.pointsLabel}>POINTS</Text>
                </LinearGradient>
              </View>

              <Text style={styles.subtitle}>Redeem Success</Text>
              <Text style={styles.readyText}>{subDesc}</Text>
              <Text style={styles.desc}>Tap Redeem Now to add points to your wallet, or cancel.</Text>

              {/* Bulk breakdown */}
              {isBulk && bulk?.items?.length ? (
                <View style={styles.bulkWrap}>
                  <View style={styles.logHeader}>
                    <View style={styles.logTitleRow}>
                      <View style={styles.logIcon}>
                        <Ionicons name="list" size={14} color={GREEN_DEEP} />
                      </View>
                      <Text style={styles.logTitle}>Scanned barcodes</Text>
                    </View>
                    <View style={styles.logBadge}>
                      <Text style={styles.logBadgeText}>{bulk.items.length} scans</Text>
                    </View>
                  </View>

                  <ScrollView
                    style={{ maxHeight: 200 }}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                  >
                    {bulk.items.map((item) => {
                      const ok = isItemValid(item);
                      return (
                        <View key={item.code} style={[styles.logRow, ok ? styles.rowOk : styles.rowBad]}>
                          <View style={[styles.logStatus, ok ? styles.statusOk : styles.statusBad]}>
                            <Ionicons name={ok ? 'checkmark' : 'warning'} size={14} color="#FFFFFF" />
                          </View>
                          <View style={{ flex: 1, paddingRight: 8 }}>
                            <Text style={styles.logName} numberOfLines={2}>
                              {item.name || 'KRI-FIT Product'}
                            </Text>
                            <Text style={styles.logCode}>{item.code || '-'}</Text>
                          </View>
                          <View style={[styles.tag, ok ? styles.tagOk : styles.tagBad]}>
                            <Text style={[styles.tagText, { color: ok ? GREEN_LIGHT : DANGER }]}>
                              {ok ? `+${item.points} PTS` : 'REDEEMED • 0 PTS'}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}

              {/* Redeem Now */}
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={onRedeem}
                disabled={redeeming}
                style={[styles.btnWrap, redeeming && { opacity: 0.75 }]}
              >
                <LinearGradient
                  colors={[GREEN_LIGHT, GREEN_DEEP]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.primaryBtn}
                >
                  {redeeming ? (
                    <ActivityIndicator color={GOLD_BTN} />
                  ) : (
                    <>
                      <Ionicons name="wallet-outline" size={18} color={GOLD_BTN} style={{ marginRight: 8 }} />
                      <Text style={styles.primaryBtnText}>Redeem Now</Text>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>

              {/* Cancel */}
              <TouchableOpacity
                style={styles.ghostBtn}
                onPress={goDashboard}
                disabled={redeeming}
                activeOpacity={0.85}
              >
                <Text style={styles.ghostBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      )}

      {/* ───── Side drawer ───── */}
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* ───── Bottom sheet popup (success / error) ───── */}
      <Modal visible={popup.visible} transparent animationType="slide" onRequestClose={closePopup}>
        <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={closePopup}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View
              style={[
                styles.sheetIcon,
                isSuccess
                  ? { backgroundColor: MINT, borderColor: '#BFE3CB' }
                  : { backgroundColor: DANGER_SOFT, borderColor: '#F5B5B0' },
              ]}
            >
              <Ionicons
                name={isSuccess ? 'checkmark-circle' : 'close-circle'}
                size={32}
                color={isSuccess ? GREEN_LIGHT : DANGER}
              />
            </View>
            <Text style={styles.sheetTitle}>{popup.title}</Text>
            <Text style={styles.sheetMsg}>{popup.message}</Text>
            <TouchableOpacity
              style={[styles.sheetBtn, { backgroundColor: isSuccess ? GREEN_LIGHT : DANGER }]}
              activeOpacity={0.85}
              onPress={closePopup}
            >
              <Text style={styles.sheetBtnText}>{isSuccess ? 'Go to Dashboard' : 'Got It'}</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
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

  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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

  /* Main card */
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 18,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 5,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7EBC4',
    borderRadius: 50,
    borderWidth: 1,
    borderColor: GOLD_SOFT,
    paddingHorizontal: 14,
    paddingVertical: 5,
    marginBottom: 12,
  },
  badgeText: { color: GOLD, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  itemName: {
    color: TEXT_DARK,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 18,
  },

  /* Points circle */
  pointsRing: {
    width: 124,
    height: 124,
    borderRadius: 62,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: GOLD_BTN,
    backgroundColor: CREAM,
    marginBottom: 18,
    shadowColor: GOLD,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  pointsCircle: {
    width: 102,
    height: 102,
    borderRadius: 51,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointsValue: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', lineHeight: 34 },
  pointsLabel: { color: GOLD_BTN, fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },

  subtitle: {
    color: GREEN_LIGHT,
    fontSize: 19,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  readyText: {
    color: TEXT_DARK,
    fontSize: 13.5,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
  },
  desc: {
    color: TEXT_MUTED,
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 20,
  },
  cardTitle: {
    color: GREEN,
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 6,
    textAlign: 'center',
  },
  statusIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 14,
  },

  /* Bulk log (same style as scan.tsx) */
  bulkWrap: { width: '100%', marginBottom: 16 },
  logHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  logTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  logTitle: { fontSize: 15, fontWeight: '800', color: GREEN },
  logBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: MINT,
  },
  logBadgeText: { fontSize: 11, fontWeight: '800', color: GREEN },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 8,
  },
  rowOk: { backgroundColor: '#F0FAF4', borderColor: '#BFE3CB' },
  rowBad: { backgroundColor: '#FEF2F2', borderColor: '#F5B5B0' },
  logStatus: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  statusOk: { backgroundColor: GREEN_LIGHT },
  statusBad: { backgroundColor: DANGER },
  logName: { fontSize: 12.5, fontWeight: '800', color: TEXT_DARK },
  logCode: { fontSize: 10.5, color: TEXT_MUTED, fontFamily: 'monospace', marginTop: 2 },
  tag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, borderWidth: 1 },
  tagOk: { backgroundColor: MINT, borderColor: '#BFE3CB' },
  tagBad: { backgroundColor: DANGER_SOFT, borderColor: '#F5B5B0' },
  tagText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },

  /* Buttons */
  btnWrap: {
    width: '100%',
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
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: 24,
    marginTop: 10,
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  ghostBtnText: { fontSize: 13.5, fontWeight: '800', color: TEXT_DARK },

  /* Bottom sheet popup */
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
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
    marginBottom: 14,
    borderWidth: 1,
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