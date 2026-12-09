import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  TextInput,
  Pressable,
  Modal,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Keyboard,
  Platform,
  useWindowDimensions
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { THEME } from '../theme';
import { MainTabParamList } from '../navigation/types';
import BentoCard from '../components/BentoCard';
import CustomAlertModal, { AlertType } from '../components/CustomAlertModal';
import { SkeletonBox, SkeletonGroup } from '../components/Skeleton';
import { api, ApiVenue } from '../services/api';
import { supabase } from '../services/supabase';
import { formatPriceK } from '../utils/sessionPricing';
import {
  ALL_VENUE_AREAS,
  buildVenueAreaOptions,
  extractVenueArea
} from '../utils/venueAreas';
import {
  calculateDistanceKm,
  formatDistance,
  openDeviceLocationSettings,
  requestUserLocation,
  UserCoordinates
} from '../services/location';

type Props = BottomTabScreenProps<MainTabParamList, 'Venues'>;

const SPORT_FILTERS = ['Semua', 'Futsal', 'Badminton', 'Basket'] as const;
const FACILITY_PREVIEW_COUNT = 3;

function formatHourlyPrice(min: number, max: number): string | null {
  if (!min && !max) return null;
  const price = formatPriceK(min);
  return max > min ? `${price}–${formatPriceK(max)}` : price;
}

function getSportLabel(activities: string[]): string {
  if (activities.length === 0) return 'Multi-Sport';
  return activities.map((activity) => {
    const name = activity.toLowerCase();
    if (name.includes('futsal')) return 'Futsal';
    if (name.includes('badminton')) return 'Badminton';
    if (name.includes('basket')) return 'Basket';
    if (name.includes('mini_soccer')) return 'Mini Soccer';
    return activity.toUpperCase();
  }).join(' & ');
}

function getFacilities(activities: string[]): string[] {
  const common = ['Parkir', 'Kantin', 'Ruang ganti'];
  const sports = activities.map((activity) => activity.toLowerCase());
  if (sports.some((sport) => sport.includes('badminton'))) return [...common, 'Karpet standar BWF'];
  if (sports.some((sport) => sport.includes('futsal'))) return [...common, 'Lapangan vinyl'];
  if (sports.some((sport) => sport.includes('basket'))) return [...common, 'Ring standar FIBA'];
  return [...common, 'WiFi'];
}

const ICON_PATHS = {
  search: 'M16 16l4 4M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  close: 'm6 6 12 12M18 6 6 18',
  pin: 'M20 10c0 6-8 11-8 11s-8-5-8-11a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  verified: 'M12 2.5 15 4l3.4.6.6 3.4 1.5 3-1.5 3-.6 3.4-3.4.6-3 1.5-3-1.5-3.4-.6L5 14l-1.5-3L5 8l.6-3.4L9 4l3-1.5ZM8.5 11l2.5 2.5 4.5-4.5',
  star: 'm12 3 2.7 5.6 6.2.9-4.5 4.4 1 6.1-5.4-2.9L6.6 20l1-6.1-4.5-4.4 6.2-.9L12 3Z',
  arrow: 'M6 18 18 6M8 6h10v10',
  chat: 'M20.5 11.5a8.5 8.5 0 0 1-12.2 7.7L4 20.5l1.3-4.3A8.5 8.5 0 1 1 20.5 11.5Z',
  chevronDown: 'm6 9 6 6 6-6',
  check: 'M20 6 9 17l-5-5'
} as const;

