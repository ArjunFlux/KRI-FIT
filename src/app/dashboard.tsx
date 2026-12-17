// src/app/dashboard.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
    Image,
    Modal,
    ScrollView,
    Share,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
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
const GOLD_TINT = '#F7EBC4';
const CREAM = '#FFFBEF';
const BORDER = '#EADFBF';
const TEXT_DARK = '#1F2A22';
const TEXT_MUTED = '#6B7A6F';
const MINT = '#DDF2E5';
const DANGER = '#DC2626';

const BG_COLORS = ['#F1E7BE', '#F7F0D5', '#FCF8E8'] as const;

const MARK_IMAGE = require('../../assets/images/kri-fit-mark.png'); // small transparent logo mark
const BANNER_IMAGE = require('../../assets/images/krifit_banner.png'); // dashboard promo banner
// Use the image's own proportions so the whole banner is always visible (never cropped)
const BANNER_SRC = Image.resolveAssetSource(BANNER_IMAGE);
const BANNER_W = BANNER_SRC?.width ?? 0;
const BANNER_H = BANNER_SRC?.height ?? 0;
const BANNER_RATIO = BANNER_W > 0 && BANNER_H > 0 ? BANNER_W / BANNER_H : 2.5;

/* ───────────── Backend config (same as Gentech) ───────────── */
const API_BASE = 'https://app.loyaltyiz.com/functions/';
const IMG_BASE = 'https://app.loyaltyiz.com/img/';
const DOC_IMG_BASE = 'https://app.loyaltyiz.com/img/User Document/';
const FALLBACK_COMPANY_ID = '40'; // KRI-FIT company id

const ROUTES = {
  scan: '/scan',
  typeCode: '/type_code',
  wallet: '/points',
  redeem: '/redeem',
  addToBank: '/addtobank',
  history: '/history',
  scheme: '/scheme',
  products: '/products',
  findExecutive: '/find_executive',
  profile: '/profile',
};

/* ───────────── API helpers ───────────── */
const toForm = (obj: Record<string, string>) =>
  Object.keys(obj)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&');

