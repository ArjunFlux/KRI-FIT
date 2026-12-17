// src/app/user_manual.tsx  (KRI-FIT)
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StatusBar, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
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
const BG = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

type IconName = keyof typeof Ionicons.glyphMap;

/* ───────── Content (same as Gentech user manual) ───────── */
type ManualStep = {
  step: string;
  icon: IconName;
  title: string;
  hindi: string;
  points: string[]; // **text** = bold
  tags: { icon: IconName; label: string }[];
};

const STEPS: ManualStep[] = [
  {
    step: 'STEP 01',
    icon: 'person-add',
    title: '1. Create Account',
    hindi: 'नया खाता बनाएं',
    points: [
      'Open KRI-FIT App & click **"Create Account"**.',
      'Fill details: Mobile Number, Full Name, Pincode & Profession (Electrician / Contractor / Painter).',
      'Click **Submit** to register your profile.',
    ],
    tags: [
      { icon: 'phone-portrait-outline', label: 'Mobile Register' },
      { icon: 'people-outline', label: 'Role Selection' },
    ],
  },
  {
    step: 'STEP 02',
    icon: 'log-in',
    title: '2. App Login',
    hindi: 'लॉगइन करें',
    points: [
      'Enter registered Mobile Number on Login screen.',
      'Receive 4-digit OTP via SMS.',
      'Enter OTP & click **Verify & Login** to open Dashboard.',
    ],
    tags: [
      { icon: 'key-outline', label: 'OTP Verification' },
      { icon: 'shield-checkmark-outline', label: 'Secure Login' },
    ],
  },
  {
    step: 'STEP 03',
    icon: 'business',
    title: '3. Bank & KYC Verification',
    hindi: 'बैंक एवं केवायसी सत्यापन',
    points: [
      'Go to **"Verification Request"** or **"Payment Details"**.',
      'Upload Aadhar Card (Front & Back), PAN Card & Bank Passbook/Cheque photo.',
      'Submit for Admin Review (Approved within 24 hours to unlock point redemption).',
    ],
    tags: [
      { icon: 'id-card-outline', label: 'Aadhar & PAN' },
      { icon: 'business-outline', label: 'Bank Account' },
      { icon: 'checkmark-circle-outline', label: 'Admin Approval' },
    ],
  },
  {
    step: 'STEP 04',
    icon: 'qr-code',
    title: '4. Scan QR & Earn Points',
    hindi: 'क्यूआर कोड स्कैन करें',
    points: [
      'Open KRI-FIT product pack & find QR coupon code inside.',
      'Click **"Scan QR Code"** on Dashboard to open Camera Scanner.',
      'Or click **"Type QR Code"** to manually enter the coupon code digits.',
      'Instant Reward Points credited directly to your Wallet!',
    ],
    tags: [
      { icon: 'camera-outline', label: 'Camera Scan' },
      { icon: 'keypad-outline', label: 'Manual Entry' },
      { icon: 'cash-outline', label: 'Instant Credit' },
    ],
  },
  {
    step: 'STEP 05',
    icon: 'gift',
    title: '5. Redeem Points & Rewards',
    hindi: 'पॉइंट्स रिडीम व रिवॉर्ड प्राप्त करें',
    points: [
      'Go to **"Redeem Points"** or **"Gift & Rewards"**.',
      'Choose Cash Transfer to your verified Bank Account or select Gift Items.',
      'Track payment & reward delivery status in **"Redeem Status"**.',
    ],
    tags: [
      { icon: 'wallet-outline', label: 'Cash Transfer' },
      { icon: 'gift-outline', label: 'Gift Rewards' },
      { icon: 'time-outline', label: 'Status Track' },
    ],
  },
];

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
      <View style={[s.band, { top: 260, right: -60, transform: [{ rotate: '-28deg' }] }]} />
      <View style={[s.band, { bottom: 240, left: -90, backgroundColor: 'rgba(23,119,63,0.07)', transform: [{ rotate: '-28deg' }] }]} />
      <DotGrid style={{ top: 170, left: 14 }} />
      <DotGrid style={{ bottom: 140, right: 14 }} />
      <Ionicons name="book" size={120} color="rgba(15,90,46,0.07)" style={[s.abs, { top: '34%', right: -24 }]} />
      <Ionicons name="gift" size={74} color="rgba(184,144,43,0.15)" style={[s.abs, { bottom: 70, left: 10, transform: [{ rotate: '-12deg' }] }]} />
      <Ionicons name="qr-code" size={52} color="rgba(23,119,63,0.12)" style={[s.abs, { top: 120, right: 90, transform: [{ rotate: '18deg' }] }]} />
      <Ionicons name="sparkles" size={34} color="rgba(184,144,43,0.25)" style={[s.abs, { top: '62%', left: 30 }]} />
    </View>
  );
}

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

