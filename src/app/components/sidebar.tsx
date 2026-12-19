// src/app/components/sidebar.tsx
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/* ───────────── Theme (KRI-FIT) ───────────── */
const GREEN = '#0F5A2E';
const GREEN_LIGHT = '#17773F';
const GOLD = '#B8902B';
const GOLD_SOFT = '#F3D98A';
const CREAM = '#FFFBEF';
const BORDER = '#EADFBF';
const TEXT_DARK = '#1F2A22';
const TEXT_MUTED = '#6B7A6F';
const DANGER = '#DC2626';

const MARK_IMAGE = require('../../../assets/images/kri-fit-mark.png'); // small transparent logo mark

const SIDEBAR_WIDTH = 290;

/* ───────────── Routes + menu (same items and order as the Gentech drawer) ───────────── */
const ROUTES = {
  wallet: '/points',
  redeem: '/redeem',
  scheme: '/scheme',
  products: '/products',
  findExecutive: '/find_executive',
  notifications: '/notifications',
  profile: '/profile',
  kyc: '/kyc_details',
  logout: '/logout',
};

type MenuItem = { label: string; icon: keyof typeof Ionicons.glyphMap; route: string };

const MENU_ITEMS: MenuItem[] = [
  { label: 'Dashboard', icon: 'speedometer-outline', route: '/dashboard' },
  { label: 'Wallet', icon: 'wallet-outline', route: ROUTES.wallet },
  { label: 'Gift & Rewards', icon: 'ribbon-outline', route: '/gift_rewards' },
  { label: 'Our Product', icon: 'cube-outline', route: ROUTES.products },
  { label: 'Kyc Details', icon: 'id-card-outline', route: ROUTES.kyc },
  { label: 'Catalogue', icon: 'document-outline', route: '/catalogue' },
  { label: 'Redeem Points', icon: 'heart-outline', route: ROUTES.redeem },
  { label: 'Notifications', icon: 'notifications-outline', route: ROUTES.notifications },
  { label: 'Latest Updates', icon: 'create-outline', route: '/latest_updates' },
  { label: 'Profile', icon: 'person-outline', route: ROUTES.profile },
  { label: 'Payment Details', icon: 'card-outline', route: '/bank_details' },
  { label: 'Payment Status' , icon : 'card-sharp' , route : '/payment_status'},
  { label: 'Verification Request', icon: 'shield-checkmark-outline', route: '/verification_request' },
  { label: 'Contact Us', icon: 'call-outline', route: '/contact_us' },
  { label: 'Redeem Status', icon: 'gift-outline', route: '/redeem_status' },
  { label: 'User Manual', icon: 'book-outline', route: '/user_manual' },
  { label: 'Find Executive', icon: 'search-outline', route: ROUTES.findExecutive },
  { label: 'Social Links', icon: 'share-social-outline', route: '/social_links' },
  { label: 'Schemes', icon: 'pricetags-outline', route: ROUTES.scheme },
  { label: 'Terms & Conditions', icon: 'document-text-outline', route: '/terms' },
  { label: 'Privacy Policies', icon: 'lock-closed-outline', route: '/privacy' },
];

type SidebarProps = {
  /** Whether the drawer is open. */
  visible: boolean;
  /** Called after the closing animation finishes. Set `visible` to false here. */
  onClose: () => void;
  /** Name shown under the logo. If omitted, the saved login name is used. */
  userName?: string;
};

