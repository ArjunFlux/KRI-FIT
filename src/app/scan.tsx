// src/app/scan.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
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
const API = 'https://app.loyaltyiz.com/functions/?f=';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id

const FRAME = 250; // viewfinder size
const CORNER = 40;

type Mode = 'single' | 'batch';

type BatchItem = {
  code: string;
  name: string;
  points: number;
  redeem_code_id: string;
  scan_id: string;
  isValid: boolean;
  isAlreadyRedeemed: boolean;
  time: string;
};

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

function extractBarcodeCode(decodedText: string): string {
  if (!decodedText) return '';
  const str = decodedText.trim();
  if (str.indexOf('code=') !== -1) {
    const match = str.match(/[?&]code=([^&]+)/);
    if (match && match[1]) return match[1].trim();
  }
  if (str.startsWith('http://') || str.startsWith('https://')) {
    const parts = str.split('/');
    let lastPart = parts[parts.length - 1];
    if (lastPart.indexOf('?') !== -1) lastPart = lastPart.split('?')[0];
    if (lastPart) return lastPart.trim();
  }
  if (str.indexOf('-') !== -1 && !str.startsWith('http')) {
    const hParts = str.split('-');
    if (hParts.length > 1 && hParts[1].trim().length > 0) return hParts[1].trim();
  }
  return str;
}

const getStored = async (key: string, fallback: string) => {
  const v = await AsyncStorage.getItem(key);
  return v && v !== '0' && v !== 'null' && v !== 'undefined' ? v : fallback;
};

