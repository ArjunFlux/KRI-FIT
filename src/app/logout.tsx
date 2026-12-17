import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
    Pressable,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';

const GREEN = '#3F9B1F';
const DANGER = '#FF5A4D';

/* Same session keys the dashboard used to clear on logout */
const SESSION_KEYS = [
  'mobile_no', 'name', 'id', 'company_id', 'verification_select',
  'aadhar_check', 'pan_check', 'bank_check', 'status', 'profile_img',
  'user_type', 'point_percentage', 'banner_section', 'refer_code',
  'display_logo', 'type_executive', 'company_name', 'play_store_link',
  'Mobile_no', 'latitudes', 'longitudes',
];

type Phase = 'confirm' | 'loading' | 'done';

export default function Logout() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('confirm');

  const backdrop = useRef(new Animated.Value(0)).current;
  const card = useRef(new Animated.Value(0)).current;
  const wiggle = useRef(new Animated.Value(0)).current;
  const ripple1 = useRef(new Animated.Value(0)).current;
  const ripple2 = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;

  /* ───── Entrance + looping ripple animation ───── */
  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 1, duration: 250, useNativeDriver: true }),
      Animated.spring(card, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true }),
    ]).start();

    // power icon wiggle after the card lands
    Animated.sequence([
      Animated.delay(300),
      Animated.timing(wiggle, { toValue: 1, duration: 90, useNativeDriver: true }),
      Animated.timing(wiggle, { toValue: -1, duration: 140, useNativeDriver: true }),
      Animated.timing(wiggle, { toValue: 1, duration: 140, useNativeDriver: true }),
      Animated.timing(wiggle, { toValue: 0, duration: 90, useNativeDriver: true }),
    ]).start();

    const pulse = (v: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(v, {
            toValue: 1,
            duration: 1800,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      );

    const loop1 = pulse(ripple1, 0);
    const loop2 = pulse(ripple2, 900);
    loop1.start();
    loop2.start();

    return () => {
      loop1.stop();
      loop2.stop();
    };
  }, []);

  /* ───── Close popup (reverse animation) ───── */
  const close = () => {
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 0, duration: 200, useNativeDriver: true }),
      Animated.timing(card, {
        toValue: 0,
        duration: 200,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(() => router.back());
  };

  /* ───── Logout (moved from dashboard) ───── */
  const confirmLogout = async () => {
    if (phase !== 'confirm') return;
    setPhase('loading');
    try {
      await AsyncStorage.multiRemove(SESSION_KEYS);
    } catch {}
    await new Promise((r) => setTimeout(r, 700));

    setPhase('done');
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }).start();

    setTimeout(() => {
      try {
        router.dismissAll();
      } catch {}
      router.replace('/');
    }, 900);
  };

  /* ───── Interpolations ───── */
  const cardScale = card.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] });
  const cardTranslate = card.interpolate({ inputRange: [0, 1], outputRange: [40, 0] });
  const cardOpacity = card.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const iconRotate = wiggle.interpolate({ inputRange: [-1, 1], outputRange: ['-14deg', '14deg'] });
  const popScale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });

  const ringStyle = (v: Animated.Value) => ({
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }],
  });

  const title =
    phase === 'confirm' ? 'Logout?' : phase === 'loading' ? 'Logging out...' : 'See you soon!';
  const sub =
    phase === 'confirm'
      ? 'Are you sure you want to logout from your KRI-FIT account?'
      : phase === 'loading'
        ? 'Clearing your session'
        : 'You have been logged out successfully';

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      {/* Makes this route open as a transparent popup over the dashboard */}
      <Stack.Screen
        options={{
          headerShown: false,
          presentation: 'transparentModal',
          animation: 'none',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />

      {/* Dim backdrop (tap outside to cancel) */}
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: backdrop, backgroundColor: 'rgba(15,23,42,0.45)' }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={() => phase === 'confirm' && close()} />
      </Animated.View>

      {/* Popup card */}
      <Animated.View
        style={[
          styles.card,
          { opacity: cardOpacity, transform: [{ translateY: cardTranslate }, { scale: cardScale }] },
        ]}
      >
        <Text style={styles.logoText}>
          <Text style={{ color: GREEN }}>KRI</Text>-FIT
        </Text>

        {/* Icon with ripple rings */}
        <View style={styles.iconArea}>
          {phase !== 'done' && (
            <>
              <Animated.View style={[styles.ring, ringStyle(ripple1)]} />
              <Animated.View style={[styles.ring, ringStyle(ripple2)]} />
            </>
          )}
          <LinearGradient
            colors={phase === 'done' ? ['#B8F28F', '#7ED957'] : ['#FF7A6B', '#D62F22']}
            style={styles.iconCircle}
          >
            {phase === 'confirm' && (
              <Animated.View style={{ transform: [{ rotate: iconRotate }] }}>
                <Ionicons name="power" size={40} color="#FFFFFF" />
              </Animated.View>
            )}
            {phase === 'loading' && <ActivityIndicator size="large" color="#FFFFFF" />}
            {phase === 'done' && (
              <Animated.View style={{ opacity: pop, transform: [{ scale: popScale }] }}>
                <Ionicons name="checkmark" size={46} color="#14210B" />
              </Animated.View>
            )}
          </LinearGradient>
        </View>

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>

        {phase === 'confirm' && (
          <View style={styles.btnRow}>
            <TouchableOpacity style={styles.cancelBtn} activeOpacity={0.8} onPress={close}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity style={{ flex: 1 }} activeOpacity={0.85} onPress={confirmLogout}>
              <LinearGradient
                colors={['#FF6A5C', '#D62F22']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.logoutBtn}
              >
                <Ionicons name="log-out-outline" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.logoutText}>Logout</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'transparent',
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 24,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EEF0F3',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  logoText: {
    fontFamily: 'LeagueSpartan_800ExtraBold',
    fontSize: 24,
    color: '#1F2933',
    letterSpacing: 0.5,
  },
  iconArea: {
    width: 110,
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    marginBottom: 14,
  },
  ring: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    borderColor: DANGER,
  },
  iconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: 'LeagueSpartan_700Bold',
    fontSize: 24,
    color: '#1F2933',
    textAlign: 'center',
  },
  sub: {
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 6,
    paddingHorizontal: 8,
  },
  btnRow: { flexDirection: 'row', gap: 12, marginTop: 22, width: '100%' },
  cancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cancelText: { color: '#374151', fontSize: 14, fontWeight: '700' },
  logoutBtn: {
    height: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});