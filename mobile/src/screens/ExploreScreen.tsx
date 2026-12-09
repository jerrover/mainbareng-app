import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  Platform,
  Linking,
  Image,
  useWindowDimensions
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Path, Circle, Line, Polyline, Rect } from 'react-native-svg';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import CustomAlertModal, { AlertType } from '../components/CustomAlertModal';
import MainBarengLogo from '../components/MainBarengLogo';
import { SkeletonBox, SkeletonCircle, SkeletonGroup } from '../components/Skeleton';
import { THEME } from '../theme';
import { MainTabScreenProps } from '../navigation/types';
import { api, ApiSession } from '../services/api';
import {
  calculateDistanceKm,
  formatDistance,
  openDeviceLocationSettings,
  requestUserLocation,
  UserCoordinates
} from '../services/location';
import { supabase } from '../services/supabase';
import { useAuthStore } from '../store/authStore';
import { useProfileStore } from '../store/profileStore';
import { formatSessionPrice } from '../utils/sessionPricing';

type Props = MainTabScreenProps<'Explore'>;

interface ParticipantSummary {
  count: number;
  avatars: string[];
}

function getFriendlyErrorMessage(err: any, fallback: string): string {
  const raw = String(err?.message || '').toLowerCase();
  if (
    raw.includes('fetch failed') ||
    raw.includes('network request failed') ||
    raw.includes('unknownhost') ||
    raw.includes('failed to fetch') ||
    raw.includes('timed out') ||
    raw.includes('network')
  ) {
    return 'Koneksi internet terputus atau server belum terjangkau. Pastikan jaringan aktif lalu coba lagi.';
  }
  return fallback;
}

function getInitials(name: string): string {
  if (!name) return 'MB';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatTimeHHMM(isoDateStr: string): string {
  try {
    const d = new Date(isoDateStr);
    if (isNaN(d.getTime())) return '19:00';
    const hours = d.getHours().toString().padStart(2, '0');
    const minutes = d.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  } catch {
    return '19:00';
  }
}

function getSportLabel(activityType: string = ''): string {
  const act = activityType.toLowerCase();
  if (act.includes('futsal')) return 'Futsal';
  if (act.includes('badminton')) return 'Badminton';
  if (act.includes('basket')) return 'Basket';
  if (act.includes('mini_soccer')) return 'Mini Soccer';
  if (act.includes('mlbb')) return 'MLBB';
  if (act.includes('valorant')) return 'Valorant';
  return activityType ? activityType.charAt(0).toUpperCase() + activityType.slice(1) : 'Mabar';
}

function getFormatLabel(activityType: string = '', maxSlots: number = 10): string {
  const act = activityType.toLowerCase();
  if (act.includes('badminton')) return maxSlots <= 2 ? '1V1' : '2V2';
  if (act.includes('basket')) return maxSlots <= 6 ? '3V3' : '5V5';
  if (act.includes('mlbb') || act.includes('valorant')) return '5V5';
  if (maxSlots >= 12) return '7V7';
  if (maxSlots === 10) return '5V5';
  if (maxSlots === 8) return '4V4';
  if (maxSlots === 6) return '3V3';
  return `${Math.max(1, Math.floor(maxSlots / 2))}V${Math.max(1, Math.floor(maxSlots / 2))}`;
}

function getSportTheme(activityType: string = ''): { hex: string; textHex: string } {
  const act = activityType.toLowerCase();
  if (act.includes('badminton')) return { hex: THEME.colors.success, textHex: THEME.colors.success };
  if (act.includes('basket')) return { hex: THEME.colors.warning, textHex: THEME.colors.warning };
  if (act.includes('mlbb') || act.includes('valorant')) {
    return { hex: '#7B79FF', textHex: '#9391FF' };
  }
  return { hex: THEME.colors.primary, textHex: THEME.colors.primary };
}


function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getDate() === b.getDate() &&
    a.getMonth() === b.getMonth() &&
    a.getFullYear() === b.getFullYear()
  );
}