/* ───────────── Screen ───────────── */
export default function Scan() {
  const router = useRouter();
  const { mode: modeParam } = useLocalSearchParams<{ mode?: string }>();
  const [permission, requestPermission] = useCameraPermissions();

  const [mode, setMode] = useState<Mode>(
    modeParam === 'batch' || modeParam === 'bulk' ? 'batch' : 'single',
  );
  const [cameraOn, setCameraOn] = useState(true);
  const [focused, setFocused] = useState(true);
  const [checking, setChecking] = useState(false);
  const [items, setItems] = useState<BatchItem[]>([]);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [toast, setToast] = useState<{
    visible: boolean;
    type: 'warning' | 'error';
    title: string;
    message: string;
  }>({
    visible: false,
    type: 'warning',
    title: '',
    message: '',
  });

  const modeRef = useRef<Mode>(mode);
  const isProcessing = useRef(false);
  const scannedCodes = useRef<Set<string>>(new Set());

  const setModeBoth = (m: Mode) => {
    modeRef.current = m;
    setMode(m);
  };

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : ''));
  }, []);

  // camera only active while screen is focused (also re-arms the scanner when coming back from result pages)
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      isProcessing.current = false;
      setCameraOn(true);
      return () => setFocused(false);
    }, []),
  );

  const validItems = items.filter((i) => i.isValid);
  const totalPoints = validItems.reduce((s, i) => s + i.points, 0);

  const showCamera = cameraOn && focused && !!permission?.granted && !sidebarOpen;

  /* ───── Scan line animation (only while the camera is running) ───── */
  const scanLine = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!showCamera) {
      scanLine.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLine, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(scanLine, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [showCamera]);

  const goBack = () => {
    setCameraOn(false);
    router.replace('/dashboard' as any);
  };

  const showToast = (type: 'warning' | 'error', title: string, message: string) =>
    setToast({ visible: true, type, title, message });

  // ---------- mode switch ----------
  const switchMode = (m: Mode) => {
    setModeBoth(m);
    if (m === 'single') setCameraOn(false); // single stops the auto scanner
  };

  const toggleCamera = () => setCameraOn((v) => !v);

  // ---------- scan processing (same endpoints as Gentech) ----------
  const addItem = (item: BatchItem) => {
    if (modeRef.current === 'single') setItems([item]);
    else setItems((prev) => [item, ...prev]);
  };

  // Invalid / already redeemed
  //  - single: go to the failed page (camera + isProcessing re-arm via useFocusEffect)
  //  - bulk: log the row, show a toast and keep scanning
  const finishInvalid = (code: string, scanId = '') => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);

    if (modeRef.current === 'batch') {
      addItem({
        code,
        name: scanId ? 'Already Redeemed' : 'Invalid Code',
        points: 0,
        redeem_code_id: scanId,
        scan_id: scanId,
        isValid: false,
        isAlreadyRedeemed: !!scanId,
        time: new Date().toLocaleTimeString(),
      });
      showToast(
        'warning',
        scanId ? 'Already Redeemed' : 'Invalid Code',
        `Coupon code (${code}) is not valid or already redeemed.`,
      );
      // keep the code in scannedCodes so the camera does not loop on it
      setTimeout(() => {
        isProcessing.current = false;
      }, 1000);
      return;
    }

    scannedCodes.current.delete(code); // allow retry in single mode
    setCameraOn(false);
    router.push({ pathname: '/reddemstts_fail', params: { htm: scanId, code } } as any);
  };

  // Network / timeout problem: stop the camera so it does not loop, let the user retry
  const finishNetworkError = (code: string) => {
    isProcessing.current = false;
    scannedCodes.current.delete(code);
    setCameraOn(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    showToast(
      'error',
      'Connection Problem',
      'Unable to reach the server. Check your internet and tap scan to try again.',
    );
  };

  const processCode = async (decodedText: string) => {
    const code = extractBarcodeCode(decodedText);
    if (!code || scannedCodes.current.has(code) || isProcessing.current) return;

    scannedCodes.current.add(code);
    isProcessing.current = true;

    const currentMode = modeRef.current;
    if (currentMode === 'single') setCameraOn(false);
    setChecking(true);

    const user_type = await getStored('user_type', '1');
    const company_id = await getStored('company_id', FALLBACK_COMPANY_ID);
    const id = await getStored('id', '');

    // no saved login -> back to the login screen instead of scanning for a wrong user
    if (!id) {
      scannedCodes.current.delete(code);
      isProcessing.current = false;
      setChecking(false);
      router.replace('/' as any);
      return;
    }

    try {
      const htm = await postForm('WASAppreadscandetails', {
        code,
        user_type,
        company_id,
        user_id: id,
        id,
        scan_type: currentMode,
      });
      const cleanHtm = (htm || '').trim();

      // 1) code does not exist / invalid
      if (!cleanHtm || cleanHtm === '0') {
        finishInvalid(code);
        return;
      }

      // 2) check redeem status
      const result = await postForm('WASappreadredeemstts', {
        datas: cleanHtm,
        user_type,
        id,
        company_id,
      });
      const cleanResult = (result || '').trim();
      const resArr = cleanResult.split(',');

      if (cleanResult && cleanResult !== '0' && resArr.length >= 2) {
        const name = resArr[0] || 'KRI-FIT Product';
        const points = parseInt(resArr[1]) || 0;
        const redeem_code_id = resArr[2] || cleanHtm;

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

        addItem({
          code,
          name,
          points,
          redeem_code_id,
          scan_id: cleanHtm,
          isValid: true,
          isAlreadyRedeemed: false,
          time: new Date().toLocaleTimeString(),
        });

        if (currentMode === 'single') {
          // single: go to the points page (isProcessing is reset by useFocusEffect on return)
          scannedCodes.current.delete(code);
          setCameraOn(false);
          router.push({ pathname: '/redeem_statusPoint', params: { datas: cleanHtm } } as any);
        } else {
          // bulk: stay on the scanner, short cooldown, redeem later via Submit Batch
          // the code stays in scannedCodes so the same box is not counted twice
          setTimeout(() => {
            isProcessing.current = false;
          }, 1000);
        }
      } else {
        // already redeemed / invalid -> failed page decides which message to show
        finishInvalid(code, cleanHtm);
      }
    } catch {
      finishNetworkError(code);
    } finally {
      setChecking(false);
    }
  };

  // ---------- batch actions ----------
  const removeItem = (code: string) => {
    setItems((prev) => prev.filter((i) => i.code !== code));
    scannedCodes.current.delete(code);
  };

  const clearBatch = () => {
    scannedCodes.current.clear();
    setItems([]);
  };

  const submitBatch = async () => {
    if (items.length === 0) {
      showToast(
        'warning',
        'No Scans',
        'No QR codes scanned in current batch session! Scan QR codes first.',
      );
      return;
    }
    const valids = items.filter(
      (i) => i.isValid && i.points > 0 && i.redeem_code_id && i.redeem_code_id !== '0',
    );
    const summary = {
      count: items.length,
      validCount: valids.length,
      totalPoints: valids.reduce((s, i) => s + (i.points || 0), 0),
      items,
    };
    setCameraOn(false);
    await AsyncStorage.setItem('bulk_scan_summary', JSON.stringify(summary));

    if (valids.length > 0) {
      // success -> points page (all valid scan ids, summary is also saved in AsyncStorage)
      router.push({
        pathname: '/redeem_statusPoint',
        params: { datas: valids.map((i) => i.scan_id).join(','), scan_type: 'bulk' },
      } as any);
    } else {
      // nothing valid in the batch -> failed page
      const failed = items[0];
      router.push({
        pathname: '/reddemstts_fail',
        params: { htm: failed?.scan_id || '', code: failed?.code || '', scan_type: 'bulk' },
      } as any);
    }
  };

  // ---------- UI ----------
  const lineY = scanLine.interpolate({ inputRange: [0, 1], outputRange: [10, FRAME - 14] });
  const toastColor = toast.type === 'error' ? DANGER : GOLD;
  const toastSoft = toast.type === 'error' ? DANGER_SOFT : '#F7EBC4';

  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* Soft glows behind the content */}
      <View pointerEvents="none" style={styles.glowGold} />
      <View pointerEvents="none" style={styles.glowGreen} />

      {/* Navbar (menu, company name, notifications, logout) */}
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Title */}
        <View style={styles.titleRow}>
          <View style={styles.titleLeft}>
            <View style={styles.titleBar} />
            <View>
              <Text style={styles.eyebrow}>Scan to earn</Text>
              <Text style={styles.title}>Scan QR Code</Text>
            </View>
          </View>
          <TouchableOpacity activeOpacity={0.85} style={styles.backPill} onPress={goBack}>
            <Ionicons name="arrow-back" size={15} color={GREEN} />
            <Text style={styles.backPillText}>Back</Text>
          </TouchableOpacity>
        </View>

        {/* Mode switch */}
        <View style={styles.modeWrap}>
          {(
            [
              { key: 'single', label: 'Single Scan', icon: 'scan-outline' },
              { key: 'batch', label: 'Bulk Scan', icon: 'flash-outline' },
            ] as { key: Mode; label: string; icon: keyof typeof Ionicons.glyphMap }[]
          ).map((m) => {
            const active = mode === m.key;
            const inner = (
              <>
                <Ionicons name={m.icon} size={15} color={active ? GOLD_BTN : TEXT_MUTED} />
                <Text style={[styles.modeText, active && styles.modeTextActive]}>{m.label}</Text>
              </>
            );
            return (
              <TouchableOpacity
                key={m.key}
                activeOpacity={0.85}
                style={styles.modeOuter}
                onPress={() => switchMode(m.key)}
              >
                {active ? (
                  <LinearGradient
                    colors={[GREEN_LIGHT, GREEN_DEEP]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.modePill}
                  >
                    {inner}
                  </LinearGradient>
                ) : (
                  <View style={styles.modePill}>{inner}</View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Viewfinder */}
        <View style={styles.viewfinderWrap}>
          <View style={styles.frameOuter}>
            <View style={styles.frame}>
              {showCamera ? (
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={({ data }) => processCode(data)}
                />
              ) : (
                <Ionicons name="camera-outline" size={64} color="rgba(243,217,138,0.55)" />
              )}

              {/* Moving scan line */}
              {showCamera && (
                <Animated.View
                  pointerEvents="none"
                  style={[styles.scanLine, { transform: [{ translateY: lineY }] }]}
                />
              )}

              {checking && (
                <View style={styles.frameLoader}>
                  <ActivityIndicator color={GOLD_BTN} size="large" />
                </View>
              )}
            </View>

            {/* Gold corner brackets (drawn on top of the frame) */}
            <View pointerEvents="none" style={[styles.corner, styles.cTL]} />
            <View pointerEvents="none" style={[styles.corner, styles.cTR]} />
            <View pointerEvents="none" style={[styles.corner, styles.cBL]} />
            <View pointerEvents="none" style={[styles.corner, styles.cBR]} />
          </View>

          <Text style={styles.scanTitle}>
            {mode === 'single' ? 'Scan KRI-FIT QR Code' : 'Continuous Bulk Auto-Scan'}
          </Text>
          <Text style={styles.scanSub}>
            {mode === 'single'
              ? 'Point camera at the QR code on the product packaging'
              : 'Camera stays active. Scan multiple boxes continuously back-to-back!'}
          </Text>

          {permission && !permission.granted ? (
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={requestPermission}
              style={styles.mainBtnWrap}
            >
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.mainBtn}
              >
                <Ionicons name="lock-open-outline" size={18} color={GOLD_BTN} style={{ marginRight: 8 }} />
                <Text style={styles.mainBtnText}>Allow Camera Access</Text>
              </LinearGradient>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity activeOpacity={0.88} onPress={toggleCamera} style={styles.mainBtnWrap}>
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.mainBtn}
              >
                <Ionicons
                  name={
                    cameraOn
                      ? mode === 'batch'
                        ? 'pause'
                        : 'camera'
                      : mode === 'batch'
                        ? 'flash'
                        : 'scan'
                  }
                  size={18}
                  color={GOLD_BTN}
                  style={{ marginRight: 8 }}
                />
                <Text style={styles.mainBtnText}>
                  {mode === 'single'
                    ? cameraOn
                      ? 'Scanning...'
                      : 'Tap to Scan'
                    : cameraOn
                      ? 'Pause Auto-Scanner'
                      : 'Start Auto-Scanner'}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          )}
        </View>

        {/* Log card */}
        <View style={styles.logCard}>
          <View style={styles.logHeader}>
            <View style={styles.logTitleRow}>
              <View style={styles.logIcon}>
                <Ionicons name="list" size={14} color={GREEN_DEEP} />
              </View>
              <Text style={styles.logTitle}>{mode === 'single' ? 'Last scan' : 'Batch log session'}</Text>
            </View>
            {mode === 'batch' && (
              <View style={styles.logBadge}>
                <Text style={styles.logBadgeText}>
                  {items.length} scans{totalPoints > 0 ? ` • ${totalPoints} pts` : ''}
                </Text>
              </View>
            )}
          </View>

          <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled showsVerticalScrollIndicator={false}>
            {items.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="qr-code-outline" size={26} color={GOLD_SOFT} />
                <Text style={styles.emptyText}>No QR codes scanned yet. Tap scan to start.</Text>
              </View>
            ) : (
              items.map((item) => (
                <View
                  key={item.code}
                  style={[styles.logRow, item.isValid ? styles.rowOk : styles.rowBad]}
                >
                  <View style={[styles.logStatus, item.isValid ? styles.statusOk : styles.statusBad]}>
                    <Ionicons
                      name={item.isValid ? 'checkmark' : 'warning'}
                      size={14}
                      color="#FFFFFF"
                    />
                  </View>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.logName} numberOfLines={2}>
                      {item.name} ({item.code})
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
                      <Text style={styles.logTime}>{item.time}</Text>
                      <View style={[styles.tag, item.isValid ? styles.tagOk : styles.tagBad]}>
                        <Text style={[styles.tagText, { color: item.isValid ? GREEN_LIGHT : DANGER }]}>
                          {item.isValid
                            ? mode === 'single'
                              ? 'SINGLE'
                              : `+${item.points} PTS`
                            : item.isAlreadyRedeemed
                              ? 'ALREADY REDEEMED'
                              : 'INVALID'}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <TouchableOpacity style={styles.removeBtn} onPress={() => removeItem(item.code)}>
                    <Ionicons name="trash-outline" size={13} color={DANGER} />
                    <Text style={styles.removeText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </ScrollView>

          {mode === 'batch' && items.length > 0 && (
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.clearBtn} activeOpacity={0.85} onPress={clearBatch}>
                <Text style={styles.clearText}>Clear Log</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.submitOuter} activeOpacity={0.88} onPress={submitBatch}>
                <LinearGradient
                  colors={[GREEN_LIGHT, GREEN_DEEP]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.submitBtn}
                >
                  <Text style={styles.submitText}>Submit Batch</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>

      {/* ───── Side drawer ───── */}
      <Sidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        userName={userName}
      />

      {/* ───── Bottom sheet toast ───── */}
      <Modal
        visible={toast.visible}
        transparent
        animationType="slide"
        onRequestClose={() => setToast((t) => ({ ...t, visible: false }))}
      >
        <TouchableOpacity
          style={styles.sheetOverlay}
          activeOpacity={1}
          onPress={() => setToast((t) => ({ ...t, visible: false }))}
        >
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View
              style={[
                styles.sheetIcon,
                { backgroundColor: toastSoft, borderColor: `${toastColor}55` },
              ]}
            >
              <Ionicons
                name={toast.type === 'error' ? 'close-circle' : 'warning'}
                size={30}
                color={toastColor}
              />
            </View>
            <Text style={styles.sheetTitle}>{toast.title}</Text>
            <Text style={styles.sheetMsg}>{toast.message}</Text>
            <TouchableOpacity
              style={[styles.sheetBtn, { backgroundColor: toast.type === 'error' ? DANGER : GREEN_LIGHT }]}
              activeOpacity={0.85}
              onPress={() => setToast((t) => ({ ...t, visible: false }))}
            >
              <Text style={styles.sheetBtnText}>Got It</Text>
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

  scroll: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 40 },

  /* Title */
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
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

  /* Mode switch */
  modeWrap: {
    flexDirection: 'row',
    padding: 5,
    borderRadius: 50,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  modeOuter: { flex: 1 },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 50,
  },
  modeText: { fontSize: 12.5, fontWeight: '800', color: TEXT_MUTED },
  modeTextActive: { color: '#FFFFFF' },

  /* Viewfinder */
  viewfinderWrap: { alignItems: 'center', paddingTop: 24 },
  frameOuter: {
    width: FRAME,
    height: FRAME,
    marginBottom: 22,
    borderRadius: 24,
    shadowColor: GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  frame: {
    width: FRAME,
    height: FRAME,
    borderRadius: 24,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0E2A1B',
  },
  scanLine: {
    position: 'absolute',
    left: 18,
    right: 18,
    top: 0,
    height: 3,
    borderRadius: 2,
    backgroundColor: GOLD_BTN,
    shadowColor: GOLD_BTN,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  frameLoader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(10,64,36,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: GOLD_BTN },
  cTL: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 24 },
  cTR: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 24 },
  cBL: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 24 },
  cBR: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 24 },

  scanTitle: { fontSize: 18, fontWeight: '800', color: GREEN, marginBottom: 4, textAlign: 'center' },
  scanSub: {
    fontSize: 12.5,
    color: TEXT_MUTED,
    maxWidth: 290,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  mainBtnWrap: {
    borderRadius: 26,
    shadowColor: GREEN,
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  mainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    paddingHorizontal: 34,
    borderRadius: 26,
  },
  mainBtnText: { fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' },

  /* Log card */
  logCard: {
    marginTop: 24,
    padding: 16,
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
  logHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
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
  emptyBox: { alignItems: 'center', paddingVertical: 14, gap: 6 },
  emptyText: { fontSize: 12.5, color: TEXT_MUTED, textAlign: 'center' },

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
  logTime: { fontSize: 10, color: TEXT_MUTED, marginRight: 8 },
  tag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, borderWidth: 1 },
  tagOk: { backgroundColor: MINT, borderColor: '#BFE3CB' },
  tagBad: { backgroundColor: DANGER_SOFT, borderColor: '#F5B5B0' },
  tagText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: DANGER_SOFT,
    borderWidth: 1,
    borderColor: '#F5B5B0',
  },
  removeText: { fontSize: 11, fontWeight: '800', color: DANGER },

  actionRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  clearBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    borderRadius: 23,
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  clearText: { fontSize: 13, fontWeight: '800', color: TEXT_DARK },
  submitOuter: { flex: 1 },
  submitBtn: {
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },

  /* Bottom sheet toast */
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