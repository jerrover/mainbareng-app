import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Pressable,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  BackHandler
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect, Polygon } from 'react-native-svg';
import { THEME } from '../theme';
import { getCostPerPlayer } from '../utils/sessionPricing';
import { MainTabScreenProps } from '../navigation/types';
import CustomAlertModal, { AlertType } from '../components/CustomAlertModal';
import { BentoCard, CustomButton, InputForm, QuotaPips, SkeletonBox, SkeletonGroup } from '../components';
import { api, ApiVenue } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { useKeyboardLift } from '../hooks/useKeyboardLift';
import {
  ALL_VENUE_AREAS,
  buildVenueAreaOptions,
  extractVenueArea
} from '../utils/venueAreas';

type Props = MainTabScreenProps<'Create'>;

type SportType = 'Futsal' | 'Badminton' | 'Basket' | 'MLBB' | 'Valorant';
type SkillLevelOption = 'Beginner' | 'Intermediate' | 'Advanced';

const isEsportsSport = (sport: SportType | null): boolean =>
  sport === 'MLBB' || sport === 'Valorant';

const SKILL_LEVEL_OPTIONS: SkillLevelOption[] = ['Beginner', 'Intermediate', 'Advanced'];

interface DayOption {
  offset: number;
  shortDay: string;
  dateNum: string;
  monthShort: string;
  dateStr: string;
}

const DAY_NAMES_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
];
const MONTH_NAMES_FULL = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const WEEKDAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function getDayOptionForOffset(offset: number): DayOption {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);

  const shortDay = offset === 0 ? 'Hari Ini' : offset === 1 ? 'Besok' : DAY_NAMES_SHORT[d.getDay()];
  const dateNum = String(d.getDate());
  const monthShort = MONTH_NAMES_SHORT[d.getMonth()];

  return {
    offset,
    shortDay,
    dateNum,
    monthShort,
    dateStr: `${dateNum} ${monthShort}`
  };
}

function getDayOptions(): DayOption[] {
  return [0, 1, 2].map(getDayOptionForOffset);
}