// Renders text with **bold** parts
function RichText({ text }: { text: string }) {
  return (
    <Text style={s.pointText}>
      {text.split('**').map((p, i) => (i % 2 === 1 ? <Text key={i} style={s.pointBold}>{p}</Text> : p))}
    </Text>
  );
}

/* ───────── Screen ───────── */
export default function UserManualScreen() {
  const [userName, setUserName] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('name').then((n) => setUserName(n && n !== 'null' ? n : 'User'));
  }, []);

  return (
    <LinearGradient colors={BG} style={s.fill}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />
      <Backdrop />
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <ScrollView contentContainerStyle={s.list} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={[GREEN_LIGHT, GREEN_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
          <View style={s.heroIcon}>
            <Ionicons name="book" size={22} color={GREEN_DEEP} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.eyebrow}>GETTING STARTED</Text>
            <Text style={s.heroTitle}>User Manual</Text>
          </View>
          <View style={s.countBadge}>
            <Text style={s.countNum}>{STEPS.length}</Text>
            <Text style={s.countLabel}>STEPS</Text>
          </View>
        </LinearGradient>

        {STEPS.map((item, i) => (
          <FadeIn key={item.step} index={i} style={s.cardWrap}>
            <View style={s.card}>
              <View style={s.cardHeader}>
                <View style={s.iconBox}>
                  <Ionicons name={item.icon} size={22} color={GREEN_LIGHT} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.cardTitle}>{item.title}</Text>
                  <Text style={s.cardHindi}>{item.hindi}</Text>
                </View>
                <View style={s.badge}>
                  <Text style={s.badgeText}>{item.step}</Text>
                </View>
              </View>

              <View style={s.divider} />

              {item.points.map((p, idx) => (
                <View key={idx} style={s.pointRow}>
                  <Ionicons name="checkmark-circle" size={17} color={GREEN_LIGHT} style={{ marginTop: 1 }} />
                  <View style={{ flex: 1 }}>
                    <RichText text={p} />
                  </View>
                </View>
              ))}

              <View style={s.tagsWrap}>
                {item.tags.map((t) => (
                  <View key={t.label} style={s.tagPill}>
                    <Ionicons name={t.icon} size={13} color={GREEN_LIGHT} />
                    <Text style={s.tagText}>{t.label}</Text>
                  </View>
                ))}
              </View>
            </View>
          </FadeIn>
        ))}
      </ScrollView>

      <Sidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} userName={userName} />
    </LinearGradient>
  );
}

/* ───────── Styles ───────── */
const row = { flexDirection: 'row', alignItems: 'center' } as const;

const s = StyleSheet.create({
  fill: { flex: 1 },
  abs: { position: 'absolute' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  ring: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 22, borderColor: 'rgba(184,144,43,0.10)' },
  ringSmall: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: 'rgba(23,119,63,0.18)' },
  band: { position: 'absolute', width: 320, height: 46, borderRadius: 23, backgroundColor: 'rgba(233,200,107,0.16)' },
  dotGrid: { position: 'absolute', width: 96, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(15,90,46,0.16)' },

  list: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 50 },

  hero: { ...row, gap: 12, padding: 16, borderRadius: 24, borderWidth: 1, borderColor: GOLD, marginBottom: 14 },
  heroIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: GOLD },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 2.2, color: 'rgba(255,255,255,0.75)' },
  heroTitle: { fontSize: 24, fontWeight: '800', color: GOLD, marginTop: 1 },
  countBadge: { alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: GOLD },
  countNum: { fontSize: 18, fontWeight: '800', color: GOLD },
  countLabel: { fontSize: 8.5, fontWeight: '800', letterSpacing: 1.5, color: '#FFFFFF' },

  cardWrap: { marginBottom: 14 },
  card: {
    padding: 16, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BORDER,
    shadowColor: '#5A4510', shadowOpacity: 0.09, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  cardHeader: { ...row, gap: 12 },
  iconBox: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: MINT },
  cardTitle: { fontSize: 16, fontWeight: '800', lineHeight: 21, color: DARK },
  cardHindi: { fontSize: 12.5, color: MUTED, marginTop: 2 },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: '#FFFDF4', borderWidth: 1, borderColor: GOLD },
  badgeText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.8, color: GREEN },

  divider: { height: 1, backgroundColor: BORDER, marginTop: 14, marginBottom: 12 },

  pointRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 },
  pointText: { fontSize: 13.5, color: DARK, lineHeight: 20 },
  pointBold: { fontWeight: '800', color: GREEN },

  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  tagPill: { ...row, gap: 6, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, backgroundColor: MINT, borderWidth: 1, borderColor: 'rgba(23,119,63,0.3)' },
  tagText: { fontSize: 11.5, fontWeight: '700', color: GREEN },
});