function VenueIcon({ name, color = THEME.colors.textSecondary, size = 16 }: {
  name: keyof typeof ICON_PATHS;
  color?: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        d={ICON_PATHS[name]}
        fill={name === 'star' ? color : 'none'}
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const COURT_DETAILS = {
  futsal: <Circle cx={12} cy={8} r={3} />,
  badminton: <Path d="M6.5 2v12m11-12v12" />,
  basket: <Rect x={4} y={4} width={16} height={8} rx={4} />
};

function VenueCourt({ activities }: { activities: string[] }) {
  const sport = activities
    .map((activity) => activity.match(/futsal|soccer|badminton|basket/i)?.[0].toLowerCase())
    .find(Boolean);
  let detail: React.ReactNode = null;
  if (sport === 'badminton' || sport === 'basket') detail = COURT_DETAILS[sport];
  if (sport === 'futsal' || sport === 'soccer') detail = COURT_DETAILS.futsal;

  return (
    <View style={styles.sportMark} accessible={false}>
      <Svg width={24} height={16} viewBox="0 0 24 16" fill="none" stroke={THEME.colors.primary} strokeWidth={1.25}>
        <Rect x={1} y={2} width={22} height={12} rx={1.5} />
        <Line x1={12} y1={2} x2={12} y2={14} />
        {detail}
      </Svg>
    </View>
  );
}

export default function VenuesScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const compact = width <= 355;
  const listRef = useRef<FlatList<ApiVenue>>(null);
  const searchRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [venues, setVenues] = useState<ApiVenue[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedFilter, setSelectedFilter] = useState<(typeof SPORT_FILTERS)[number]>('Semua');
  const [selectedArea, setSelectedArea] = useState<string>(ALL_VENUE_AREAS);
  const [isAreaPickerOpen, setIsAreaPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [facilityDetails, setFacilityDetails] = useState<{ venue: string; items: string[] } | null>(null);
  const [userLocation, setUserLocation] = useState<UserCoordinates | null>(null);
  const [nearbyVenues, setNearbyVenues] = useState<ApiVenue[]>([]);
  const [sortByNearest, setSortByNearest] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isLoadingNearby, setIsLoadingNearby] = useState(false);

  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    type: AlertType;
    title: string;
    message: string;
    primaryButtonText?: string;
    onPrimaryPress?: () => void;
    secondaryButtonText?: string;
  }>({
    visible: false,
    type: 'info',
    title: '',
    message: ''
  });

  const showAlert = (
    type: AlertType,
    title: string,
    message: string,
    options?: {
      primaryButtonText?: string;
      onPrimaryPress?: () => void;
      secondaryButtonText?: string;
    }
  ) => {
    setAlertConfig({
      visible: true,
      type,
      title,
      message,
      primaryButtonText: options?.primaryButtonText,
      onPrimaryPress: options?.onPrimaryPress,
      secondaryButtonText: options?.secondaryButtonText
    });
  };

  const closeAlert = () => {
    setAlertConfig((prev) => ({ ...prev, visible: false }));
  };

  // 1. Fetch Venues from Real API
  const fetchVenues = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setErrorMessage(null);

    try {
      const data = await api.getVenues();
      setVenues(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.warn('[VenuesScreen] Gagal memuat venues dari API:', err);
      const raw = String(err?.message || '').toLowerCase();
      const friendlyMsg =
        raw.includes('fetch failed') ||
        raw.includes('network request failed') ||
        raw.includes('unknownhost') ||
        raw.includes('failed to fetch') ||
        raw.includes('timed out') ||
        raw.includes('network')
          ? 'Koneksi internet terputus atau server belum terjangkau. Pastikan jaringan aktif lalu coba lagi.'
          : 'Gagal memuat katalog venue. Silakan coba lagi.';
      setErrorMessage(friendlyMsg);
      if (!isRefresh) {
        setVenues([]);
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Inisialisasi awal
  useEffect(() => {
    fetchVenues();
  }, [fetchVenues]);

  // Real-time listener: dengarkan perubahan tabel venues di Supabase
  useEffect(() => {
    const channel = supabase
      .channel('venues-live-updates')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'venues' },
        () => {
          fetchVenues(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchVenues]);

  const combinedVenues = useMemo(() => {
    if (!sortByNearest || nearbyVenues.length === 0) return venues;
    const existingNames = new Set(venues.map((v) => v.name.trim().toLowerCase()));
    const uniqueNearby = nearbyVenues.filter(
      (nv) => !existingNames.has(nv.name.trim().toLowerCase())
    );
    return [...venues, ...uniqueNearby];
  }, [venues, nearbyVenues, sortByNearest]);

  const distanceById = useMemo(() => {
    const map = new Map<string, number>();
    if (!userLocation) return map;
    for (const v of combinedVenues) {
      if (typeof v.latitude === 'number' && typeof v.longitude === 'number') {
        map.set(
          v.id,
          calculateDistanceKm(userLocation.latitude, userLocation.longitude, v.latitude, v.longitude)
        );
      }
    }
    return map;
  }, [combinedVenues, userLocation]);

  const sportFilteredVenues = useMemo(() => {
    return combinedVenues.filter((v) => {
      const acts = v.supported_activities?.map((a) => a.toLowerCase()) || [];
      return (
        selectedFilter === 'Semua' ||
        (selectedFilter === 'Futsal' && acts.some((a) => a.includes('futsal') || a.includes('soccer'))) ||
        (selectedFilter === 'Badminton' && acts.some((a) => a.includes('badminton'))) ||
        (selectedFilter === 'Basket' && acts.some((a) => a.includes('basket')))
      );
    });
  }, [combinedVenues, selectedFilter]);

  const areaOptions = useMemo(
    () => buildVenueAreaOptions(sportFilteredVenues),
    [sportFilteredVenues]
  );

  // Filtering & optional distance sorting
  const filteredVenues = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    const filtered = sportFilteredVenues.filter((v) => {
      const matchesArea =
        selectedArea === ALL_VENUE_AREAS || extractVenueArea(v) === selectedArea;

      const matchesSearch =
        !query ||
        v.name.toLowerCase().includes(query) ||
        v.address.toLowerCase().includes(query) ||
        v.city.toLowerCase().includes(query);

      return matchesArea && matchesSearch;
    });

    if (!sortByNearest || !userLocation) {
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      const distA = distanceById.get(a.id) ?? Number.POSITIVE_INFINITY;
      const distB = distanceById.get(b.id) ?? Number.POSITIVE_INFINITY;
      return distA - distB;
    });
  }, [sportFilteredVenues, selectedArea, searchQuery, sortByNearest, userLocation, distanceById]);

  const loadNearbyOsmVenues = useCallback(async (coords: UserCoordinates) => {
    setIsLoadingNearby(true);
    try {
      const items = await api.getNearbyVenues(coords.latitude, coords.longitude, 5000);
      setNearbyVenues(items);
    } finally {
      setIsLoadingNearby(false);
    }
  }, []);

  const handleToggleNearest = async () => {
    if (isLocating) return;

    if (sortByNearest) {
      setSortByNearest(false);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      return;
    }

    if (userLocation) {
      setSortByNearest(true);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      if (nearbyVenues.length === 0) {
        loadNearbyOsmVenues(userLocation);
      }
      return;
    }

    setIsLocating(true);
    const result = await requestUserLocation();
    setIsLocating(false);

    if (result.status === 'granted') {
      setUserLocation(result.coords);
      setSortByNearest(true);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      loadNearbyOsmVenues(result.coords);
      return;
    }

    if (result.status === 'denied') {
      showAlert('warning', 'Izin Lokasi Diperlukan', result.message, {
        primaryButtonText: 'Buka Pengaturan',
        onPrimaryPress: () => {
          closeAlert();
          Linking.openSettings();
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
  };

  // Action handlers
  const handleOpenWhatsApp = (name: string, phone: string) => {
    if (!phone) {
      showAlert('info', 'Kontak WhatsApp', `Nomor WhatsApp belum tersedia untuk ${name}.`);
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '');
    const url = `https://wa.me/${cleanPhone}?text=Halo%20${encodeURIComponent(name)},%20saya%20ingin%20tanya%20jadwal%20booking%20lapangan%20lewat%20aplikasi%20Mabar.`;
    Linking.canOpenURL(url)
      .then((supported) => {
        if (supported) {
          Linking.openURL(url);
        } else {
          showAlert('info', 'Kontak WhatsApp', `Hubungi pengelola ${name} di nomor WhatsApp: +${cleanPhone}`);
        }
      })
      .catch(() => {
        showAlert('info', 'Kontak WhatsApp', `Hubungi pengelola ${name} di nomor WhatsApp: +${cleanPhone}`);
      });
  };

  const handleOpenMaps = (name: string, mapsUrl: string | null) => {
    if (mapsUrl) {
      Linking.openURL(mapsUrl).catch(() => {
        showAlert('info', 'Lokasi Maps', `Membuka peta Google Maps untuk ${name}.`);
      });
    } else {
      showAlert('info', 'Lokasi Maps', `Tautan Google Maps untuk ${name} belum tersedia.`);
    }
  };

  const updateSearch = (query: string) => {
    setSearchQuery(query);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const closeFacilities = () => setFacilityDetails(null);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} accessibilityRole="header">Daftar Venue</Text>
        <View style={styles.regionRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filter lokasi area venue"
            accessibilityState={{ expanded: isAreaPickerOpen }}
            onPress={() => setIsAreaPickerOpen(true)}
            style={({ pressed }) => [
              styles.areaChip,
              selectedArea !== ALL_VENUE_AREAS && styles.filterChipSelected,
              pressed && styles.pressed
            ]}
          >
            <VenueIcon
              name="pin"
              size={13}
              color={selectedArea !== ALL_VENUE_AREAS ? THEME.colors.primary : THEME.colors.primary}
            />
            <Text
              style={[
                styles.areaChipLabel,
                selectedArea !== ALL_VENUE_AREAS && styles.filterLabelSelected
              ]}
              numberOfLines={1}
            >
              {selectedArea === ALL_VENUE_AREAS ? 'Semua Lokasi' : selectedArea}
            </Text>
            <VenueIcon
              name="chevronDown"
              size={13}
              color={selectedArea !== ALL_VENUE_AREAS ? THEME.colors.primary : THEME.colors.textMuted}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Urutkan venue terdekat"
            accessibilityState={{ selected: sortByNearest }}
            disabled={isLocating}
            onPress={handleToggleNearest}
            style={({ pressed }) => [
              styles.nearestChip,
              sortByNearest && styles.filterChipSelected,
              pressed && styles.pressed
            ]}
          >
            {isLocating ? (
              <ActivityIndicator size="small" color={THEME.colors.primary} />
            ) : (
              <VenueIcon
                name="pin"
                size={13}
                color={sortByNearest ? THEME.colors.primary : THEME.colors.textSecondary}
              />
            )}
            <Text style={[styles.nearestLabel, sortByNearest && styles.filterLabelSelected]}>
              {isLocating ? 'Mencari...' : 'Terdekat'}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.searchBar, searchFocused && styles.searchBarFocused]}>
          <VenueIcon name="search" size={18} />
          <TextInput
            ref={searchRef}
            style={styles.searchInput}
            accessibilityLabel="Cari nama venue atau area"
            placeholder="Cari nama venue atau area"
            placeholderTextColor={THEME.colors.textMuted}
            selectionColor={THEME.colors.primary}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            value={searchQuery}
            onChangeText={updateSearch}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
          />
          {searchQuery.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian"
              style={styles.iconTarget}
              onPress={() => {
                updateSearch('');
                searchRef.current?.focus();
              }}
            >
              <VenueIcon name="close" />
            </Pressable>
          )}
        </View>

        <View style={styles.filters}>
          {SPORT_FILTERS.map((sport) => {
            const selected = selectedFilter === sport;
            return (
              <Pressable
                key={sport}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={styles.filterTarget}
                onPress={() => {
                  setSelectedFilter(sport);
                  listRef.current?.scrollToOffset({ offset: 0, animated: false });
                }}
              >
                <View style={[styles.filterChip, selected && styles.filterChipSelected]}>
                  <Text style={[styles.filterLabel, selected && styles.filterLabelSelected]}>{sport}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <FlatList
        ref={listRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.catalog,
          { paddingBottom: Math.max(insets.bottom + 28, 44) }
        ]}
        data={isLoading || errorMessage ? [] : filteredVenues}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => fetchVenues(true)}
            tintColor={THEME.colors.primary}
            colors={[THEME.colors.primary]}
          />
        }
        ListHeaderComponent={
          !isLoading && !errorMessage ? (
            <View style={styles.resultCount}>
              <Text style={styles.resultCountText} accessibilityLiveRegion="polite">
                {filteredVenues.length} venue
                {selectedArea !== ALL_VENUE_AREAS ? ` · ${selectedArea}` : ''}
                {isLoadingNearby ? ' · mencari sekitar...' : ''}
              </Text>
              <View style={styles.resultRule} />
              {selectedArea !== ALL_VENUE_AREAS && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSelectedArea(ALL_VENUE_AREAS);
                    listRef.current?.scrollToOffset({ offset: 0, animated: false });
                  }}
                >
                  <Text style={styles.resetAreaText}>Reset</Text>
                </Pressable>
              )}
            </View>
          ) : undefined
        }
        ItemSeparatorComponent={() => <View style={styles.venueSeparator} />}
        ListEmptyComponent={
          isLoading ? (
            <SkeletonGroup label="Memuat katalog venue..." style={styles.skeletonList}>
              <View style={styles.resultCount}>
                <SkeletonBox width={110} height={12} />
                <View style={styles.resultRule} />
              </View>
              {[0, 1, 2].map((idx) => (
                <BentoCard
                  key={idx}
                  accentColor={null}
                  padded={false}
                  style={[styles.venueCard, compact && styles.venueCardCompact]}
                >
                  <View style={styles.venueMeta}>
                    <SkeletonBox width={38} height={38} borderRadius={THEME.radius.sm} />
                    <View style={styles.sportInfo}>
                      <SkeletonBox width={116} height={12} />
                      <SkeletonBox width={84} height={11} style={{ marginTop: 4 }} />
                    </View>
                    <SkeletonBox width={40} height={14} />
                  </View>
                  <SkeletonBox width="68%" height={18} />
                  <SkeletonBox width="88%" height={12} style={{ marginTop: 10 }} />
                  <SkeletonBox width="45%" height={11} style={{ marginTop: 6 }} />
                  <SkeletonBox width="62%" height={12} style={{ marginTop: 12 }} />
                  <View style={[styles.venueFooter, { marginTop: 14 }]}>
                    <View style={styles.price}>
                      <SkeletonBox width={88} height={18} />
                      <SkeletonBox width={48} height={11} style={{ marginTop: 4 }} />
                    </View>
                    <View style={styles.actions}>
                      <SkeletonBox width={40} height={40} borderRadius={THEME.radius.md} />
                      <SkeletonBox width={104} height={40} borderRadius={THEME.radius.full} />
                    </View>
                  </View>
                </BentoCard>
              ))}
            </SkeletonGroup>
          ) : errorMessage ? (
            <View style={styles.catalogState}>
              <Text style={styles.emptyTitle} accessibilityRole="header">Gagal memuat venue</Text>
              <Text style={styles.stateDescription}>{errorMessage}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Coba lagi memuat venue"
                onPress={() => fetchVenues()}
                style={({ pressed }) => [styles.retryButton, pressed && styles.createButtonPressed]}
              >
                <Text style={styles.retryButtonText}>Coba Lagi</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.catalogState}>
              <Text style={styles.emptyTitle} accessibilityRole="header">Venue belum ditemukan</Text>
              <Text style={styles.stateDescription}>Coba nama atau area lain, atau ubah filter olahraga.</Text>
              {selectedArea !== ALL_VENUE_AREAS && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSelectedArea(ALL_VENUE_AREAS)}
                  style={({ pressed }) => [styles.retryButton, pressed && styles.createButtonPressed]}
                >
                  <Text style={styles.retryButtonText}>Tampilkan Semua Lokasi</Text>
                </Pressable>
              )}
            </View>
          )
        }
        renderItem={({ item }) => {
          const activities = item.supported_activities ?? [];
          const facilities = getFacilities(activities);
          const price = formatHourlyPrice(item.rate_hourly_min, item.rate_hourly_max);
          const city = item.city || 'Tangerang';
          const distanceKm = distanceById.get(item.id);
          const distanceLabel = distanceKm !== undefined ? formatDistance(distanceKm) : '';
          const isOsmVenue = item.source === 'osm';

          return (
            <BentoCard
              accentColor={null}
              padded={false}
              style={[styles.venueCard, compact && styles.venueCardCompact]}
            >
              <View style={styles.venueMeta}>
                <VenueCourt activities={activities} />
                <View style={styles.sportInfo}>
                  <Text style={styles.sportLabel}>{getSportLabel(activities)}</Text>
                  <View style={styles.verification}>
                    {isOsmVenue ? (
                      <Text style={styles.osmBadgeText}>Peta Publik (OSM)</Text>
                    ) : (
                      <>
                        <VenueIcon name="verified" size={13} color={THEME.colors.success} />
                        <Text style={styles.verificationText}>Terverifikasi</Text>
                      </>
                    )}
                  </View>
                </View>
                {!isOsmVenue && (
                  <View style={styles.rating} accessible accessibilityLabel="Rating 4,9">
                    <VenueIcon name="star" size={14} color={THEME.colors.primary} />
                    <Text style={styles.ratingText}>4,9</Text>
                  </View>
                )}
              </View>

              <Text style={styles.venueName} accessibilityRole="header">{item.name}</Text>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={'Lokasi ' + item.name + ', ' + [item.address, city].filter(Boolean).join(', ')}
                accessibilityHint="Buka Google Maps"
                onPress={() => handleOpenMaps(item.name, item.maps_url)}
                style={({ pressed }) => [styles.venueLocation, pressed && styles.pressed]}
              >
                <VenueIcon name="pin" size={15} />
                <View style={styles.address}>
                  <Text style={styles.addressText}>{item.address}</Text>
                  <Text style={styles.cityText}>
                    {distanceLabel ? `${city} · ${distanceLabel}` : city}
                  </Text>
                </View>
                <VenueIcon name="arrow" size={15} color={THEME.colors.textMuted} />
              </Pressable>

              <View style={styles.facilities}>
                <Text style={styles.facilitySummary}>{facilities.slice(0, FACILITY_PREVIEW_COUNT).join(' · ')}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'Lihat semua fasilitas ' + item.name}
                  onPress={() => {
                    Keyboard.dismiss();
                    setFacilityDetails({ venue: item.name, items: facilities });
                  }}
                  style={({ pressed }) => [styles.facilitiesTarget, pressed && styles.pressed]}
                >
                  <Text style={styles.facilityCount}>+{facilities.length - FACILITY_PREVIEW_COUNT}</Text>
                </Pressable>
              </View>

              <View style={[
                styles.venueFooter,
                compact && styles.venueFooterCompact,
                fontScale >= 1.5 && styles.venueFooterStacked
              ]}>
                <View style={styles.price}>
                  <Text style={[styles.priceText, compact && styles.priceTextCompact]}>
                    {price ?? 'Hubungi venue'}
                  </Text>
                  {price !== null && <Text style={styles.priceUnit}>per jam</Text>}
                </View>
                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Chat pengelola ' + item.name}
                    onPress={() => handleOpenWhatsApp(item.name, item.contact_whatsapp)}
                    style={({ pressed }) => [styles.iconTarget, styles.chatButton, pressed && styles.pressed]}
                  >
                    <VenueIcon name="chat" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Buat sesi di ' + item.name}
                    onPress={() =>
                      isOsmVenue
                        ? navigation.navigate('Create', {
                            preselectedCustomLocation: item.name
                          })
                        : navigation.navigate('Create', {
                            preselectedVenueId: item.id,
                            preselectedVenueName: item.name,
                            preselectedRate: item.rate_hourly_min
                          })
                    }
                    style={({ pressed }) => [
                      styles.createButton,
                      compact && styles.createButtonCompact,
                      pressed && styles.createButtonPressed
                    ]}
                  >
                    <Text style={styles.createButtonText}>Buat sesi</Text>
                    {!compact && <VenueIcon name="arrow" size={14} color={THEME.colors.textOnPrimary} />}
                  </Pressable>
                </View>
              </View>
            </BentoCard>
          );
        }}
      />

      {facilityDetails && (
        <Modal transparent visible animationType="fade" onRequestClose={closeFacilities}>
          <View style={[styles.sheetOverlay, { paddingBottom: Math.max(insets.bottom, GRID) }]}>
            <Pressable
              style={StyleSheet.absoluteFill}
              accessible={false}
              importantForAccessibility="no"
              onPress={closeFacilities}
            />
            <View style={styles.sheet} accessibilityViewIsModal onAccessibilityEscape={closeFacilities}>
              <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle} accessibilityRole="header">Fasilitas venue</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tutup fasilitas"
                  style={styles.iconTarget}
                  onPress={closeFacilities}
                >
                  <VenueIcon name="close" />
                </Pressable>
              </View>
              <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetContent}>
                <Text style={styles.sheetVenue}>{facilityDetails.venue}</Text>
                {facilityDetails.items.map((facility) => (
                  <View key={facility} style={styles.sheetFacility}>
                    <Text accessible={false} importantForAccessibility="no" style={styles.sheetFacilityText}>•</Text>
                    <Text style={styles.sheetFacilityText}>{facility}</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}

      <Modal
        visible={isAreaPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsAreaPickerOpen(false)}
      >
        <View style={styles.sheetOverlay}>
          <Pressable
            accessibilityLabel="Tutup pilihan lokasi"
            style={StyleSheet.absoluteFill}
            onPress={() => setIsAreaPickerOpen(false)}
          />
          <View
            accessibilityViewIsModal
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 12, 20) }]}
          >
            <View style={styles.sheetHeader}>
              <View>
                <Text style={styles.sheetTitle}>Pilih Lokasi Venue</Text>
                <Text style={styles.areaSheetSubtitle}>
                  Menampilkan area yang tersedia saat ini
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tutup pilihan lokasi"
                style={styles.iconTarget}
                onPress={() => setIsAreaPickerOpen(false)}
              >
                <VenueIcon name="close" />
              </Pressable>
            </View>
            <ScrollView style={styles.areaSheetScroll} contentContainerStyle={styles.areaSheetList}>
              {areaOptions.map((option) => {
                const selected = selectedArea === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setSelectedArea(option.value);
                      setIsAreaPickerOpen(false);
                      listRef.current?.scrollToOffset({ offset: 0, animated: false });
                    }}
                    style={({ pressed }) => [
                      styles.areaOptionRow,
                      selected && styles.areaOptionRowSelected,
                      pressed && styles.pressed
                    ]}
                  >
                    <View style={styles.areaOptionLeft}>
                      <Text
                        style={[
                          styles.areaOptionLabel,
                          selected && styles.areaOptionLabelSelected
                        ]}
                      >
                        {option.label}
                      </Text>
                      <Text style={styles.areaOptionCount}>{option.count} venue</Text>
                    </View>
                    {selected && (
                      <VenueIcon name="check" size={16} color={THEME.colors.primary} />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <CustomAlertModal
        visible={alertConfig.visible}
        type={alertConfig.type}
        title={alertConfig.title}
        message={alertConfig.message}
        primaryButtonText={alertConfig.primaryButtonText}
        onPrimaryPress={alertConfig.onPrimaryPress ?? closeAlert}
        secondaryButtonText={alertConfig.secondaryButtonText}
        onSecondaryPress={closeAlert}
        onClose={closeAlert}
      />
    </SafeAreaView>
  );
}

const GRID = THEME.spatial.gridUnit;
const TOUCH_TARGET = THEME.components.fabButton.height;
const textSmall = { ...THEME.typography.bodySmall, fontSize: THEME.typography.caption.fontSize };

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.background
  },
  header: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: GRID * 3,
    paddingBottom: GRID / 2
  },
  headerTitle: {
    ...THEME.typography.h1,
    color: THEME.colors.text
  },
  regionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: GRID,
    marginTop: GRID * 1.5
  },
  region: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  areaChip: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 32,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    backgroundColor: THEME.colors.cardElevated
  },
  areaChipLabel: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.semiBold,
    color: THEME.colors.text,
    flexShrink: 1
  },
  resetAreaText: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.primary
  },
  areaSheetSubtitle: {
    ...THEME.typography.caption,
    color: THEME.colors.textMuted,
    marginTop: 2
  },
  areaSheetScroll: {
    maxHeight: 360,
    marginTop: GRID * 1.5
  },
  areaSheetList: {
    gap: 6
  },
  areaOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  areaOptionRowSelected: {
    backgroundColor: THEME.colors.primaryMuted,
    borderColor: THEME.colors.primaryBorder
  },
  areaOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1
  },
  areaOptionLabel: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.semiBold,
    color: THEME.colors.text
  },
  areaOptionLabelSelected: {
    color: THEME.colors.primary,
    fontFamily: THEME.typography.fonts.bold
  },
  areaOptionCount: {
    ...THEME.typography.caption,
    color: THEME.colors.textMuted
  },
  nearestChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: THEME.radius.full,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    backgroundColor: THEME.colors.cardElevated
  },
  nearestLabel: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.semiBold,
    color: THEME.colors.textSecondary
  },
  regionText: {
    ...THEME.typography.body,
    color: THEME.colors.textSecondary
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GRID,
    minHeight: THEME.components.buttonPrimary.height,
    marginTop: GRID * 2,
    marginBottom: GRID,
    paddingLeft: GRID * 1.5,
    paddingRight: GRID / 2,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.md
  },
  searchBarFocused: {
    borderColor: THEME.colors.borderActive
  },
  searchInput: {
    ...THEME.typography.body,
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_TARGET,
    paddingVertical: GRID,
    fontSize: THEME.typography.cardTitle.fontSize,
    lineHeight: THEME.typography.cardTitle.lineHeight,
    color: THEME.colors.text
  },
  iconTarget: {
    flexShrink: 0,
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center'
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  filterTarget: {
    flexGrow: 1,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center'
  },
  filterChip: {
    minHeight: GRID * 4,
    paddingHorizontal: GRID,
    paddingVertical: GRID / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.md
  },
  filterChipSelected: {
    backgroundColor: THEME.colors.primaryMuted,
    borderColor: THEME.colors.primaryBorder
  },
  filterLabel: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.semiBold,
    color: THEME.colors.textSecondary
  },
  filterLabelSelected: {
    color: THEME.colors.primary
  },
  scroll: {
    flex: 1
  },
  catalog: {
    flexGrow: 1,
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: GRID / 2,
    paddingBottom: GRID * 2
  },
  catalogState: {
    alignItems: 'center',
    gap: GRID / 2,
    paddingHorizontal: GRID,
    paddingVertical: GRID * 3
  },
  skeletonList: {
    gap: GRID * 1.5,
    paddingTop: GRID / 2
  },
  emptyTitle: {
    ...THEME.typography.cardTitle,
    color: THEME.colors.text,
    textAlign: 'center'
  },
  stateDescription: {
    ...THEME.typography.bodySmall,
    color: THEME.colors.textSecondary,
    textAlign: 'center'
  },
  resultCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GRID * 1.5,
    marginBottom: GRID * 1.5
  },
  resultCountText: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.semiBold,
    color: THEME.colors.textSecondary
  },
  resultRule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: THEME.colors.border
  },
  venueSeparator: {
    height: GRID * 1.5
  },
  retryButton: {
    marginTop: GRID,
    minHeight: 40,
    paddingHorizontal: GRID * 2,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.primary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  retryButtonText: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.textOnPrimary
  },
  venueCard: {
    padding: 14
  },
  venueCardCompact: {
    paddingHorizontal: GRID * 1.5
  },
  venueMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GRID,
    marginBottom: GRID
  },
  sportMark: {
    width: 38,
    height: 38,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: THEME.radius.sm,
    borderTopLeftRadius: THEME.radius.lg,
    backgroundColor: THEME.colors.primaryMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: THEME.colors.primaryMuted
  },
  sportInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  sportLabel: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.semiBold,
    color: THEME.colors.textSecondary
  },
  verification: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GRID / 2
  },
  verificationText: {
    ...textSmall,
    flexShrink: 1,
    color: THEME.colors.success
  },
  osmBadgeText: {
    ...textSmall,
    flexShrink: 1,
    color: THEME.colors.textMuted
  },
  rating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GRID / 2
  },
  ratingText: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.text
  },
  venueName: {
    ...THEME.typography.cardTitle,
    color: THEME.colors.text
  },
  venueLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGET,
    gap: GRID,
    paddingVertical: GRID / 2
  },
  address: {
    flex: 1,
    minWidth: 0
  },
  addressText: {
    ...THEME.typography.bodySmall,
    color: THEME.colors.textSecondary
  },
  cityText: {
    ...textSmall,
    color: THEME.colors.textMuted
  },
  facilities: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGET,
    gap: GRID / 2
  },
  facilitySummary: {
    ...textSmall,
    flex: 1,
    color: THEME.colors.textSecondary
  },
  facilitiesTarget: {
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    alignItems: 'flex-end',
    justifyContent: 'center'
  },
  facilityCount: {
    ...THEME.typography.caption,
    minWidth: GRID * 4,
    paddingHorizontal: GRID / 2,
    paddingVertical: 2,
    color: THEME.colors.textSecondary,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.sm,
    textAlign: 'center'
  },
  venueFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GRID,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: THEME.colors.border
  },
  venueFooterCompact: {
    gap: GRID / 2
  },
  venueFooterStacked: {
    flexDirection: 'column',
    alignItems: 'stretch'
  },
  price: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0
  },
  priceText: {
    ...THEME.typography.body,
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.text
  },
  priceTextCompact: {
    fontSize: THEME.typography.bodySmall.fontSize
  },
  priceUnit: {
    ...textSmall,
    color: THEME.colors.textMuted
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6
  },
  chatButton: {
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  pressed: {
    opacity: 0.7
  },
  createButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TOUCH_TARGET,
    minWidth: GRID * 11,
    gap: GRID / 2,
    paddingHorizontal: 10,
    paddingVertical: GRID,
    backgroundColor: THEME.colors.primary,
    borderRadius: THEME.radius.md
  },
  createButtonCompact: {
    minWidth: 76,
    paddingHorizontal: GRID
  },
  createButtonPressed: {
    backgroundColor: THEME.colors.primaryLight
  },
  createButtonText: {
    ...THEME.typography.bodySmall,
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.textOnPrimary
  },
  sheetOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: THEME.colors.overlay,
    paddingHorizontal: GRID
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '85%',
    paddingHorizontal: GRID * 2,
    paddingTop: GRID,
    paddingBottom: GRID * 2,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.xl
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: GRID
  },
  sheetTitle: {
    ...THEME.typography.h2,
    color: THEME.colors.text,
    flexShrink: 1
  },
  sheetScroll: {
    flexGrow: 0
  },
  sheetContent: {
    gap: GRID / 2
  },
  sheetVenue: {
    ...THEME.typography.subtitle,
    color: THEME.colors.text,
    marginBottom: GRID / 2
  },
  sheetFacility: {
    flexDirection: 'row',
    gap: GRID
  },
  sheetFacilityText: {
    ...THEME.typography.body,
    color: THEME.colors.textSecondary,
    flexShrink: 1
  }
});