function getCalendarCells(monthAnchor: Date): Array<{ date: Date; offset: number; inMonth: boolean } | null> {
  const year = monthAnchor.getFullYear();
  const month = monthAnchor.getMonth();
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const mondayFirstOffset = (firstDay.getDay() + 6) % 7;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayMs = today.getTime();

  const cells: Array<{ date: Date; offset: number; inMonth: boolean } | null> = [];
  for (let i = 0; i < mondayFirstOffset; i++) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const cellDate = new Date(year, month, day);
    cellDate.setHours(0, 0, 0, 0);
    const offset = Math.round((cellDate.getTime() - todayMs) / 86_400_000);
    cells.push({ date: cellDate, offset, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

const TIME_SLOTS = [
  '07:00', '09:00', '12:00', '15:00', '16:00',
  '17:00', '18:00', '19:00', '20:00', '21:00'
];

function isTimeSlotPast(timeStr: string, dayOffset: number): boolean {
  if (dayOffset > 0) return false;
  const now = new Date();
  const [hStr, mStr] = timeStr.split(':');
  const slotMinutes = parseInt(hStr, 10) * 60 + parseInt(mStr, 10);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return slotMinutes <= nowMinutes;
}

interface SportConfig {
  id: SportType;
  label: string;
  subtitle: string;
  color: string;
  softBg: string;
  borderColor: string;
  defaultQuota: number;
  minQuota: number;
  maxQuota: number;
  stepQuota: number;
  presets: Array<{ label: string; quota: number }>;
}

const SPORT_CONFIGS: Record<SportType, SportConfig> = {
  Futsal: {
    id: 'Futsal',
    label: 'Futsal',
    subtitle: 'Vinyl & Rumput Sintetis',
    color: THEME.colors.primary,
    softBg: THEME.colors.primaryMuted,
    borderColor: THEME.colors.primaryBorder,
    defaultQuota: 10,
    minQuota: 4,
    maxQuota: 20,
    stepQuota: 2,
    presets: [
      { label: '4v4', quota: 8 },
      { label: '5v5', quota: 10 },
      { label: '7v7', quota: 14 }
    ]
  },
  Badminton: {
    id: 'Badminton',
    label: 'Badminton',
    subtitle: 'Ganda & Tunggal',
    color: THEME.colors.success,
    softBg: THEME.colors.successSoft,
    borderColor: THEME.colors.successBorder,
    defaultQuota: 4,
    minQuota: 2,
    maxQuota: 8,
    stepQuota: 2,
    presets: [
      { label: '1v1', quota: 2 },
      { label: '2v2', quota: 4 },
      { label: 'Rotasi 6', quota: 6 }
    ]
  },
  Basket: {
    id: 'Basket',
    label: 'Basket',
    subtitle: '3v3 Half / 5v5 Full',
    color: THEME.colors.warning,
    softBg: THEME.colors.warningSoft,
    borderColor: THEME.colors.warningBorder,
    defaultQuota: 10,
    minQuota: 4,
    maxQuota: 14,
    stepQuota: 2,
    presets: [
      { label: '3v3', quota: 6 },
      { label: '4v4', quota: 8 },
      { label: '5v5', quota: 10 }
    ]
  },
  MLBB: {
    id: 'MLBB',
    label: 'MLBB',
    subtitle: 'Esports 5-Man / Custom',
    color: THEME.colors.accent,
    softBg: THEME.colors.accentSoft,
    borderColor: THEME.colors.accentBorder,
    defaultQuota: 5,
    minQuota: 2,
    maxQuota: 10,
    stepQuota: 1,
    presets: [
      { label: 'Trio', quota: 3 },
      { label: '5-Man', quota: 5 },
      { label: '5v5', quota: 10 }
    ]
  },
  Valorant: {
    id: 'Valorant',
    label: 'Valorant',
    subtitle: '5-Stack / Custom 5v5',
    color: THEME.colors.accent,
    softBg: THEME.colors.accentSoft,
    borderColor: THEME.colors.accentBorder,
    defaultQuota: 5,
    minQuota: 2,
    maxQuota: 10,
    stepQuota: 1,
    presets: [
      { label: 'Trio', quota: 3 },
      { label: '5-Stack', quota: 5 },
      { label: '5v5', quota: 10 }
    ]
  }
};

const SPORT_LIST: SportType[] = ['Futsal', 'Badminton', 'Basket', 'MLBB', 'Valorant'];

// --- MONOCHROME VECTOR ICONS ---
function CloseIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M18 6L6 18M6 6L18 18" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ArrowLeftIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M19 12H5M12 19L5 12L12 5" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function CheckIcon({ color, size = 12 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M20 6L9 17L4 12" stroke={color} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function MapPinIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21 10C21 17 12 23 12 23C12 23 3 17 3 10C3 5.02944 7.02944 1 12 1C16.9706 1 21 5.02944 21 10Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="12" cy="10" r="3" stroke={color} strokeWidth={2} />
    </Svg>
  );
}

function LockIcon({ color, size = 18 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="3" y="11" width="18" height="11" rx="2" stroke={color} strokeWidth={2} />
      <Path d="M7 11V7C7 4.23858 9.23858 2 12 2C14.7614 2 17 4.23858 17 7V11" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

function SearchIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="11" cy="11" r="8" stroke={color} strokeWidth={2} />
      <Path d="M21 21L16.65 16.65" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

function ChevronRightIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M9 18L15 12L9 6" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ChevronLeftIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M15 18L9 12L15 6" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function CalendarIcon({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="3" y="4" width="18" height="17" rx="2.5" stroke={color} strokeWidth={2} />
      <Path d="M16 2V6M8 2V6M3 10H21" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

function ShieldIcon({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 22C12 22 20 18 20 12V5L12 2L4 5V12C4 18 12 22 12 22Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function SportVectorIcon({ sport, color, size = 18 }: { sport: SportType; color: string; size?: number }) {
  if (sport === 'Futsal') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth={2} />
        <Polygon points="12,7 16,10 14.5,15 9.5,15 8,10" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
      </Svg>
    );
  }
  if (sport === 'Badminton') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d="M6 18L11 13" stroke={color} strokeWidth={2} strokeLinecap="round" />
        <Path d="M10 14L17 4L20 7L13 17L10 14Z" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
        <Circle cx="5.5" cy="18.5" r="2" stroke={color} strokeWidth={1.8} />
      </Svg>
    );
  }
  if (sport === 'Basket') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth={2} />
        <Path d="M2.5 12H21.5M12 2.5V21.5" stroke={color} strokeWidth={1.6} />
        <Path d="M5.5 5.5C8.5 8.5 8.5 15.5 5.5 18.5M18.5 5.5C15.5 8.5 15.5 15.5 18.5 18.5" stroke={color} strokeWidth={1.6} />
      </Svg>
    );
  }
  if (sport === 'Valorant') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="8" stroke={color} strokeWidth={1.8} />
        <Line x1="12" y1="2" x2="12" y2="6.5" stroke={color} strokeWidth={2} strokeLinecap="round" />
        <Line x1="12" y1="17.5" x2="12" y2="22" stroke={color} strokeWidth={2} strokeLinecap="round" />
        <Line x1="2" y1="12" x2="6.5" y2="12" stroke={color} strokeWidth={2} strokeLinecap="round" />
        <Line x1="17.5" y1="12" x2="22" y2="12" stroke={color} strokeWidth={2} strokeLinecap="round" />
        <Circle cx="12" cy="12" r="1.5" fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="2" y="6" width="20" height="12" rx="4" stroke={color} strokeWidth={2} />
      <Line x1="6" y1="12" x2="10" y2="12" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1="8" y1="10" x2="8" y2="14" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Circle cx="15.5" cy="10.5" r="1" fill={color} />
      <Circle cx="17.5" cy="13.5" r="1" fill={color} />
    </Svg>
  );
}

function pickDefaultVenue(list: ApiVenue[], targetSport: string): ApiVenue | undefined {
  const matchesSport = (v: ApiVenue) =>
    v.supported_activities?.some((a) => a.toLowerCase().includes(targetSport.toLowerCase()));
  return (
    list.find((v) => matchesSport(v) && v.rate_hourly_min > 0) ||
    list.find((v) => matchesSport(v)) ||
    list.find((v) => v.rate_hourly_min > 0) ||
    list[0]
  );
}

export default function CreateSessionScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { user } = useAuthStore();
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const costInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const sectionYRef = useRef<Record<string, number>>({});
  const focusedFieldRef = useRef<string | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [step, setStep] = useState(1);

  // Live Venues State
  const [venuesList, setVenuesList] = useState<ApiVenue[]>([]);
  const [isLoadingVenues, setIsLoadingVenues] = useState(true);
  const [venueLoadError, setVenueLoadError] = useState(false);
  const [isVenueSheetOpen, setIsVenueSheetOpen] = useState(false);
  const [venueSearch, setVenueSearch] = useState('');
  const [venueFilterSportOnly, setVenueFilterSportOnly] = useState(true);
  const [venueFilterArea, setVenueFilterArea] = useState<string>(ALL_VENUE_AREAS);
  const {
    androidLift: venueModalAndroidLift,
    onContainerLayout: onVenueModalLayout
  } = useKeyboardLift(isVenueSheetOpen);

  // Step 1: Info & Kuota State
  const [title, setTitle] = useState('');
  const [sport, setSport] = useState<SportType | null>(null);
  const [quota, setQuota] = useState(10);

  // Step 2: Lokasi, Jadwal & Biaya State
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [isCustomVenue, setIsCustomVenue] = useState(false);
  const [customVenueName, setCustomVenueName] = useState('');
  const [selectedDayOffset, setSelectedDayOffset] = useState(0);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [calendarMonthDate, setCalendarMonthDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedTime, setSelectedTime] = useState('19:00');
  const [customHour, setCustomHour] = useState('19');
  const [customMinute, setCustomMinute] = useState('00');
  const [timeFieldFocused, setTimeFieldFocused] = useState<'hour' | 'minute' | null>(null);
  const [durationHours, setDurationHours] = useState(2);
  const [costOverride, setCostOverride] = useState<string | null>(null);

  // Step 3: Aturan & Publish State
  const [minCreditScore, setMinCreditScore] = useState(70);
  const [selectedSkillLevels, setSelectedSkillLevels] = useState<SkillLevelOption[]>([]);
  const [hostNotes, setHostNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Alert State
  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    type: AlertType;
    title: string;
    message: string;
    primaryButtonText?: string;
    secondaryButtonText?: string;
    onConfirm?: () => void;
  }>({
    visible: false,
    type: 'info',
    title: '',
    message: ''
  });

  const dayOptions = useMemo(() => getDayOptions(), []);
  const selectedDayMeta = useMemo(() => getDayOptionForOffset(selectedDayOffset), [selectedDayOffset]);
  const calendarCells = useMemo(() => getCalendarCells(calendarMonthDate), [calendarMonthDate]);
  const isCurrentCalendarMonth = useMemo(() => {
    const now = new Date();
    return (
      calendarMonthDate.getFullYear() === now.getFullYear() &&
      calendarMonthDate.getMonth() === now.getMonth()
    );
  }, [calendarMonthDate]);
  const activeSportConfig = sport ? SPORT_CONFIGS[sport] : SPORT_CONFIGS.Futsal;

  const scrollFieldIntoView = useCallback((fieldKey: string) => {
    const y = sectionYRef.current[fieldKey];
    if (typeof y !== 'number') return;
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollTo({
        y: Math.max(0, y - 16),
        animated: true
      });
    });
  }, []);

  const handleFieldFocus = useCallback(
    (fieldKey: string) => {
      focusedFieldRef.current = fieldKey;
      scrollFieldIntoView(fieldKey);
    },
    [scrollFieldIntoView]
  );

  const handleFieldBlur = useCallback((fieldKey: string) => {
    if (focusedFieldRef.current === fieldKey) {
      focusedFieldRef.current = null;
    }
  }, []);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
      const activeKey = focusedFieldRef.current;
      if (activeKey) {
        setTimeout(() => {
          scrollFieldIntoView(activeKey);
        }, 60);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [scrollFieldIntoView]);

  const syncTimeSelection = (timeStr: string) => {
    const [h = '19', m = '00'] = timeStr.split(':');
    setSelectedTime(timeStr);
    setCustomHour(h.padStart(2, '0'));
    setCustomMinute(m.padStart(2, '0'));
  };

  // Auto-advance selectedTime if Hari Ini and selectedTime is already past
  useEffect(() => {
    if (selectedDayOffset === 0 && isTimeSlotPast(selectedTime, 0)) {
      const nextAvailable = TIME_SLOTS.find((t) => !isTimeSlotPast(t, 0));
      if (nextAvailable) {
        syncTimeSelection(nextAvailable);
      } else {
        // All slots today have passed -> default to Besok 19:00
        setSelectedDayOffset(1);
        syncTimeSelection('19:00');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDayOffset]);

  // Load venues on mount / preselected route param
  const fetchVenues = async (isMountedCheck?: () => boolean) => {
    try {
      setIsLoadingVenues(true);
      setVenueLoadError(false);
      const list = await api.getVenues();
      if (isMountedCheck && !isMountedCheck()) return;
      setVenuesList(list);

      const preId = route.params?.preselectedVenueId;
      if (preId) {
        setSelectedVenueId(preId);
        setIsCustomVenue(false);
      }
    } catch (err) {
      console.warn('[CreateSessionScreen] Gagal memuat venue:', err);
      if (!isMountedCheck || isMountedCheck()) {
        setVenueLoadError(true);
      }
    } finally {
      if (!isMountedCheck || isMountedCheck()) {
        setIsLoadingVenues(false);
      }
    }
  };

  useEffect(() => {
    let isMounted = true;
    fetchVenues(() => isMounted);
    return () => {
      isMounted = false;
    };
  }, [route.params?.preselectedVenueId, route.params?.preselectedRate]);

  useEffect(() => {
    const customLoc = route.params?.preselectedCustomLocation;
    if (customLoc) {
      setIsCustomVenue(true);
      setSelectedVenueId(null);
      setCustomVenueName(customLoc);
    }
  }, [route.params?.preselectedCustomLocation]);

  const showAlert = (
    type: AlertType,
    title: string,
    message: string,
    onConfirm?: () => void
  ) => {
    setAlertConfig({
      visible: true,
      type,
      title,
      message,
      onConfirm
    });
  };

  const closeAlert = () => {
    setAlertConfig((prev) => ({ ...prev, visible: false }));
  };

  const resetForm = () => {
    setStep(1);
    setTitle('');
    setSport(null);
    setQuota(10);
    setSelectedVenueId(null);
    setIsCustomVenue(false);
    setCustomVenueName('');
    setSelectedDayOffset(0);
    setSelectedTime('19:00');
    setDurationHours(2);
    setCostOverride(null);
    setMinCreditScore(70);
    setSelectedSkillLevels([]);
    setHostNotes('');
  };

  // Quota stepper controls
  const handleDecrementQuota = () => {
    if (quota > activeSportConfig.minQuota) {
      setQuota(quota - activeSportConfig.stepQuota);
    }
  };

  const handleIncrementQuota = () => {
    if (quota < activeSportConfig.maxQuota) {
      setQuota(quota + activeSportConfig.stepQuota);
    }
  };

  // Handle Sport Selection
  const handleSelectSport = (newSport: SportType) => {
    setSport(newSport);
    setQuota(SPORT_CONFIGS[newSport].defaultQuota);
    if (!route.params?.preselectedVenueId) {
      setSelectedVenueId(null);
      setCostOverride(null);
    }
  };

  // Selected venue object
  const selectedVenue = venuesList.find((v) => v.id === selectedVenueId);
  const preselectedRate = selectedVenueId && selectedVenueId === route.params?.preselectedVenueId
    ? route.params?.preselectedRate
    : undefined;
  const hourlyRate = selectedVenue?.rate_hourly_min ?? preselectedRate ?? 0;
  const suggestedTotalCost = isCustomVenue ? 0 : hourlyRate * durationHours;
  const totalCost =
    costOverride !== null
      ? costOverride
      : suggestedTotalCost > 0
      ? suggestedTotalCost.toLocaleString('id-ID')
      : '0';
  const costText = totalCost.trim();
  const hasValidCostFormat = /^(?:\d*|\d{1,3}(?:\.\d{3})+)$/.test(costText);
  const parsedCost = hasValidCostFormat ? Number(costText.replace(/\./g, '')) : NaN;
  const isCostValid = Number.isInteger(parsedCost) && parsedCost <= 2_147_483_647;
  const isFree = parsedCost === 0;
  const splitPerPerson = getCostPerPlayer(parsedCost, quota);
  const resolvedVenueName = isCustomVenue
    ? customVenueName.trim() || 'Lokasi Kustom'
    : selectedVenue?.name || 'Venue Lapangan';

  // Filtered venues for bottom sheet
  const sportScopedVenues = useMemo(() => {
    return venuesList.filter((v) => {
      return (
        !venueFilterSportOnly ||
        !sport ||
        isEsportsSport(sport) ||
        v.supported_activities?.some((a) => a.toLowerCase().includes(sport.toLowerCase()))
      );
    });
  }, [venuesList, venueFilterSportOnly, sport]);

  const venueAreaOptions = useMemo(
    () => buildVenueAreaOptions(sportScopedVenues),
    [sportScopedVenues]
  );

  const filteredVenues = useMemo(() => {
    const q = venueSearch.trim().toLowerCase();
    return sportScopedVenues.filter((v) => {
      const matchesArea =
        venueFilterArea === ALL_VENUE_AREAS || extractVenueArea(v) === venueFilterArea;
      const matchesSearch =
        !q ||
        v.name.toLowerCase().includes(q) ||
        v.address.toLowerCase().includes(q) ||
        v.city.toLowerCase().includes(q);
      return matchesArea && matchesSearch;
    });
  }, [sportScopedVenues, venueFilterArea, venueSearch]);

  // Handle venue selection
  const handleSelectVenue = (venue: ApiVenue) => {
    setSelectedVenueId(venue.id);
    setIsCustomVenue(false);
    setCostOverride(null);
    setIsVenueSheetOpen(false);
  };

  const orderedSelectedSkillLevels = useMemo(
    () => SKILL_LEVEL_OPTIONS.filter((lvl) => selectedSkillLevels.includes(lvl)),
    [selectedSkillLevels]
  );

  const resolvedSkillLevelPayload = useMemo(
    () =>
      orderedSelectedSkillLevels.length === 0
        ? 'All Levels'
        : orderedSelectedSkillLevels.join(', '),
    [orderedSelectedSkillLevels]
  );

  const skillLevelDisplayLabel = useMemo(
    () =>
      orderedSelectedSkillLevels.length === 0
        ? 'Semua Level'
        : orderedSelectedSkillLevels.join(' · '),
    [orderedSelectedSkillLevels]
  );

  const handleToggleSkillLevel = (level: SkillLevelOption) => {
    setSelectedSkillLevels((prev) => {
      const next = prev.includes(level)
        ? prev.filter((item) => item !== level)
        : [...prev, level];
      return next.length === SKILL_LEVEL_OPTIONS.length ? [] : next;
    });
  };

  // Handle Step Navigation
  const handleNextStep = () => {
    if (step === 1) {
      if (!title.trim()) {
        showAlert('warning', 'Judul Wajib Diisi', 'Masukkan nama atau judul sesi mabar dulu.');
        return;
      }
      if (!sport) {
        showAlert('warning', 'Cabang Wajib Dipilih', 'Pilih cabang olahraga atau game terlebih dahulu.');
        return;
      }
      Keyboard.dismiss();
      focusedFieldRef.current = null;
      setStep(2);
    } else if (step === 2) {
      if (isCustomVenue && !customVenueName.trim()) {
        showAlert('warning', 'Lokasi Wajib Diisi', 'Masukkan nama lapangan, alamat, atau info room.');
        return;
      }
      if (!isCustomVenue && !selectedVenueId) {
        showAlert('warning', 'Pilih Venue', 'Pilih lapangan rekanan atau gunakan lokasi kustom.');
        return;
      }
      const hNum = parseInt(customHour || '0', 10);
      const mNum = parseInt(customMinute || '0', 10);
      if (
        customHour.trim() === '' ||
        customMinute.trim() === '' ||
        Number.isNaN(hNum) ||
        Number.isNaN(mNum) ||
        hNum < 0 ||
        hNum > 23 ||
        mNum < 0 ||
        mNum > 59
      ) {
        showAlert('warning', 'Format Jam Tidak Valid', 'Masukkan jam antara 00–23 dan menit antara 00–59.');
        return;
      }
      const normalizedTime = `${hNum.toString().padStart(2, '0')}:${mNum.toString().padStart(2, '0')}`;
      if (normalizedTime !== selectedTime) {
        syncTimeSelection(normalizedTime);
      }
      if (selectedDayOffset === 0 && isTimeSlotPast(normalizedTime, 0)) {
        showAlert('warning', 'Jam Sudah Lewat', 'Pilih atau ketik jam kickoff yang belum lewat untuk hari ini.');
        return;
      }
      if (!isCostValid) {
        showAlert('warning', 'Biaya Tidak Valid', 'Masukkan biaya dalam rupiah utuh, misalnya 75.000, atau gunakan Set Gratis.');
        return;
      }
      Keyboard.dismiss();
      focusedFieldRef.current = null;
      setStep(3);
    } else if (step === 3) {
      handlePublishSession();
    }
  };

  const hasUnsavedChanges = useMemo(
    () =>
      title.trim().length > 0 ||
      sport !== null ||
      selectedVenueId !== null ||
      hostNotes.trim().length > 0 ||
      costOverride !== null ||
      (isCustomVenue && customVenueName.trim().length > 0) ||
      selectedSkillLevels.length > 0 ||
      selectedDayOffset !== 0 ||
      durationHours !== 2,
    [
      title,
      sport,
      selectedVenueId,
      hostNotes,
      costOverride,
      isCustomVenue,
      customVenueName,
      selectedSkillLevels.length,
      selectedDayOffset,
      durationHours
    ]
  );

  const handleExitCreate = useCallback(() => {
    Keyboard.dismiss();
    focusedFieldRef.current = null;
    if (hasUnsavedChanges) {
      setAlertConfig({
        visible: true,
        type: 'warning',
        title: 'Keluar dari Buat Sesi?',
        message: 'Data yang sudah kamu isi tidak akan tersimpan dan harus diisi ulang nanti.',
        primaryButtonText: 'Keluar',
        secondaryButtonText: 'Lanjut Isi',
        onConfirm: () => {
          closeAlert();
          resetForm();
          navigation.navigate('Explore');
        }
      });
      return;
    }
    navigation.navigate('Explore');
  }, [hasUnsavedChanges, navigation]);

  const handlePrevStep = useCallback(() => {
    Keyboard.dismiss();
    focusedFieldRef.current = null;
    if (step > 1) {
      setStep(step - 1);
    } else {
      handleExitCreate();
    }
  }, [step, handleExitCreate]);

  useEffect(() => {
    if (!isFocused || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (alertConfig.visible) {
        closeAlert();
        return true;
      }
      if (isCalendarOpen) {
        setIsCalendarOpen(false);
        return true;
      }
      if (isVenueSheetOpen) {
        setIsVenueSheetOpen(false);
        return true;
      }
      handlePrevStep();
      return true;
    });
    return () => sub.remove();
  }, [isFocused, alertConfig.visible, isCalendarOpen, isVenueSheetOpen, handlePrevStep]);

  // Publish session to Supabase live
  const handlePublishSession = async () => {
    if (!sport) {
      setStep(1);
      showAlert('warning', 'Cabang Wajib Dipilih', 'Pilih cabang olahraga atau game terlebih dahulu.');
      return;
    }
    if (!user?.id) {
      showAlert(
        'warning',
        'Wajib Masuk Akun',
        'Kamu perlu masuk ke akun terlebih dahulu sebelum membuat sesi mabar.',
        () => {
          closeAlert();
          navigation.navigate('Auth');
        }
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + selectedDayOffset);
      const [hStr, mStr] = selectedTime.split(':');
      targetDate.setHours(parseInt(hStr, 10), parseInt(mStr, 10), 0, 0);
      const startTimeIso = targetDate.toISOString();

      const newSession = await api.createSession({
        host_id: user.id,
        title: title.trim(),
        activity_type: sport,
        session_category: isEsportsSport(sport) ? 'esports' : 'sports',
        session_mode: selectedDayOffset === 0 ? 'play_now' : 'scheduled',
        venue_id: isCustomVenue ? null : selectedVenueId,
        custom_location: isCustomVenue ? customVenueName.trim() : null,
        start_time: startTimeIso,
        duration_minutes: durationHours * 60,
        max_slots: quota,
        min_credit_score: minCreditScore,
        required_skill_level: resolvedSkillLevelPayload,
        team_format: '2_teams',
        estimated_cost_total: parsedCost,
        notes: hostNotes.trim() ? hostNotes.trim() : null
      });

      showAlert(
        'success',
        'Sesi Berhasil Dibuat',
        `Sesi "${newSession.title}" sudah aktif di Explore. Kamu otomatis terdaftar sebagai Host di Slot #1.`,
        () => {
          closeAlert();
          resetForm();
          navigation.navigate('MySessions');
          navigation.navigate('Lobby', {
            sessionId: newSession.id,
            sessionTitle: newSession.title
          });
        }
      );
    } catch (err: any) {
      showAlert(
        'error',
        'Gagal Mempublikasikan Sesi',
        err?.message || 'Terjadi kesalahan sistem saat membuat sesi mabar.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const stepSubtitles = [
    'Info & format pertandingan',
    'Lokasi, jadwal & patungan',
    'Aturan & konfirmasi akhir'
  ];

  const creditTierMeta =
    minCreditScore >= 90
      ? { label: 'Elit', color: THEME.colors.success }
      : minCreditScore >= 80
      ? { label: 'Disiplin', color: THEME.colors.primary }
      : minCreditScore >= 70
      ? { label: 'Sportif', color: THEME.colors.warning }
      : { label: 'Terbuka', color: THEME.colors.textSecondary };

  // Unauthenticated State
  if (!user) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.wizardTopBar}>
          <TouchableOpacity
            style={styles.closeBtn}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('Explore')}
          >
            <CloseIcon color={THEME.colors.text} size={16} />
          </TouchableOpacity>
          <View style={styles.wizardTitleBox}>
            <Text style={styles.wizardTitle}>Buat Sesi Mabar</Text>
            <Text style={styles.wizardSubtitle}>Autentikasi Akun Host</Text>
          </View>
          <View style={{ width: 38 }} />
        </View>

        <View style={styles.authPromptContainer}>
          <View style={styles.authLockCircle}>
            <LockIcon color={THEME.colors.primary} size={28} />
          </View>
          <Text style={styles.authPromptTitle}>Masuk untuk Jadi Host</Text>
          <Text style={styles.authPromptSubtitle}>
            Masuk ke akun Mabar dulu untuk membuat sesi, membagi tim otomatis, dan mengatur patungan lapangan.
          </Text>
          <TouchableOpacity
            style={styles.authBtn}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('Auth')}
          >
            <Text style={styles.authBtnText}>Masuk ke Akun</Text>
            <ChevronRightIcon color={THEME.colors.textOnPrimary} size={16} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Wizard Top Bar */}
      <View style={styles.wizardTopBar}>
        <TouchableOpacity
          style={styles.closeBtn}
          activeOpacity={0.8}
          onPress={handlePrevStep}
          accessibilityLabel={step === 1 ? 'Tutup' : 'Kembali'}
        >
          {step === 1 ? (
            <CloseIcon color={THEME.colors.text} size={16} />
          ) : (
            <ArrowLeftIcon color={THEME.colors.text} size={16} />
          )}
        </TouchableOpacity>

        <View style={styles.wizardTitleBox}>
          <Text style={styles.wizardTitle}>Buat Sesi Mabar</Text>
          <Text style={styles.wizardSubtitle}>{stepSubtitles[step - 1]}</Text>
        </View>

        <View style={[styles.stepPill, { borderColor: THEME.colors.primaryBorder, backgroundColor: THEME.colors.primaryMuted }]}>
          <Text style={[styles.stepPillText, { color: THEME.colors.primary }]}>
            {step} / 3
          </Text>
        </View>
      </View>

      {/* Stepper Progress Bar */}
      <View style={styles.stepperBar}>
        {[1, 2, 3].map((idx) => (
          <View
            key={idx}
            style={[
              styles.stepSegment,
              step >= idx && { backgroundColor: THEME.colors.primary }
            ]}
          />
        ))}
      </View>

      <KeyboardAvoidingView
        style={styles.flexContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.container}
          contentContainerStyle={[
            styles.contentContainer,
            {
              paddingBottom:
                Platform.OS === 'android' && keyboardHeight > 0
                  ? keyboardHeight + 32
                  : Math.max(insets.bottom + 24, 36)
            }
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
        {/* STEP 1: Info & Format */}
        {step === 1 && (
          <View style={styles.stepBody}>
            {/* Judul Sesi */}
            <View
              style={styles.fieldSection}
              onLayout={(e) => {
                sectionYRef.current.title = e.nativeEvent.layout.y;
              }}
            >
              <View style={styles.fieldHeader}>
                <Text style={styles.fieldEyebrow}>JUDUL SESI</Text>
                <Text style={styles.charCounter}>{title.length} / 50</Text>
              </View>
              <InputForm
                value={title}
                onChangeText={setTitle}
                placeholder={
                  sport === 'Valorant'
                    ? 'Contoh: Push Rank Comp 5-Stack Malam'
                    : sport === 'MLBB'
                    ? 'Contoh: Push Rank Mythic 5-Man Malam'
                    : `Contoh: ${sport ?? 'Futsal'} Santai Akhir Pekan`
                }
                maxLength={50}
                returnKeyType="done"
                onFocus={() => handleFieldFocus('title')}
                onBlur={() => handleFieldBlur('title')}
                onSubmitEditing={Keyboard.dismiss}
              />
            </View>

            {/* Pilih Cabor (Horizontal Sport Pills) */}
            <View style={styles.fieldSection}>
              <Text style={styles.fieldEyebrow}>CABANG OLAHRAGA</Text>
              <View style={styles.sportPillsRow}>
                {SPORT_LIST.map((item) => {
                  const cfg = SPORT_CONFIGS[item];
                  const active = sport === item;
                  return (
                    <TouchableOpacity
                      key={item}
                      style={[
                        styles.sportPill,
                        active && {
                          backgroundColor: THEME.colors.primary,
                          borderColor: THEME.colors.primary
                        }
                      ]}
                      activeOpacity={0.82}
                      onPress={() => handleSelectSport(item)}
                    >
                      <SportVectorIcon
                        sport={item}
                        color={active ? THEME.colors.textOnPrimary : cfg.color}
                        size={14}
                      />
                      <Text
                        style={[
                          styles.sportPillText,
                          active && { color: THEME.colors.textOnPrimary, fontFamily: THEME.typography.fonts.bold }
                        ]}
                        numberOfLines={1}
                      >
                        {cfg.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.sectionDivider} />

            {/* Estimasi Jumlah Pemain (Hero Focal Card) */}
            {!sport ? (
              <View style={styles.sportEmptyCard}>
                <Text style={styles.sportEmptyTitle}>Cabang Belum Dipilih</Text>
                <Text style={styles.sportEmptySubtitle}>
                  Pilih salah satu cabang di atas untuk menentukan jumlah pemain dan format tim.
                </Text>
              </View>
            ) : (
            <BentoCard eyebrow="ESTIMASI JUMLAH PEMAIN" accentColor={THEME.colors.primary}>
              <View style={styles.quotaRow}>
                <View>
                  <View style={styles.quotaNumRow}>
                    <Text style={styles.quotaValue}>{quota}</Text>
                    <Text style={styles.quotaUnit}>Slot</Text>
                  </View>
                  <Text style={styles.quotaHint}>
                    {quota % 2 === 0
                      ? `${quota / 2} vs ${quota / 2} pemain`
                      : `${quota} pemain dalam 1 lobi`}
                  </Text>
                </View>

                <View style={styles.stepperControls}>
                  <TouchableOpacity
                    style={[
                      styles.stepperBtn,
                      quota <= activeSportConfig.minQuota && styles.stepperBtnDisabled
                    ]}
                    activeOpacity={0.7}
                    onPress={handleDecrementQuota}
                    disabled={quota <= activeSportConfig.minQuota}
                  >
                    <Text style={styles.stepperMinusIcon}>−</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.stepperBtn,
                      {
                        backgroundColor: THEME.colors.primary,
                        borderColor: THEME.colors.primary
                      },
                      quota >= activeSportConfig.maxQuota && styles.stepperBtnDisabled
                    ]}
                    activeOpacity={0.7}
                    onPress={handleIncrementQuota}
                    disabled={quota >= activeSportConfig.maxQuota}
                  >
                    <Text style={styles.stepperPlusIcon}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Quick Presets */}
              <View style={styles.presetRow}>
                {activeSportConfig.presets.map((preset) => {
                  const isPresetActive = quota === preset.quota;
                  return (
                    <TouchableOpacity
                      key={preset.label}
                      style={[
                        styles.presetChip,
                        isPresetActive && {
                          borderColor: THEME.colors.primary,
                          backgroundColor: THEME.colors.primaryMuted
                        }
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setQuota(preset.quota)}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          isPresetActive && { color: THEME.colors.primary }
                        ]}
                      >
                        {preset.label} · {preset.quota}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <QuotaPips
                filled={quota}
                total={quota}
                variant={sport === 'Badminton' ? 'badminton' : 'futsal'}
                label={`${quota} SLOT TOTAL`}
                showCount={false}
                groups={quota % 2 === 0 ? 2 : 1}
              />
            </BentoCard>
            )}
          </View>
        )}

        {/* STEP 2: Lokasi, Jadwal & Biaya */}
        {step === 2 && (
          <View style={styles.stepBody}>
            {/* Lokasi / Venue Selector (Mode Toggle + Compact Card / Custom Input) */}
            <View
              style={styles.fieldSection}
              onLayout={(e) => {
                sectionYRef.current.customVenue = e.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.fieldEyebrow}>LOKASI & VENUE</Text>

              <View style={styles.segmentedTrack}>
                <TouchableOpacity
                  style={[
                    styles.segmentedThumb,
                    !isCustomVenue && {
                      backgroundColor: THEME.colors.primaryMuted,
                      borderColor: THEME.colors.primaryBorder
                    }
                  ]}
                  activeOpacity={0.85}
                  onPress={() => {
                    setIsCustomVenue(false);
                  }}
                >
                  <MapPinIcon
                    color={!isCustomVenue ? THEME.colors.primary : THEME.colors.textSecondary}
                    size={14}
                  />
                  <Text
                    style={[
                      styles.segmentedText,
                      !isCustomVenue && { color: THEME.colors.primary }
                    ]}
                  >
                    Venue Rekanan
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.segmentedThumb,
                    isCustomVenue && {
                      backgroundColor: THEME.colors.primaryMuted,
                      borderColor: THEME.colors.primaryBorder
                    }
                  ]}
                  activeOpacity={0.85}
                  onPress={() => {
                    setIsCustomVenue(true);
                  }}
                >
                  <Text
                    style={[
                      styles.segmentedText,
                      isCustomVenue && { color: THEME.colors.primary }
                    ]}
                  >
                    Lokasi Kustom
                  </Text>
                </TouchableOpacity>
              </View>

              {isCustomVenue ? (
                <View style={styles.customVenueWrap}>
                  <InputForm
                    value={customVenueName}
                    onChangeText={setCustomVenueName}
                    placeholder={
                      isEsportsSport(sport)
                        ? 'Contoh: Online · Discord / Room Custom'
                        : 'Contoh: Lapangan RW 05 Meruya'
                    }
                    returnKeyType="done"
                    onFocus={() => handleFieldFocus('customVenue')}
                    onBlur={() => handleFieldBlur('customVenue')}
                    onSubmitEditing={Keyboard.dismiss}
                  />
                  {isEsportsSport(sport) ? (
                    <View style={styles.quickCustomRow}>
                      {(sport === 'Valorant'
                        ? ['Online · Discord', 'Custom Lobby Valorant', 'Warnet / Basecamp']
                        : ['Online · Discord', 'Room Custom MLBB', 'Kafe / Basecamp']
                      ).map((preset) => (
                        <TouchableOpacity
                          key={preset}
                          style={styles.quickCustomChip}
                          onPress={() => setCustomVenueName(preset)}
                        >
                          <Text style={styles.quickCustomChipText}>{preset}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : isLoadingVenues ? (
                <SkeletonGroup label="Memuat daftar venue rekanan..." style={styles.venueSkeletonCard}>
                  <View style={styles.selectedVenueTop}>
                    <SkeletonBox width={36} height={36} borderRadius={THEME.radius.md} />
                    <View style={styles.selectedVenueInfo}>
                      <SkeletonBox width="68%" height={15} />
                      <SkeletonBox width="88%" height={12} style={{ marginTop: 6 }} />
                    </View>
                  </View>
                  <View style={styles.selectedVenueBottom}>
                    <SkeletonBox width={112} height={12} />
                    <SkeletonBox width={74} height={12} />
                  </View>
                </SkeletonGroup>
              ) : selectedVenue ? (
                <TouchableOpacity
                  style={[styles.selectedVenueCard, { borderColor: THEME.colors.primaryBorder }]}
                  activeOpacity={0.85}
                  onPress={() => setIsVenueSheetOpen(true)}
                >
                  <View style={styles.selectedVenueTop}>
                    <View style={[styles.venuePinBadge, { backgroundColor: THEME.colors.primaryMuted }]}>
                      <MapPinIcon color={THEME.colors.primary} size={16} />
                    </View>
                    <View style={styles.selectedVenueInfo}>
                      <Text style={styles.selectedVenueName} numberOfLines={2}>
                        {selectedVenue.name}
                      </Text>
                      <Text style={styles.selectedVenueAddress} numberOfLines={1}>
                        {selectedVenue.address}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.selectedVenueBottom}>
                    <Text
                      style={[
                        styles.selectedVenueRate,
                        {
                          color:
                            selectedVenue.rate_hourly_min > 0
                              ? THEME.colors.primary
                              : THEME.colors.textMuted
                        }
                      ]}
                    >
                      {selectedVenue.rate_hourly_min > 0
                        ? `IDR ${selectedVenue.rate_hourly_min.toLocaleString('id-ID')}/jam`
                        : 'Tarif belum terdata'}
                    </Text>
                    <View style={styles.changeVenuePill}>
                      <Text style={styles.changeVenueText}>Ganti Venue</Text>
                      <ChevronRightIcon color={THEME.colors.text} size={13} />
                    </View>
                  </View>
                </TouchableOpacity>
              ) : venueLoadError ? (
                <View style={styles.venueFallbackCard}>
                  <Text style={styles.venueFallbackText}>
                    Gagal memuat venue dari server.
                  </Text>
                  <View style={styles.venueFallbackActions}>
                    <TouchableOpacity
                      style={styles.venueFallbackBtn}
                      onPress={() => fetchVenues()}
                    >
                      <Text style={[styles.venueFallbackBtnText, { color: THEME.colors.primary }]}>
                        Muat Ulang
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.venueFallbackBtn}
                      onPress={() => {
                        setIsCustomVenue(true);
                        setSelectedVenueId(null);
                      }}
                    >
                      <Text style={styles.venueFallbackBtnText}>Isi Lokasi Kustom</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.venueEmptyPickerCard}
                  activeOpacity={0.85}
                  onPress={() => setIsVenueSheetOpen(true)}
                >
                  <View style={styles.selectedVenueTop}>
                    <View style={[styles.venuePinBadge, { backgroundColor: THEME.colors.cardElevated }]}>
                      <MapPinIcon color={THEME.colors.textSecondary} size={16} />
                    </View>
                    <View style={styles.selectedVenueInfo}>
                      <Text style={styles.selectedVenueName}>Pilih Venue Lapangan</Text>
                      <Text style={styles.selectedVenueAddress} numberOfLines={1}>
                        Tap untuk pilih venue rekanan atau ganti ke Lokasi Kustom
                      </Text>
                    </View>
                    <View style={styles.changeVenuePill}>
                      <Text style={[styles.changeVenueText, { color: THEME.colors.primary }]}>Pilih</Text>
                      <ChevronRightIcon color={THEME.colors.primary} size={13} />
                    </View>
                  </View>
                </TouchableOpacity>
              )}
            </View>

            {/* Jadwal: Hari & Tanggal */}
            <View style={styles.fieldSection}>
              <View style={styles.fieldHeader}>
                <Text style={styles.fieldEyebrow}>HARI & TANGGAL</Text>
                <Text style={[styles.timeValueText, { color: THEME.colors.primary }]}>
                  {selectedDayMeta.shortDay} · {selectedDayMeta.dateStr}
                </Text>
              </View>
              <View style={styles.dayCardsRow}>
                {dayOptions.map((d) => {
                  const active = selectedDayOffset === d.offset;
                  return (
                    <TouchableOpacity
                      key={d.offset}
                      style={[
                        styles.dayCard,
                        active && {
                          borderColor: THEME.colors.primary,
                          backgroundColor: THEME.colors.primaryMuted
                        }
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setSelectedDayOffset(d.offset)}
                    >
                      <Text
                        style={[
                          styles.dayCardTop,
                          active && { color: THEME.colors.primary }
                        ]}
                        numberOfLines={1}
                      >
                        {d.shortDay}
                      </Text>
                      <Text style={[styles.dayCardNum, active && { color: THEME.colors.text }]}>
                        {d.dateNum}
                      </Text>
                      <Text style={styles.dayCardMonth}>{d.monthShort}</Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  style={[
                    styles.dayCard,
                    selectedDayOffset >= 3 && {
                      borderColor: THEME.colors.primary,
                      backgroundColor: THEME.colors.primaryMuted
                    }
                  ]}
                  activeOpacity={0.8}
                  onPress={() => {
                    const target = new Date();
                    target.setDate(target.getDate() + selectedDayOffset);
                    setCalendarMonthDate(new Date(target.getFullYear(), target.getMonth(), 1));
                    setIsCalendarOpen(true);
                  }}
                >
                  {selectedDayOffset >= 3 ? (
                    <>
                      <Text style={[styles.dayCardTop, { color: THEME.colors.primary }]} numberOfLines={1}>
                        {selectedDayMeta.shortDay}
                      </Text>
                      <Text style={[styles.dayCardNum, { color: THEME.colors.text }]}>
                        {selectedDayMeta.dateNum}
                      </Text>
                      <Text style={styles.dayCardMonth}>{selectedDayMeta.monthShort}</Text>
                    </>
                  ) : (
                    <>
                      <Text style={styles.dayCardTop} numberOfLines={1}>
                        Kalender
                      </Text>
                      <View style={styles.calendarCardIconWrap}>
                        <CalendarIcon color={THEME.colors.primary} size={18} />
                      </View>
                      <Text style={styles.dayCardMonth}>Pilih Tgl</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Jam Kickoff (Time-Aware) */}
            <View
              style={styles.fieldSection}
              onLayout={(e) => {
                sectionYRef.current.customTime = e.nativeEvent.layout.y;
              }}
            >
              <View style={styles.fieldHeader}>
                <Text style={styles.fieldEyebrow}>WAKTU MULAI</Text>
                <Text style={[styles.timeValueText, { color: THEME.colors.primary }]}>
                  {selectedTime} WIB
                </Text>
              </View>
              <View style={styles.quickChipsGrid}>
                {TIME_SLOTS.map((t) => {
                  const isPast = isTimeSlotPast(t, selectedDayOffset);
                  const active = selectedTime === t && !isPast;
                  return (
                    <TouchableOpacity
                      key={t}
                      style={[
                        styles.quickChipTime,
                        active && {
                          backgroundColor: THEME.colors.primaryMuted,
                          borderColor: THEME.colors.primary
                        },
                        isPast && styles.quickChipDisabled
                      ]}
                      activeOpacity={0.8}
                      disabled={isPast}
                      onPress={() => syncTimeSelection(t)}
                    >
                      <Text
                        style={[
                          styles.quickChipText,
                          active && { color: THEME.colors.primary, fontFamily: THEME.typography.fonts.bold },
                          isPast && styles.quickChipTextDisabled
                        ]}
                      >
                        {t}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Custom Time Input (HH : MM) */}
              <View style={styles.customTimeRow}>
                <Text style={styles.customTimeLabel}>Jam Lainnya</Text>
                <View style={styles.customTimeInputs}>
                  <TextInput
                    style={[
                      styles.customTimeBox,
                      timeFieldFocused === 'hour' && styles.customTimeBoxFocused
                    ]}
                    value={customHour}
                    onChangeText={(val) => {
                      const digits = val.replace(/[^0-9]/g, '').slice(0, 2);
                      setCustomHour(digits);
                      const h = parseInt(digits, 10);
                      const m = parseInt(customMinute || '0', 10);
                      if (!Number.isNaN(h) && h >= 0 && h <= 23 && !Number.isNaN(m) && m >= 0 && m <= 59) {
                        setSelectedTime(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
                      }
                    }}
                    onFocus={() => {
                      setTimeFieldFocused('hour');
                      handleFieldFocus('customTime');
                    }}
                    onBlur={() => {
                      setTimeFieldFocused(null);
                      handleFieldBlur('customTime');
                      const h = Math.min(23, Math.max(0, parseInt(customHour || '0', 10) || 0));
                      const m = Math.min(59, Math.max(0, parseInt(customMinute || '0', 10) || 0));
                      syncTimeSelection(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
                    }}
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder="19"
                    placeholderTextColor={THEME.colors.textMuted}
                    selectTextOnFocus
                    accessibilityLabel="Jam kickoff custom"
                  />
                  <Text style={styles.customTimeColon}>:</Text>
                  <TextInput
                    style={[
                      styles.customTimeBox,
                      timeFieldFocused === 'minute' && styles.customTimeBoxFocused
                    ]}
                    value={customMinute}
                    onChangeText={(val) => {
                      const digits = val.replace(/[^0-9]/g, '').slice(0, 2);
                      setCustomMinute(digits);
                      const h = parseInt(customHour || '0', 10);
                      const m = parseInt(digits, 10);
                      if (!Number.isNaN(h) && h >= 0 && h <= 23 && !Number.isNaN(m) && m >= 0 && m <= 59) {
                        setSelectedTime(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
                      }
                    }}
                    onFocus={() => {
                      setTimeFieldFocused('minute');
                      handleFieldFocus('customTime');
                    }}
                    onBlur={() => {
                      setTimeFieldFocused(null);
                      handleFieldBlur('customTime');
                      const h = Math.min(23, Math.max(0, parseInt(customHour || '0', 10) || 0));
                      const m = Math.min(59, Math.max(0, parseInt(customMinute || '0', 10) || 0));
                      syncTimeSelection(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
                    }}
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder="00"
                    placeholderTextColor={THEME.colors.textMuted}
                    selectTextOnFocus
                    accessibilityLabel="Menit kickoff custom"
                  />
                  <Text style={styles.customTimeWib}>WIB</Text>
                </View>
              </View>
              {selectedDayOffset === 0 && isTimeSlotPast(selectedTime, 0) && (
                <Text style={styles.customTimeWarning}>
                  Jam {selectedTime} WIB sudah lewat untuk hari ini.
                </Text>
              )}
            </View>

            {/* Durasi & Total Biaya */}
            <View style={styles.fieldSection}>
              <Text style={styles.fieldEyebrow}>DURASI MAIN</Text>
              <View style={styles.durationRow}>
                {[1, 2, 3].map((dur) => {
                  const active = durationHours === dur;
                  return (
                    <TouchableOpacity
                      key={dur}
                      style={[
                        styles.durationBtn,
                        active && {
                          backgroundColor: THEME.colors.primaryMuted,
                          borderColor: THEME.colors.primary
                        }
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setDurationHours(dur)}
                    >
                      <Text
                        style={[
                          styles.durationBtnText,
                          active && { color: THEME.colors.primary, fontFamily: THEME.typography.fonts.bold }
                        ]}
                      >
                        {dur} Jam
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Total Biaya Sewa + Toggle Gratis */}
            <View
              style={styles.fieldSection}
              onLayout={(e) => {
                sectionYRef.current.cost = e.nativeEvent.layout.y;
              }}
            >
              <View style={styles.fieldHeader}>
                <Text style={styles.fieldEyebrow}>TOTAL BIAYA SEWA</Text>
                <View style={styles.costActionPills}>
                  {costOverride !== null && suggestedTotalCost > 0 ? (
                    <TouchableOpacity
                      style={styles.freeTogglePill}
                      activeOpacity={0.8}
                      onPress={() => setCostOverride(null)}
                    >
                      <Text style={styles.freeToggleText}>Pakai Tarif Venue</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={styles.freeTogglePill}
                      activeOpacity={0.8}
                      onPress={() => {
                        scrollFieldIntoView('cost');
                        costInputRef.current?.focus();
                      }}
                    >
                      <Text style={styles.freeToggleText}>Edit</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={[
                      styles.freeTogglePill,
                      isFree && {
                        backgroundColor: THEME.colors.successSoft,
                        borderColor: THEME.colors.successBorder
                      }
                    ]}
                    activeOpacity={0.8}
                    onPress={() => setCostOverride(isFree && suggestedTotalCost > 0 ? null : '0')}
                  >
                    <Text
                      style={[
                        styles.freeToggleText,
                        isFree && { color: THEME.colors.success }
                      ]}
                    >
                      {isFree ? 'Gratis Aktif' : 'Set Gratis'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
              <InputForm
                inputRef={costInputRef}
                value={totalCost}
                onChangeText={(val) => {
                  const digits = val.replace(/[^0-9]/g, '');
                  if (digits === '') {
                    setCostOverride('');
                    return;
                  }
                  const numericVal = Number(digits);
                  if (!isCustomVenue && hourlyRate > 0 && numericVal === suggestedTotalCost) {
                    setCostOverride(null);
                    return;
                  }
                  setCostOverride(numericVal.toLocaleString('id-ID'));
                }}
                keyboardType="numeric"
                returnKeyType="done"
                placeholder="200000"
                leftIcon="IDR"
                onFocus={() => handleFieldFocus('cost')}
                onBlur={() => handleFieldBlur('cost')}
                onSubmitEditing={Keyboard.dismiss}
              />
              <View style={styles.costReceiptCard}>
                {!isCustomVenue && hourlyRate > 0 ? (
                  <>
                    <View style={styles.costReceiptRow}>
                      <Text style={styles.costReceiptKey}>Tarif venue</Text>
                      <Text style={styles.costReceiptVal}>
                        IDR {hourlyRate.toLocaleString('id-ID')} / jam
                      </Text>
                    </View>
                    <View style={styles.costReceiptRow}>
                      <Text style={styles.costReceiptKey}>Durasi main</Text>
                      <Text style={styles.costReceiptVal}>× {durationHours} jam</Text>
                    </View>
                    <View style={styles.costReceiptDivider} />
                    <View style={styles.costReceiptRow}>
                      <Text style={styles.costReceiptTotalKey}>
                        {costOverride === null ? 'Total otomatis' : 'Rekomendasi tarif'}
                      </Text>
                      <Text
                        style={[
                          styles.costReceiptTotalVal,
                          costOverride === null && { color: THEME.colors.primary }
                        ]}
                      >
                        IDR {suggestedTotalCost.toLocaleString('id-ID')}
                      </Text>
                    </View>
                    {costOverride !== null && (
                      <View style={styles.costReceiptRow}>
                        <Text style={styles.costReceiptKey}>Status input</Text>
                        <Text style={[styles.costReceiptVal, { color: THEME.colors.warning }]}>
                          Diedit manual
                        </Text>
                      </View>
                    )}
                  </>
                ) : (
                  <View style={styles.costReceiptRow}>
                    <Text style={styles.costReceiptKey}>Tarif venue</Text>
                    <Text style={styles.costReceiptVal}>
                      {isCustomVenue ? 'Lokasi kustom · Input manual' : 'Belum terdata · Input manual'}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* Estimasi Patungan Card */}
            <View style={[styles.patunganCalcCard, { borderColor: THEME.colors.primaryBorder }]}>
              <View style={styles.patunganCalcHeader}>
                <Text style={styles.patunganCalcLabel}>ESTIMASI PATUNGAN</Text>
                <Text style={[styles.patunganCalcQuota, { color: THEME.colors.primary }]}>
                  {parsedCost > 0
                    ? `IDR ${parsedCost.toLocaleString('id-ID')} ÷ ${quota} org`
                    : `${quota} Pemain`}
                </Text>
              </View>
              <View style={styles.patunganCalcPriceRow}>
                <Text style={[styles.patunganCalcPrice, { color: THEME.colors.primary }]}>
                  {isCostValid ? (isFree ? 'Gratis' : `IDR ${splitPerPerson.toLocaleString('id-ID')}`) : '—'}
                </Text>
                {parsedCost > 0 && <Text style={styles.patunganCalcPerOrg}> / pemain</Text>}
              </View>
            </View>
          </View>
        )}

        {/* STEP 3: Aturan & Konfirmasi Publikasi */}
        {step === 3 && (
          <View style={styles.stepBody}>
            {/* Minimal Credit Score */}
            <View style={styles.fieldSection}>
              <View style={styles.fieldHeader}>
                <View style={styles.eyebrowWithIcon}>
                  <ShieldIcon color={creditTierMeta.color} size={14} />
                  <Text style={styles.fieldEyebrow}>MINIMAL CREDIT SCORE</Text>
                </View>
                <Text style={[styles.creditSelectedLabel, { color: creditTierMeta.color }]}>
                  {minCreditScore}+ · {creditTierMeta.label}
                </Text>
              </View>
              <View style={styles.creditQuickRow}>
                {[
                  { score: 60, sub: 'Terbuka' },
                  { score: 70, sub: 'Sportif' },
                  { score: 80, sub: 'Disiplin' },
                  { score: 90, sub: 'Elit' }
                ].map((tier) => {
                  const active = minCreditScore === tier.score;
                  return (
                    <TouchableOpacity
                      key={tier.score}
                      style={[
                        styles.creditBtn,
                        active && {
                          backgroundColor: THEME.colors.primaryMuted,
                          borderColor: THEME.colors.primary
                        }
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setMinCreditScore(tier.score)}
                    >
                      <Text
                        style={[
                          styles.creditBtnText,
                          active && { color: THEME.colors.primary }
                        ]}
                      >
                        {tier.score}+
                      </Text>
                      <Text style={styles.creditBtnSub}>{tier.sub}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.creditHelper}>
                Pemain dengan Credit Score di bawah {minCreditScore} tidak bisa masuk ke lobi ini.
              </Text>
            </View>

            {/* Target Level Main (Multi-select) */}
            <View style={styles.fieldSection}>
              <View style={styles.fieldHeader}>
                <Text style={styles.fieldEyebrow}>TARGET LEVEL MAIN</Text>
                <Text style={styles.skillSelectedSummary}>{skillLevelDisplayLabel}</Text>
              </View>
              <View style={styles.skillChipRow}>
                <TouchableOpacity
                  style={[
                    styles.skillChip,
                    selectedSkillLevels.length === 0 && styles.skillChipActive
                  ]}
                  activeOpacity={0.8}
                  onPress={() => setSelectedSkillLevels([])}
                >
                  <Text
                    style={[
                      styles.skillChipText,
                      selectedSkillLevels.length === 0 && styles.skillChipTextActive
                    ]}
                  >
                    Semua Level
                  </Text>
                </TouchableOpacity>
                {SKILL_LEVEL_OPTIONS.map((level) => {
                  const active = selectedSkillLevels.includes(level);
                  return (
                    <TouchableOpacity
                      key={level}
                      style={[styles.skillChip, active && styles.skillChipActive]}
                      activeOpacity={0.8}
                      onPress={() => handleToggleSkillLevel(level)}
                    >
                      <Text
                        style={[styles.skillChipText, active && styles.skillChipTextActive]}
                      >
                        {level}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.creditHelper}>
                Bisa pilih lebih dari 1 level (mis. Beginner + Intermediate), atau pilih Semua Level.
              </Text>
            </View>

            {/* Catatan Host (Opsional) */}
            <View
              style={styles.fieldSection}
              onLayout={(e) => {
                sectionYRef.current.notes = e.nativeEvent.layout.y;
              }}
            >
              <View style={styles.fieldHeader}>
                <Text style={styles.fieldEyebrow}>CATATAN HOST (OPSIONAL)</Text>
                <Text style={styles.notesCounter}>{hostNotes.length}/500</Text>
              </View>
              <View style={styles.notesInputBox}>
                <TextInput
                  style={styles.notesInput}
                  value={hostNotes}
                  onChangeText={setHostNotes}
                  placeholder="Contoh: Lapang 2, bawa sepatu non-marking, kumpul 10 menit sebelum mulai..."
                  placeholderTextColor={THEME.colors.textMuted}
                  multiline
                  maxLength={500}
                  textAlignVertical="top"
                  onFocus={() => handleFieldFocus('notes')}
                  onBlur={() => handleFieldBlur('notes')}
                />
              </View>
            </View>

            {/* Pratinjau Kartu Explore (Match Pass) */}
            <View style={styles.fieldSection}>
              <Text style={styles.fieldEyebrow}>PRATINJAU KARTU EXPLORE</Text>
              <BentoCard
                eyebrow={`${(sport ?? 'MABAR').toUpperCase()} · ${quota} SLOT`}
                title={title.trim() || 'Sesi Mabar Baru'}
                subtitle={`${resolvedVenueName} · ${selectedDayMeta.dateStr} · ${selectedTime} WIB`}
                accentColor={activeSportConfig.color}
                priceLabel="EST. PATUNGAN"
                priceValue={
                  parsedCost > 0 ? `IDR ${splitPerPerson.toLocaleString('id-ID')} / org` : 'Gratis'
                }
              >
                <QuotaPips
                  filled={1}
                  total={quota}
                  variant={sport === 'Badminton' ? 'badminton' : 'futsal'}
                  label="HOST MASUK OTOMATIS DI SLOT #1"
                  groups={quota % 2 === 0 ? 2 : 1}
                />
              </BentoCard>
            </View>

            {/* Ringkasan Konfirmasi (Ledger) */}
            <View style={styles.summaryLedgerCard}>
              <Text style={styles.fieldEyebrow}>RINGKASAN SESI</Text>
              <View style={styles.ledgerDivider} />
              <View style={styles.ledgerRow}>
                <Text style={styles.ledgerKey}>Cabang & Kuota</Text>
                <Text style={styles.ledgerVal}>
                  {sport} ({quota} slot)
                </Text>
              </View>
              <View style={styles.ledgerRow}>
                <Text style={styles.ledgerKey}>Jadwal & Durasi</Text>
                <Text style={styles.ledgerVal}>
                  {selectedDayMeta.shortDay} ({selectedDayMeta.dateStr}), {selectedTime} WIB · {durationHours} Jam
                </Text>
              </View>
              <View style={styles.ledgerRow}>
                <Text style={styles.ledgerKey}>Lokasi</Text>
                <Text style={styles.ledgerVal} numberOfLines={1}>
                  {resolvedVenueName}
                </Text>
              </View>
              <View style={styles.ledgerRow}>
                <Text style={styles.ledgerKey}>Target Level</Text>
                <Text style={styles.ledgerVal}>{skillLevelDisplayLabel}</Text>
              </View>
              <View style={styles.ledgerRow}>
                <Text style={styles.ledgerKey}>Total Sewa</Text>
                <Text style={[styles.ledgerVal, { color: THEME.colors.primary }]}>
                  {parsedCost > 0 ? `IDR ${parsedCost.toLocaleString('id-ID')}` : 'Gratis'}
                </Text>
              </View>
            </View>
          </View>
        )}
        </ScrollView>

        {/* Sticky Bottom CTA (disembunyikan saat keyboard terbuka agar input & estimasi patungan leluasa terlihat) */}
        {keyboardHeight === 0 && (
          <View style={[styles.footerBar, { paddingBottom: Math.max(insets.bottom + 14, 24) }]}>
            <CustomButton
              label={
                isSubmitting
                  ? 'Membuat Sesi...'
                  : step === 1
                  ? 'Lanjut · Lokasi & Biaya'
                  : step === 2
                  ? 'Lanjut · Konfirmasi'
                  : 'Buat & Publikasikan Sesi'
              }
              disabled={isSubmitting}
              loading={isSubmitting}
              onPress={handleNextStep}
            />
          </View>
        )}
      </KeyboardAvoidingView>

      {/* Venue Picker Bottom Sheet Modal */}
      <Modal
        visible={isVenueSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsVenueSheetOpen(false)}
      >
        <KeyboardAvoidingView
          style={[
            styles.flexContainer,
            venueModalAndroidLift > 0 && { paddingBottom: venueModalAndroidLift }
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          onLayout={onVenueModalLayout}
        >
          <Pressable style={styles.sheetBackdrop} onPress={() => setIsVenueSheetOpen(false)}>
          <Pressable
            style={[styles.sheetContainer, { paddingBottom: Math.max(insets.bottom + 16, 28) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Pilih Venue Lapangan</Text>
              <TouchableOpacity style={styles.sheetCloseBtn} onPress={() => setIsVenueSheetOpen(false)}>
                <CloseIcon color={THEME.colors.text} size={15} />
              </TouchableOpacity>
            </View>

            {/* Search Venue */}
            <View style={styles.sheetSearchBox}>
              <SearchIcon color={THEME.colors.textMuted} size={16} />
              <TextInput
                style={styles.sheetSearchInput}
                value={venueSearch}
                onChangeText={setVenueSearch}
                placeholder="Cari nama lapangan atau area..."
                placeholderTextColor={THEME.colors.textMuted}
              />
            </View>

            {/* Filter Chips */}
            <View style={styles.sheetFilterRow}>
              {!isEsportsSport(sport) && (
                <TouchableOpacity
                  style={[
                    styles.sheetFilterChip,
                    venueFilterSportOnly && {
                      borderColor: THEME.colors.primary,
                      backgroundColor: THEME.colors.primaryMuted
                    }
                  ]}
                  onPress={() => setVenueFilterSportOnly(true)}
                >
                  <Text
                    style={[
                      styles.sheetFilterText,
                      venueFilterSportOnly && { color: THEME.colors.primary }
                    ]}
                  >
                    Khusus {sport}
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[
                  styles.sheetFilterChip,
                  (!venueFilterSportOnly || isEsportsSport(sport)) && {
                    borderColor: THEME.colors.primary,
                    backgroundColor: THEME.colors.primaryMuted
                  }
                ]}
                onPress={() => setVenueFilterSportOnly(false)}
              >
                <Text
                  style={[
                    styles.sheetFilterText,
                    (!venueFilterSportOnly || isEsportsSport(sport)) && { color: THEME.colors.primary }
                  ]}
                >
                  Semua Venue ({venuesList.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.sheetFilterChip}
                onPress={() => {
                  setIsCustomVenue(true);
                  setSelectedVenueId(null);
                  setIsVenueSheetOpen(false);
                }}
              >
                <Text style={styles.sheetFilterText}>+ Lokasi Kustom</Text>
              </TouchableOpacity>
            </View>

            {/* Area / Kecamatan Filter Chips */}
            {venueAreaOptions.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.sheetAreaScroll}
                contentContainerStyle={styles.sheetAreaRow}
              >
                {venueAreaOptions.map((areaOpt) => {
                  const active = venueFilterArea === areaOpt.value;
                  return (
                    <TouchableOpacity
                      key={areaOpt.value}
                      style={[
                        styles.sheetAreaChip,
                        active && styles.sheetAreaChipActive
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setVenueFilterArea(areaOpt.value)}
                    >
                      <Text
                        style={[
                          styles.sheetAreaChipText,
                          active && styles.sheetAreaChipTextActive
                        ]}
                      >
                        {areaOpt.label} ({areaOpt.count})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            <ScrollView style={styles.sheetList} showsVerticalScrollIndicator={false}>
              {filteredVenues.length === 0 ? (
                <View style={styles.sheetEmpty}>
                  <Text style={styles.sheetEmptyText}>
                    Tidak ada venue yang cocok. Coba tampilkan semua venue atau pakai lokasi kustom.
                  </Text>
                  {venueFilterArea !== ALL_VENUE_AREAS && (
                    <TouchableOpacity
                      style={styles.sheetResetAreaBtn}
                      activeOpacity={0.8}
                      onPress={() => setVenueFilterArea(ALL_VENUE_AREAS)}
                    >
                      <Text style={styles.sheetResetAreaText}>Reset Filter Area</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                filteredVenues.map((v) => {
                  const isSelected = !isCustomVenue && selectedVenueId === v.id;
                  const areaLabel = extractVenueArea(v);
                  return (
                    <TouchableOpacity
                      key={v.id}
                      style={[
                        styles.sheetVenueRow,
                        isSelected && {
                          borderColor: THEME.colors.primary,
                          backgroundColor: THEME.colors.primaryMuted
                        }
                      ]}
                      activeOpacity={0.8}
                      onPress={() => handleSelectVenue(v)}
                    >
                      <View style={styles.sheetVenueInfo}>
                        <Text
                          style={[styles.sheetVenueName, isSelected && { color: THEME.colors.primary }]}
                          numberOfLines={2}
                        >
                          {v.name}
                        </Text>
                        <Text style={styles.sheetVenueAddress} numberOfLines={1}>
                          {areaLabel} · {v.address}
                        </Text>
                        <Text
                          style={[
                            styles.sheetVenueRate,
                            {
                              color:
                                v.rate_hourly_min > 0
                                  ? THEME.colors.primary
                                  : THEME.colors.textMuted
                            }
                          ]}
                        >
                          {v.rate_hourly_min > 0
                            ? `IDR ${v.rate_hourly_min.toLocaleString('id-ID')}/jam`
                            : 'Tarif belum terdata'}
                        </Text>
                      </View>
                      {isSelected && (
                        <View style={[styles.checkBadge, { backgroundColor: THEME.colors.primary }]}>
                          <CheckIcon color={THEME.colors.textOnPrimary} size={11} />
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* Calendar Date Picker Modal */}
      <Modal
        visible={isCalendarOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsCalendarOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setIsCalendarOpen(false)}>
          <Pressable
            style={[styles.calendarSheetContainer, { paddingBottom: Math.max(insets.bottom + 16, 28) }]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Pilih Tanggal Main</Text>
              <TouchableOpacity style={styles.sheetCloseBtn} onPress={() => setIsCalendarOpen(false)}>
                <CloseIcon color={THEME.colors.text} size={15} />
              </TouchableOpacity>
            </View>

            <View style={styles.calendarMonthHeader}>
              <TouchableOpacity
                style={[styles.calendarNavBtn, isCurrentCalendarMonth && styles.calendarNavBtnDisabled]}
                disabled={isCurrentCalendarMonth}
                activeOpacity={0.8}
                onPress={() =>
                  setCalendarMonthDate(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                  )
                }
              >
                <ChevronLeftIcon
                  color={isCurrentCalendarMonth ? THEME.colors.textMuted : THEME.colors.text}
                  size={16}
                />
              </TouchableOpacity>
              <Text style={styles.calendarMonthTitle}>
                {MONTH_NAMES_FULL[calendarMonthDate.getMonth()]} {calendarMonthDate.getFullYear()}
              </Text>
              <TouchableOpacity
                style={styles.calendarNavBtn}
                activeOpacity={0.8}
                onPress={() =>
                  setCalendarMonthDate(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                  )
                }
              >
                <ChevronRightIcon color={THEME.colors.text} size={16} />
              </TouchableOpacity>
            </View>

            <View style={styles.calendarWeekRow}>
              {WEEKDAY_HEADERS.map((wd) => (
                <Text key={wd} style={styles.calendarWeekdayText}>
                  {wd}
                </Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <View key={`empty-${idx}`} style={styles.calendarDayCell} />;
                }
                const isPast = cell.offset < 0;
                const isToday = cell.offset === 0;
                const isSelected = cell.offset === selectedDayOffset;

                return (
                  <View key={cell.date.toISOString()} style={styles.calendarDayCell}>
                    <TouchableOpacity
                      style={[
                        styles.calendarDayBtn,
                        isToday && !isSelected && styles.calendarDayToday,
                        isSelected && styles.calendarDaySelected,
                        isPast && styles.calendarDayPast
                      ]}
                      disabled={isPast}
                      activeOpacity={0.8}
                      onPress={() => {
                        setSelectedDayOffset(cell.offset);
                        setIsCalendarOpen(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.calendarDayText,
                          isSelected && styles.calendarDayTextSelected,
                          isPast && styles.calendarDayTextPast
                        ]}
                      >
                        {cell.date.getDate()}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Custom Alert Modal */}
      <CustomAlertModal
        visible={alertConfig.visible}
        type={alertConfig.type}
        title={alertConfig.title}
        message={alertConfig.message}
        primaryButtonText={alertConfig.primaryButtonText}
        secondaryButtonText={alertConfig.secondaryButtonText}
        onPrimaryPress={() => {
          if (alertConfig.onConfirm) alertConfig.onConfirm();
          else closeAlert();
        }}
        onSecondaryPress={closeAlert}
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
  flexContainer: {
    flex: 1
  },
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background
  },
  contentContainer: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 10,
    paddingBottom: 28
  },
  wizardTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: THEME.colors.background
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  wizardTitleBox: {
    alignItems: 'center'
  },
  wizardTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 16,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  wizardSubtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    marginTop: 2,
    includeFontPadding: false
  },
  stepPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: THEME.radius.full,
    borderWidth: 1
  },
  stepPillText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    letterSpacing: 0.4,
    includeFontPadding: false
  },
  stepperBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 6,
    marginBottom: 6
  },
  stepSegment: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: THEME.colors.cardElevated
  },
  stepBody: {
    gap: 18
  },
  fieldSection: {
    gap: 8
  },
  fieldHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  eyebrowWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  fieldEyebrow: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    letterSpacing: 0.8,
    includeFontPadding: false
  },
  charCounter: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 10,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  sportActiveTag: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    includeFontPadding: false
  },
  sportPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  sportPill: {
    flexGrow: 1,
    minWidth: '30%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  sportPillText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11.5,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  sectionDivider: {
    height: 1,
    backgroundColor: THEME.colors.border
  },
  checkBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  segmentedTrack: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    padding: 4,
    gap: 4
  },
  segmentedThumb: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  segmentedText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  fieldHelperText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textMuted,
    lineHeight: 16,
    includeFontPadding: false
  },
  quotaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12
  },
  quotaNumRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6
  },
  quotaValue: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 30,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  quotaUnit: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 14,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  quotaHint: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    marginTop: 2,
    includeFontPadding: false
  },
  stepperControls: {
    flexDirection: 'row',
    gap: 8
  },
  stepperBtn: {
    width: 42,
    height: 42,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepperBtnDisabled: {
    opacity: 0.35
  },
  stepperMinusIcon: {
    fontSize: 22,
    color: THEME.colors.text,
    fontFamily: THEME.typography.fonts.bold,
    includeFontPadding: false
  },
  stepperPlusIcon: {
    fontSize: 20,
    color: THEME.colors.textOnPrimary,
    fontFamily: THEME.typography.fonts.bold,
    includeFontPadding: false
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12
  },
  presetChip: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    alignItems: 'center'
  },
  presetChipText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  visibilityStatusText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    includeFontPadding: false
  },
  visibilityRow: {
    flexDirection: 'row',
    gap: 10
  },
  visibilityCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.lg,
    padding: 12,
    gap: 10
  },
  visibilityIconWrap: {
    width: 34,
    height: 34,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.cardElevated,
    alignItems: 'center',
    justifyContent: 'center'
  },
  visibilityTextBox: {
    flex: 1,
    gap: 2
  },
  visibilityTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  visibilityDesc: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 10,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  inlineActionText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    includeFontPadding: false
  },
  venueSkeletonCard: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.lg,
    padding: 14,
    gap: 12
  },
  venueFallbackCard: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.lg,
    padding: 14,
    gap: 10
  },
  venueFallbackText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  venueFallbackActions: {
    flexDirection: 'row',
    gap: 8
  },
  venueFallbackBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border
  },
  venueFallbackBtnText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  selectedVenueCard: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderRadius: THEME.radius.lg,
    padding: 14,
    gap: 12
  },
  selectedVenueTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10
  },
  venuePinBadge: {
    width: 34,
    height: 34,
    borderRadius: THEME.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2
  },
  selectedVenueInfo: {
    flex: 1,
    gap: 3
  },
  selectedVenueName: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 14,
    color: THEME.colors.text,
    lineHeight: 19,
    includeFontPadding: false
  },
  selectedVenueAddress: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  selectedVenueBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border
  },
  selectedVenueRate: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12,
    includeFontPadding: false
  },
  changeVenuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border
  },
  changeVenueText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  customVenueWrap: {
    gap: 8
  },
  quickCustomRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  quickCustomChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border
  },
  quickCustomChipText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  dayCardsRow: {
    flexDirection: 'row',
    gap: 8
  },
  dayCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    gap: 2
  },
  dayCardTop: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 10,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  dayCardNum: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 17,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  dayCardMonth: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 10,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  timeValueText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12,
    includeFontPadding: false
  },
  quickChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  quickChipTime: {
    width: '18.2%',
    paddingVertical: 9,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center'
  },
  quickChipDisabled: {
    opacity: 0.3
  },
  customTimeRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10
  },
  customTimeLabel: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 12.5,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  customTimeInputs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  customTimeBox: {
    width: 44,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#141720',
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    color: THEME.colors.text,
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 0,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  customTimeBoxFocused: {
    borderColor: THEME.colors.primary
  },
  customTimeColon: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 15,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  customTimeWib: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    color: THEME.colors.textMuted,
    marginLeft: 2,
    includeFontPadding: false
  },
  customTimeWarning: {
    marginTop: 6,
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11.5,
    color: THEME.colors.warning,
    includeFontPadding: false
  },
  quickChipText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  quickChipTextDisabled: {
    textDecorationLine: 'line-through'
  },
  durationRow: {
    flexDirection: 'row',
    gap: 8
  },
  durationBtn: {
    flex: 1,
    height: 42,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  durationBtnText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  freeTogglePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border
  },
  freeToggleText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 10,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  patunganCalcCard: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderRadius: THEME.radius.lg,
    padding: 15,
    gap: 4
  },
  patunganCalcHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  patunganCalcLabel: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 10,
    color: THEME.colors.textSecondary,
    letterSpacing: 0.8,
    includeFontPadding: false
  },
  patunganCalcQuota: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    includeFontPadding: false
  },
  patunganCalcPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 2
  },
  patunganCalcPrice: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 24,
    includeFontPadding: false
  },
  patunganCalcPerOrg: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  creditSelectedLabel: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    includeFontPadding: false
  },
  creditQuickRow: {
    flexDirection: 'row',
    gap: 8
  },
  creditBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center',
    gap: 2
  },
  creditBtnText: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 14,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  creditBtnSub: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 10,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  creditHelper: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    lineHeight: 16,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  skillSelectedSummary: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  skillChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  skillChip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  skillChipActive: {
    backgroundColor: THEME.colors.primaryMuted,
    borderColor: THEME.colors.primary
  },
  skillChipText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12.5,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  skillChipTextActive: {
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.primary
  },
  notesCounter: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 10.5,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  notesInputBox: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11
  },
  notesInput: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: THEME.colors.text,
    minHeight: 74,
    padding: 0
  },
  summaryLedgerCard: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.lg,
    padding: 15,
    gap: 10
  },
  ledgerDivider: {
    height: 1,
    backgroundColor: THEME.colors.border
  },
  ledgerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12
  },
  ledgerKey: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  ledgerVal: {
    flex: 1,
    textAlign: 'right',
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  footerBar: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 12,
    backgroundColor: THEME.colors.card,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.cardBorder
  },
  // Bottom Sheet Modal
  sheetBackdrop: {
    flex: 1,
    backgroundColor: THEME.colors.overlay,
    justifyContent: 'flex-end'
  },
  sheetContainer: {
    backgroundColor: THEME.colors.card,
    borderTopLeftRadius: THEME.radius.xl,
    borderTopRightRadius: THEME.radius.xl,
    borderTopWidth: 1,
    borderColor: THEME.colors.cardBorder,
    paddingHorizontal: 16,
    paddingTop: 10,
    maxHeight: '80%'
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: THEME.colors.borderStrong,
    alignSelf: 'center',
    marginBottom: 12
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12
  },
  sheetTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 16,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  sheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: THEME.colors.cardElevated,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sheetSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    borderRadius: THEME.radius.md,
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 10
  },
  sheetSearchInput: {
    flex: 1,
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 13,
    color: THEME.colors.text,
    paddingVertical: 0
  },
  sheetFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8
  },
  sheetAreaScroll: {
    flexGrow: 0,
    marginBottom: 12
  },
  sheetAreaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7
  },
  sheetAreaChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.background,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  sheetAreaChipActive: {
    backgroundColor: THEME.colors.primarySoft,
    borderColor: THEME.colors.primaryBorder
  },
  sheetAreaChipText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  sheetAreaChipTextActive: {
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.primary
  },
  sheetResetAreaBtn: {
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.primarySoft,
    borderWidth: 1,
    borderColor: THEME.colors.primaryBorder
  },
  sheetResetAreaText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11.5,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  sheetFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border
  },
  sheetFilterText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  sheetList: {
    maxHeight: 360
  },
  sheetEmpty: {
    paddingVertical: 28,
    alignItems: 'center'
  },
  sheetEmptyText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    lineHeight: 18
  },
  sheetVenueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    borderRadius: THEME.radius.md,
    padding: 12,
    marginBottom: 8
  },
  sheetVenueInfo: {
    flex: 1,
    gap: 3
  },
  sheetVenueName: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  sheetVenueAddress: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  sheetVenueRate: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    marginTop: 2,
    includeFontPadding: false
  },
  authPromptContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12
  },
  authLockCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: THEME.colors.primaryMuted,
    borderWidth: 1,
    borderColor: THEME.colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4
  },
  authPromptTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 18,
    color: THEME.colors.text,
    textAlign: 'center',
    includeFontPadding: false
  },
  authPromptSubtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 13,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 10,
    includeFontPadding: false
  },
  authBtn: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: THEME.colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: THEME.radius.md,
    alignItems: 'center',
    justifyContent: 'center'
  },
  authBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.textOnPrimary,
    includeFontPadding: false
  },
  calendarCardIconWrap: {
    height: 21,
    alignItems: 'center',
    justifyContent: 'center'
  },
  costActionPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  sportEmptyCard: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: THEME.colors.border,
    borderRadius: THEME.radius.lg,
    padding: 18,
    alignItems: 'center',
    gap: 6
  },
  sportEmptyTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13.5,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  sportEmptySubtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 17,
    includeFontPadding: false
  },
  venueEmptyPickerCard: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.lg,
    padding: 14
  },
  costReceiptCard: {
    marginTop: 8,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 6
  },
  costReceiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  costReceiptKey: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  costReceiptVal: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12,
    color: THEME.colors.text,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  costReceiptDivider: {
    height: 1,
    backgroundColor: THEME.colors.cardBorder,
    marginVertical: 2
  },
  costReceiptTotalKey: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12.5,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  costReceiptTotalVal: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.text,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  calendarSheetContainer: {
    backgroundColor: THEME.colors.cardElevated,
    borderTopLeftRadius: THEME.radius.xl,
    borderTopRightRadius: THEME.radius.xl,
    borderTopWidth: 1,
    borderColor: THEME.colors.border,
    paddingHorizontal: 18,
    paddingTop: 10
  },
  calendarMonthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14
  },
  calendarNavBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  calendarNavBtnDisabled: {
    opacity: 0.35
  },
  calendarMonthTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 15,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  calendarWeekRow: {
    flexDirection: 'row',
    marginBottom: 8
  },
  calendarWeekdayText: {
    width: '14.2857%',
    textAlign: 'center',
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 6
  },
  calendarDayCell: {
    width: '14.2857%',
    alignItems: 'center',
    justifyContent: 'center'
  },
  calendarDayBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center'
  },
  calendarDayToday: {
    borderWidth: 1,
    borderColor: THEME.colors.primaryBorder
  },
  calendarDaySelected: {
    backgroundColor: THEME.colors.primary
  },
  calendarDayPast: {
    opacity: 0.25
  },
  calendarDayText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 13,
    color: THEME.colors.text,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  calendarDayTextSelected: {
    fontFamily: THEME.typography.fonts.extraBold,
    color: THEME.colors.textOnPrimary
  },
  calendarDayTextPast: {
    color: THEME.colors.textMuted
  }
});