// --- MONOCHROME VECTOR ICONS ---
function SearchIcon({ color, size = 17 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={8} stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
      <Line x1={21} y1={21} x2={16.65} y2={16.65} stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function CloseIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1={18} y1={6} x2={6} y2={18} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <Line x1={6} y1={6} x2={18} y2={18} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function MapPinIcon({ color, size = 13 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={10} r={3} stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ArrowRightIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1={5} y1={12} x2={19} y2={12} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Polyline points="12 5 19 12 12 19" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// --- ARCHITECTURAL SPORT COURT WATERMARKS ---
function SportWatermark({ sport, dark }: { sport: string; dark: boolean }) {
  const strokeColor = dark ? 'rgba(10,11,14,0.11)' : 'rgba(255,255,255,0.06)';
  const s = sport.toLowerCase();

  if (s.includes('badminton')) {
    return (
      <Svg width={180} height={180} viewBox="0 0 200 200" fill="none" style={styles.sportWatermark}>
        <Rect x={15} y={15} width={170} height={170} stroke={strokeColor} strokeWidth={1} />
        <Line x1={30} y1={15} x2={30} y2={185} stroke={strokeColor} strokeWidth={1} />
        <Line x1={170} y1={15} x2={170} y2={185} stroke={strokeColor} strokeWidth={1} />
        <Line x1={15} y1={100} x2={185} y2={100} stroke={strokeColor} strokeWidth={1} strokeDasharray="4 4" />
        <Line x1={15} y1={72} x2={185} y2={72} stroke={strokeColor} strokeWidth={1} />
        <Line x1={15} y1={128} x2={185} y2={128} stroke={strokeColor} strokeWidth={1} />
        <Line x1={100} y1={15} x2={100} y2={72} stroke={strokeColor} strokeWidth={1} />
        <Line x1={100} y1={128} x2={100} y2={185} stroke={strokeColor} strokeWidth={1} />
      </Svg>
    );
  }

  if (s.includes('basket')) {
    return (
      <Svg width={180} height={180} viewBox="0 0 200 200" fill="none" style={styles.sportWatermark}>
        <Rect x={15} y={15} width={170} height={170} stroke={strokeColor} strokeWidth={1} />
        <Circle cx={100} cy={100} r={30} stroke={strokeColor} strokeWidth={1} />
        <Path d="M 50 15 L 50 75 A 45 45 0 0 0 150 75 L 150 15" stroke={strokeColor} strokeWidth={1} />
        <Rect x={70} y={15} width={60} height={60} stroke={strokeColor} strokeWidth={1} />
        <Circle cx={100} cy={35} r={8} stroke={strokeColor} strokeWidth={1} />
      </Svg>
    );
  }

  if (s.includes('mlbb') || s.includes('valorant')) {
    return (
      <Svg width={180} height={180} viewBox="0 0 200 200" fill="none" style={styles.sportWatermark}>
        <Circle cx={100} cy={100} r={68} stroke={strokeColor} strokeWidth={1} />
        <Circle cx={100} cy={100} r={36} stroke={strokeColor} strokeWidth={1} strokeDasharray="4 4" />
        <Line x1={100} y1={16} x2={100} y2={64} stroke={strokeColor} strokeWidth={1} />
        <Line x1={100} y1={136} x2={100} y2={184} stroke={strokeColor} strokeWidth={1} />
        <Line x1={16} y1={100} x2={64} y2={100} stroke={strokeColor} strokeWidth={1} />
        <Line x1={136} y1={100} x2={184} y2={100} stroke={strokeColor} strokeWidth={1} />
      </Svg>
    );
  }

  return (
    <Svg width={180} height={180} viewBox="0 0 200 200" fill="none" style={styles.sportWatermark}>
      <Rect x={10} y={10} width={180} height={180} rx={8} stroke={strokeColor} strokeWidth={1} />
      <Line x1={10} y1={100} x2={190} y2={100} stroke={strokeColor} strokeWidth={1} />
      <Circle cx={100} cy={100} r={26} stroke={strokeColor} strokeWidth={1} />
      <Circle cx={100} cy={100} r={2} fill={strokeColor} />
      <Rect x={55} y={10} width={90} height={40} stroke={strokeColor} strokeWidth={1} />
      <Rect x={75} y={10} width={50} height={18} stroke={strokeColor} strokeWidth={1} />
      <Path d="M78 50 C78 62 122 62 122 50" stroke={strokeColor} strokeWidth={1} />
      <Rect x={55} y={150} width={90} height={40} stroke={strokeColor} strokeWidth={1} />
      <Rect x={75} y={172} width={50} height={18} stroke={strokeColor} strokeWidth={1} />
      <Path d="M78 150 C78 138 122 138 122 150" stroke={strokeColor} strokeWidth={1} />
    </Svg>
  );
}

// --- OVERLAPPING AVATAR FACEPILE ---
function AvatarFacepile({
  names,
  extra,
  dark,
  ringOverride
}: {
  names: string[];
  extra: number;
  dark: boolean;
  ringOverride?: string;
}) {
  const ringColor = ringOverride || (dark ? THEME.colors.primary : THEME.colors.card);
  const circleBg = dark ? THEME.colors.background : '#1E2433';
  const circleText = dark ? THEME.colors.primary : THEME.colors.text;
  const extraBg = dark ? THEME.colors.background : 'rgba(255,255,255,0.1)';
  const extraText = dark ? THEME.colors.text : THEME.colors.textSecondary;

  return (
    <View style={styles.facepileRow}>
      {names.map((n, idx) => (
        <View
          key={`${n}-${idx}`}
          style={[
            styles.facepileCircle,
            {
              backgroundColor: circleBg,
              borderColor: ringColor,
              marginLeft: idx === 0 ? 0 : -6
            }
          ]}
        >
          <Text style={[styles.facepileText, { color: circleText }]}>{n}</Text>
        </View>
      ))}
      {extra > 0 && (
        <View
          style={[
            styles.facepileExtra,
            {
              backgroundColor: extraBg,
              borderColor: ringColor,
              marginLeft: names.length > 0 ? -6 : 0
            }
          ]}
        >
          <Text style={[styles.facepileText, { color: extraText }]}>+{extra}</Text>
        </View>
      )}
    </View>
  );
}

const CATEGORIES = ['Semua', 'Futsal', 'Badminton', 'Basket', 'MLBB', 'Valorant'];

const CATEGORY_EMPTY_ICONS: Record<string, string> = {
  Semua: '🏆',
  Futsal: '⚽',
  Badminton: '🏸',
  Basket: '🏀',
  MLBB: '🎮',
  Valorant: '🎯'
};

export default function ExploreScreen({ navigation }: Props) {
  const { user } = useAuthStore();
  const userProfile = useProfileStore((s) => s.profile);
  const fetchProfile = useProfileStore((s) => s.fetchProfile);
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const bentoCardWidth = (screenWidth - 40 - 10) / 2;

  const [avatarImageFailed, setAvatarImageFailed] = useState(false);

  const headerName =
    userProfile?.fullName ||
    user?.user_metadata?.full_name ||
    user?.email?.split('@')[0] ||
    'Pemain Mabar';
  const headerInitials = getInitials(headerName);
  const headerAvatarUrl = userProfile?.avatarUrl || null;

  useEffect(() => {
    setAvatarImageFailed(false);
  }, [headerAvatarUrl]);

  const [sessions, setSessions] = useState<ApiSession[]>([]);
  const [participantMap, setParticipantMap] = useState<Record<string, ParticipantSummary>>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortMode, setSortMode] = useState<'time' | 'nearest'>('time');
  const [userLocation, setUserLocation] = useState<UserCoordinates | null>(null);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [alertState, setAlertState] = useState<{
    visible: boolean;
    type: AlertType;
    title: string;
    message: string;
    primaryButtonText?: string;
    secondaryButtonText?: string;
    onPrimaryPress?: () => void;
  }>({
    visible: false,
    type: 'info',
    title: '',
    message: ''
  });

  const closeAlert = useCallback(() => {
    setAlertState((prev) => ({ ...prev, visible: false }));
  }, []);

  const showAlert = useCallback(
    (
      type: AlertType,
      title: string,
      message: string,
      options?: {
        primaryButtonText?: string;
        secondaryButtonText?: string;
        onPrimaryPress?: () => void;
      }
    ) => {
      setAlertState({
        visible: true,
        type,
        title,
        message,
        ...options
      });
    },
    []
  );

  const hasLoadedOnceRef = useRef(false);

  const fetchSessionsData = useCallback(async (isRefresh = false, silent = false) => {
    if (isRefresh) setIsRefreshing(true);
    else if (!silent) setIsLoading(true);
    setErrorMessage(null);

    try {
      const data = await api.getSessions();
      const safeData = Array.isArray(data) ? data : [];
      setSessions(safeData);

      if (safeData.length > 0) {
        const sessionIds = safeData.map((s) => s.id);
        let partsData: any[] | null = null;
        const { data: parts, error: partErr } = await supabase
          .from('session_participants')
          .select('session_id, profiles:user_id(full_name)')
          .in('session_id', sessionIds)
          .neq('attendance_status', 'CANCELLED')
          .order('slot_number', { ascending: true });

        if (!partErr && parts) {
          partsData = parts;
        } else {
          if (partErr) {
            console.warn('[ExploreScreen] Fallback query participant count:', partErr.message);
          }
          const { data: simpleParts } = await supabase
            .from('session_participants')
            .select('session_id')
            .in('session_id', sessionIds)
            .neq('attendance_status', 'CANCELLED');
          partsData = simpleParts || null;
        }

        if (partsData) {
          const map: Record<string, ParticipantSummary> = {};
          partsData.forEach((p: any) => {
            if (!map[p.session_id]) {
              map[p.session_id] = { count: 0, avatars: [] };
            }
            map[p.session_id].count += 1;
            const pProfile = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
            const initials = getInitials(pProfile?.full_name || 'PM');
            if (map[p.session_id].avatars.length < 3) {
              map[p.session_id].avatars.push(initials);
            }
          });
          setParticipantMap(map);
        }
      } else {
        setParticipantMap({});
      }
      hasLoadedOnceRef.current = true;
    } catch (err: any) {
      console.warn('[ExploreScreen] Gagal memuat sesi live dari API:', err);
      if (!silent) {
        setErrorMessage(
          getFriendlyErrorMessage(err, 'Gagal memuat daftar sesi. Silakan coba lagi.')
        );
        if (!isRefresh) {
          setSessions([]);
        }
      }
    } finally {
      if (!silent) setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchProfile(user);
    fetchSessionsData();
  }, [user, fetchProfile, fetchSessionsData]);

  useFocusEffect(
    useCallback(() => {
      if (hasLoadedOnceRef.current) {
        void fetchProfile(user);
        fetchSessionsData(false, true);
      }
    }, [user, fetchProfile, fetchSessionsData])
  );

  useEffect(() => {
    const channelName = `explore-live-updates-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions' }, () => {
        fetchSessionsData(false, true);
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'session_participants' },
        () => {
          fetchSessionsData(false, true);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchSessionsData]);

  const activeSessions = useMemo(() => {
    return sessions.filter((s) => s.status !== 'CANCELLED' && s.status !== 'COMPLETED');
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return activeSessions.filter((s) => {
      const matchesCat =
        selectedCategory === 'Semua' ||
        Boolean(
          s.activity_type &&
            s.activity_type.toLowerCase().includes(selectedCategory.toLowerCase())
        );

      const venueName = s.venues?.name || s.custom_location || '';
      const venueAddress = s.venues?.address || '';
      const hostName = s.profiles?.full_name || '';
      const matchesSearch =
        !q ||
        (s.title || '').toLowerCase().includes(q) ||
        (s.activity_type || '').toLowerCase().includes(q) ||
        venueName.toLowerCase().includes(q) ||
        venueAddress.toLowerCase().includes(q) ||
        hostName.toLowerCase().includes(q);

      return matchesCat && matchesSearch;
    });
  }, [activeSessions, selectedCategory, searchQuery]);

  const getSlotStats = useCallback(
    (s: ApiSession) => {
      const total = s.max_slots || 10;
      const summary = participantMap[s.id];
      const filled = Math.min(total, summary?.count || 1);
      const remaining = Math.max(0, total - filled);
      const hostInitials = getInitials(s.profiles?.full_name || 'Host');
      const rawAvatars = summary?.avatars?.length ? summary.avatars : [hostInitials];
      const extra = Math.max(0, filled - rawAvatars.length);
      return { total, filled, remaining, avatars: rawAvatars, extra };
    },
    [participantMap]
  );

  const handleSelectSortMode = useCallback(
    async (mode: 'time' | 'nearest') => {
      if (mode === 'time') {
        setSortMode('time');
        return;
      }

      if (userLocation) {
        setSortMode('nearest');
        return;
      }

      if (isLocating) return;
      setIsLocating(true);
      const result = await requestUserLocation();
      setIsLocating(false);

      if (result.status === 'granted') {
        setUserLocation(result.coords);
        setSortMode('nearest');
        return;
      }

      if (result.status === 'denied') {
        showAlert('warning', 'Izin Lokasi Diperlukan', result.message, {
          primaryButtonText: 'Buka Pengaturan',
          onPrimaryPress: () => {
            closeAlert();
            void Linking.openSettings();
          },
          secondaryButtonText: 'Tutup'
        });
        return;
      }

      if (result.servicesDisabled) {
        showAlert('warning', 'GPS Perangkat Mati', result.message, {
          primaryButtonText: 'Buka Pengaturan GPS',
          onPrimaryPress: () => {
            closeAlert();
            void openDeviceLocationSettings();
          },
          secondaryButtonText: 'Tutup'
        });
        return;
      }

      showAlert('info', 'Lokasi Tidak Tersedia', result.message);
    },
    [userLocation, isLocating, showAlert, closeAlert]
  );

  const getSessionDistanceKm = useCallback(
    (s: ApiSession): number | null => {
      if (!userLocation) return null;
      const lat = s.venues?.latitude;
      const lng = s.venues?.longitude;
      if (typeof lat !== 'number' || typeof lng !== 'number') return null;
      return calculateDistanceKm(userLocation.latitude, userLocation.longitude, lat, lng);
    },
    [userLocation]
  );

  const compareSessions = useCallback(
    (a: ApiSession, b: ApiSession): number => {
      const q = searchQuery.toLowerCase().trim();
      if (q) {
        const getRank = (s: ApiSession) => {
          const title = (s.title || '').toLowerCase();
          const act = (s.activity_type || '').toLowerCase();
          return act.includes(q) || title.includes(q) ? 0 : 1;
        };
        const rankDiff = getRank(a) - getRank(b);
        if (rankDiff !== 0) return rankDiff;
      }

      if (sortMode === 'nearest' && userLocation) {
        const distA = getSessionDistanceKm(a) ?? Number.POSITIVE_INFINITY;
        const distB = getSessionDistanceKm(b) ?? Number.POSITIVE_INFINITY;
        if (distA !== distB) return distA - distB;
      }

      return new Date(a.start_time).getTime() - new Date(b.start_time).getTime();
    },
    [searchQuery, sortMode, userLocation, getSessionDistanceKm]
  );

  // Hero "Hampir Penuh": sesi OPEN dengan sisa <= 2 pemain (urut terhampir penuh -> terdekat jika lokasi tersedia -> waktu mulai)
  const urgentSessions = useMemo(() => {
    const list = filteredSessions.filter((s) => {
      const { remaining } = getSlotStats(s);
      return s.status === 'OPEN' && remaining > 0 && remaining <= 2;
    });
    return [...list].sort((a, b) => {
      const remDiff = getSlotStats(a).remaining - getSlotStats(b).remaining;
      if (remDiff !== 0) return remDiff;

      if (userLocation) {
        const distA = getSessionDistanceKm(a) ?? Number.POSITIVE_INFINITY;
        const distB = getSessionDistanceKm(b) ?? Number.POSITIVE_INFINITY;
        if (distA !== distB) return distA - distB;
      }

      return new Date(a.start_time).getTime() - new Date(b.start_time).getTime();
    });
  }, [filteredSessions, getSlotStats, userLocation, getSessionDistanceKm]);

  // Split "Hari Ini" vs "Besok / Mendatang"
  const { todaySessions, upcomingSessions } = useMemo(() => {
    const now = new Date();
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const today: ApiSession[] = [];
    const upcoming: ApiSession[] = [];

    filteredSessions.forEach((s) => {
      const start = new Date(s.start_time);
      if (isNaN(start.getTime()) || isSameCalendarDay(start, now)) {
        today.push(s);
      } else if (start > endOfToday) {
        upcoming.push(s);
      } else {
        // Sesi OPEN dari tanggal sebelumnya tetap ditampilkan di Hari Ini agar tidak hilang saat testing
        today.push(s);
      }
    });

    today.sort(compareSessions);
    upcoming.sort(compareSessions);

    return { todaySessions: today, upcomingSessions: upcoming };
  }, [filteredSessions, compareSessions]);

  const handleOpenLobby = (session: ApiSession) => {
    navigation.navigate('Lobby', {
      sessionId: session.id,
      sessionTitle: session.title
    });
  };

  const renderSortSegment = () => (
    <View style={styles.sortSegment}>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => void handleSelectSortMode('time')}
        style={[styles.sortOptionBtn, sortMode === 'time' && styles.sortOptionBtnActive]}
        accessibilityRole="button"
        accessibilityState={{ selected: sortMode === 'time' }}
        accessibilityLabel="Urutkan berdasarkan waktu"
      >
        <Text
          style={[
            styles.sortOptionText,
            sortMode === 'time' && styles.sortOptionTextActive
          ]}
        >
          Waktu
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => void handleSelectSortMode('nearest')}
        disabled={isLocating}
        style={[styles.sortOptionBtn, sortMode === 'nearest' && styles.sortOptionBtnActive]}
        accessibilityRole="button"
        accessibilityState={{ selected: sortMode === 'nearest' }}
        accessibilityLabel="Urutkan berdasarkan lokasi terdekat"
      >
        <Text
          style={[
            styles.sortOptionText,
            sortMode === 'nearest' && styles.sortOptionTextActive
          ]}
        >
          {isLocating ? 'Mencari...' : 'Terdekat'}
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* 1. GROUNDED 1-ROW NATIVE MOBILE TOP BAR + COLLAPSIBLE SEARCH */}
      <View style={styles.topBarWrapper}>
        <View style={styles.topBarRow}>
          <View style={styles.topBarLeft}>
            <MainBarengLogo compact />
          </View>

          {/* Right: Search Toggle + Shield Score + Avatar */}
          <View style={styles.topBarRight}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                setSearchOpen((prev) => {
                  if (prev) setSearchQuery('');
                  return !prev;
                });
              }}
              style={styles.searchToggleBtn}
              accessibilityLabel="Cari Sesi"
            >
              <SearchIcon
                color={searchOpen ? THEME.colors.primary : THEME.colors.textMuted}
                size={17}
              />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.navigate('Profile')}
              style={styles.avatarCircle}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Buka profil saya"
            >
              {headerAvatarUrl && !avatarImageFailed ? (
                <Image
                  source={{ uri: headerAvatarUrl }}
                  style={styles.avatarImage}
                  onError={() => setAvatarImageFailed(true)}
                />
              ) : (
                <Text style={styles.avatarText}>{headerInitials}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {searchOpen && (
          <View style={styles.collapsibleSearchBox}>
            <SearchIcon color={THEME.colors.primary} size={15} />
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Cari futsal, lapangan, atau lokasi..."
              placeholderTextColor={THEME.colors.textMuted}
              autoFocus
            />
            <TouchableOpacity
              onPress={() => {
                if (searchQuery.length > 0) {
                  setSearchQuery('');
                } else {
                  setSearchOpen(false);
                }
              }}
              hitSlop={8}
              accessibilityLabel={searchQuery.length > 0 ? 'Hapus pencarian' : 'Tutup pencarian'}
            >
              <CloseIcon color={THEME.colors.textMuted} size={14} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* 2. SCULPTURAL CATEGORY CHIPS (Locked Height 44px, Text Only) */}
      <View style={styles.categoryBarWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.horizontalScrollFix}
          contentContainerStyle={styles.categoryScroll}
        >
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                activeOpacity={0.8}
                onPress={() => setSelectedCategory(cat)}
                style={[styles.categoryChip, active && styles.categoryChipActive]}
              >
                <Text style={[styles.categoryChipText, active && styles.categoryChipTextActive]}>
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        style={styles.container}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: Math.max(insets.bottom + 28, 44) }
        ]}
        data={isLoading || errorMessage ? [] : todaySessions}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              void fetchProfile(user, { force: true });
              fetchSessionsData(true);
            }}
            tintColor={THEME.colors.primary}
            colors={[THEME.colors.primary]}
          />
        }
        ListHeaderComponent={
          !isLoading && !errorMessage && filteredSessions.length > 0 ? (
            <>
              {/* 3. SECTION 1: "HAMPIR PENUH" — HORIZONTAL HERO POSTERS */}
              {urgentSessions.length > 0 && (
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeaderRow}>
                    <View style={styles.sectionTitleWithDot}>
                      <View style={styles.voltDot} />
                      <Text style={styles.sectionHeading}>Hampir Penuh</Text>
                    </View>
                  </View>

                  <View style={styles.heroCarouselWrapper}>
                    <FlatList
                      horizontal
                      data={urgentSessions}
                      keyExtractor={(item) => item.id}
                      showsHorizontalScrollIndicator={false}
                      style={styles.horizontalScrollFix}
                      contentContainerStyle={styles.heroCarouselContent}
                      initialNumToRender={4}
                      removeClippedSubviews={false}
                      getItemLayout={(_, index) => ({
                        length: 302,
                        offset: 302 * index,
                        index
                      })}
                      renderItem={({ item: s }) => {
                    const sport = getSportLabel(s.activity_type);
                    const format = getFormatLabel(s.activity_type, s.max_slots);
                    const timeStr = formatTimeHHMM(s.start_time);
                    const venue = s.venues?.name || s.custom_location || 'Venue Mabar';
                    const distKm = getSessionDistanceKm(s);
                    const distLabel = distKm !== null ? formatDistance(distKm) : '';
                    const stats = getSlotStats(s);
                    const price = formatSessionPrice(s.estimated_cost_total, stats.total);

                    return (
                      <TouchableOpacity
                        key={s.id}
                        activeOpacity={0.9}
                        onPress={() => handleOpenLobby(s)}
                        style={[styles.heroCard, styles.heroCardVolt]}
                      >
                        <SportWatermark sport={sport} dark />

                        <Text
                          style={[
                            styles.heroGhostFormat,
                            { color: 'rgba(10,11,14,0.06)' }
                          ]}
                        >
                          {format}
                        </Text>

                        {/* Top Rail */}
                        <View style={styles.heroTopRail}>
                          <Text
                            style={[
                              styles.heroSportMeta,
                              { color: THEME.colors.textOnPrimary }
                            ]}
                          >
                            {sport.toUpperCase()} {format}
                          </Text>
                          <Text
                            style={[
                              styles.heroUrgencyText,
                              { color: 'rgba(10,11,14,0.8)' }
                            ]}
                          >
                            Kurang {stats.remaining} pemain
                          </Text>
                        </View>

                        {/* Solid 36px Kickoff Time + Title + Venue */}
                        <View style={styles.heroMiddle}>
                          <Text
                            style={[
                              styles.heroKickoff,
                              { color: THEME.colors.textOnPrimary }
                            ]}
                          >
                            {timeStr}
                          </Text>
                          <Text
                            numberOfLines={2}
                            style={[
                              styles.heroTitle,
                              { color: THEME.colors.textOnPrimary }
                            ]}
                          >
                            {s.title}
                          </Text>
                          <View style={styles.heroVenueRow}>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.heroVenue,
                                { color: 'rgba(10,11,14,0.75)' }
                              ]}
                            >
                              {venue}
                            </Text>
                            {distLabel ? (
                              <View style={styles.heroDistPill}>
                                <Text style={styles.heroDistText}>{distLabel}</Text>
                              </View>
                            ) : null}
                          </View>
                        </View>

                        {/* Swiss 3-Col Grid */}
                        <View
                          style={[
                            styles.heroGrid,
                            { borderTopColor: 'rgba(10,11,14,0.15)' }
                          ]}
                        >
                          <View style={styles.heroGridCol}>
                            <Text
                              style={[
                                styles.heroGridLabel,
                                { color: 'rgba(10,11,14,0.6)' }
                              ]}
                            >
                              MIN. SKOR
                            </Text>
                            <Text
                              style={[
                                styles.heroGridValue,
                                { color: THEME.colors.textOnPrimary }
                              ]}
                            >
                              {s.min_credit_score ?? 70}+
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.heroGridColMid,
                              { borderColor: 'rgba(10,11,14,0.15)' }
                            ]}
                          >
                            <Text
                              style={[
                                styles.heroGridLabel,
                                { color: 'rgba(10,11,14,0.6)' }
                              ]}
                            >
                              PEMAIN
                            </Text>
                            <Text
                              style={[
                                styles.heroGridValue,
                                { color: THEME.colors.textOnPrimary }
                              ]}
                            >
                              {String(stats.filled).padStart(2, '0')}
                              <Text
                                style={[
                                  styles.heroGridSubValue,
                                  { color: 'rgba(10,11,14,0.7)' }
                                ]}
                              >
                                /{stats.total}
                              </Text>
                            </Text>
                          </View>

                          <View style={styles.heroGridColRight}>
                            <Text
                              style={[
                                styles.heroGridLabel,
                                { color: 'rgba(10,11,14,0.6)' }
                              ]}
                            >
                              PATUNGAN
                            </Text>
                            <Text
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.8}
                              style={[
                                styles.heroGridValue,
                                { color: THEME.colors.textOnPrimary }
                              ]}
                            >
                              {price.label}
                            </Text>
                          </View>
                        </View>

                        {/* Bottom Row: Facepile + Circular Arrow */}
                        <View
                          style={[
                            styles.heroBottomRow,
                            { borderTopColor: 'rgba(10,11,14,0.15)' }
                          ]}
                        >
                          <AvatarFacepile
                            names={stats.avatars}
                            extra={stats.extra}
                            dark
                          />

                          <View
                            style={[
                              styles.heroArrowBtn,
                              { backgroundColor: THEME.colors.background }
                            ]}
                          >
                            <ArrowRightIcon
                              color={THEME.colors.primary}
                              size={16}
                            />
                          </View>
                        </View>
                      </TouchableOpacity>
                        );
                      }}
                    />
                  </View>
                </View>
              )}

              {/* 4. SECTION 2: "HARI INI" — HEADER */}
              {todaySessions.length > 0 && (
                <View style={styles.paddedSectionHeader}>
                  <View style={styles.sectionHeaderNoPad}>
                    <Text style={styles.sectionHeading}>Hari Ini</Text>
                    {renderSortSegment()}
                  </View>
                </View>
              )}
            </>
          ) : undefined
        }
        ListEmptyComponent={
          isLoading && !isRefreshing ? (
            <SkeletonGroup label="Memuat sesi mabar...">
              <View style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <SkeletonBox width={128} height={18} />
                </View>
                <View style={styles.heroCarouselContent}>
                  <View style={[styles.heroCard, styles.heroCardDark]}>
                    <View style={styles.heroTopRail}>
                      <SkeletonBox width={110} height={11} />
                      <SkeletonBox width={64} height={12} />
                    </View>
                    <View style={styles.heroMiddle}>
                      <SkeletonBox width={96} height={34} />
                      <SkeletonBox width="82%" height={18} style={{ marginTop: 8 }} />
                      <SkeletonBox width="56%" height={12} style={{ marginTop: 6 }} />
                    </View>
                    <View
                      style={[
                        styles.heroGrid,
                        { borderTopColor: 'rgba(255,255,255,0.08)' }
                      ]}
                    >
                      {[0, 1, 2].map((col) => (
                        <View key={col} style={styles.heroGridCol}>
                          <SkeletonBox width={54} height={10} />
                          <SkeletonBox width={42} height={14} style={{ marginTop: 5 }} />
                        </View>
                      ))}
                    </View>
                    <View
                      style={[
                        styles.heroBottomRow,
                        { borderTopColor: 'rgba(255,255,255,0.08)' }
                      ]}
                    >
                      <View style={styles.facepileRow}>
                        <SkeletonCircle size={28} />
                        <SkeletonCircle size={28} style={{ marginLeft: -6 }} />
                        <SkeletonCircle size={28} style={{ marginLeft: -6 }} />
                      </View>
                      <SkeletonCircle size={40} />
                    </View>
                  </View>
                </View>
              </View>

              <View style={styles.paddedSectionHeader}>
                <View style={styles.sectionHeaderNoPad}>
                  <SkeletonBox width={92} height={18} />
                  <SkeletonBox width={116} height={26} borderRadius={8} />
                </View>
              </View>

              {[0, 1, 2].map((idx) => (
                <View key={idx} style={styles.todayItemWrapper}>
                  <View style={styles.todayCard}>
                    <View style={styles.todayTopRow}>
                      <SkeletonBox width={86} height={26} />
                      <SkeletonBox width={94} height={11} />
                    </View>
                    <SkeletonBox width="78%" height={16} style={{ marginTop: 10 }} />
                    <SkeletonBox width="52%" height={12} style={{ marginTop: 6 }} />
                    <SkeletonBox width="100%" height={4} borderRadius={999} style={{ marginTop: 14 }} />
                    <View style={styles.todayBottomRow}>
                      <View style={styles.todayBottomLeft}>
                        <SkeletonCircle size={24} />
                        <SkeletonBox width={82} height={12} />
                      </View>
                      <SkeletonBox width={56} height={15} />
                    </View>
                  </View>
                </View>
              ))}
            </SkeletonGroup>
          ) : errorMessage ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>Gagal Memuat Sesi</Text>
              <Text style={styles.emptySubtitle}>{errorMessage}</Text>
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.emptyBtn}
                onPress={() => fetchSessionsData()}
              >
                <Text style={styles.emptyBtnText}>Coba Lagi</Text>
              </TouchableOpacity>
            </View>
          ) : filteredSessions.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>{CATEGORY_EMPTY_ICONS[selectedCategory] || '🏆'}</Text>
              <Text style={styles.emptyTitle}>Belum Ada Sesi Tersedia</Text>
              <Text style={styles.emptySubtitle}>
                Tidak ditemukan sesi untuk kategori "{selectedCategory}". Coba ubah filter atau buat sesi mabar baru!
              </Text>
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.emptyBtn}
                onPress={() => navigation.navigate('Create')}
              >
                <Text style={styles.emptyBtnText}>+ Buat Sesi Baru</Text>
              </TouchableOpacity>
            </View>
          ) : undefined
        }
        renderItem={({ item: s }) => {
          const sport = getSportLabel(s.activity_type);
          const format = getFormatLabel(s.activity_type, s.max_slots);
          const timeStr = formatTimeHHMM(s.start_time);
          const venue = s.venues?.name || s.custom_location || 'Venue Mabar';
          const distKm = sortMode === 'nearest' ? getSessionDistanceKm(s) : null;
          const distLabel = distKm !== null ? formatDistance(distKm) : '';
          const stats = getSlotStats(s);
          const price = formatSessionPrice(s.estimated_cost_total, stats.total);
          const isLastPlayer = stats.remaining === 1;
          const st = getSportTheme(s.activity_type);
          const pipCount = Math.min(stats.total, 14);
          const filledPips =
            stats.total <= 14
              ? stats.filled
              : Math.round((stats.filled / Math.max(stats.total, 1)) * pipCount);

          return (
            <View style={styles.todayItemWrapper}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => handleOpenLobby(s)}
                style={styles.todayCard}
              >
                {/* Top Row: Solid 26px Time + WIB | Colored Sport · Format */}
                <View style={styles.todayTopRow}>
                  <View style={styles.todayTimeWrap}>
                    <Text style={styles.todayTimeText}>{timeStr}</Text>
                    <Text style={styles.todayWibText}>WIB</Text>
                  </View>
                  <Text style={[styles.todaySportMeta, { color: st.textHex }]}>
                    {sport.toUpperCase()} · {format}
                  </Text>
                </View>

                {/* Middle: Full-width Title & Colored Pin Venue */}
                <Text style={styles.todayTitle}>{s.title}</Text>
                <View style={styles.todayVenueRow}>
                  <MapPinIcon color={st.hex} size={12} />
                  <Text numberOfLines={1} style={styles.todayVenueText}>
                    {venue}
                  </Text>
                  {distLabel ? (
                    <View style={styles.todayDistPill}>
                      <Text style={styles.todayDistText}>{distLabel}</Text>
                    </View>
                  ) : null}
                </View>

                {/* Segmented Sport-Colored Quota Pips */}
                <View style={styles.todayPipsRow}>
                  {Array.from({ length: pipCount }, (_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.todayPip,
                        {
                          backgroundColor:
                            i < filledPips ? st.hex : 'rgba(255,255,255,0.09)'
                        }
                      ]}
                    />
                  ))}
                </View>

                {/* Bottom Row: Facepile + Player Status | Price */}
                <View style={styles.todayBottomRow}>
                  <View style={styles.todayBottomLeft}>
                    <AvatarFacepile
                      names={stats.avatars}
                      extra={stats.extra}
                      dark={false}
                      ringOverride="#171A24"
                    />
                    <Text style={styles.todayPlayerStatus}>
                      {isLastPlayer ? (
                        <>
                          {stats.filled}/{stats.total} ·{' '}
                          <Text style={[styles.kurangSatuHighlight, { color: st.textHex }]}>
                            kurang 1
                          </Text>
                        </>
                      ) : (
                        `${stats.filled}/${stats.total} pemain`
                      )}
                    </Text>
                  </View>

                  <View>
                    {price.isFree ? (
                      <Text style={[styles.todayPriceFree, { color: st.textHex }]}>
                        Gratis
                      </Text>
                    ) : (
                      <Text numberOfLines={1} style={styles.todayPriceNum}>{price.label}</Text>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            </View>
          );
        }}
        ListFooterComponent={
          !isLoading && !errorMessage && upcomingSessions.length > 0 ? (
            <View style={styles.paddedSection}>
              <View style={styles.sectionHeaderNoPad}>
                <Text style={styles.sectionHeading}>Besok</Text>
                {renderSortSegment()}
              </View>

              <View style={styles.bentoGrid}>
                {upcomingSessions.map((s) => {
                  const sport = getSportLabel(s.activity_type);
                  const timeStr = formatTimeHHMM(s.start_time);
                  const venue = s.venues?.name || s.custom_location || 'Venue Mabar';
                  const distKm = sortMode === 'nearest' ? getSessionDistanceKm(s) : null;
                  const distLabel = distKm !== null ? formatDistance(distKm) : '';
                  const stats = getSlotStats(s);
                  const price = formatSessionPrice(s.estimated_cost_total, stats.total);
                  const st = getSportTheme(s.activity_type);

                  return (
                    <TouchableOpacity
                      key={s.id}
                      activeOpacity={0.88}
                      onPress={() => handleOpenLobby(s)}
                      style={[styles.bentoCard, { width: bentoCardWidth }]}
                    >
                      <View>
                        <View style={styles.bentoTopRow}>
                          <Text
                            numberOfLines={1}
                            style={[styles.bentoSport, { color: st.textHex }]}
                          >
                            {sport.toUpperCase()}
                          </Text>
                          <Text style={styles.bentoTime}>{timeStr}</Text>
                        </View>

                        <Text numberOfLines={2} style={styles.bentoTitle}>
                          {s.title}
                        </Text>
                        <Text numberOfLines={1} style={styles.bentoVenue}>
                          {venue}
                          {distLabel ? (
                            <Text style={styles.bentoDistText}> · {distLabel}</Text>
                          ) : null}
                        </Text>
                      </View>

                      <View style={styles.bentoBottomRow}>
                        <Text numberOfLines={1} style={styles.bentoPlayers}>
                          {stats.filled}/{stats.total} pemain
                        </Text>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.8}
                          style={[
                            styles.bentoPrice,
                            price.isFree && { color: st.textHex }
                          ]}
                        >
                          {price.label}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : undefined
        }
      />
      <CustomAlertModal
        visible={alertState.visible}
        type={alertState.type}
        title={alertState.title}
        message={alertState.message}
        primaryButtonText={alertState.primaryButtonText}
        secondaryButtonText={alertState.secondaryButtonText}
        onPrimaryPress={alertState.onPrimaryPress ?? closeAlert}
        onClose={closeAlert}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.background
  },
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background
  },
  contentContainer: {
    paddingBottom: 32
  },

  // 1. Grounded 1-Row Native Top Bar
  topBarWrapper: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 8
  },
  topBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  topBarLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center'
  },
  sortSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: 999,
    padding: 2,
    gap: 2
  },
  sortOptionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999
  },
  sortOptionBtnActive: {
    backgroundColor: THEME.colors.primary
  },
  sortOptionText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  sortOptionTextActive: {
    color: THEME.colors.textOnPrimary
  },
  topBarRight: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  searchToggleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center'
  },
  searchToggleBtnActive: {
    backgroundColor: THEME.colors.primary
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#181C26',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  avatarImage: {
    width: '100%',
    height: '100%'
  },
  avatarText: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 11,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  collapsibleSearchBox: {
    marginTop: 12,
    marginBottom: 4,
    backgroundColor: '#141720',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(213, 255, 64, 0.4)'
  },
  searchInput: {
    flex: 1,
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 13,
    color: THEME.colors.text,
    paddingVertical: 0,
    includeFontPadding: false
  },

  // 2. Category Chips
  categoryBarWrapper: {
    height: 44,
    justifyContent: 'center'
  },
  horizontalScrollFix: {
    flexGrow: 0,
    flexShrink: 0
  },
  categoryScroll: {
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#151821',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.04)'
  },
  categoryChipActive: {
    backgroundColor: THEME.colors.text,
    borderColor: THEME.colors.text
  },
  categoryChipText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  categoryChipTextActive: {
    color: THEME.colors.textOnPrimary
  },

  // Empty State
  emptyContainer: {
    marginHorizontal: 20,
    marginTop: 20,
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 12,
    includeFontPadding: false
  },
  emptyTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 16,
    color: THEME.colors.text,
    marginBottom: 6,
    includeFontPadding: false
  },
  emptySubtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
    includeFontPadding: false
  },
  emptyBtn: {
    backgroundColor: THEME.colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: THEME.radius.md
  },
  emptyBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.textOnPrimary,
    includeFontPadding: false
  },

  // Section Headers
  sectionBlock: {
    paddingTop: 20
  },
  paddedSection: {
    paddingHorizontal: 20,
    paddingTop: 26
  },
  paddedSectionHeader: {
    paddingHorizontal: 20,
    paddingTop: 26
  },
  todayItemWrapper: {
    paddingHorizontal: 20,
    marginBottom: 12
  },
  sectionHeaderRow: {
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 12
  },
  sectionHeaderNoPad: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 12
  },
  sectionTitleWithDot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  voltDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: THEME.colors.primary
  },
  sectionHeading: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 17,
    color: THEME.colors.text,
    letterSpacing: -0.3,
    includeFontPadding: false
  },
  sectionActionLink: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  sectionCountMeta: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 12,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },

  // 3. Hero Carousel ("Hampir Penuh")
  heroCarouselWrapper: {
    height: 282
  },
  heroCarouselContent: {
    paddingHorizontal: 20,
    paddingBottom: 6,
    gap: 12
  },
  heroCard: {
    width: 290,
    height: 276,
    borderRadius: 24,
    padding: 20,
    overflow: 'hidden',
    justifyContent: 'space-between'
  },
  heroCardVolt: {
    backgroundColor: THEME.colors.primary
  },
  heroCardDark: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)'
  },
  sportWatermark: {
    position: 'absolute',
    right: -24,
    top: -24,
    opacity: 0.7
  },
  heroGhostFormat: {
    position: 'absolute',
    right: -10,
    top: -8,
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 96,
    letterSpacing: -4,
    includeFontPadding: false
  },
  heroTopRail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 8
  },
  heroSportMeta: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 11,
    letterSpacing: 1,
    includeFontPadding: false
  },
  heroUrgencyText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12,
    includeFontPadding: false
  },
  heroMiddle: {
    marginVertical: 4
  },
  heroKickoff: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 36,
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  heroTitle: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 17,
    lineHeight: 22,
    marginTop: 4,
    includeFontPadding: false
  },
  heroVenueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3
  },
  heroVenue: {
    flexShrink: 1,
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 12,
    includeFontPadding: false
  },
  heroDistPill: {
    backgroundColor: 'rgba(10, 11, 14, 0.14)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999
  },
  heroDistText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.textOnPrimary,
    includeFontPadding: false
  },
  heroGrid: {
    flexDirection: 'row',
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: 1
  },
  heroGridCol: {
    flex: 1
  },
  heroGridColMid: {
    flex: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: 8
  },
  heroGridColRight: {
    flex: 1,
    paddingLeft: 8
  },
  heroGridLabel: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 10,
    letterSpacing: 0.6,
    includeFontPadding: false
  },
  heroGridValue: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 13,
    marginTop: 3,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  heroGridSubValue: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 10,
    includeFontPadding: false
  },
  heroBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    marginTop: 10,
    borderTopWidth: 1
  },
  heroArrowBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },

  // Facepile
  facepileRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  facepileCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  facepileExtra: {
    height: 28,
    paddingHorizontal: 7,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  facepileText: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 10,
    includeFontPadding: false
  },

  // 4. "Hari Ini" Full-Width Cards (C Biasa)
  todayCardsList: {
    gap: 12
  },
  todayCard: {
    backgroundColor: '#171A24',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    overflow: 'hidden'
  },
  todayTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  todayTimeWrap: {
    flexDirection: 'row',
    alignItems: 'baseline'
  },
  todayTimeText: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 26,
    color: THEME.colors.text,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  todayWibText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11,
    color: THEME.colors.textMuted,
    marginLeft: 6,
    includeFontPadding: false
  },
  todaySportMeta: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 11,
    letterSpacing: 0.8,
    includeFontPadding: false
  },
  todayTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 15,
    color: THEME.colors.text,
    lineHeight: 20,
    marginTop: 10,
    includeFontPadding: false
  },
  todayVenueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4
  },
  todayVenueText: {
    flex: 1,
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: '#B8C0CE',
    includeFontPadding: false
  },
  todayDistPill: {
    backgroundColor: 'rgba(213, 255, 64, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(213, 255, 64, 0.28)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999
  },
  todayDistText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  todayPipsRow: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 12
  },
  todayPip: {
    flex: 1,
    height: 4,
    borderRadius: 999
  },
  todayBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    marginTop: 10
  },
  todayBottomLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  todayPlayerStatus: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  kurangSatuHighlight: {
    fontFamily: THEME.typography.fonts.bold
  },
  todayPriceNum: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 15,
    color: THEME.colors.text,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  todayPriceFree: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 15,
    includeFontPadding: false
  },

  // 5. "Besok" 2-Column Bento Grid (C Biasa)
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  bentoCard: {
    backgroundColor: '#171A24',
    borderRadius: 16,
    padding: 14,
    minHeight: 156,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    justifyContent: 'space-between',
    overflow: 'hidden'
  },
  bentoTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 6
  },
  bentoSport: {
    flex: 1,
    flexShrink: 1,
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 9.5,
    letterSpacing: 0.4,
    includeFontPadding: false
  },
  bentoTime: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 15,
    color: THEME.colors.text,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
    includeFontPadding: false
  },
  bentoTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.text,
    lineHeight: 18,
    marginTop: 8,
    includeFontPadding: false
  },
  bentoVenue: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textMuted,
    marginTop: 4,
    includeFontPadding: false
  },
  bentoDistText: {
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.primary
  },
  bentoBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    paddingTop: 10,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)'
  },
  bentoPlayers: {
    flex: 1,
    flexShrink: 1,
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 10,
    color: THEME.colors.textSecondary,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  bentoPrice: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 12.5,
    color: THEME.colors.text,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
    includeFontPadding: false
  }
});
