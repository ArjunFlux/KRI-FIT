// src/app/paymentdetails.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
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

/* ───────────── Config (change these routes to match your app) ───────────── */
const API = 'https://app.loyaltyiz.com/functions/?f=';
const COMPANY_ID = '40'; // KRI-FIT
const LOGIN_ROUTE = '/'; // session missing
const BACK_ROUTE = '/addtobank'; // Wireholic: dashboard.html / redeem points page
// After a request is created it is listed on the Payment Status (Pending) screen.
// The admin then moves it to Complete Payment (approved) or Cancel Payment (rejected).
const PENDING_ROUTE = '/payment_status';

/* ───────────── Theme (KRI-FIT, same as scan.tsx) ───────────── */
const GREEN = '#0F5A2E';
const GREEN_LIGHT = '#17773F';
const GREEN_DEEP = '#0A4024';
const GOLD = '#B8902B';
const GOLD_SOFT = '#F3D98A';
const GOLD_BTN = '#E9C86B';
const GOLD_TINT = '#F7EBC4';
const CREAM = '#FFFBEF';
const BORDER = '#EADFBF';
const TEXT_DARK = '#1F2A22';
const TEXT_MUTED = '#6B7A6F';
const MINT = '#DDF2E5';
const DANGER = '#DC2626';
const DANGER_SOFT = '#FDECEA';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────────── Helpers ───────────── */
const isSet = (v: string | null) => !!v && v !== '0' && v !== 'null' && v !== 'undefined';

// POST form-encoded, returns parsed JSON (or null if the reply is not JSON)
async function postForm(fn: string, data: Record<string, any>, timeoutMs = 15000): Promise<any> {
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
    const text = (await res.text()).trim();
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  } finally {
    clearTimeout(timer);
  }
}

// tiny atob (Wireholic: requested_amount = 3 random chars + btoa(amount) + 4 random chars)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function fromBase64(input: string): string {
  const clean = input.replace(/[^A-Za-z0-9+/]/g, '');
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    buffer = (buffer << 6) | B64.indexOf(clean[i]);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 255);
      buffer &= (1 << bits) - 1;
    }
  }
  return out;
}

function decodeRequestedAmount(raw: string | null): string {
  if (!raw || raw.length < 8) return '';
  try {
    return fromBase64(raw.slice(3, raw.length - 4)).trim();
  } catch {
    return '';
  }
}

type Bank = { name: string; bankName: string; account: string; ifsc: string; bankId: string };

function Field({
  label,
  value,
  icon,
  highlight,
}: {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  highlight?: boolean;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.fieldBox, highlight && styles.fieldBoxHighlight]}>
        <View style={[styles.fieldIcon, highlight && styles.fieldIconHighlight]}>
          <Ionicons name={icon} size={15} color={highlight ? GREEN_DEEP : GREEN_LIGHT} />
        </View>
        <Text style={[styles.fieldText, highlight && styles.fieldHighlight]} numberOfLines={1}>
          {value || '-'}
        </Text>
        <Ionicons name="lock-closed" size={13} color={TEXT_MUTED} />
      </View>
    </View>
  );
}

