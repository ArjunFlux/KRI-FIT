// src/app/edit_issue.tsx  (KRI-FIT)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, StatusBar, StyleSheet,
    Text, TextInput, TouchableOpacity, View,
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
const AMBER = '#9A7A14';
const BLUE = '#1D5F8A';
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

/* ───────── Backend (same as Gentech edit issue) ───────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT
const CONTACT_ROUTE = '/contact_us';

type Icon = keyof typeof Ionicons.glyphMap;

const toForm = (obj: Record<string, string>) =>
  Object.keys(obj).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`).join('&');

// JSON endpoint. Returns 0 when the response is empty / not JSON.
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

// multipart POST with plain text fields (same as the jQuery FormData call in the web code)
async function postMultipart(fn: string, form: FormData, timeoutMs = 20000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}?f=${fn}`, { method: 'POST', body: form, signal: controller.signal });
    return (await res.text()).trim();
  } finally {
    clearTimeout(timer);
  }
}

const str = (v: any) => String(v ?? '');

/* Status (0 pending · 1 processing · else resolved) */
function statusMeta(status: string): { label: string; color: string; bg: string; icon: Icon } {
  if (status === '0') return { label: 'PENDING', color: AMBER, bg: '#FBF3D3', icon: 'hourglass-outline' };
  if (status === '1') return { label: 'PROCESSING', color: BLUE, bg: '#E0F0FA', icon: 'sync-outline' };
  return { label: 'RESOLVED', color: GREEN_LIGHT, bg: MINT, icon: 'checkmark-circle-outline' };
}

/* ───────── Dialog ───────── */
type DialogType = 'confirm' | 'success' | 'error';
type DialogData = {
  type: DialogType; title: string; text: string; icon: Icon;
  confirmLabel: string; cancelLabel: string; onConfirm?: () => void;
};
const DIALOG_COLOR: Record<DialogType, string> = { confirm: GREEN_LIGHT, success: GREEN_LIGHT, error: RED };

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
      <Ionicons name="create" size={120} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '30%', right: -24 }]} />
      <Ionicons name="chatbubble-ellipses" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10 }]} />
      <Ionicons name="mail-open" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 110, right: 90, transform: [{ rotate: '-16deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '62%', left: 30 }]} />
    </View>
  );
}