export default function Sidebar({ visible, onClose, userName }: SidebarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const slideAnim = useRef(new Animated.Value(-SIDEBAR_WIDTH)).current;
  const [savedName, setSavedName] = useState<string>('');

  // Slide in whenever the drawer opens
  useEffect(() => {
    if (visible) {
      slideAnim.setValue(-SIDEBAR_WIDTH);
      Animated.timing(slideAnim, { toValue: 0, duration: 250, useNativeDriver: true }).start();
      if (!userName) {
        AsyncStorage.getItem('name').then((n) => setSavedName(n && n !== 'null' ? n : ''));
      }
    }
  }, [visible, slideAnim, userName]);

  // Slide out, then tell the parent (and optionally run something, e.g. navigate)
  const close = (after?: () => void) => {
    Animated.timing(slideAnim, {
      toValue: -SIDEBAR_WIDTH,
      duration: 220,
      useNativeDriver: true,
    }).start(() => {
      onClose();
      if (after) after();
    });
  };

  // Close the drawer, then navigate (tapping the page you are already on just closes it)
  const goTo = (route: string) => {
    close(() => {
      if (route === pathname) return;
      if (route === '/dashboard') router.replace(route as any);
      else router.push(route as any);
    });
  };

  const handleLogout = () => {
    close(() => setTimeout(() => router.push(ROUTES.logout as any), 50));
  };

  const name = userName || savedName;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => close()}>
      <Pressable style={styles.overlay} onPress={() => close()} />

      <Animated.View
        style={[
          styles.sidebar,
          {
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 14,
            transform: [{ translateX: slideAnim }],
          },
        ]}
      >
        {/* Header: logo + name + close */}
        <View style={styles.header}>
          <View style={styles.logoCircle}>
            <Image source={MARK_IMAGE} style={styles.logoImg} resizeMode="contain" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>KRI-FIT</Text>
            {name !== '' && (
              <Text style={styles.userName} numberOfLines={1}>
                {name}
              </Text>
            )}
          </View>
          <TouchableOpacity style={styles.closeBtn} activeOpacity={0.8} onPress={() => close()}>
            <Ionicons name="close" size={18} color={GREEN} />
          </TouchableOpacity>
        </View>

        {/* Menu list */}
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
          {MENU_ITEMS.map((item) => {
            const active = pathname === item.route;
            return (
              <TouchableOpacity
                key={item.label}
                style={[styles.menuItem, active && styles.menuItemActive]}
                activeOpacity={0.8}
                onPress={() => goTo(item.route)}
              >
                <View style={[styles.menuIcon, active && styles.menuIconActive]}>
                  <Ionicons name={item.icon} size={18} color={active ? '#FFFFFF' : GOLD} />
                </View>
                <Text style={[styles.menuText, active && styles.menuTextActive]}>{item.label}</Text>
                {active && <View style={styles.activeDot} />}
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity style={styles.menuItem} activeOpacity={0.8} onPress={handleLogout}>
            <View style={[styles.menuIcon, { backgroundColor: '#FDECEA' }]}>
              <Ionicons name="log-out-outline" size={18} color={DANGER} />
            </View>
            <Text style={[styles.menuText, { color: DANGER }]}>Logout</Text>
          </TouchableOpacity>
        </ScrollView>

        {/* Footer: copyright */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            Copyright ©{new Date().getFullYear()} All rights reserved KRI-FIT{'\n'}
            Designed and Developed by Waviator Solution
          </Text>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(30,20,5,0.5)',
  },
  sidebar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: SIDEBAR_WIDTH,
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderTopRightRadius: 30,
    borderBottomRightRadius: 30,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 4, height: 0 },
    elevation: 20,
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginBottom: 10,
    borderRadius: 22,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BORDER,
  },
  logoCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: GOLD_SOFT,
  },
  logoImg: { width: 26, height: 28 },
  brand: { color: GOLD, fontSize: 16, fontWeight: '800', letterSpacing: 3 },
  userName: { color: TEXT_MUTED, fontSize: 12.5, marginTop: 2, fontWeight: '600' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },

  // Menu
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
    paddingHorizontal: 10,
    marginVertical: 1,
    borderRadius: 16,
  },
  menuItemActive: { backgroundColor: '#E6F2EA' },
  menuIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F7EBC4',
  },
  menuIconActive: { backgroundColor: GREEN },
  menuText: { flex: 1, fontSize: 14.5, fontWeight: '700', color: TEXT_DARK },
  menuTextActive: { color: GREEN, fontWeight: '800' },
  activeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: GREEN_LIGHT },

  // Footer
  footer: {
    paddingTop: 12,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  footerText: { fontSize: 10.5, color: TEXT_MUTED, textAlign: 'center', lineHeight: 15 },
});