/* ───────────── Screen ───────────── */
export default function paymentdetails() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [bank, setBank] = useState<Bank>({ name: '', bankName: '', account: '', ifsc: '', bankId: '' });
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [sheet, setSheet] = useState<{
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
  const showSheet = (type: 'warning' | 'error', title: string, message: string) =>
    setSheet({ visible: true, type, title, message });
  const closeSheet = () => setSheet((s) => ({ ...s, visible: false }));

  const submittingRef = useRef(false);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(BACK_ROUTE as any);
  };

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : ''));
  }, []);

  /* ───── load: amount, bank details (WASappuserbankdetails), charges (WASReadcharges) ───── */
  useEffect(() => {
    let alive = true;
    (async () => {
      const id = await AsyncStorage.getItem('id');
      if (!isSet(id)) {
        router.replace(LOGIN_ROUTE as any);
        return;
      }
      const company_id = COMPANY_ID;

      const amt = decodeRequestedAmount(await AsyncStorage.getItem('requested_amount'));
      if (!amt) {
        // nothing selected on the redeem page -> go back
        router.replace(BACK_ROUTE as any);
        return;
      }
      setAmount(amt);

      try {
        const [bankRes, chargeRes] = await Promise.all([
          postForm('WASappuserbankdetails', { id, company_id }),
          postForm('WASReadcharges', { id, company_id }),
        ]);
        if (!alive) return;

        const b = Array.isArray(bankRes) ? bankRes[0] : null;
        if (b) {
          setBank({
            name: b.bank_Beneficiary_name ?? '',
            bankName: b.bank_name ?? '',
            account: b.bank_actno ?? '',
            ifsc: b.bank_ifsc_code ?? '',
            bankId: b.bank_id != null ? String(b.bank_id) : '',
          });
        }

        const c = Array.isArray(chargeRes) ? chargeRes[0] : null;
        if (c && Number(c.payment_charges) === 2) {
          const a = parseFloat(amt) || 0;
          const charge = a > 25000 ? c.third_charges : a > 1000 ? c.second_charges : c.first_charge;
          setNote(`Note: A payment gateway charge of ${charge} INR will be deducted from the amount`);
        }
      } catch {
        if (alive)
          showSheet(
            'error',
            'Connection Problem',
            'Unable to load your bank details. Check your internet and try again.',
          );
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  /* ───── Initiate Deposit (same checks as Wireholic send_request_payment) ───── */
  const onInitiate = () => {
    if (submittingRef.current) return;
    if (!bank.bankId) {
      showSheet(
        'warning',
        'Bank Details Missing',
        'Please contact the admin to update your bank details. After that, your transfer will be processed',
      );
      return;
    }
    if (!(parseFloat(amount) > 0)) {
      setMsg('Please Try Again..');
      return;
    }
    setMsg('');
    setConfirmVisible(true); // Wireholic: confirm('Are you sure you want to Add Money')
  };

  const doSubmit = async () => {
    if (submittingRef.current) return;
    setConfirmVisible(false);
    submittingRef.current = true;
    setSubmitting(true);
    setMsg('Connecting With Server...');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const id = await AsyncStorage.getItem('id');
      const requested_point = await AsyncStorage.getItem('requested_point');

      const form = new FormData();
      form.append('beneficiaryname', bank.name);
      form.append('bank_name', bank.bankName);
      form.append('bank_account', bank.account);
      form.append('ifsc_code', bank.ifsc);
      form.append('amount', amount);
      form.append('bank_id', bank.bankId);
      form.append('requested_point', requested_point ?? '');
      form.append('id', id ?? '');
      form.append('company_id', COMPANY_ID);
// Remove this and replace this with the given api 
      const res = await fetch(API + 'WASCreatepaymentrequestkarco', {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });
      const htm = (await res.text()).trim();

      if (!htm) throw new Error('empty');

      // response format: "<last_id> <status>"  (status 1 = request created)
      const status = htm.split(' ')[1];

      if (String(status).trim() === '1') {
        // request saved -> it now shows as Pending on the Payment Status screen
        await AsyncStorage.multiRemove(['requested_point', 'requested_amount']);
        router.replace(PENDING_ROUTE as any);
        return;
      }

      // request was not created: stay here so the user can try again
      setMsg('');
      showSheet('error', 'Request Failed', 'Your payment request could not be created. Please try again.');
      submittingRef.current = false;
      setSubmitting(false);
    } catch {
      setMsg('');
      showSheet(
        'error',
        'Connection Problem',
        'Unable to confirm your request. Please check your history before trying again.',
      );
      submittingRef.current = false;
      setSubmitting(false);
    } finally {
      clearTimeout(timer);
    }
  };

  const sheetIsError = sheet.type === 'error';
  const sheetColor = sheetIsError ? DANGER : GOLD;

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
                <Text style={styles.eyebrow}>Add to bank</Text>
                <Text style={styles.title}>Payment Details</Text>
              </View>
            </View>
            <TouchableOpacity
              activeOpacity={0.85}
              style={[styles.backPill, submitting && { opacity: 0.5 }]}
              onPress={goBack}
              disabled={submitting}
            >
              <Ionicons name="arrow-back" size={15} color={GREEN} />
              <Text style={styles.backPillText}>Back</Text>
            </TouchableOpacity>
          </View>

          {/* Amount banner */}
          <View style={styles.amountShadow}>
            <LinearGradient
              colors={[GREEN_LIGHT, GREEN_DEEP]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.amountCard}
            >
              <View style={styles.amountGlow} />
              <View style={styles.amountIcon}>
                <Ionicons name="cash-outline" size={22} color={GREEN_DEEP} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.amountLabel}>AMOUNT TO ADD</Text>
                <Text style={styles.amountValue}>{amount ? `₹ ${amount}` : '-'}</Text>
              </View>
            </LinearGradient>
          </View>

          {/* Details card */}
          <View style={styles.card}>
            <View style={styles.cardHead}>
              <View style={styles.cardHeadIcon}>
                <Ionicons name="business" size={14} color={GREEN_DEEP} />
              </View>
              <Text style={styles.cardHeadTitle}>Bank account</Text>
            </View>

            {!!note && (
              <View style={styles.noteBox}>
                <Ionicons
                  name="information-circle"
                  size={16}
                  color={GOLD}
                  style={{ marginRight: 8, marginTop: 1 }}
                />
                <Text style={styles.noteText}>{note}</Text>
              </View>
            )}

            <Field label="Name" value={bank.name} icon="person-outline" />
            <Field label="Bank Name" value={bank.bankName} icon="business-outline" />
            <Field label="Bank Account" value={bank.account} icon="card-outline" />
            <Field label="IFSC CODE" value={bank.ifsc} icon="key-outline" />
            <Field label="Amount" value={amount ? `₹ ${amount}` : ''} icon="cash-outline" highlight />

            {!bank.bankId && (
              <View style={styles.warnBox}>
                <Ionicons name="warning" size={15} color={DANGER} style={{ marginRight: 8 }} />
                <Text style={styles.warnText}>
                  No bank details found. Please contact the admin to add them.
                </Text>
              </View>
            )}

            {!!msg && <Text style={styles.msg}>{msg}</Text>}

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={onInitiate}
              disabled={submitting}
              style={[styles.btnWrap, submitting && { opacity: 0.75 }]}
            >
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.primaryBtn}
              >
                {submitting ? (
                  <ActivityIndicator color={GOLD_BTN} />
                ) : (
                  <>
                    <Text style={styles.primaryBtnText}>Initiate Deposit</Text>
                    <Ionicons name="arrow-forward" size={18} color={GOLD_BTN} style={{ marginLeft: 8 }} />
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}

      {/* ───── Side drawer ───── */}
      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* ───── Confirm sheet (replaces confirm()) ───── */}
      <Modal
        visible={confirmVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setConfirmVisible(false)}
      >
        <TouchableOpacity
          style={styles.sheetOverlay}
          activeOpacity={1}
          onPress={() => setConfirmVisible(false)}
        >
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={[styles.sheetIcon, { backgroundColor: MINT, borderColor: '#BFE3CB' }]}>
              <Ionicons name="cash-outline" size={30} color={GREEN_LIGHT} />
            </View>
            <Text style={styles.sheetTitle}>Add Money</Text>
            <Text style={styles.sheetMsg}>
              Are you sure you want to Add Money{amount ? ` (₹ ${amount})` : ''}?
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity
                style={[styles.sheetBtn, styles.sheetBtnGhost]}
                activeOpacity={0.85}
                onPress={() => setConfirmVisible(false)}
              >
                <Text style={[styles.sheetBtnText, { color: TEXT_DARK }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sheetBtn, { backgroundColor: GREEN_LIGHT }]}
                activeOpacity={0.85}
                onPress={doSubmit}
              >
                <Text style={styles.sheetBtnText}>Confirm</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* ───── Message sheet (replaces alert()) ───── */}
      <Modal visible={sheet.visible} transparent animationType="slide" onRequestClose={closeSheet}>
        <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={closeSheet}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View
              style={[
                styles.sheetIcon,
                {
                  backgroundColor: sheetIsError ? DANGER_SOFT : GOLD_TINT,
                  borderColor: `${sheetColor}55`,
                },
              ]}
            >
              <Ionicons
                name={sheetIsError ? 'close-circle' : 'warning'}
                size={30}
                color={sheetColor}
              />
            </View>
            <Text style={styles.sheetTitle}>{sheet.title}</Text>
            <Text style={styles.sheetMsg}>{sheet.message}</Text>
            <TouchableOpacity
              style={[
                styles.sheetBtn,
                { width: '100%', flex: 0, backgroundColor: sheetIsError ? DANGER : GREEN_LIGHT },
              ]}
              activeOpacity={0.85}
              onPress={closeSheet}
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 40 },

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
  title: { fontSize: 26, fontWeight: '800', color: GREEN, marginTop: 1, letterSpacing: 0.3 },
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

  /* Amount banner */
  amountShadow: {
    borderRadius: 22,
    marginBottom: 18,
    shadowColor: GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
  amountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    padding: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(233,200,107,0.35)',
  },
  amountGlow: {
    position: 'absolute',
    top: -50,
    right: -40,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(233,200,107,0.16)',
  },
  amountIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: GOLD_BTN,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  amountLabel: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
  },
  amountValue: { color: GOLD_BTN, fontSize: 32, fontWeight: '900', marginTop: 2 },

  /* Details card */
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    padding: 18,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 5,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  cardHeadIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  cardHeadTitle: { fontSize: 15, fontWeight: '800', color: GREEN },

  noteBox: {
    flexDirection: 'row',
    backgroundColor: GOLD_TINT,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: GOLD_SOFT,
    padding: 12,
    marginBottom: 16,
  },
  noteText: { flex: 1, color: '#7A5A10', fontSize: 12, lineHeight: 17, fontWeight: '700' },

  fieldWrap: { marginBottom: 14 },
  label: { color: TEXT_MUTED, fontSize: 12, fontWeight: '800', marginBottom: 6, marginLeft: 4 },
  fieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CREAM,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  fieldBoxHighlight: { backgroundColor: '#F0FAF4', borderColor: '#BFE3CB' },
  fieldIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: MINT,
    marginRight: 10,
  },
  fieldIconHighlight: { backgroundColor: GOLD_BTN },
  fieldText: { flex: 1, color: TEXT_DARK, fontSize: 14, fontWeight: '700', marginRight: 8 },
  fieldHighlight: { color: GREEN, fontSize: 17, fontWeight: '900' },

  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: DANGER_SOFT,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F5B5B0',
    padding: 10,
    marginBottom: 12,
  },
  warnText: { flex: 1, color: DANGER, fontSize: 12, fontWeight: '700' },

  msg: { color: DANGER, fontSize: 12.5, fontWeight: '700', textAlign: 'center', marginBottom: 10 },

  /* Buttons */
  btnWrap: {
    marginTop: 6,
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

  /* Bottom sheets */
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
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 16,
  },
  sheetBtnGhost: { backgroundColor: CREAM, borderWidth: 1.5, borderColor: BORDER },
  sheetBtnText: { fontSize: 14.5, fontWeight: '800', color: '#FFFFFF' },
});