async function postForm(fn: string, body: string, timeoutMs = 10000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}?f=${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

// The backend sends HTML; RN <Text> can't render tags, so convert to plain text.
function htmlToText(input: any): string {
  if (input == null) return '';
  return String(input)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getPointsBasedOnUserType(p: any, userType: string) {
  switch (parseInt(userType, 10)) {
    case 1: return p.electrician_points;
    case 2: return p.retailer_point;
    case 3: return p.dealer_point;
    case 4: return p.distributor_point;
    default: return p.point;
  }
}

// true when a backend field actually holds a value
const has = (v: any) => v != null && String(v).trim() !== '' && String(v) !== 'null';

/* ───────────── Helpers / types ───────────── */
const fmt = (n: number) =>
  '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = (n: number) =>
  '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

type TopProduct = { id: string; name: string; sub: string; image: string };
type FrozenPopup = { mode: 'frozen'; phone: string };
type OfferPopup = {
  mode: 'offer';
  name: string;
  details: string;
  points: string;
  image: string;
};
type Popup = FrozenPopup | OfferPopup;

const TABS: { label: string; icon: keyof typeof Ionicons.glyphMap; route: string }[] = [
  { label: 'Home', icon: 'home', route: '/dashboard' },
  { label: 'Products', icon: 'cube', route: ROUTES.products },
  { label: 'Scheme', icon: 'gift', route: ROUTES.scheme },
  { label: 'History', icon: 'time', route: ROUTES.history },
  { label: 'Profile', icon: 'person', route: ROUTES.profile },
];

const STEPS: { n: string; label: string; sub: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { n: '1', label: 'Scan', sub: 'Scan the QR', icon: 'qr-code-outline' },
  { n: '2', label: 'Earn', sub: 'Get points', icon: 'sparkles-outline' },
  { n: '3', label: 'Redeem', sub: 'Add to bank', icon: 'wallet-outline' },
];

/* ───────────── Small square action card (Scheme / Refer / Points) ───────────── */
function MiniCard({
  label,
  icon,
  bubble,
  iconColor,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  bubble: string;
  iconColor: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.miniCard} activeOpacity={0.85} onPress={onPress}>
      <View style={styles.miniAccent} />
      <View style={[styles.miniIcon, { backgroundColor: bubble }]}>
        <Ionicons name={icon} size={22} color={iconColor} />
      </View>
      <Text style={styles.miniLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

/* ───────────── Section header ───────────── */
function SectionHeader({
  title,
  link,
  onPress,
}: {
  title: string;
  link?: string;
  onPress?: () => void;
}) {
  return (
    <View style={styles.sectionRow}>
      <View style={styles.sectionLeft}>
        <View style={styles.sectionBar} />
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {link && (
        <TouchableOpacity onPress={onPress} style={styles.sectionLinkWrap} activeOpacity={0.7}>
          <Text style={styles.sectionLink}>{link}</Text>
          <Ionicons name="chevron-forward" size={12} color={GREEN} />
        </TouchableOpacity>
      )}
    </View>
  );
}

/* ───────────── Screen ───────────── */
export default function DashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 10);

  // Top Products: 2 cards per row (screen - 36 side padding - 10 gap) / 2
  const { width: screenWidth } = useWindowDimensions();
  const PRODUCT_GAP = 10;
  const productCardWidth = Math.max((screenWidth - 36 - PRODUCT_GAP) / 2, 140);

  // Promo banner: full content width (screen - 18px padding each side), height from the image ratio
  const bannerWidth = Math.round(screenWidth - 36);
  const bannerHeight = Math.round(bannerWidth / BANNER_RATIO);

  const [activeTab, setActiveTab] = useState<string>('Home');
  const [checking, setChecking] = useState<boolean>(true);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false); // side drawer

  const [userName, setUserName] = useState<string>('');
  const [statusApproved, setStatusApproved] = useState<boolean | null>(null);
  const [pendingLabel, setPendingLabel] = useState<string>('');
  const [profileImg, setProfileImg] = useState<string>(''); // full URL of the profile photo

  const [totalEarned, setTotalEarned] = useState<number>(0);
  const [available, setAvailable] = useState<number>(0);
  const balancePct = totalEarned > 0 ? Math.round((available / totalEarned) * 100) : 0;

  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [referByPoints, setReferByPoints] = useState<string>('0');
  const [popup, setPopup] = useState<Popup | null>(null);

  // KYC "Account Not Verified" popup
  const [kycMissing, setKycMissing] = useState<string[]>([]);
  const [kycVisible, setKycVisible] = useState<boolean>(false);
  const [bankPending, setBankPending] = useState<boolean>(false); // bank details not verified

  // entrance animation (content fades + slides up once the screen is ready)
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!checking) {
      enter.setValue(0);
      Animated.timing(enter, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [checking]);
  const enterTranslate = enter.interpolate({ inputRange: [0, 1], outputRange: [22, 0] });

  /* ───── KYC check: which documents are missing ───── */
  const checkKyc = useCallback(async () => {
    try {
      const id = await AsyncStorage.getItem('id');
      const storedCompany = await AsyncStorage.getItem('company_id');
      const companyId =
        storedCompany && storedCompany !== 'null' ? storedCompany : FALLBACK_COMPANY_ID;
      if (!id || id === 'null' || id === 'undefined') return;

      const r = await postForm('WASappreaddetails', toForm({ id, company_id: companyId }));
      const m = r && r != 0 && r.main ? r.main[0] : null;
      if (!m) return;

      // Profile photo (uploaded from KYC Details) -> shown in the welcome section
      if (has(m.profile_img)) {
        setProfileImg(encodeURI(DOC_IMG_BASE + m.profile_img));
        await AsyncStorage.setItem('profile_img', String(m.profile_img));
      } else {
        setProfileImg('');
        await AsyncStorage.removeItem('profile_img');
      }

      const missing: string[] = [];
      if (!has(m.addhar_no)) missing.push('Aadhar Number');
      if (!has(m.aadhar)) missing.push('Aadhar Card Front Image');
      if (!has(m.aadhar_back)) missing.push('Aadhar Card Back Image');
      if (!has(m.pan_no)) missing.push('PAN Number');
      if (!has(m.pan_card)) missing.push('PAN Card Image');

      // Bank details: not verified unless bank_check is 1 (server value first, then the saved login value)
      const bankRaw = m.bank_check ?? (await AsyncStorage.getItem('bank_check'));
      const bankNotVerified = String(bankRaw ?? '').trim() !== '1';

      setKycMissing(missing);
      setBankPending(bankNotVerified);
      // show only if something is missing (documents or bank) and the account is not verified yet
      setKycVisible((missing.length > 0 || bankNotVerified) && m.status != 1);
    } catch (e) {
      console.log('KYC check error:', e);
    }
  }, []);

  // Dashboard is the Home screen: whenever it regains focus,
  // highlight Home again and re-check the KYC documents
  useFocusEffect(
    useCallback(() => {
      setActiveTab('Home');
      checkKyc();
    }, [checkKyc]),
  );

  /* ───── Load everything ───── */
  useEffect(() => {
    let cancelled = false;
    const safe = (fn: () => void) => {
      if (!cancelled) fn();
    };

    const run = async () => {
      const id = await AsyncStorage.getItem('id');
      const storedCompany = await AsyncStorage.getItem('company_id');
      const userType = (await AsyncStorage.getItem('user_type')) ?? '';
      const bannerSection = await AsyncStorage.getItem('banner_section');
      const companyId =
        storedCompany && storedCompany !== 'null' ? storedCompany : FALLBACK_COMPANY_ID;

      if (!id || id === 'null' || id === 'undefined') {
        if (!cancelled) router.replace('/');
        return;
      }

      const storedName = await AsyncStorage.getItem('name');
      const storedProfileImg = await AsyncStorage.getItem('profile_img');
      if (has(storedProfileImg)) {
        safe(() => setProfileImg(encodeURI(DOC_IMG_BASE + storedProfileImg)));
      }
      safe(() => {
        setUserName(storedName ?? 'User');
        setChecking(false);
      });

      const base = toForm({ id, company_id: companyId });

      postForm('WASreadimage', base)
        .then((r) => {
          if (r != 0 && r && r[0]) {
            const u = r[0];
            const names: Record<string, string> = {
              '1': u.user_type1,
              '2': u.user_type2,
              '3': u.user_type3,
            };
            const userLabel = names[String(u.user_type)] ?? u.user_type4 ?? '';
            safe(() => {
              if (u.name) setUserName(u.name);
              setStatusApproved(u.status == 1);
              setPendingLabel(userLabel);
            });
          }
        })
        .catch((e) => console.log('Profile error:', e));

      postForm('WASReadshowpointsdeshboard', base)
        .then((r) => {
          console.log('points response:', JSON.stringify(r));
          if (!r || r == 0) return;

          const toNum = (v: any) => parseFloat(String(v ?? '').replace(/,/g, '')) || 0;
          const avail = toNum(r.avail?.point);
          const earned = toNum(r.total?.tpoints);

          safe(() => {
            setAvailable(avail);
            setTotalEarned(Math.max(earned, avail));
          });
        })
        .catch((e) => console.log('Points error:', e));

      postForm('WASappreadscheemebannerPopup', base)
        .then((r) => {
          if (!Array.isArray(r) || !r[0]) return;
          const p = r[0];
          if (p.tds_status === '2') {
            safe(() => setPopup({ mode: 'frozen', phone: String(p.phone_num ?? '') }));
          } else if (bannerSection != null) {
            safe(() =>
              setPopup({
                mode: 'offer',
                name: htmlToText(p.name),
                details: htmlToText(p.details),
                points: p.extra_points != null ? `${htmlToText(p.extra_points)} Pts` : '',
                image: p.img ? encodeURI(`${IMG_BASE}Scheme/${p.img}`) : '',
              }),
            );
          }
        })
        .catch((e) => console.log('Popup error:', e));

      postForm('WAreadtopproduct', toForm({ company_id: companyId, id }))
        .then((r) => {
          if (r != 0 && Array.isArray(r)) {
            const seen: string[] = [];
            const list: TopProduct[] = [];
            r.forEach((p: any, i: number) => {
              const pid = p.id != null ? String(p.id) : `${p.product_name}_${i}`;
              if (seen.includes(pid)) return;
              seen.push(pid);
              const pts = getPointsBasedOnUserType(p, userType);
              list.push({
                id: pid,
                name: p.product_name ?? '',
                sub: pts != null ? `${pts} Pts` : 'Hardware',
                image:
                  p.product_image_1 == null
                    ? `${IMG_BASE}image_coming_soon.jpeg`
                    : encodeURI(`${IMG_BASE}product/${p.product_image_1}`),
              });
            });
            safe(() => setTopProducts(list));
          }
        })
        .catch((e) => console.log('Top products error:', e));

      postForm('WASReadreferpoints', base)
        .then((r) => {
          if (r && r != 0 && r[0]) safe(() => setReferByPoints(String(r[0].refer_by ?? '0')));
        })
        .catch((e) => console.log('Refer points error:', e));
    };

    run();
    return () => {
      cancelled = true;
    };
  }, []);

  /* ───── Popup close ───── */
  const closePopup = async () => {
    await AsyncStorage.removeItem('banner_section');
    setPopup(null);
  };

  /* ───── share() ───── */
  const share = async () => {
    const code = (await AsyncStorage.getItem('refer_code')) ?? '';
    const link = (await AsyncStorage.getItem('play_store_link')) ?? '';
    const msg =
      'I am inviting you to use KRI-FIT App. Use my code ' +
      code +
      ' to get extra ' +
      referByPoints +
      ' welcome points! ';
    try {
      await Share.share({ message: msg + link });
    } catch (e) {
      console.log('Share error:', e);
    }
  };

  const go = (route: string) => router.push(route as any);

  /* ───────────── UI ───────────── */
  if (checking) {
    return (
      <LinearGradient colors={BG_COLORS} style={[styles.container, styles.loadingWrap]}>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusBar barStyle="dark-content" />
        <View style={styles.loadingHalo}>
          <Image source={MARK_IMAGE} style={styles.loadingMark} resizeMode="contain" />
        </View>
        <Text style={styles.loadingBrand}>KRI-FIT</Text>
        <Text style={styles.loadingTag}>TRAIN • EARN • REPEAT</Text>
        <ActivityIndicator size="small" color={GREEN} style={{ marginTop: 18 }} />
      </LinearGradient>
    );
  }

  const initial = (userName || 'U').trim().charAt(0).toUpperCase();

  return (
    <LinearGradient colors={BG_COLORS} style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="dark-content" />

      {/* Soft glows behind the content */}
      <View pointerEvents="none" style={styles.glowGold} />
      <View pointerEvents="none" style={styles.glowGreen} />
      <View pointerEvents="none" style={styles.glowGoldLow} />

      {/* Navbar (menu, company name, notifications, logout) */}
      <Navbar onMenuPress={() => setSidebarOpen(true)} />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: 100 + bottomPad }]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={{ opacity: enter, transform: [{ translateY: enterTranslate }] }}>
          {/* ───── Welcome ───── */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => go(ROUTES.profile)}
            style={styles.welcomeRow}
          >
            <View style={styles.avatarRing}>
              <View style={styles.avatar}>
                {profileImg !== '' ? (
                  <Image source={{ uri: profileImg }} style={styles.avatarImg} resizeMode="cover" />
                ) : (
                  <Text style={styles.avatarText}>{initial}</Text>
                )}
              </View>
              <View style={styles.avatarDot} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.greetRow}>
                <Ionicons name="sunny" size={13} color={GOLD} />
                <Text style={styles.welcomeSmall}>{greeting()},</Text>
              </View>
              <Text style={styles.welcomeName} numberOfLines={1}>
                {userName || 'Welcome'}
              </Text>
            </View>
            <View style={styles.profileChev}>
              <Ionicons name="chevron-forward" size={16} color={GREEN} />
            </View>
          </TouchableOpacity>

          {/* ───── Points card ───── */}
          <TouchableOpacity activeOpacity={0.92} onPress={() => go(ROUTES.wallet)}>
            <LinearGradient
              colors={['#FFFFFF', '#FFF6D8']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.pointsCard}
            >
              {/* decoration */}
              <View style={styles.pointsAccent} />
              <View style={styles.pointsCircleBig} />
              <View style={styles.pointsCircleSmall} />
              <Ionicons name="barbell" size={96} color={GREEN} style={styles.pointsWatermark} />

              <View style={styles.pointsTopRow}>
                <View style={styles.pointsIcon}>
                  <Ionicons name="wallet" size={14} color={GREEN_DEEP} />
                </View>
                <Text style={styles.pointsLabel}>Available points</Text>
              </View>

              <View style={styles.pointsRow}>
                <Text style={styles.pointsValue} numberOfLines={1} adjustsFontSizeToFit>
                  {fmt(available)}
                </Text>
                {statusApproved !== null && (
                  <View style={[styles.pill, statusApproved ? styles.pillOk : styles.pillPending]}>
                    <Ionicons
                      name={statusApproved ? 'checkmark' : 'time'}
                      size={12}
                      color="#FFFFFF"
                    />
                    <Text style={styles.pillText}>
                      {statusApproved ? 'Approved' : `Pending ${pendingLabel}`.trim()}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.track}>
                <LinearGradient
                  colors={[GREEN_LIGHT, '#A5BE3C', GOLD_BTN]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.trackFill, { width: `${Math.min(Math.max(balancePct, 0), 100)}%` }]}
                />
              </View>
              <View style={styles.pointsFootRow}>
                <Text style={styles.pointsFoot}>
                  Total earned {fmt0(totalEarned)} · {balancePct}% balance
                </Text>
              </View>

              {/* quick actions inside the card */}
              <View style={styles.cardActions}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.cardActionPrimaryWrap}
                  onPress={() => go(ROUTES.addToBank)}
                >
                  <LinearGradient
                    colors={[GREEN_LIGHT, GREEN_DEEP]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.cardActionPrimary}
                  >
                    <Ionicons name="cash-outline" size={15} color={GOLD_BTN} />
                    <Text style={styles.cardActionPrimaryText}>Add to Bank</Text>
                  </LinearGradient>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.cardActionGhost}
                  onPress={() => go(ROUTES.wallet)}
                >
                  <Ionicons name="receipt-outline" size={15} color={GREEN} />
                  <Text style={styles.cardActionGhostText}>Wallet</Text>
                </TouchableOpacity>
              </View>
            </LinearGradient>
          </TouchableOpacity>

          {/* ───── Promo banner ───── */}
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => go('/catalogue')}
            style={[styles.bannerOuter, { width: bannerWidth, height: bannerHeight }]}
          >
            <Image
              source={BANNER_IMAGE}
              style={{ width: bannerWidth, height: bannerHeight }}
              resizeMode="cover"
            />
          </TouchableOpacity>

          {/* ───── Scan QR + Type code + History ───── */}
          <View style={styles.scanRow}>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => go(ROUTES.scan)}
              style={styles.scanOuter}
            >
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.scanCard}
              >
                <View style={styles.scanGlow} />
                <View>
                  <Text style={styles.scanTitle}>Scan QR</Text>
                  <Text style={styles.scanSub}>Scan a product code to earn</Text>
                </View>
                <View style={styles.scanIconWrap}>
                  <View style={styles.scanRingOuter} />
                  <View style={styles.scanRingInner} />
                  <Ionicons name="qr-code-outline" size={54} color={GOLD_BTN} />
                </View>
                <View style={styles.scanBtn}>
                  <Ionicons name="scan" size={15} color={GREEN_DEEP} />
                  <Text style={styles.scanBtnText}>Scan now</Text>
                </View>
              </LinearGradient>
            </TouchableOpacity>

            <View style={styles.sideCol}>
              <TouchableOpacity
                style={styles.sideCard}
                activeOpacity={0.85}
                onPress={() => go(ROUTES.typeCode)}
              >
                <View style={styles.sideTop}>
                  <View style={[styles.sideIcon, { backgroundColor: MINT }]}>
                    <Ionicons name="keypad" size={20} color={GREEN_LIGHT} />
                  </View>
                  <Ionicons name="arrow-forward-circle" size={20} color={GOLD_SOFT} />
                </View>
                <Text style={styles.sideLabel}>Type QR Code</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.sideCard}
                activeOpacity={0.85}
                onPress={() => go(ROUTES.history)}
              >
                <View style={styles.sideTop}>
                  <View style={[styles.sideIcon, { backgroundColor: GOLD_TINT }]}>
                    <Ionicons name="time" size={20} color="#7A5F14" />
                  </View>
                  <Ionicons name="arrow-forward-circle" size={20} color={GOLD_SOFT} />
                </View>
                <Text style={styles.sideLabel}>History</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ───── Scheme / Refer / Points ───── */}
          <View style={styles.miniRow}>
            <MiniCard
              label="Scheme"
              icon="gift"
              bubble={GOLD_TINT}
              iconColor="#7A5F14"
              onPress={() => go(ROUTES.scheme)}
            />
            <MiniCard
              label="Refer"
              icon="people"
              bubble={MINT}
              iconColor={GREEN_LIGHT}
              onPress={share}
            />
            <MiniCard
              label="Points"
              icon="wallet"
              bubble={GOLD_TINT}
              iconColor="#7A5F14"
              onPress={() => go(ROUTES.wallet)}
            />
          </View>

          {/* ───── Find Executive ───── */}
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.findCard}
            onPress={() => go(ROUTES.findExecutive)}
          >
            <View style={styles.findIcon}>
              <Ionicons name="location" size={18} color={GREEN_DEEP} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.findText}>Find Executive</Text>
              <Text style={styles.findSub}>Locate your nearest KRI-FIT contact</Text>
            </View>
            <View style={styles.findGo}>
              <Ionicons name="arrow-forward" size={14} color={GREEN} />
            </View>
          </TouchableOpacity>

          {/* ───── How it works ───── */}
          <View style={{ marginTop: 26 }}>
            <SectionHeader title="How it works" />
            <View style={styles.stepsCard}>
              {STEPS.map((s, i) => (
                <View key={s.n} style={styles.stepWrap}>
                  <View style={styles.stepItem}>
                    <View style={styles.stepIconRing}>
                      <LinearGradient
                        colors={[GREEN_LIGHT, GREEN_DEEP]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.stepIcon}
                      >
                        <Ionicons name={s.icon} size={20} color={GOLD_BTN} />
                      </LinearGradient>
                      <View style={styles.stepNum}>
                        <Text style={styles.stepNumText}>{s.n}</Text>
                      </View>
                    </View>
                    <Text style={styles.stepLabel}>{s.label}</Text>
                    <Text style={styles.stepSub}>{s.sub}</Text>
                  </View>
                  {i < STEPS.length - 1 && <View style={styles.stepLine} />}
                </View>
              ))}
            </View>
          </View>

          {/* ───── Top Products ───── */}
          {topProducts.length > 0 && (
            <View style={{ marginTop: 26 }}>
              <SectionHeader
                title="Top Products"
                link="View all"
                onPress={() => go(ROUTES.products)}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                snapToInterval={productCardWidth + PRODUCT_GAP}
                snapToAlignment="start"
              >
                {topProducts.map((p, idx) => (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.productCard, { width: productCardWidth }]}
                    activeOpacity={0.85}
                    onPress={() => go(ROUTES.products)}
                  >
                    <View style={styles.productImgWrap}>
                      <Image source={{ uri: p.image }} style={styles.productImg} resizeMode="cover" />
                      <LinearGradient
                        colors={['transparent', 'rgba(10,64,36,0.25)']}
                        style={styles.productShade}
                      />
                      <View style={styles.productChip}>
                        <Ionicons name="diamond" size={9} color={GREEN_DEEP} />
                        <Text style={styles.productChipText} numberOfLines={1}>
                          {p.sub}
                        </Text>
                      </View>
                      {idx < 3 && (
                        <View style={styles.productRank}>
                          <Text style={styles.productRankText}>#{idx + 1}</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.productFooter}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.productName} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Text style={styles.productSub} numberOfLines={1}>
                          KRI-FIT
                        </Text>
                      </View>
                      <View style={styles.productGo}>
                        <Ionicons name="arrow-forward" size={12} color={GREEN} />
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </Animated.View>
      </ScrollView>

      {/* ───── Bottom tab bar ───── */}
      <View style={[styles.tabBar, { paddingBottom: bottomPad }]}>
        {TABS.map((tab) => {
          const active = activeTab === tab.label;
          return (
            <TouchableOpacity
              key={tab.label}
              style={styles.tabItem}
              activeOpacity={0.8}
              onPress={() => {
                setActiveTab(tab.label);
                if (tab.label !== 'Home') go(tab.route);
              }}
            >
              <View style={[styles.tabIconPill, active && styles.tabIconPillActive]}>
                <Ionicons name={tab.icon} size={21} color={active ? GREEN : '#BDB48F'} />
              </View>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ───── Welcome scheme popup ───── */}
      <Modal visible={popup !== null} transparent animationType="fade" onRequestClose={closePopup}>
        <View style={styles.popupOverlay}>
          <View style={styles.popupCard}>
            <View style={styles.popupTopBar} />
            <TouchableOpacity style={styles.popupClose} activeOpacity={0.8} onPress={closePopup}>
              <Ionicons name="close" size={16} color={GREEN} />
            </TouchableOpacity>

            <View style={styles.popupBrand}>
              <Image source={MARK_IMAGE} style={styles.popupMark} resizeMode="contain" />
              <Text style={styles.popupBrandText}>KRI-FIT</Text>
            </View>

            {popup !== null && popup.mode === 'frozen' && (
              <View style={styles.popupBody}>
                <View style={styles.popupIconHalo}>
                  <Ionicons name="snow-outline" size={42} color={GREEN_LIGHT} />
                </View>
                <Text style={styles.popupTitle}>Account Frozen</Text>
                <Text style={styles.popupText}>Contact Number: {popup.phone}</Text>
              </View>
            )}

            {popup !== null && popup.mode === 'offer' && (
              <View style={styles.popupBody}>
                <View style={styles.popupTag}>
                  <Text style={styles.popupTagText}>🎉 Special Offer</Text>
                </View>
                {popup.name !== '' && <Text style={styles.popupTitle}>{popup.name}</Text>}
                {popup.details !== '' && <Text style={styles.popupText}>{popup.details}</Text>}
                {popup.points !== '' && <Text style={styles.popupPoints}>{popup.points}</Text>}
                {popup.image !== '' && (
                  <Image source={{ uri: popup.image }} style={styles.popupImg} resizeMode="cover" />
                )}
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* ───── Account Not Verified popup (redirects to KYC Details) ───── */}
      <Modal
        visible={kycVisible && popup === null}
        transparent
        animationType="fade"
        onRequestClose={() => setKycVisible(false)}
      >
        <View style={styles.popupOverlay}>
          <View style={styles.kycCard}>
            <View style={styles.popupTopBar} />
            <TouchableOpacity
              style={styles.popupClose}
              activeOpacity={0.8}
              onPress={() => setKycVisible(false)}
            >
              <Ionicons name="close" size={16} color={GREEN} />
            </TouchableOpacity>

            <View style={styles.kycIconHalo}>
              <View style={styles.kycIconRing}>
                <Ionicons name="close" size={28} color="#FFFFFF" />
              </View>
            </View>
            <Text style={styles.popupTitle}>Account Not Verified</Text>
            <Text style={styles.popupText}>Complete the required documents:</Text>

            <ScrollView style={styles.kycList} showsVerticalScrollIndicator={false}>
              {kycMissing.map((item, i) => (
                <View key={item} style={styles.kycRow}>
                  <Text style={styles.kycRowText}>
                    {i + 1}. {item}
                  </Text>
                  <View style={styles.kycRowIcon}>
                    <Ionicons name="close" size={14} color={DANGER} />
                  </View>
                </View>
              ))}
            </ScrollView>

            {/* Bank details (only while not verified): tap to open Payment Details */}
            {bankPending && (
              <TouchableOpacity
                activeOpacity={0.8}
                style={[styles.kycRow, styles.kycBankRow]}
                onPress={() => {
                  setKycVisible(false);
                  go('/bank_details');
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.kycRowText}>
                    {kycMissing.length + 1}. Bank Details (Not Verified)
                  </Text>
                  <Text style={styles.kycHint}>
                    Tap here to go to the Bank Details page and verify your bank account.
                  </Text>
                </View>
                <View style={styles.kycRowIcon}>
                  <Ionicons name="chevron-forward" size={14} color={DANGER} />
                </View>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              activeOpacity={0.88}
              style={styles.kycBtnWrap}
              onPress={() => {
                setKycVisible(false);
                go('/verification_request');
              }}
            >
              <LinearGradient
                colors={[GREEN_LIGHT, GREEN_DEEP]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.kycBtn}
              >
                <Text style={styles.kycBtnText}>Update Documents Now</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ───── Side drawer ───── */}
      <Sidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        userName={userName}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingWrap: { alignItems: 'center', justifyContent: 'center' },
  loadingHalo: {
    width: 108,
    height: 108,
    borderRadius: 54,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: GOLD_SOFT,
    shadowColor: GOLD,
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  loadingMark: { width: 54, height: 58 },
  loadingBrand: { marginTop: 14, color: GOLD, fontSize: 22, fontWeight: '800', letterSpacing: 4 },
  loadingTag: { marginTop: 4, color: TEXT_MUTED, fontSize: 9, letterSpacing: 3 },
  scroll: { paddingHorizontal: 18, paddingTop: 18 },

  /* Background glows */
  glowGold: {
    position: 'absolute',
    top: 110,
    right: -100,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(233,200,107,0.22)',
  },
  glowGreen: {
    position: 'absolute',
    top: 420,
    left: -110,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(23,119,63,0.07)',
  },
  glowGoldLow: {
    position: 'absolute',
    bottom: 110,
    right: -90,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(233,200,107,0.16)',
  },

  /* Welcome */
  welcomeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  avatarRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: GOLD_BTN,
    backgroundColor: CREAM,
    shadowColor: GOLD,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GREEN,
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { color: GOLD_BTN, fontSize: 22, fontWeight: '800' },
  avatarDot: {
    position: 'absolute',
    right: 1,
    bottom: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#22C55E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  greetRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  welcomeSmall: { fontSize: 13, color: TEXT_MUTED, fontWeight: '600' },
  welcomeName: { fontSize: 21, fontWeight: '800', color: GREEN, marginTop: 1 },
  profileChev: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },

  /* Points card */
  pointsCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    overflow: 'hidden',
    shadowColor: '#5A4510',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  pointsAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: GOLD_BTN,
  },
  pointsCircleBig: {
    position: 'absolute',
    top: -50,
    right: -40,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(233,200,107,0.2)',
  },
  pointsCircleSmall: {
    position: 'absolute',
    bottom: -30,
    left: -20,
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: 'rgba(23,119,63,0.06)',
  },
  pointsWatermark: {
    position: 'absolute',
    right: 6,
    bottom: 40,
    opacity: 0.06,
    transform: [{ rotate: '-18deg' }],
  },
  pointsTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pointsIcon: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  pointsLabel: { fontSize: 12.5, color: TEXT_MUTED, fontWeight: '700' },
  pointsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  pointsValue: { flex: 1, fontSize: 34, fontWeight: '900', color: GREEN, marginRight: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 14,
  },
  pillOk: { backgroundColor: GREEN_LIGHT },
  pillPending: { backgroundColor: DANGER },
  pillText: { fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' },
  track: {
    height: 9,
    borderRadius: 5,
    marginTop: 14,
    overflow: 'hidden',
    backgroundColor: '#EFE3B6',
  },
  trackFill: { height: '100%', borderRadius: 5 },
  pointsFootRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  pointsFoot: { fontSize: 11.5, color: TEXT_MUTED, fontWeight: '600' },
  cardActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  cardActionPrimaryWrap: {
    flex: 1.3,
    borderRadius: 18,
    shadowColor: GREEN,
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  cardActionPrimary: {
    height: 40,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  cardActionPrimaryText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  cardActionGhost: {
    flex: 1,
    height: 40,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  cardActionGhostText: { fontSize: 13, fontWeight: '800', color: GREEN },

  /* Banner (image) */
  bannerOuter: {
    marginTop: 14,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    shadowColor: '#5A4510',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },

  /* Scan row */
  scanRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  scanOuter: {
    flex: 1.08,
    borderRadius: 22,
    shadowColor: GREEN,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  scanCard: {
    flex: 1,
    borderRadius: 22,
    padding: 16,
    justifyContent: 'space-between',
    minHeight: 200,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(233,200,107,0.35)',
  },
  scanGlow: {
    position: 'absolute',
    top: -40,
    right: -40,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(233,200,107,0.14)',
  },
  scanTitle: { fontSize: 18, fontWeight: '900', color: '#FFFFFF' },
  scanSub: { fontSize: 11, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  scanIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
    height: 100,
  },
  scanRingOuter: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(233,200,107,0.25)',
  },
  scanRingInner: {
    position: 'absolute',
    width: 80,
    height: 80,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(233,200,107,0.45)',
  },
  scanBtn: {
    height: 40,
    borderRadius: 20,
    backgroundColor: GOLD_BTN,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBtnText: { fontSize: 13.5, fontWeight: '900', color: GREEN_DEEP },
  sideCol: { flex: 1, gap: 12 },
  sideCard: {
    flex: 1,
    borderRadius: 20,
    padding: 14,
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  sideTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sideIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideLabel: { fontSize: 13.5, fontWeight: '800', color: TEXT_DARK },

  /* Mini cards */
  miniRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  miniCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  miniAccent: {
    position: 'absolute',
    top: 0,
    left: 18,
    right: 18,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: GOLD_BTN,
  },
  miniIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniLabel: { marginTop: 8, fontSize: 13, fontWeight: '800', color: TEXT_DARK },

  /* Find executive */
  findCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: CREAM,
    borderWidth: 1.5,
    borderColor: GOLD_SOFT,
    borderStyle: 'dashed',
  },
  findIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
  },
  findText: { fontSize: 14.5, fontWeight: '800', color: TEXT_DARK },
  findSub: { fontSize: 11, color: TEXT_MUTED, marginTop: 1 },
  findGo: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: MINT,
  },

  /* How it works */
  stepsCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  stepWrap: { flex: 1, flexDirection: 'row', alignItems: 'flex-start' },
  stepItem: { flex: 1, alignItems: 'center' },
  stepIconRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: GOLD_BTN,
    backgroundColor: CREAM,
    marginBottom: 8,
  },
  stepIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD_BTN,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  stepNumText: { fontSize: 10, fontWeight: '900', color: GREEN_DEEP },
  stepLabel: { fontSize: 13, fontWeight: '800', color: GREEN },
  stepSub: { fontSize: 10.5, color: TEXT_MUTED, marginTop: 1 },
  stepLine: {
    width: 22,
    marginTop: 28,
    borderTopWidth: 2,
    borderTopColor: GOLD_SOFT,
    borderStyle: 'dashed',
  },

  /* Section header + products */
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionBar: { width: 4, height: 20, borderRadius: 2, backgroundColor: GOLD_BTN },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: GREEN },
  sectionLinkWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: MINT,
  },
  sectionLink: { fontSize: 12, fontWeight: '800', color: GREEN },
  productCard: {
    marginRight: 10,
    padding: 10,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  productImgWrap: {
    width: '100%',
    height: 116,
    marginBottom: 10,
    borderRadius: 13,
    overflow: 'hidden',
    backgroundColor: '#F8F5EA',
  },
  productImg: { width: '100%', height: '100%' },
  productShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 50 },
  productChip: {
    position: 'absolute',
    top: 8,
    left: 8,
    maxWidth: '75%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: GOLD_BTN,
  },
  productChipText: { fontSize: 10.5, fontWeight: '800', color: GREEN_DEEP },
  productRank: {
    position: 'absolute',
    top: 8,
    right: 8,
    minWidth: 26,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GREEN_DEEP,
  },
  productRankText: { fontSize: 10, fontWeight: '900', color: GOLD_BTN },
  productFooter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  productName: { fontSize: 12.5, fontWeight: '800', color: TEXT_DARK },
  productSub: { fontSize: 10.5, color: GOLD, marginTop: 2, fontWeight: '600' },
  productGo: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: MINT,
  },

  /* Tab bar */
  tabBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    paddingTop: 10,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: BORDER,
    shadowColor: '#5A4510',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -5 },
    elevation: 14,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 3 },
  tabIconPill: {
    width: 46,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconPillActive: { backgroundColor: MINT },
  tabLabel: { fontSize: 10.5, color: '#BDB48F', fontWeight: '600' },
  tabLabelActive: { color: GREEN, fontWeight: '800' },

  /* Popups */
  popupOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  popupCard: {
    width: '100%',
    borderRadius: 26,
    padding: 20,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  popupTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 5,
    backgroundColor: GOLD_BTN,
  },
  popupClose: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 5,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3EFE0',
  },
  popupBrand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  popupMark: { width: 24, height: 26 },
  popupBrandText: { color: GOLD, fontSize: 16, fontWeight: '800', letterSpacing: 3 },
  popupBody: { alignItems: 'center', marginTop: 14 },
  popupIconHalo: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: '#BFE3CB',
  },
  popupTag: {
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: 20,
    backgroundColor: GOLD_TINT,
    marginBottom: 8,
  },
  popupTagText: { fontSize: 11.5, fontWeight: '800', color: '#7A5F14' },
  popupTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: GREEN,
    textAlign: 'center',
    marginTop: 4,
  },
  popupText: { fontSize: 13, color: TEXT_MUTED, textAlign: 'center', marginTop: 4 },
  popupPoints: { fontSize: 24, fontWeight: '800', color: GREEN, marginTop: 6, marginBottom: 6 },
  popupImg: {
    width: '100%',
    height: 200,
    borderRadius: 16,
    marginTop: 8,
    backgroundColor: '#F3EFE0',
  },

  /* KYC popup */
  kycCard: {
    width: '100%',
    maxHeight: '78%',
    borderRadius: 26,
    padding: 20,
    paddingTop: 28,
    alignItems: 'center',
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  kycIconHalo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FDECEA',
    marginBottom: 8,
  },
  kycIconRing: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DANGER,
  },
  kycList: { width: '100%', marginTop: 14, marginBottom: 6, maxHeight: 230 },
  kycRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 8,
    borderRadius: 14,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  kycRowText: { flex: 1, fontSize: 13, fontWeight: '700', color: TEXT_DARK },
  kycBankRow: { width: '100%', marginBottom: 14 },
  kycHint: { fontSize: 11, color: GOLD, marginTop: 3, lineHeight: 15 },
  kycRowIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FDECEA',
  },
  kycBtnWrap: {
    borderRadius: 16,
    shadowColor: GREEN,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  kycBtn: {
    height: 50,
    minWidth: 240,
    paddingHorizontal: 20,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kycBtnText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
});