/* ───────── Screen ───────── */
export default function EditIssueScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[]; issueid?: string | string[] }>();

  // the web page accepts ?id= or ?issueid=
  const pick = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? '';
  const issueId = pick(params.id) || pick(params.issueid);

  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('0');
  const [viewOnly, setViewOnly] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [subjectErr, setSubjectErr] = useState(false);
  const [messageErr, setMessageErr] = useState(false);

  const session = useRef({ id: '', companyId: '' });

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : 'User'));
  }, []);

  const goContact = () => router.replace(CONTACT_ROUTE as any);

  /* ───── Dialog state ───── */
  const [dialog, setDialog] = useState<DialogData | null>(null);
  const [dialogVisible, setDialogVisible] = useState(false);

  const openDialog = (d: DialogData) => { setDialog(d); setDialogVisible(true); };

  const confirmDialog = () => {
    const run = dialog?.onConfirm;
    setDialogVisible(false);
    run && run();
  };

  // tapping outside / back: cancels a confirm, but behaves like OK for info dialogs
  const dismissDialog = () => {
    if (dialog?.type === 'confirm') setDialogVisible(false);
    else confirmDialog();
  };

  /* ───── Load the issue (WASappread_issue) ───── */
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

      // Missing / invalid issue id → error, then back to Contact Us
      if (!issueId) {
        setLoading(false);
        openDialog({
          type: 'error', title: 'Error', text: 'Invalid or missing issue ID.', icon: 'alert-circle-outline',
          confirmLabel: 'OK', cancelLabel: '', onConfirm: goContact,
        });
        return;
      }

      try {
        const result = await postForm('WASappread_issue', toForm({ issueid: issueId }));
        if (cancelled) return;

        let data: any = null;
        if (Array.isArray(result) && result.length > 0 && result[0]) data = result[0];
        else if (result && typeof result === 'object' && !Array.isArray(result)) data = result;

        if (data && (data.subject !== undefined || data.message !== undefined || data.status !== undefined)) {
          const st = str(data.status ?? '0').trim();
          setStatus(st);
          setViewOnly(st !== '0'); // only PENDING issues can be edited
          setSubject(str(data.subject));
          setMessage(str(data.message));
          setLoaded(true);
        } else {
          openDialog({
            type: 'error', title: 'Error', text: 'Issue details could not be loaded.', icon: 'alert-circle-outline',
            confirmLabel: 'OK', cancelLabel: '',
          });
        }
      } catch (e) {
        console.log('Read issue error:', e);
        if (!cancelled) {
          openDialog({
            type: 'error', title: 'Error', text: 'Failed to communicate with server.', icon: 'cloud-offline-outline',
            confirmLabel: 'OK', cancelLabel: '',
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [issueId]);

  /* ───── Update (WASAppupdateissue) ───── */
  const submitUpdate = async () => {
    const { id, companyId } = session.current;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('msg_div', message.trim());
      fd.append('subjectdiv', subject.trim());
      fd.append('company_id', companyId);
      fd.append('id', id);
      fd.append('issueid', issueId);

      const htm = await postMultipart('WASAppupdateissue', fd);
      setBusy(false);
      if (htm === '1') {
        openDialog({
          type: 'success', title: 'Good job!', text: 'Submitted Successfully!', icon: 'checkmark-circle',
          confirmLabel: 'OK', cancelLabel: '', onConfirm: goContact,
        });
      } else {
        openDialog({
          type: 'error', title: 'Error!', text: 'Failed to update!', icon: 'close-circle',
          confirmLabel: 'OK', cancelLabel: '',
        });
      }
    } catch (e) {
      setBusy(false);
      console.log('Update issue error:', e);
      openDialog({
        type: 'error', title: 'Error!', text: 'Failed to connect to server.', icon: 'cloud-offline-outline',
        confirmLabel: 'OK', cancelLabel: '',
      });
    }
  };

  const handleUpdate = () => {
    if (!issueId) {
      openDialog({
        type: 'error', title: 'Error', text: 'Invalid Issue ID', icon: 'alert-circle-outline',
        confirmLabel: 'OK', cancelLabel: '',
      });
      return;
    }
    if (viewOnly) return;

    const subjectBad = subject.trim().length === 0;
    const messageBad = message.trim().length === 0;
    setSubjectErr(subjectBad);
    setMessageErr(messageBad);
    if (subjectBad || messageBad) return;

    openDialog({
      type: 'confirm', title: 'Update Issue?', text: 'Are you sure you want to update this issue?', icon: 'create-outline',
      confirmLabel: 'Yes, Update', cancelLabel: 'Cancel', onConfirm: submitUpdate,
    });
  };

  if (!ready) {
    return (
      <LinearGradient colors={BG} style={[s.fill, s.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={GREEN} />
      </LinearGradient>
    );
  }

  const st = statusMeta(status);
  const dialogColor = dialog ? DIALOG_COLOR[dialog.type] : GREEN_LIGHT;
  const locked = viewOnly || !loaded;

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
              <Ionicons name="create" size={22} color={GREEN_DEEP} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.eyebrow}>UPDATE YOUR ISSUE</Text>
              <Text style={s.heroTitle}>Edit Issue</Text>
            </View>
            <TouchableOpacity activeOpacity={0.85} style={s.backPill} onPress={goContact}>
              <Ionicons name="arrow-back" size={15} color={GOLD} />
              <Text style={s.backPillText}>Back</Text>
            </TouchableOpacity>
          </LinearGradient>

          {loading ? (
            <View style={s.loadingWrap}>
              <ActivityIndicator size="small" color={GREEN} />
            </View>
          ) : (
            <>
              {loaded && (
                <View style={[s.statusPill, { backgroundColor: st.bg, borderColor: `${st.color}55` }]}>
                  <Ionicons name={st.icon} size={16} color={st.color} />
                  <Text style={[s.statusText, { color: st.color }]}>{st.label}</Text>
                </View>
              )}

              <View style={s.card}>
                <Text style={s.label}>Subject</Text>
                <TextInput
                  value={subject}
                  onChangeText={(t) => {
                    setSubject(t);
                    if (t.trim().length > 0) setSubjectErr(false);
                  }}
                  editable={!locked}
                  placeholder="Subject"
                  placeholderTextColor="#A5AFA7"
                  multiline
                  textAlignVertical="top"
                  style={[s.input, s.inputSubject, subjectErr && s.inputError, locked && s.inputLocked]}
                />
                {subjectErr && <Text style={s.errText}>Subject is required.</Text>}

                <Text style={[s.label, { marginTop: 14 }]}>Message</Text>
                <TextInput
                  value={message}
                  onChangeText={(t) => {
                    setMessage(t);
                    if (t.trim().length > 0) setMessageErr(false);
                  }}
                  editable={!locked}
                  placeholder="Write Your Message Here"
                  placeholderTextColor="#A5AFA7"
                  multiline
                  textAlignVertical="top"
                  style={[s.input, s.inputMessage, messageErr && s.inputError, locked && s.inputLocked]}
                />
                {messageErr && <Text style={s.errText}>Message is required.</Text>}

                {viewOnly && loaded && (
                  <View style={s.lockNote}>
                    <Ionicons name="lock-closed" size={14} color={AMBER} />
                    <Text style={s.lockNoteText}>
                      Only pending issues can be edited. This issue is {st.label.toLowerCase()}.
                    </Text>
                  </View>
                )}
              </View>

              {/* Buttons */}
              <View style={s.btnRow}>
                <TouchableOpacity activeOpacity={0.85} style={s.cancelBtn} onPress={goContact}>
                  <Text style={s.cancelText}>Cancel</Text>
                </TouchableOpacity>

                {viewOnly ? (
                  <View style={[s.saveBtn, s.viewOnlyBtn, { flex: 1.4 }]}>
                    <Ionicons name="eye-outline" size={18} color={MUTED} />
                    <Text style={s.viewOnlyText}>View Only</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={[s.saveWrap, !loaded && { opacity: 0.5 }]}
                    onPress={handleUpdate}
                    disabled={!loaded}
                  >
                    <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.saveBtn}>
                      <Ionicons name="save-outline" size={18} color={GOLD} />
                      <Text style={s.saveText}>Update</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                )}
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />

      {/* Dialog (confirm / success / error) */}
      <Modal visible={dialogVisible} transparent animationType="fade" onRequestClose={dismissDialog}>
        <TouchableOpacity activeOpacity={1} style={s.modalOverlay} onPress={dismissDialog}>
          <TouchableOpacity activeOpacity={1} style={s.modalBox}>
            <View style={[s.modalIconRing, { borderColor: dialogColor, backgroundColor: `${dialogColor}1A` }]}>
              <Ionicons name={dialog?.icon ?? 'help-outline'} size={30} color={dialogColor} />
            </View>
            <Text style={s.modalTitle}>{dialog?.title}</Text>
            <Text style={s.modalText}>{dialog?.text}</Text>

            {dialog?.type === 'confirm' ? (
              <View style={s.modalBtnRow}>
                <TouchableOpacity activeOpacity={0.85} style={s.modalCancel} onPress={() => setDialogVisible(false)}>
                  <Text style={s.modalCancelText}>{dialog.cancelLabel}</Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.85} style={[s.modalOk, { backgroundColor: dialogColor }]} onPress={confirmDialog}>
                  <Text style={s.modalOkText}>{dialog.confirmLabel}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                activeOpacity={0.85}
                style={[s.modalOk, { backgroundColor: dialogColor, width: '100%', flex: 0 }]}
                onPress={confirmDialog}
              >
                <Text style={s.modalOkText}>{dialog?.confirmLabel ?? 'OK'}</Text>
              </TouchableOpacity>
            )}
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
  backPill: { ...row, gap: 5, paddingHorizontal: 12, height: 34, borderRadius: 17, borderWidth: 1, borderColor: GOLD },
  backPillText: { fontSize: 12.5, fontWeight: '800', color: GOLD },

  loadingWrap: { alignItems: 'center', marginTop: 60 },

  statusPill: { ...row, alignSelf: 'flex-start', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, marginBottom: 14 },
  statusText: { fontSize: 12.5, fontWeight: '800', letterSpacing: 1.5 },

  card: {
    padding: 16, borderRadius: 22, marginBottom: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
    shadowColor: '#5A4510', shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  label: { fontSize: 12, fontWeight: '800', color: GREEN, marginBottom: 6, marginLeft: 2 },
  input: {
    paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16, fontSize: 14.5, lineHeight: 21, color: DARK,
    backgroundColor: '#FFFDF4', borderWidth: 1, borderColor: BORDER,
  },
  inputSubject: { minHeight: 86 },
  inputMessage: { minHeight: 170 },
  inputError: { borderColor: RED, backgroundColor: 'rgba(192,57,43,0.05)' },
  inputLocked: { backgroundColor: '#F3F0E2' },
  errText: { fontSize: 11.5, fontWeight: '600', color: RED, marginTop: 4, marginLeft: 2 },

  lockNote: { ...row, gap: 8, marginTop: 14, padding: 10, borderRadius: 12, backgroundColor: '#FBF3D3', borderWidth: 1, borderColor: 'rgba(154,122,20,0.35)' },
  lockNoteText: { flex: 1, fontSize: 12, color: DARK, lineHeight: 17 },

  btnRow: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: BORDER, backgroundColor: '#FFFFFF' },
  cancelText: { fontSize: 16, fontWeight: '800', color: MUTED },
  saveWrap: { flex: 1.4, borderRadius: 18 },
  saveBtn: { ...row, justifyContent: 'center', gap: 8, height: 54, borderRadius: 18, borderWidth: 1, borderColor: GOLD },
  saveText: { fontSize: 16.5, fontWeight: '800', color: '#FFFFFF' },
  viewOnlyBtn: { backgroundColor: '#F3F0E2', borderColor: BORDER },
  viewOnlyText: { fontSize: 15.5, fontWeight: '800', color: MUTED },

  /* Dialog */
  modalOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15,40,25,0.6)' },
  modalBox: { width: '86%', maxWidth: 340, padding: 24, borderRadius: 24, alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
  modalIconRing: { width: 66, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center', borderWidth: 2, marginBottom: 14 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: DARK, marginBottom: 6 },
  modalText: { fontSize: 13, color: MUTED, textAlign: 'center', lineHeight: 19, marginBottom: 20 },
  modalBtnRow: { flexDirection: 'row', gap: 10, width: '100%' },
  modalCancel: { flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: BORDER },
  modalCancelText: { fontSize: 14, fontWeight: '700', color: MUTED },
  modalOk: { flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  modalOkText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },

  /* Loading */
  loadingOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15,40,25,0.35)' },
  loadingBox: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER },
});