import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Share,
  Linking,
  Modal,
  Image,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Circle, Line, Polyline } from 'react-native-svg';
import { THEME } from '../theme';
import { RootStackScreenProps } from '../navigation/types';
import CustomAlertModal, { AlertType } from '../components/CustomAlertModal';
import RatingModal from '../components/RatingModal';
import PlayerCard from '../components/PlayerCard';
import PlayerProfileSheet from '../components/PlayerProfileSheet';
import LobbyHeroHeader from '../components/LobbyHeroHeader';
import { SkeletonBox, SkeletonCircle, SkeletonGroup } from '../components/Skeleton';
import { getCostPerPlayer } from '../utils/sessionPricing';
import SessionChatView from '../components/SessionChatView';
import StatusBadge from '../components/StatusBadge';
import {
  api,
  ApiSession,
  ApiSessionMessage,
  ReceiptUploadError,
  SessionReceiptRecord
} from '../services/api';
import type { ApiReviewTarget, SubmitReviewItem } from '../services/api';
import {
  cancelSessionReminder,
  scheduleSessionReminder
} from '../services/notifications';
import {
  pickReceiptImage,
  ReceiptPickSource,
  verifyReceiptOnDevice
} from '../services/receiptUpload';
import { supabase } from '../services/supabase';
import { useAuthStore } from '../store/authStore';
import { useProfileStore } from '../store/profileStore';
import { useKeyboardLift } from '../hooks/useKeyboardLift';
import { useReviewBadgeStore } from '../store/reviewBadgeStore';
import { useChatUnreadStore } from '../store/chatUnreadStore';

type Props = RootStackScreenProps<'Lobby'>;

interface Player {
  id?: string;
  userId?: string;
  slot: number;
  name: string;
  avatarUrl?: string | null;
  role: string;
  ovr: number;
  karma: number;
  team: 'A' | 'B' | null;
  isHost?: boolean;
  isGuest?: boolean;
}

interface ReceiptPreviewTarget {
  url: string | null;
  userId: string;
  participantName: string;
  record: SessionReceiptRecord;
}

// Fallback default host jika sesi belum ada peserta
const DEFAULT_HOST_PLAYERS: Player[] = [];
const LOBBY_SKILL_OPTIONS = ['Beginner', 'Intermediate', 'Advanced'] as const;

function formatKickoffTime(isoDateStr?: string | null): { kickoffStr: string; remainingStr: string } {
  if (!isoDateStr) return { kickoffStr: 'Memuat jadwal...', remainingStr: '' };
  try {
    const d = new Date(isoDateStr);
    if (isNaN(d.getTime())) return { kickoffStr: 'Hari Ini, 19:30 WIB', remainingStr: '⏱️ Segera' };

    const hours = d.getHours().toString().padStart(2, '0');
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const dateNum = d.getDate();
    const month = d.toLocaleString('id-ID', { month: 'short' });

    const now = new Date();
    const diffMs = d.getTime() - now.getTime();

    let remainingStr = '⏱️ Terjadwal';
    if (diffMs > 0) {
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      if (diffHours > 24) {
        const days = Math.floor(diffHours / 24);
        remainingStr = `⏱️ ${days} Hari Lagi`;
      } else {
        remainingStr = `⏱️ ${diffHours}j ${diffMins}m Lagi`;
      }
    } else {
      remainingStr = '⏱️ Sedang Berjalan';
    }

    return {
      kickoffStr: `${dateNum} ${month}, ${hours}:${minutes} WIB`,
      remainingStr
    };
  } catch {
    return { kickoffStr: 'Hari Ini, 19:30 WIB', remainingStr: '⏱️ Segera' };
  }
}

function LobbyPlayerGridSkeleton() {
  return (
    <SkeletonGroup label="Memuat daftar pemain..." style={styles.rosterSection}>
      <View style={styles.playerCardGrid}>
        {[0, 1, 2, 3].map((idx) => (
          <View key={idx} style={styles.playerCardGridItem}>
            <View style={styles.playerSkeletonCard}>
              <View style={styles.playerSkeletonTop}>
                <SkeletonCircle size={34} />
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <SkeletonBox width={28} height={18} />
                  <SkeletonBox width={36} height={9} />
                </View>
              </View>
              <View style={{ gap: 5 }}>
                <SkeletonBox width="78%" height={14} />
                <SkeletonBox width="52%" height={11} />
              </View>
              <View style={styles.playerSkeletonRail}>
                <SkeletonBox width={48} height={10} />
                <SkeletonBox width={28} height={10} />
              </View>
            </View>
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

export default function LobbyScreen({ route, navigation }: Props) {
  const { user } = useAuthStore();
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom + 28, 48);
  const routeSessionId = route?.params?.sessionId;
  const routeSessionTitle = route?.params?.sessionTitle;

  // Session state from database
  const [currentSession, setCurrentSession] = useState<ApiSession | null>(null);
  const [participants, setParticipants] = useState<Player[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isSplitting, setIsSplitting] = useState<boolean>(false);
  const [isJoining, setIsJoining] = useState<boolean>(false);
  const [isLeaving, setIsLeaving] = useState<boolean>(false);
  const [isCancellingSession, setIsCancellingSession] = useState<boolean>(false);
  const [isCompletingSession, setIsCompletingSession] = useState<boolean>(false);
  const [isEditInfoOpen, setIsEditInfoOpen] = useState<boolean>(false);
  const {
    androidLift: editModalAndroidLift,
    isKeyboardVisible: isEditModalKeyboardVisible,
    onContainerLayout: onEditModalLayout
  } = useKeyboardLift(isEditInfoOpen);
  const [editNotesInput, setEditNotesInput] = useState<string>('');
  const [editSkillLevels, setEditSkillLevels] = useState<string[]>([]);
  const [isSavingInfo, setIsSavingInfo] = useState<boolean>(false);
  const [isLiveConnected, setIsLiveConnected] = useState<boolean>(false);

  // Wave 4: Rating & Sportivitas pasca-sesi
  const [isRatingVisible, setIsRatingVisible] = useState<boolean>(false);
  const [reviewTargets, setReviewTargets] = useState<ApiReviewTarget[]>([]);
  const [isLoadingTargets, setIsLoadingTargets] = useState<boolean>(false);
  const [isSubmittingReviews, setIsSubmittingReviews] = useState<boolean>(false);
  const [hasCompletedReview, setHasCompletedReview] = useState<boolean>(false);

  // FR-12: Payment Receipt Upload & OCR Verification
  const [sessionReceipts, setSessionReceipts] = useState<SessionReceiptRecord[]>([]);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState<boolean>(false);
  const [verifyingUserId, setVerifyingUserId] = useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<ReceiptPreviewTarget | null>(null);

  const refreshPendingReviews = useReviewBadgeStore((s) => s.refreshPendingReviews);
  const unreadBySession = useChatUnreadStore((s) => s.unreadBySession);
  const markSessionRead = useChatUnreadStore((s) => s.markSessionRead);
  const incrementSessionUnread = useChatUnreadStore((s) => s.incrementSessionUnread);

  const [activeTeamTab, setActiveTeamTab] = useState<'all' | 'A' | 'B'>('all');
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);

  // Session Chat Room state
  const [activeLobbyView, setActiveLobbyView] = useState<'info' | 'chat'>('info');
  const [chatMessages, setChatMessages] = useState<ApiSessionMessage[]>([]);
  const [isLoadingChat, setIsLoadingChat] = useState<boolean>(false);
  const [isSendingChat, setIsSendingChat] = useState<boolean>(false);
  const [chatCanSend, setChatCanSend] = useState<boolean>(true);
  const [chatClosesAt, setChatClosesAt] = useState<string | null>(null);
  const [chatCloseReason, setChatCloseReason] = useState<'expired' | 'cancelled' | null>(null);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);

  const participantsRef = useRef<Player[]>([]);
  const activeLobbyViewRef = useRef<'info' | 'chat'>('info');
  const userNameRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    activeLobbyViewRef.current = activeLobbyView;
  }, [activeLobbyView]);

  useEffect(() => {
    userNameRef.current = user?.user_metadata?.full_name;
  }, [user?.user_metadata?.full_name]);

  // Custom Bento Alert & Action Sheet State
  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    type: AlertType;
    title: string;
    message: string;
    contextBadge?: string;
    primaryButtonText?: string;
    secondaryButtonText?: string;
    onPrimaryPress?: () => void;
    onSecondaryPress?: () => void;
    isLoading?: boolean;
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
    primaryButtonText = 'Mengerti',
    contextBadge?: string
  ) => {
    setAlertConfig({
      visible: true,
      type,
      title,
      message,
      contextBadge,
      primaryButtonText,
      onPrimaryPress: closeAlert
    });
  };

  const showConfirm = (params: {
    type?: AlertType;
    title: string;
    message: string;
    contextBadge?: string;
    primaryButtonText: string;
    secondaryButtonText?: string;
    onConfirm: () => void | Promise<void>;
  }) => {
    setAlertConfig({
      visible: true,
      type: params.type || 'warning',
      title: params.title,
      message: params.message,
      contextBadge: params.contextBadge,
      primaryButtonText: params.primaryButtonText,
      secondaryButtonText: params.secondaryButtonText || 'Batal',
      onPrimaryPress: params.onConfirm,
      onSecondaryPress: closeAlert
    });
  };

  const closeAlert = () => {
    setAlertConfig((prev) => ({ ...prev, visible: false }));
  };

  // 1. Fetch Session & Participants from Supabase
  const loadSessionAndRoster = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        let targetId = routeSessionId;

        // Jika tidak ada sessionId dari route (user buka tab "Sesi Saya"), cari sesi aktif user
        if (!targetId && user?.id) {
          const { data: myPart } = await supabase
            .from('session_participants')
            .select('session_id')
            .eq('user_id', user.id)
            .neq('attendance_status', 'CANCELLED')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (myPart?.session_id) {
            targetId = myPart.session_id;
          }
        }

        // Jika masih belum ada, cari sesi aktif terakhir di database
        if (!targetId) {
          const { data: latestSession } = await supabase
            .from('sessions')
            .select('id')
            .in('status', ['OPEN', 'LOCKED'])
            .order('start_time', { ascending: true })
            .limit(1)
            .maybeSingle();

          if (latestSession?.id) {
            targetId = latestSession.id;
          }
        }

        // Jika tidak ada sesi sama sekali di DB
        if (!targetId) {
          setIsLiveConnected(false);
          setParticipants([]);
          setIsLoading(false);
          setIsRefreshing(false);
          return;
        }

        // Trigger lazy auto-close (+15m grace) sebelum memuat status sesi terbaru
        await api.triggerAutoClose(targetId);

        // Ambil detail sesi dari Supabase
        const { data: sessionData, error: sessErr } = await supabase
          .from('sessions')
          .select('*, profiles:host_id(full_name, credit_score, avatar_url), venues(*)')
          .eq('id', targetId)
          .maybeSingle();

        if (sessErr || !sessionData) {
          console.warn('[LobbyScreen] Error fetching session:', sessErr?.message);
          setIsLiveConnected(false);
          setParticipants([]);
          setIsLoading(false);
          setIsRefreshing(false);
          return;
        }

        setCurrentSession(sessionData as ApiSession);
        setIsLiveConnected(true);

        if (user?.id) {
          api
            .getSessionReceipts(targetId)
            .then((recRes) => setSessionReceipts(recRes.receipts))
            .catch(() => {});
        }

        // Ambil data peserta aktif dari tabel session_participants
        const { data: partData, error: partErr } = await supabase
          .from('session_participants')
          .select(
            'id, session_id, user_id, slot_number, assigned_team, attendance_status, profiles:user_id(id, full_name, credit_score, avatar_url)'
          )
          .eq('session_id', targetId)
          .neq('attendance_status', 'CANCELLED')
          .order('slot_number', { ascending: true });

        if (!partErr && partData && partData.length > 0) {
          const mappedPlayers: Player[] = partData.map((p: any) => {
            const resolvedName = p.profiles?.full_name || `Pemain #${p.slot_number}`;
            const isHost = p.user_id === sessionData.host_id;
            const karma = p.profiles?.credit_score ?? 100;
            const points = 1200;
            const ovr = Math.min(99, Math.max(60, Math.round(points / 15)));

            // Biarkan null jika Host belum menjalankan Team Splitter
            const rawTeam = (p.assigned_team || '').trim().toUpperCase();
            const team: 'A' | 'B' | null =
              rawTeam === 'TEAM A' || rawTeam === 'A'
                ? 'A'
                : rawTeam === 'TEAM B' || rawTeam === 'B'
                ? 'B'
                : null;

            return {
              id: p.id,
              userId: p.user_id,
              slot: p.slot_number || 1,
              name: resolvedName,
              avatarUrl: p.profiles?.avatar_url || null,
              role: isHost ? 'Host / Kapten' : 'Flex Player',
              ovr,
              karma,
              team,
              isHost,
              isGuest: false
            };
          });

          setParticipants(mappedPlayers);
        } else {
          // Jika belum ada peserta di tabel session_participants, buat 1 slot untuk host
          const hostName = sessionData.profiles?.full_name || 'Host Mabar';
          const hostKarma = sessionData.profiles?.credit_score ?? 100;
          setParticipants([
            {
              slot: 1,
              userId: sessionData.host_id,
              name: hostName,
              avatarUrl: sessionData.profiles?.avatar_url || null,
              role: 'Host / Kapten',
              ovr: 88,
              karma: hostKarma,
              team: null,
              isHost: true
            }
          ]);
        }
      } catch (err) {
        console.warn('[LobbyScreen] Error loading lobby data:', err);
        setIsLiveConnected(false);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [routeSessionId, user?.id]
  );

  useEffect(() => {
    loadSessionAndRoster();
  }, [loadSessionAndRoster]);

  // Real-time listener: dengarkan perubahan peserta & status sesi di Supabase
  useEffect(() => {
    const sessionId = currentSession?.id || routeSessionId;
    if (!sessionId) return;

    const channel = supabase
      .channel(`lobby-room-${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'session_participants',
          filter: `session_id=eq.${sessionId}`
        },
        () => {
          loadSessionAndRoster(false);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sessions',
          filter: `id=eq.${sessionId}`
        },
        () => {
          loadSessionAndRoster(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentSession?.id, routeSessionId, loadSessionAndRoster]);

  // Periksa apakah user yang sedang login sudah terdaftar di lobi ini
  const hasJoined = useMemo(() => {
    if (!user) return false;
    return participants.some((p) => p.userId === user.id);
  }, [participants, user]);

  const isHostUser = useMemo(() => {
    if (!user || !currentSession) return false;
    return currentSession.host_id === user.id;
  }, [currentSession, user]);

  const isEffectivelyJoined = hasJoined || isHostUser;
  const isSessionCancelled = currentSession?.status === 'CANCELLED';

  const myParticipant = useMemo(() => {
    if (!user) return undefined;
    return participants.find((p) => p.userId === user.id);
  }, [participants, user]);

  // Dynamic values
  const totalSlots = currentSession?.max_slots || 10;
  const venueTotalCost = currentSession?.estimated_cost_total ?? 0;
  const fullTargetCostPerPlayer = getCostPerPlayer(venueTotalCost, totalSlots);

  const filteredParticipants = useMemo(() => {
    if (activeTeamTab === 'all') return participants;
    return participants.filter((p) => p.team === activeTeamTab);
  }, [participants, activeTeamTab]);

  const emptySlotNumbers = useMemo(() => {
    const filled = new Set(participants.map((p) => p.slot));
    return Array.from({ length: totalSlots }, (_, i) => i + 1).filter(
      (s) => !filled.has(s)
    );
  }, [participants, totalSlots]);

  const nextAvailableSlot = emptySlotNumbers.length > 0 ? emptySlotNumbers[0] : null;

  const kickoffInfo = formatKickoffTime(currentSession?.start_time);
  const venueTitle =
    currentSession?.venues?.name ||
    currentSession?.custom_location ||
    'GOR Bulungan Arena · Court 1 Vinyl';
  const mapsUrl = currentSession?.venues?.maps_url || null;

  // 2. Action: Trigger Balanced Team Splitter (Host-Only API Hit)
  const handleRunBalancer = async () => {
    if (!isHostUser) {
      showAlert(
        'warning',
        'Khusus Host',
        'Hanya Host penyelenggara sesi yang berhak menjalankan pembagian tim.'
      );
      return;
    }

    if (!currentSession?.id) {
      showAlert(
        'info',
        'Tim Sudah Dibagi',
        'Tim A dan Tim B sudah dibagi rata sesuai rating dan Credit Score.'
      );
      return;
    }

    if (participants.length < 2) {
      showAlert(
        'warning',
        'Peserta Belum Cukup',
        'Minimal 2 peserta aktif dibutuhkan untuk membagi Tim A dan Tim B secara seimbang.'
      );
      return;
    }

    setIsSplitting(true);
    try {
      const splitResult = await api.splitTeams(currentSession.id);
      const teamA = splitResult.team_a;
      const teamB = splitResult.team_b;
      const diff = splitResult.skill_difference_percent ?? 0;

      showAlert(
        'success',
        'AI Team Balancer Selesai! ⚖️',
        `Tim A (${teamA?.members?.length || 0} pemain, Avg OVR: ${teamA?.average_skill || 1200})\n` +
          `Tim B (${teamB?.members?.length || 0} pemain, Avg OVR: ${teamB?.average_skill || 1200})\n\n` +
          `Selisih skill seimbang: ${diff}%. Pembagian tim telah diperbarui.`
      );

      // Re-fetch data terbaru dari database
      await loadSessionAndRoster(false);
    } catch (err: any) {
      console.warn('[LobbyScreen] Error splitting teams:', err);
      showAlert(
        'error',
        'Gagal Membagi Tim',
        err.message || 'Terjadi kesalahan saat membagi tim di server.'
      );
    } finally {
      setIsSplitting(false);
    }
  };

  // 3. Action: Join Slot (Atomic Supabase Join API)
  const handleJoinSlot = async () => {
    if (hasJoined) {
      showAlert('info', 'Sudah Terdaftar', 'Kamu sudah terdaftar di sesi ini.');
      return;
    }

    if (participants.length >= totalSlots) {
      showAlert('warning', 'Lobi Penuh', `Kapasitas maksimal ${totalSlots}/${totalSlots} telah terpenuhi.`);
      return;
    }

    if (!user) {
      showAlert('warning', 'Login Diperlukan', 'Masuk dulu untuk bergabung ke sesi ini.');
      return;
    }

    if (!currentSession?.id) {
      // Local fallback
      const nextSlot = participants.length + 1;
      const newPlayer: Player = {
        slot: nextSlot,
        userId: user.id,
        name: user.user_metadata?.full_name || 'Kamu (Saya)',
        role: 'Flex Player',
        ovr: 85,
        karma: 100,
        team: null
      };
      setParticipants([...participants, newPlayer]);
      showAlert('success', 'Slot Berhasil Diambil', `Berhasil masuk di Slot #${nextSlot}. Menunggu Host membagi tim.`);
      return;
    }

    setIsJoining(true);
    try {
      const res = await api.joinSession(currentSession.id, user.id);
      showAlert(
        'success',
        'Slot Berhasil Diambil',
        `Berhasil masuk di Slot #${res.slot_number}.`
      );
      await loadSessionAndRoster(false);
    } catch (err: any) {
      showAlert('error', 'Gagal Bergabung', err.message || 'Tidak dapat bergabung ke sesi ini.');
    } finally {
      setIsJoining(false);
    }
  };

  // 3a. Action: Prompt Confirmation Modal saat tap card slot kosong
  const handlePromptJoinSlot = () => {
    if (isSessionCancelled) {
      showAlert('warning', 'Sesi Dibatalkan', 'Sesi mabar ini sudah dibatalkan oleh Host.');
      return;
    }

    if (hasJoined) {
      showAlert('info', 'Sudah Terdaftar', 'Kamu sudah terdaftar di sesi ini.');
      return;
    }

    if (participants.length >= totalSlots) {
      showAlert('warning', 'Lobi Penuh', `Kapasitas maksimal ${totalSlots}/${totalSlots} telah terpenuhi.`);
      return;
    }

    if (!user) {
      showAlert('warning', 'Login Diperlukan', 'Masuk dulu untuk bergabung ke sesi ini.');
      return;
    }

    const matchTitle = currentSession?.title || routeSessionTitle || 'Sesi Mabar';
    const costLabel =
      venueTotalCost > 0
        ? `Est. Patungan IDR ${fullTargetCostPerPlayer.toLocaleString('id-ID')} / org`
        : 'Gratis';

    showConfirm({
      type: 'info',
      title: 'Gabung ke Sesi Ini?',
      message: `Kamu akan bergabung ke sesi "${matchTitle}".`,
      contextBadge: costLabel,
      primaryButtonText: 'Ya, Gabung',
      secondaryButtonText: 'Nanti Dulu',
      onConfirm: async () => {
        closeAlert();
        await handleJoinSlot();
      }
    });
  };

  // 3b. Action: Leave / Cancel Slot (Atomic Supabase Leave API)
  const handleLeaveSlot = () => {
    if (!hasJoined) return;

    if (isHostUser) {
      showAlert(
        'warning',
        'Host Tidak Dapat Keluar',
        'Host tidak bisa langsung keluar dari slot. Batalkan sesi jika berhalangan hadir.'
      );
      return;
    }

    const slotLabel = myParticipant?.slot ? `Slot #${myParticipant.slot}` : 'Slot kamu';

    showConfirm({
      type: 'warning',
      title: 'Yakin Keluar dari Sesi?',
      message: 'Slot kamu bakal dibuka lagi buat pemain lain, dan susunan tim sementara bakal diulang.',
      contextBadge: 'KELUAR SESI',
      primaryButtonText: 'Ya, Keluar',
      secondaryButtonText: 'Tetap Ikut',
      onConfirm: async () => {
        closeAlert();
        if (!user) return;

        if (!currentSession?.id) {
          // Local fallback
          setParticipants(participants.filter((p) => p.userId !== user.id));
          showAlert('success', 'Berhasil Keluar', 'Kamu sudah keluar dari sesi ini.');
          return;
        }

        setIsLeaving(true);
        try {
          await api.leaveSession(currentSession.id, user.id);
          await cancelSessionReminder(currentSession.id);
          showAlert(
            'success',
            'Berhasil Keluar',
            'Kamu sudah keluar dari sesi ini.'
          );
          await loadSessionAndRoster(false);
        } catch (err: any) {
          showAlert('error', 'Gagal Keluar Sesi', err.message || 'Coba beberapa saat lagi ya.');
        } finally {
          setIsLeaving(false);
        }
      }
    });
  };

  // 3c. Action: Cancel Session (Host Only)
  const handleCancelSession = () => {
    if (!isHostUser) {
      showAlert('warning', 'Akses Ditolak', 'Hanya Host yang berhak membatalkan sesi mabar.');
      return;
    }

    showConfirm({
      type: 'error',
      title: 'Batalkan Seluruh Sesi Match?',
      message: 'Sesi mabar ini akan dibatalkan untuk semua peserta terdaftar. Match akan dinonaktifkan secara permanen.',
      contextBadge: '🚨 Perhatian: Pembatalan Permanen',
      primaryButtonText: 'Ya, Batalkan Sesi',
      secondaryButtonText: 'Kembali, Jangan Batalkan',
      onConfirm: async () => {
        closeAlert();
        if (!user || !currentSession?.id) return;

        setIsCancellingSession(true);
        try {
          await api.updateSessionStatus(currentSession.id, user.id, 'CANCELLED');
          await cancelSessionReminder(currentSession.id);
          showAlert(
            'success',
            'Sesi Berhasil Dibatalkan',
            'Sesi mabar telah dibatalkan dan jadwal dinonaktifkan.'
          );
          await loadSessionAndRoster(false);
        } catch (err: any) {
          showAlert('error', 'Gagal Membatalkan Sesi', err.message || 'Terjadi kesalahan server.');
        } finally {
          setIsCancellingSession(false);
        }
      }
    });
  };

  // 3d. Action: Complete Session (Host Only -> opens post-match peer review)
  const hasMatchStarted = useMemo(() => {
    if (!currentSession) return false;
    if (currentSession.status === 'IN_PROGRESS') return true;
    if (!currentSession.start_time) return false;
    return Date.now() >= new Date(currentSession.start_time).getTime();
  }, [currentSession]);

  const handleCompleteSession = () => {
    if (!isHostUser) {
      showAlert('warning', 'Akses Ditolak', 'Hanya Host yang berhak menyelesaikan sesi mabar.');
      return;
    }
    if (!hasMatchStarted) {
      showAlert('warning', 'Sesi Belum Dimulai', 'Sesi baru bisa diselesaikan setelah waktu kickoff dimulai.');
      return;
    }

    showConfirm({
      type: 'info',
      title: 'Selesaikan Sesi?',
      message: 'Sesi akan ditutup dan peserta bisa saling memberi penilaian & feedback.',
      primaryButtonText: 'Ya, Selesaikan Sesi',
      secondaryButtonText: 'Batal',
      onConfirm: async () => {
        closeAlert();
        if (!user || !currentSession?.id) return;

        setIsCompletingSession(true);
        try {
          await api.updateSessionStatus(currentSession.id, user.id, 'COMPLETED');
          refreshPendingReviews(user.id);
          showAlert(
            'success',
            'Sesi Selesai',
            'Match ditandai selesai. Kamu dan peserta lain sekarang bisa mengisi rating.'
          );
          await loadSessionAndRoster(false);
        } catch (err: any) {
          showAlert('error', 'Gagal Menyelesaikan Sesi', err.message || 'Terjadi kesalahan server.');
        } finally {
          setIsCompletingSession(false);
        }
      }
    });
  };

  // Auto-schedule local reminders (H-1 & 2h before kickoff) when user is joined in an active session
  useEffect(() => {
    if (
      !currentSession?.id ||
      !isEffectivelyJoined ||
      currentSession.status === 'COMPLETED' ||
      currentSession.status === 'CANCELLED'
    ) {
      return;
    }

    scheduleSessionReminder({
      sessionId: currentSession.id,
      title: currentSession.title,
      venueName: venueTitle,
      startTime: currentSession.start_time
    }).catch((err) => {
      console.warn('[LobbyScreen] Auto-reminder skipped:', err);
    });
  }, [
    currentSession?.id,
    currentSession?.title,
    currentSession?.start_time,
    currentSession?.status,
    isEffectivelyJoined,
    venueTitle
  ]);

  // 4. Action: Bagikan Tautan Undangan
  const handleShareInvite = async () => {
    const sessionName = currentSession?.title || routeSessionTitle || 'Sesi Mabar';
    const sportText = currentSession?.activity_type
      ? ` (${currentSession.activity_type.toUpperCase()})`
      : '';
    const costText =
      fullTargetCostPerPlayer > 0
        ? `Patungan: IDR ${fullTargetCostPerPlayer.toLocaleString('id-ID')} / orang`
        : 'Patungan: Gratis';
    const slotText =
      emptySlotNumbers.length > 0
        ? `Sisa ${emptySlotNumbers.length} slot lagi!`
        : 'Cek ketersediaan slot terbaru di lobby.';
    const shareMessage = [
      `Ayo gabung mabar ${sessionName}${sportText}!`,
      `Lokasi: ${venueTitle}`,
      `Waktu: ${kickoffInfo.kickoffStr}`,
      `${costText} · ${slotText}`,
      'Buka aplikasi Mabar dan cari sesinya di Explore.'
    ].join('\n');

    try {
      await Share.share({
        message: shareMessage,
        title: `Undangan Mabar: ${sessionName}`
      });
    } catch {
      showAlert(
        'info',
        'Tautan Disalin 🔗',
        'Teks undangan match mabar telah disiapkan. Kirimkan ke grup WhatsApp atau Discord temanmu.'
      );
    }
  };

  const handleOpenMaps = () => {
    if (mapsUrl) {
      Linking.openURL(mapsUrl).catch(() => {
        showAlert('info', 'Lokasi Maps', `Membuka peta Google Maps ke ${venueTitle}.`);
      });
    } else {
      showAlert('info', 'Lokasi Maps', `Membuka peta Google Maps ke ${venueTitle}.`);
    }
  };

  // 5. Wave 4: Rating & Sportivitas pasca-sesi
  const canReview = useMemo(() => {
    return currentSession?.status === 'COMPLETED' && !!user?.id && hasJoined;
  }, [currentSession?.status, user?.id, hasJoined]);

  useEffect(() => {
    let active = true;
    if (!canReview || !currentSession?.id || !user?.id || participants.length <= 1) {
      setHasCompletedReview(false);
      return;
    }

    api
      .getReviewTargets(currentSession.id, user.id)
      .then((targets) => {
        if (active) {
          setHasCompletedReview(targets.length === 0);
        }
      })
      .catch(() => {
        // Silent check; handleOpenRating will surface errors if user taps CTA
      });

    return () => {
      active = false;
    };
  }, [canReview, currentSession?.id, user?.id, participants.length]);

  const handleOpenRating = async () => {
    if (!currentSession?.id || !user?.id || hasCompletedReview) return;
    setIsRatingVisible(true);
    setIsLoadingTargets(true);
    try {
      const targets = await api.getReviewTargets(currentSession.id, user.id);
      setReviewTargets(targets);
      if (targets.length === 0) {
        setHasCompletedReview(true);
        setIsRatingVisible(false);
        showAlert('info', 'Penilaian Selesai', 'Kamu sudah menilai semua peserta di sesi ini.');
      }
    } catch (err: any) {
      setReviewTargets([]);
      showAlert(
        'error',
        'Gagal Memuat Peserta',
        err.message || 'Daftar peserta yang bisa dinilai belum tersedia.'
      );
    } finally {
      setIsLoadingTargets(false);
    }
  };

  const handleSubmitReviews = async (reviews: SubmitReviewItem[]) => {
    if (!currentSession?.id || !user?.id) return;
    setIsSubmittingReviews(true);
    try {
      const result = await api.submitReviews(currentSession.id, user.id, reviews);
      setIsRatingVisible(false);
      setReviewTargets([]);
      setHasCompletedReview(true);
      refreshPendingReviews(user.id);
      const rated = result?.submitted_count ?? reviews.length;
      showAlert(
        'success',
        'Feedback Terkirim',
        `${rated} teman berhasil diberi feedback.`
      );
    } catch (err: any) {
      showAlert('error', 'Gagal Mengirim Penilaian', err.message || 'Coba lagi sebentar lagi.');
    } finally {
      setIsSubmittingReviews(false);
    }
  };

  // 6. FR-12: Upload Bukti Transfer & OCR Gatekeeper
  const receiptsByUser = useMemo(() => {
    const map = new Map<string, SessionReceiptRecord>();
    for (const r of sessionReceipts) {
      map.set(r.user_id, r);
    }
    return map;
  }, [sessionReceipts]);

  const myReceipt = user?.id ? receiptsByUser.get(user.id) : undefined;
  const hasPaidCost = venueTotalCost > 0;

  const handleUploadReceipt = async (source: ReceiptPickSource) => {
    if (!currentSession?.id || !user?.id || isUploadingReceipt) return;
    let verifiedLocalSummary:
      | {
          bankDetected?: string;
          detectedAmount: number | null;
          confidence: number;
          processingTimeMs: number;
        }
      | null = null;

    try {
      const picked = await pickReceiptImage(source);
      if (!picked.ok) {
        if (!picked.canceled && picked.reason) {
          showAlert('warning', 'Izin Diperlukan', picked.reason);
        }
        return;
      }

      setIsUploadingReceipt(true);

      // 1. On-device ML Kit OCR (berjalan lokal di APK / dev build; fallback aman di Expo Go / Web)
      const localOcr = await verifyReceiptOnDevice(picked.uri, {
        width: picked.width,
        height: picked.height,
        expectedAmount: fullTargetCostPerPlayer > 0 ? fullTargetCostPerPlayer : undefined
      });

      if (localOcr.available) {
        if (!localOcr.summary.isValid) {
          showAlert(
            'warning',
            'Bukti Bayar Invalid',
            'Bukti bayar invalid. Coba kirim ulang fotomu ya—bisa jadi gambarnya kurang jelas, kepotong, atau nominal transfernya nggak terbaca.'
          );
          return;
        }
        verifiedLocalSummary = localOcr.summary;
      }

      // 2. Sinkronkan & simpan ke backend (sekaligus fallback OCR server saat di Expo Go / Web)
      const res = await api.uploadSessionReceipt(
        currentSession.id,
        picked.dataUri,
        localOcr.available ? localOcr.summary : undefined
      );
      const updated = await api.getSessionReceipts(currentSession.id);
      setSessionReceipts(updated.receipts);

      const detailLines = [
        res.ocr?.bankDetected ? `Bank / E-Wallet: ${res.ocr.bankDetected}` : null,
        res.ocr?.detectedAmount
          ? `Nominal: Rp ${res.ocr.detectedAmount.toLocaleString('id-ID')}`
          : null
      ].filter(Boolean);
      const detailBlock = detailLines.length > 0 ? `\n\n${detailLines.join('\n')}` : '';

      showAlert(
        'success',
        res.receipt?.payment_status === 'VERIFIED' ? 'Pembayaran Lunas' : 'Bukti Bayar Terkirim',
        `${res.message}${detailBlock}`
      );
    } catch (err: any) {
      if (verifiedLocalSummary && (!(err instanceof ReceiptUploadError) || !err.isReceiptRejected)) {
        showAlert(
          'warning',
          'Gagal Mengirim Bukti',
          'Bukti bayar gagal dikirim ke server. Pastikan koneksi internetmu stabil, lalu coba kirim ulang ya.'
        );
        return;
      }

      const isRejected = err instanceof ReceiptUploadError ? err.isReceiptRejected : false;
      showAlert(
        'warning',
        isRejected ? 'Bukti Bayar Invalid' : 'Gagal Mengirim Bukti',
        isRejected
          ? 'Bukti bayar invalid. Coba kirim ulang fotomu ya—bisa jadi gambarnya kurang jelas, kepotong, atau nominal transfernya nggak terbaca.'
          : err?.message || 'Bukti bayar gagal dikirim ke server. Pastikan koneksi internetmu stabil, lalu coba kirim ulang ya.'
      );
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const openReceiptPreview = (participantName: string, record: SessionReceiptRecord) => {
    setPreviewReceipt({
      url: record.signed_url ?? null,
      userId: record.user_id,
      participantName,
      record
    });
  };

  const closeReceiptPreview = () => {
    setPreviewReceipt(null);
  };

  const openEditInfoModal = () => {
    if (!currentSession) return;
    const raw = currentSession.required_skill_level?.trim() || '';
    if (
      !raw ||
      raw.toLowerCase() === 'all levels' ||
      raw.toLowerCase() === 'semua level'
    ) {
      setEditSkillLevels([]);
    } else {
      const parsed = raw
        .split(',')
        .map((item) => item.trim())
        .filter((item) => (LOBBY_SKILL_OPTIONS as readonly string[]).includes(item));
      setEditSkillLevels(
        parsed.length === LOBBY_SKILL_OPTIONS.length ? [] : parsed
      );
    }
    setEditNotesInput(currentSession.notes || '');
    setIsEditInfoOpen(true);
  };

  const toggleEditSkillLevel = (level: string) => {
    setEditSkillLevels((prev) => {
      const next = prev.includes(level)
        ? prev.filter((item) => item !== level)
        : [...prev, level];
      return next.length === LOBBY_SKILL_OPTIONS.length ? [] : next;
    });
  };

  const handleSaveSessionInfo = async () => {
    if (!currentSession?.id || !user?.id || !isHostUser) return;
    setIsSavingInfo(true);
    try {
      const orderedLevels = LOBBY_SKILL_OPTIONS.filter((lvl) =>
        editSkillLevels.includes(lvl)
      );
      const nextSkillPayload =
        orderedLevels.length === 0 ? 'All Levels' : orderedLevels.join(', ');
      const trimmedNotes = editNotesInput.trim();
      const nextNotesPayload = trimmedNotes ? trimmedNotes : null;

      const updated = await api.updateSessionDetails(currentSession.id, user.id, {
        notes: nextNotesPayload,
        required_skill_level: nextSkillPayload
      });

      setCurrentSession((prev) =>
        prev
          ? {
              ...prev,
              notes: updated?.notes !== undefined ? updated.notes : nextNotesPayload,
              required_skill_level:
                updated?.required_skill_level !== undefined
                  ? updated.required_skill_level
                  : nextSkillPayload
            }
          : updated
      );
      setIsEditInfoOpen(false);
    } catch (err: any) {
      showAlert(
        'error',
        'Gagal Menyimpan Perubahan',
        err?.message || 'Coba beberapa saat lagi.'
      );
    } finally {
      setIsSavingInfo(false);
    }
  };

  const handleHostVerifyReceipt = async (
    targetUserId: string,
    status: 'VERIFIED' | 'REJECTED',
    closePreviewOnSuccess = false
  ) => {
    if (!currentSession?.id || !isHostUser) return;
    setVerifyingUserId(targetUserId);
    try {
      await api.verifyParticipantReceipt(currentSession.id, targetUserId, status);
      const updated = await api.getSessionReceipts(currentSession.id);
      setSessionReceipts(updated.receipts);
      if (closePreviewOnSuccess) {
        closeReceiptPreview();
      }
      if (status === 'REJECTED') {
        showAlert(
          'info',
          'Bukti Pembayaran Ditolak',
          'Status peserta diubah menjadi Ditolak agar bisa mengunggah ulang bukti transfer yang benar.'
        );
      }
    } catch (err: any) {
      showAlert('error', 'Gagal Verifikasi', err.message || 'Coba beberapa saat lagi.');
    } finally {
      setVerifyingUserId(null);
    }
  };

  const promptHostVerifyReceipt = (
    targetUserId: string,
    participantName: string,
    rec?: SessionReceiptRecord
  ) => {
    const targetAmountText =
      fullTargetCostPerPlayer > 0
        ? `Rp ${fullTargetCostPerPlayer.toLocaleString('id-ID')}`
        : 'patungan sesi';
    const detailMsg = rec?.detected_amount
      ? `Nominal pada bukti transfer: Rp ${rec.detected_amount.toLocaleString('id-ID')} (patungan ${targetAmountText}). Pastikan transfer benar-benar sudah kamu terima sebelum menandai lunas.`
      : `Peserta belum mengunggah bukti transfer. Pastikan pembayaran tunai atau transfer dari ${participantName} sebesar ${targetAmountText} sudah diterima.`;

    showConfirm({
      type: 'success',
      title: `Tandai ${participantName} Lunas?`,
      contextBadge: 'PATUNGAN SESI',
      message: detailMsg,
      primaryButtonText: 'Ya, Tandai Lunas',
      secondaryButtonText: 'Batal',
      onConfirm: async () => {
        closeAlert();
        await handleHostVerifyReceipt(targetUserId, 'VERIFIED');
      }
    });
  };

  const promptHostRejectReceipt = (target: ReceiptPreviewTarget) => {
    setPreviewReceipt(null);
    // Jeda singkat agar Modal preview selesai tertutup di Android sebelum CustomAlertModal tampil
    setTimeout(() => {
      showConfirm({
        type: 'error',
        title: 'Tolak Bukti Pembayaran?',
        contextBadge: 'PATUNGAN SESI',
        message: `Bukti transfer dari ${target.participantName} akan ditandai Ditolak dan peserta diminta mengunggah ulang bukti pembayaran yang sesuai.`,
        primaryButtonText: 'Ya, Tolak',
        secondaryButtonText: 'Tidak',
        onConfirm: async () => {
          closeAlert();
          await handleHostVerifyReceipt(target.userId, 'REJECTED');
        }
      });
    }, 120);
  };

  // 7. Session Chat Room: Fetch history + Realtime scoped per session_id
  useEffect(() => {
    if (!currentSession?.id || !isEffectivelyJoined) {
      setChatMessages([]);
      setUnreadChatCount(0);
      return;
    }

    let cancelled = false;
    setIsLoadingChat(true);
    api
      .getSessionMessages(currentSession.id, 50)
      .then((res) => {
        if (!cancelled) {
          setChatMessages(res.messages);
          setChatCanSend(res.can_send);
          setChatClosesAt(res.chat_closes_at ?? null);
          setChatCloseReason(res.close_reason ?? null);
        }
      })
      .catch(() => {
        // Silent; chat view shows empty state or user can retry
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingChat(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentSession?.id, isEffectivelyJoined]);

  useEffect(() => {
    if (!currentSession?.id || !isEffectivelyJoined) {
      return;
    }

    const sessionId = currentSession.id;
    const channel = supabase
      .channel(`session-chat-${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'session_messages',
          filter: `session_id=eq.${sessionId}`
        },
        (payload: any) => {
          const row = payload?.new;
          if (!row?.id) return;

          const matchedPlayer = participantsRef.current.find((p) => p.userId === row.user_id);
          const incoming: ApiSessionMessage = {
            id: row.id,
            session_id: row.session_id,
            user_id: row.user_id,
            sender_name:
              matchedPlayer?.name ||
              (row.user_id === user?.id ? userNameRef.current || 'Kamu' : 'Pemain Mabar'),
            sender_avatar_url: matchedPlayer?.avatarUrl || null,
            is_host: Boolean(currentSession?.host_id && row.user_id === currentSession.host_id),
            message: row.message,
            created_at: row.created_at
          };

          setChatMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });

          if (activeLobbyViewRef.current !== 'chat' && row.user_id !== user?.id) {
            setUnreadChatCount((c) => c + 1);
            incrementSessionUnread(sessionId);
          } else if (activeLobbyViewRef.current === 'chat') {
            markSessionRead(sessionId);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentSession?.id, currentSession?.host_id, isEffectivelyJoined, user?.id, incrementSessionUnread, markSessionRead]);

  useEffect(() => {
    if (currentSession?.id && activeLobbyView !== 'chat') {
      const storeUnread = unreadBySession[currentSession.id] || 0;
      setUnreadChatCount((prev) => Math.max(prev, storeUnread));
    }
  }, [currentSession?.id, activeLobbyView, unreadBySession]);

  useEffect(() => {
    if (currentSession?.status === 'CANCELLED') {
      setChatCanSend(false);
      setChatClosesAt(null);
      setChatCloseReason('cancelled');
      return;
    }

    if (currentSession?.status === 'COMPLETED') {
      const updatedMs = currentSession.updated_at ? new Date(currentSession.updated_at).getTime() : NaN;
      const endMs = currentSession.end_time ? new Date(currentSession.end_time).getTime() : NaN;
      const startMs = currentSession.start_time ? new Date(currentSession.start_time).getTime() : NaN;
      const fallbackStartEndMs = Number.isFinite(startMs)
        ? startMs + Number(currentSession.duration_minutes || 60) * 60_000
        : NaN;
      const completedAtMs = Number.isFinite(updatedMs)
        ? updatedMs
        : Number.isFinite(endMs)
        ? endMs
        : Number.isFinite(fallbackStartEndMs)
        ? fallbackStartEndMs
        : Date.now();
      const closesAtMs = completedAtMs + 7 * 24 * 60 * 60 * 1000;
      const canSend = Date.now() < closesAtMs;
      setChatCanSend(canSend);
      setChatClosesAt(new Date(closesAtMs).toISOString());
      setChatCloseReason(canSend ? null : 'expired');
      return;
    }

    setChatCanSend(true);
    setChatClosesAt(null);
    setChatCloseReason(null);
  }, [
    currentSession?.status,
    currentSession?.updated_at,
    currentSession?.end_time,
    currentSession?.start_time,
    currentSession?.duration_minutes
  ]);

  const handleSwitchLobbyView = (nextView: 'info' | 'chat') => {
    setActiveLobbyView(nextView);
    if (nextView === 'chat') {
      setUnreadChatCount(0);
      markSessionRead(currentSession?.id);
    }
  };

  const handleSendChatMessage = async (text: string) => {
    if (!currentSession?.id || !user?.id) return;
    const tempId = `temp-${Date.now()}`;
    const myAvatar =
      participantsRef.current.find((p) => p.userId === user.id)?.avatarUrl ||
      useProfileStore.getState().profile?.avatarUrl ||
      null;
    const optimistic: ApiSessionMessage = {
      id: tempId,
      session_id: currentSession.id,
      user_id: user.id,
      sender_name: user.user_metadata?.full_name || 'Kamu',
      sender_avatar_url: myAvatar,
      is_host: isHostUser,
      message: text,
      created_at: new Date().toISOString()
    };

    setChatMessages((prev) => [...prev, optimistic]);
    setIsSendingChat(true);
    try {
      const saved = await api.sendSessionMessage(currentSession.id, text);
      setChatMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        if (withoutTemp.some((m) => m.id === saved.id)) return withoutTemp;
        return [...withoutTemp, saved];
      });
    } catch (err: any) {
      setChatMessages((prev) => prev.filter((m) => m.id !== tempId));
      showAlert('error', 'Gagal Mengirim Pesan', err?.message || 'Coba lagi sebentar ya.');
    } finally {
      setIsSendingChat(false);
    }
  };

  const handlePressChatSender = (msg: ApiSessionMessage) => {
    const matched = participantsRef.current.find((p) => p.userId === msg.user_id);
    setSelectedPlayer(
      matched || {
        userId: msg.user_id,
        slot: 0,
        name: msg.sender_name,
        avatarUrl: msg.sender_avatar_url || null,
        role: msg.is_host ? 'Host / Kapten' : 'Pemain Mabar',
        ovr: 80,
        karma: 100,
        team: null,
        isHost: msg.is_host
      }
    );
  };

  const showGuestJoinExperience =
    !isLoading &&
    !isEffectivelyJoined &&
    !isSessionCancelled &&
    Boolean(currentSession) &&
    currentSession?.status !== 'COMPLETED';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {isEffectivelyJoined && activeLobbyView === 'chat' ? (
        <View style={styles.chatShell}>
          <View style={styles.chatTopBar}>
            <TouchableOpacity
              style={styles.chatBackBtn}
              activeOpacity={0.7}
              onPress={() => handleSwitchLobbyView('info')}
              accessibilityLabel="Kembali ke Info Lobby"
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Polyline
                  points="15 18 9 12 15 6"
                  stroke={THEME.colors.text}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            <View style={styles.chatHeaderTitleCol}>
              <Text style={styles.chatHeaderTitle} numberOfLines={1}>
                Obrolan Sesi
              </Text>
              <Text style={styles.chatHeaderSub} numberOfLines={1}>
                {currentSession?.title || routeSessionTitle || 'Lobby'} · {participants.length} peserta
              </Text>
            </View>
          </View>

          <SessionChatView
            messages={chatMessages}
            currentUserId={user?.id}
            isLoading={isLoadingChat}
            canSend={chatCanSend}
            chatClosesAt={chatClosesAt}
            closeReason={chatCloseReason}
            isSending={isSendingChat}
            onSend={handleSendChatMessage}
            onPressSender={handlePressChatSender}
          />
        </View>
      ) : (
      <View style={styles.flexContainer}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingBottom:
              isEffectivelyJoined || showGuestJoinExperience
                ? bottomPadding + 78
                : bottomPadding
          }
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => loadSessionAndRoster(true)}
            tintColor={THEME.colors.primary}
            colors={[THEME.colors.primary]}
          />
        }
      >
        {isLoading && !isRefreshing && !currentSession ? (
          <SkeletonGroup label="Memuat lobby sesi...">
            <View style={styles.lobbySkeletonTopBar}>
              <TouchableOpacity
                style={styles.lobbySkeletonBackBtn}
                activeOpacity={0.7}
                onPress={() => {
                  if (navigation.canGoBack()) {
                    navigation.goBack();
                  } else {
                    navigation.navigate('MainTabs', { screen: 'Explore' });
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Kembali"
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Polyline
                    points="15 18 9 12 15 6"
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </TouchableOpacity>
              <SkeletonBox width={132} height={28} borderRadius={THEME.radius.full} />
              <SkeletonCircle size={40} />
            </View>

            <View style={styles.lobbySkeletonHeroCard}>
              <View style={styles.lobbySkeletonRowBetween}>
                <SkeletonBox width={138} height={11} />
                <SkeletonBox width={74} height={20} borderRadius={THEME.radius.xs} />
              </View>
              <SkeletonBox width="84%" height={24} style={{ marginTop: 10 }} />
              <View style={[styles.lobbySkeletonRowBetween, { marginTop: 12 }]}>
                <SkeletonBox width="62%" height={13} />
                <SkeletonBox width={58} height={24} borderRadius={THEME.radius.full} />
              </View>
              <View style={styles.lobbySkeletonTelemetry}>
                {[0, 1, 2].map((col) => (
                  <View key={col} style={styles.lobbySkeletonTelemetryCol}>
                    <SkeletonBox width={48} height={18} />
                    <SkeletonBox width={60} height={10} style={{ marginTop: 6 }} />
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.rosterHeader}>
              <View style={styles.rosterTitleBox}>
                <SkeletonBox width={118} height={16} />
                <SkeletonBox width={62} height={11} />
              </View>
              <View style={styles.lobbySkeletonTabs}>
                <SkeletonBox width={74} height={14} />
                <SkeletonBox width={64} height={14} />
                <SkeletonBox width={64} height={14} />
              </View>
            </View>

            <LobbyPlayerGridSkeleton />
          </SkeletonGroup>
        ) : (
          <>
            {/* Editorial Match Hero Header (Top Bar + Unified Match Card) */}
            <LobbyHeroHeader
              title={currentSession?.title || routeSessionTitle || 'Match Lobby Sesi Mabar'}
              roomCode={currentSession?.id ? currentSession.id.slice(0, 8).toUpperCase() : 'FTS-089'}
              status={currentSession?.status || 'OPEN'}
              activityType={currentSession?.activity_type}
              kickoffStr={kickoffInfo.kickoffStr}
              remainingStr={kickoffInfo.remainingStr}
              venueTitle={venueTitle}
              minCreditScore={currentSession?.min_credit_score ?? 70}
              venueTotalCost={venueTotalCost}
              filledSlots={participants.length}
              totalSlots={totalSlots}
              onBack={() => {
                if (navigation.canGoBack()) {
                  navigation.goBack();
                } else {
                  navigation.navigate('MainTabs', { screen: 'Explore' });
                }
              }}
              onShare={handleShareInvite}
              onOpenMaps={handleOpenMaps}
            />

            {/* Editorial Roster Header & Underline Filter Tabs */}
            <View style={styles.rosterHeader}>
              <View style={styles.rosterTitleBox}>
                <Text style={styles.rosterTitle}>Daftar Pemain</Text>
                <Text style={styles.rosterCountMeta}>
                  {participants.length}/{totalSlots} terisi
                </Text>
              </View>

              {/* Underline Filter Tabs */}
              <View style={styles.teamTabRow}>
                <TouchableOpacity
                  style={styles.teamTab}
                  activeOpacity={0.75}
                  onPress={() => setActiveTeamTab('all')}
                >
                  <Text
                    style={[
                      styles.teamTabText,
                      activeTeamTab === 'all' && styles.teamTabTextActive
                    ]}
                  >
                    Semua ({participants.length})
                  </Text>
                  {activeTeamTab === 'all' && (
                    <View style={[styles.teamTabIndicator, { backgroundColor: THEME.colors.primary }]} />
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.teamTab}
                  activeOpacity={0.75}
                  onPress={() => setActiveTeamTab('A')}
                >
                  <Text
                    style={[
                      styles.teamTabText,
                      activeTeamTab === 'A' && { ...styles.teamTabTextActive, color: '#38BDF8' }
                    ]}
                  >
                    Tim A ({participants.filter((p) => p.team === 'A').length})
                  </Text>
                  {activeTeamTab === 'A' && (
                    <View style={[styles.teamTabIndicator, { backgroundColor: '#38BDF8' }]} />
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.teamTab}
                  activeOpacity={0.75}
                  onPress={() => setActiveTeamTab('B')}
                >
                  <Text
                    style={[
                      styles.teamTabText,
                      activeTeamTab === 'B' && { ...styles.teamTabTextActive, color: '#F43F5E' }
                    ]}
                  >
                    Tim B ({participants.filter((p) => p.team === 'B').length})
                  </Text>
                  {activeTeamTab === 'B' && (
                    <View style={[styles.teamTabIndicator, { backgroundColor: '#F43F5E' }]} />
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Loading Roster Skeleton */}
            {isLoading && !isRefreshing && <LobbyPlayerGridSkeleton />}
          </>
        )}

        {/* Player Roster Grid & Slots */}
        {!isLoading && (
          <View style={styles.rosterSection}>
            {/* 1. Grid Player Cards + 1 Unified Empty Slot Card (Gabung / Undang Rekan) */}
            {filteredParticipants.length > 0 || (activeTeamTab === 'all' && emptySlotNumbers.length > 0 && !isSessionCancelled) ? (
              <View style={styles.playerCardGrid}>
                {filteredParticipants.map((player) => (
                  <View key={player.slot} style={styles.playerCardGridItem}>
                    <PlayerCard
                      slot={player.slot}
                      name={player.name}
                      avatarUrl={player.avatarUrl}
                      role={player.role}
                      ovr={player.ovr}
                      creditScore={player.karma}
                      team={player.team}
                      isHost={player.isHost}
                      isCurrentUser={player.userId === user?.id}
                      onPress={() => setSelectedPlayer(player)}
                    />
                  </View>
                ))}

                {/* 1 Card Gabungan (Gabung saat belum join / Undang Rekan saat sudah join) */}
                {activeTeamTab === 'all' && emptySlotNumbers.length > 0 && !isSessionCancelled && (() => {
                  const isFullWidthEmpty = filteredParticipants.length % 2 === 0;
                  return (
                    <View
                      style={
                        isFullWidthEmpty
                          ? styles.playerCardGridItemFull
                          : styles.playerCardGridItem
                      }
                    >
                      <TouchableOpacity
                        style={[
                          styles.emptySlotCard,
                          isFullWidthEmpty && styles.emptySlotCardHorizontal,
                          !isEffectivelyJoined ? styles.emptySlotCardJoin : styles.emptySlotCardInvite
                        ]}
                        activeOpacity={0.75}
                        onPress={!isEffectivelyJoined ? handlePromptJoinSlot : handleShareInvite}
                        disabled={isJoining}
                      >
                        <View style={isFullWidthEmpty ? styles.emptySlotHorizontalLeft : styles.emptySlotVerticalCenter}>
                          <View
                            style={[
                              styles.emptySlotPlusCircle,
                              isFullWidthEmpty && styles.emptySlotPlusCircleInline,
                              !isEffectivelyJoined ? styles.emptySlotPlusCircleJoin : styles.emptySlotPlusCircleInvite
                            ]}
                          >
                            {isJoining ? (
                              <ActivityIndicator size="small" color={THEME.colors.primary} />
                            ) : !isEffectivelyJoined ? (
                              <Text style={[styles.emptySlotPlusText, styles.emptySlotPlusTextJoin]}>+</Text>
                            ) : (
                              <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                                <Path
                                  d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"
                                  stroke={THEME.colors.textSecondary}
                                  strokeWidth={1.8}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                                <Circle cx="8.5" cy="7" r="4" stroke={THEME.colors.textSecondary} strokeWidth={1.8} />
                                <Line x1="20" y1="8" x2="20" y2="14" stroke={THEME.colors.textSecondary} strokeWidth={1.8} strokeLinecap="round" />
                                <Line x1="23" y1="11" x2="17" y2="11" stroke={THEME.colors.textSecondary} strokeWidth={1.8} strokeLinecap="round" />
                              </Svg>
                            )}
                          </View>
                          <View
                            style={
                              isFullWidthEmpty
                                ? styles.emptySlotTextCol
                                : styles.emptySlotTextColCenter
                            }
                          >
                            <Text
                              style={[
                                styles.emptySlotCardTitle,
                                isFullWidthEmpty && styles.emptySlotCardTitleLeft
                              ]}
                            >
                              {!isEffectivelyJoined
                                ? 'Kosong'
                                : `Sisa ${emptySlotNumbers.length} Slot Kosong`}
                            </Text>
                            <Text
                              style={[
                                styles.emptySlotCardSubtitle,
                                isFullWidthEmpty && styles.emptySlotCardSubtitleLeft
                              ]}
                            >
                              {!isEffectivelyJoined
                                ? 'Gabung'
                                : 'Undang rekan mabar ke match'}
                            </Text>
                            {!isEffectivelyJoined && emptySlotNumbers.length > 1 && !isFullWidthEmpty && (
                              <Text style={[styles.emptySlotCardHint, styles.emptySlotCardHintJoin]}>
                                Sisa {emptySlotNumbers.length} slot
                              </Text>
                            )}
                          </View>
                        </View>

                        {isFullWidthEmpty && (
                          <View
                            style={[
                              styles.emptySlotActionPill,
                              !isEffectivelyJoined && styles.emptySlotActionPillJoin
                            ]}
                          >
                            <Text
                              style={[
                                styles.emptySlotActionPillText,
                                !isEffectivelyJoined && styles.emptySlotActionPillTextJoin
                              ]}
                            >
                              {!isEffectivelyJoined ? 'Gabung' : 'Undang'}
                            </Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    </View>
                  );
                })()}
              </View>
            ) : (
              <View style={styles.emptyTeamStateCard}>
                <View
                  style={[
                    styles.emptyTeamIconWrap,
                    {
                      borderColor:
                        activeTeamTab === 'A'
                          ? 'rgba(56, 189, 248, 0.35)'
                          : 'rgba(244, 63, 94, 0.35)',
                      backgroundColor:
                        activeTeamTab === 'A'
                          ? 'rgba(56, 189, 248, 0.10)'
                          : 'rgba(244, 63, 94, 0.10)'
                    }
                  ]}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"
                      stroke={activeTeamTab === 'A' ? '#38BDF8' : '#F43F5E'}
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <Circle
                      cx="9"
                      cy="7"
                      r="4"
                      stroke={activeTeamTab === 'A' ? '#38BDF8' : '#F43F5E'}
                      strokeWidth={1.8}
                    />
                  </Svg>
                </View>
                <Text style={styles.emptyTeamStateTitle}>
                  {participants.every((p) => p.team === null)
                    ? 'Tim Belum Dibagi'
                    : `Belum Ada Pemain di Tim ${activeTeamTab}`}
                </Text>
                <Text style={styles.emptyTeamStateSubtitle}>
                  {participants.every((p) => p.team === null)
                    ? isHostUser
                      ? 'Tim belum dibagi. Jalankan Bagi Tim Seimbang untuk membagi Tim A & Tim B.'
                      : 'Tim belum dibagi oleh Host. Komposisi Tim A & Tim B akan muncul setelah dibagi.'
                    : isHostUser
                    ? 'Jalankan Bagi Tim Seimbang untuk menyeimbangkan komposisi tim.'
                    : 'Menunggu Host mengatur komposisi tim.'}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Host Controls: Bagi Tim & Selesaikan Sesi */}
        {isHostUser && !isSessionCancelled && currentSession?.status !== 'COMPLETED' && (
          <View style={styles.hostActionsStack}>
            <TouchableOpacity
              style={[styles.balancerBtn, isSplitting && styles.btnDisabled]}
              activeOpacity={0.8}
              onPress={handleRunBalancer}
              disabled={isSplitting}
            >
              {isSplitting ? (
                <ActivityIndicator size="small" color={THEME.colors.textOnPrimary} />
              ) : (
                <View style={styles.actionBtnInner}>
                  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"
                      stroke={THEME.colors.textOnPrimary}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                  <Text style={styles.balancerBtnText}>Bagi Tim Seimbang</Text>
                </View>
              )}
            </TouchableOpacity>

            {hasMatchStarted && (
              <TouchableOpacity
                style={[styles.completeSessionBtn, isCompletingSession && styles.btnDisabled]}
                activeOpacity={0.8}
                onPress={handleCompleteSession}
                disabled={isCompletingSession}
              >
                {isCompletingSession ? (
                  <ActivityIndicator size="small" color={THEME.colors.success} />
                ) : (
                  <View style={styles.actionBtnInner}>
                    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                      <Path
                        d="M20 6L9 17l-5-5"
                        stroke={THEME.colors.success}
                        strokeWidth={2.2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                    <Text style={styles.completeSessionBtnText}>Selesaikan Sesi</Text>
                  </View>
                )}
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* MORE INFORMATION: Target Level & Catatan Host (Editable by Host) */}
        {!isLoading && currentSession && (() => {
          const rawSkill = currentSession.required_skill_level?.trim();
          const skillPills =
            !rawSkill ||
            rawSkill.toLowerCase() === 'all levels' ||
            rawSkill.toLowerCase() === 'semua level'
              ? ['Semua Level']
              : rawSkill
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
          const hostNotesText = currentSession.notes?.trim() || '';
          const canHostEditInfo =
            isHostUser && !isSessionCancelled && currentSession.status !== 'COMPLETED';

          return (
            <View style={styles.guestInfoSection}>
              <Text style={styles.sectionGroupEyebrow}>MORE INFORMATION</Text>
              <View style={styles.guestInfoCard}>
                <View style={styles.guestLevelRow}>
                  <Text style={styles.guestSpecLabel}>TARGET LEVEL</Text>
                  <View style={styles.guestLevelPills}>
                    {skillPills.map((lvl) => (
                      <View key={lvl} style={styles.guestLevelPill}>
                        <Text style={styles.guestLevelPillText}>{lvl}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                <View style={styles.guestNotesBox}>
                  <View style={styles.guestNotesHeaderRow}>
                    <Text style={styles.guestNotesLabel}>CATATAN HOST</Text>
                    {canHostEditInfo && (
                      <TouchableOpacity
                        style={styles.editNotesBtn}
                        activeOpacity={0.75}
                        onPress={openEditInfoModal}
                      >
                        <Svg width={12} height={12} viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"
                            stroke={THEME.colors.primary}
                            strokeWidth={2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                        <Text style={styles.editNotesBtnText}>
                          {hostNotesText ? 'Edit' : 'Tambah'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <Text
                    style={[
                      styles.guestNotesText,
                      !hostNotesText && styles.guestNotesEmptyText
                    ]}
                  >
                    {hostNotesText || 'Belum ada catatan khusus dari host.'}
                  </Text>
                </View>
              </View>
            </View>
          );
        })()}

        {/* Action Footer: Status & Patungan dulu, lalu Aksi Destruktif di paling bawah */}
        {(isSessionCancelled || canReview || isEffectivelyJoined) && (
          <View style={styles.footerActionBox}>
            {isSessionCancelled ? (
              <View style={styles.cancelledMatchBanner}>
                <View style={styles.cancelledIconBox}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                    <Circle cx="12" cy="12" r="10" stroke={THEME.colors.danger} strokeWidth={1.9} />
                    <Line x1="15" y1="9" x2="9" y2="15" stroke={THEME.colors.danger} strokeWidth={1.9} strokeLinecap="round" />
                    <Line x1="9" y1="9" x2="15" y2="15" stroke={THEME.colors.danger} strokeWidth={1.9} strokeLinecap="round" />
                  </Svg>
                </View>
                <View style={styles.cancelledTextCol}>
                  <Text style={styles.cancelledMatchTitle}>Sesi Mabar Dibatalkan</Text>
                  <Text style={styles.cancelledMatchSubtext}>
                    Host telah membatalkan match ini. Seluruh slot dinonaktifkan.
                  </Text>
                </View>
              </View>
            ) : (
              <>
                {canReview ? (
                  hasCompletedReview ? (
                    <View style={styles.feedbackDoneBanner}>
                      <View style={styles.joinedCheckBadge}>
                        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M20 6L9 17l-5-5"
                            stroke={THEME.colors.success}
                            strokeWidth={2.4}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                      </View>
                      <View style={styles.joinedTextCol}>
                        <Text style={styles.joinedBannerText}>Feedback Sudah Terkirim</Text>
                        <Text style={styles.joinedSubtext}>
                          Penilaian untuk rekan mainmu sudah tercatat
                        </Text>
                      </View>
                      <StatusBadge label="Selesai" variant="credit" size="sm" />
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.ratingCtaBtn}
                      activeOpacity={0.8}
                      onPress={handleOpenRating}
                    >
                      <Text style={styles.ratingCtaText}>Beri Penilaian & Feedback</Text>
                    </TouchableOpacity>
                  )
                ) : (
                  <>
                    <Text style={styles.sectionGroupEyebrow}>STATUS & PATUNGAN</Text>

                    {/* BLOK 1: Kartu Status Partisipasi (Murni Info Positif) */}
                    <View style={styles.joinedBanner}>
                      <View style={styles.joinedBannerHeader}>
                        <View style={styles.joinedCheckBadge}>
                          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                            <Path
                              d="M20 6L9 17l-5-5"
                              stroke={THEME.colors.success}
                              strokeWidth={2.4}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </Svg>
                        </View>

                        <View style={styles.joinedTextCol}>
                          <Text style={styles.joinedBannerText}>
                            Slot #{myParticipant?.slot || '1'} Terkonfirmasi
                            {isHostUser ? ' · Host' : ''}
                          </Text>
                          <Text style={styles.joinedSubtext}>
                            {isHostUser
                              ? 'Kelola kesiapan pemain & pembagian tim'
                              : 'Check-in 15 mnt sebelum kickoff'}
                          </Text>
                        </View>

                        {myParticipant?.team && (
                          <View
                            style={[
                              styles.joinedTeamTag,
                              {
                                borderColor:
                                  myParticipant.team === 'A'
                                    ? 'rgba(56, 189, 248, 0.35)'
                                    : 'rgba(244, 63, 94, 0.35)',
                                backgroundColor:
                                  myParticipant.team === 'A'
                                    ? 'rgba(56, 189, 248, 0.10)'
                                    : 'rgba(244, 63, 94, 0.10)'
                              }
                            ]}
                          >
                            <Text
                              style={[
                                styles.joinedTeamTagText,
                                { color: myParticipant.team === 'A' ? '#38BDF8' : '#F43F5E' }
                              ]}
                            >
                              Tim {myParticipant.team}
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </>
                )}

                {/* BLOK 2: Kartu Pembayaran Patungan (tetap tampil walau sesi COMPLETED) */}
                {isEffectivelyJoined && hasPaidCost && (() => {
                  const otherParticipants = participants.filter((p) => p.userId && p.userId !== user?.id);
                  const paidOthersCount = otherParticipants.filter(
                    (p) => receiptsByUser.get(p.userId!)?.payment_status === 'VERIFIED'
                  ).length;

                  const headerBadgeProps: { label: string; variant: 'credit' | 'urgent' | 'slotWarning' | 'neutral' } =
                    isHostUser
                      ? otherParticipants.length === 0
                        ? { label: 'Belum Ada Peserta', variant: 'neutral' }
                        : paidOthersCount === otherParticipants.length
                        ? { label: `${paidOthersCount}/${otherParticipants.length} Lunas`, variant: 'credit' }
                        : { label: `${paidOthersCount}/${otherParticipants.length} Lunas`, variant: 'urgent' }
                      : myReceipt?.payment_status === 'VERIFIED'
                      ? { label: 'Lunas', variant: 'credit' }
                      : myReceipt?.payment_status === 'PENDING_HOST'
                      ? { label: 'Menunggu Host', variant: 'urgent' }
                      : myReceipt?.payment_status === 'REJECTED'
                      ? { label: 'Ditolak', variant: 'slotWarning' }
                      : { label: 'Belum Upload', variant: 'neutral' };

                  return (
                  <View style={styles.paymentCard}>
                    <View style={styles.paymentHeaderRow}>
                      <View style={styles.paymentTitleCol}>
                        <Text style={styles.paymentEyebrow}>PATUNGAN SESI</Text>
                        <Text style={styles.paymentAmount}>
                          IDR {fullTargetCostPerPlayer.toLocaleString('id-ID')}
                          <Text style={styles.paymentAmountUnit}> / orang</Text>
                        </Text>
                      </View>
                      <StatusBadge label={headerBadgeProps.label} variant={headerBadgeProps.variant} size="sm" />
                    </View>

                    {!isHostUser && myReceipt?.payment_status === 'REJECTED' && (
                      <Text style={styles.paymentRejectedNotice}>
                        Bukti sebelumnya ditolak Host. Unggah ulang bukti transfer yang valid.
                      </Text>
                    )}

                    {myReceipt && (myReceipt.bank_detected || myReceipt.detected_amount || myReceipt.signed_url) ? (
                      <View style={styles.paymentOcrMetaRow}>
                        <Text style={styles.paymentOcrMetaText}>
                          {[
                            myReceipt.bank_detected,
                            myReceipt.detected_amount
                              ? `Rp ${myReceipt.detected_amount.toLocaleString('id-ID')}`
                              : null
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Bukti transfer terunggah'}
                        </Text>
                        {myReceipt.signed_url ? (
                          <TouchableOpacity
                            activeOpacity={0.75}
                            onPress={() => openReceiptPreview(myParticipant?.name || 'Kamu', myReceipt)}
                          >
                            <Text style={styles.paymentPreviewLink}>Lihat Struk</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ) : null}

                    {!isHostUser && (
                      <View style={styles.paymentUploadRow}>
                        <TouchableOpacity
                          style={[
                            styles.uploadReceiptBtn,
                            myReceipt?.payment_status === 'VERIFIED' && styles.uploadReceiptBtnSecondary,
                            isUploadingReceipt && styles.btnDisabled
                          ]}
                          activeOpacity={0.8}
                          onPress={() => handleUploadReceipt('library')}
                          disabled={isUploadingReceipt}
                        >
                          {isUploadingReceipt ? (
                            <ActivityIndicator size="small" color={THEME.colors.textOnPrimary} />
                          ) : (
                            <Text
                              style={[
                                styles.uploadReceiptBtnText,
                                myReceipt?.payment_status === 'VERIFIED' && { color: THEME.colors.text }
                              ]}
                            >
                              {myReceipt ? 'Upload Ulang Bukti' : 'Upload Bukti Bayar'}
                            </Text>
                          )}
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[styles.cameraReceiptBtn, isUploadingReceipt && styles.btnDisabled]}
                          activeOpacity={0.8}
                          onPress={() => handleUploadReceipt('camera')}
                          disabled={isUploadingReceipt}
                          accessibilityLabel="Foto Struk dari Kamera"
                        >
                          <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
                            <Path
                              d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"
                              stroke={THEME.colors.primary}
                              strokeWidth={1.9}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <Circle cx={12} cy={13} r={4} stroke={THEME.colors.primary} strokeWidth={1.9} />
                          </Svg>
                        </TouchableOpacity>
                      </View>
                    )}

                    {isHostUser && participants.some((p) => p.userId && p.userId !== user?.id) && (
                      <View style={styles.hostReceiptList}>
                        <Text style={styles.hostReceiptTitle}>Status Bayar Peserta</Text>
                        {participants
                          .filter((p) => p.userId && p.userId !== user?.id)
                          .map((p) => {
                            const rec = p.userId ? receiptsByUser.get(p.userId) : undefined;
                            const status = rec?.payment_status || 'UNPAID';
                            const isBusy = verifyingUserId === p.userId;
                            const bankShort = rec?.bank_detected ? `${rec.bank_detected.split(' ')[0]} · ` : '';
                            const hasAmountMismatch =
                              Boolean(rec?.detected_amount) &&
                              fullTargetCostPerPlayer > 0 &&
                              (rec?.detected_amount ?? 0) < fullTargetCostPerPlayer * 0.9;
                            const verifiedSourceTag =
                              status === 'VERIFIED'
                                ? rec?.verified_by
                                  ? ' · ACC Host'
                                  : ' · Auto OCR'
                                : '';
                            const subText = rec?.detected_amount
                              ? `${bankShort}Rp ${rec.detected_amount.toLocaleString('id-ID')}${
                                  status === 'REJECTED'
                                    ? ' · Ditolak'
                                    : hasAmountMismatch
                                    ? ' · Beda nominal'
                                    : verifiedSourceTag
                                }`
                              : status === 'VERIFIED'
                              ? rec?.verified_by
                                ? 'Dikonfirmasi Host'
                                : 'Lunas otomatis OCR'
                              : status === 'PENDING_HOST'
                              ? 'Menunggu konfirmasi'
                              : status === 'REJECTED'
                              ? 'Ditolak · Perlu upload ulang'
                              : 'Belum kirim bukti';

                            return (
                              <View key={p.userId} style={styles.hostReceiptRow}>
                                <View style={styles.hostReceiptInfo}>
                                  <Text style={styles.hostReceiptName} numberOfLines={1}>
                                    {p.name}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.hostReceiptSub,
                                      status === 'PENDING_HOST' && { color: THEME.colors.warning },
                                      status === 'REJECTED' && { color: THEME.colors.danger }
                                    ]}
                                  >
                                    {subText}
                                  </Text>
                                </View>

                                <View style={styles.hostReceiptActions}>
                                  {rec?.signed_url ? (
                                    <TouchableOpacity
                                      onPress={() => openReceiptPreview(p.name, rec)}
                                      style={styles.hostReceiptLinkChip}
                                      activeOpacity={0.75}
                                    >
                                      <Text style={styles.hostReceiptLinkText}>Struk ↗</Text>
                                    </TouchableOpacity>
                                  ) : null}

                                  {status !== 'VERIFIED' && p.userId ? (
                                    <TouchableOpacity
                                      disabled={isBusy}
                                      onPress={() => promptHostVerifyReceipt(p.userId!, p.name, rec)}
                                      style={[
                                        styles.hostMiniBtn,
                                        status === 'PENDING_HOST' && styles.hostMiniBtnVerify
                                      ]}
                                      activeOpacity={0.75}
                                    >
                                      <Text
                                        style={[
                                          styles.hostMiniBtnText,
                                          status === 'PENDING_HOST' && { color: THEME.colors.success }
                                        ]}
                                      >
                                        {isBusy ? '...' : status === 'PENDING_HOST' ? 'Konfirmasi' : 'Tandai Lunas'}
                                      </Text>
                                    </TouchableOpacity>
                                  ) : (
                                    <TouchableOpacity
                                      activeOpacity={0.75}
                                      disabled={!rec}
                                      onPress={() => rec && openReceiptPreview(p.name, rec)}
                                    >
                                      <StatusBadge label="Lunas" variant="credit" size="sm" />
                                    </TouchableOpacity>
                                  )}
                                </View>
                              </View>
                            );
                          })}
                      </View>
                    )}
                  </View>
                  );
                })()}

                {/* BLOK 3: Tombol Destruktif Terpisah di Paling Bawah (sembunyikan jika sesi COMPLETED) */}
                {currentSession?.status !== 'COMPLETED' && (
                <View style={styles.leaveActionBox}>
                  {!isHostUser ? (
                    <TouchableOpacity
                      style={[styles.leaveSlotBtn, isLeaving && styles.btnDisabled]}
                      activeOpacity={0.75}
                      onPress={handleLeaveSlot}
                      disabled={isLeaving}
                    >
                      {isLeaving ? (
                        <ActivityIndicator size="small" color={THEME.colors.danger} />
                      ) : (
                        <>
                          <Svg width={13} height={13} viewBox="0 0 24 24" fill="none">
                            <Path
                              d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"
                              stroke={THEME.colors.danger}
                              strokeWidth={2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <Path
                              d="M16 17l5-5-5-5"
                              stroke={THEME.colors.danger}
                              strokeWidth={2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <Line
                              x1="21"
                              y1="12"
                              x2="9"
                              y2="12"
                              stroke={THEME.colors.danger}
                              strokeWidth={2}
                              strokeLinecap="round"
                            />
                          </Svg>
                          <Text style={styles.leaveSlotBtnText}>Batal Ikut</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.cancelSessionBtn, isCancellingSession && styles.btnDisabled]}
                      activeOpacity={0.75}
                      onPress={handleCancelSession}
                      disabled={isCancellingSession}
                    >
                      {isCancellingSession ? (
                        <ActivityIndicator size="small" color={THEME.colors.danger} />
                      ) : (
                        <>
                          <Svg width={13} height={13} viewBox="0 0 24 24" fill="none">
                            <Circle cx="12" cy="12" r="10" stroke={THEME.colors.danger} strokeWidth={2} />
                            <Line x1="15" y1="9" x2="9" y2="15" stroke={THEME.colors.danger} strokeWidth={2} strokeLinecap="round" />
                            <Line x1="9" y1="9" x2="15" y2="15" stroke={THEME.colors.danger} strokeWidth={2} strokeLinecap="round" />
                          </Svg>
                          <Text style={styles.cancelSessionBtnText}>Batalkan Seluruh Sesi</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}
                </View>
                )}
              </>
            )}
          </View>
        )}
      </ScrollView>

      {showGuestJoinExperience && (
        <View
          style={[
            styles.stickyJoinBar,
            { paddingBottom: Math.max(insets.bottom + 12, 18) }
          ]}
        >
          <View style={styles.stickyJoinPriceCol}>
            <Text style={styles.stickyJoinEyebrow}>
              {emptySlotNumbers.length > 0
                ? `SISA ${emptySlotNumbers.length} SLOT`
                : 'KAPASITAS PENUH'}
            </Text>
            <Text style={styles.stickyJoinPrice}>
              {venueTotalCost > 0
                ? `IDR ${fullTargetCostPerPlayer.toLocaleString('id-ID')}`
                : 'Gratis'}
              {venueTotalCost > 0 ? (
                <Text style={styles.stickyJoinPriceUnit}> / org</Text>
              ) : null}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.stickyJoinBtn,
              (isJoining || emptySlotNumbers.length === 0) && styles.btnDisabled
            ]}
            activeOpacity={0.85}
            disabled={isJoining || emptySlotNumbers.length === 0}
            onPress={handlePromptJoinSlot}
          >
            {isJoining ? (
              <ActivityIndicator size="small" color={THEME.colors.textOnPrimary} />
            ) : (
              <Text style={styles.stickyJoinBtnText}>
                {emptySlotNumbers.length === 0
                  ? 'Lobi Penuh'
                  : !user
                  ? 'Masuk & Gabung'
                  : 'Gabung'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {isEffectivelyJoined && (
        <TouchableOpacity
          style={[
            styles.floatingChatPill,
            { bottom: Math.max(insets.bottom + 16, 24) }
          ]}
          activeOpacity={0.85}
          onPress={() => handleSwitchLobbyView('chat')}
          accessibilityLabel="Buka Obrolan Sesi"
        >
          <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
            <Path
              d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
              stroke={THEME.colors.primary}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
          <Text style={styles.floatingChatText}>Obrolan</Text>
          {unreadChatCount > 0 ? (
            <View style={styles.chatUnreadBadge}>
              <Text style={styles.chatUnreadText}>
                {unreadChatCount > 9 ? '9+' : unreadChatCount}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>
      )}
      </View>
      )}

      {/* Receipt Image Preview & Host Decision Modal */}
      <Modal
        visible={!!previewReceipt}
        transparent
        animationType="fade"
        onRequestClose={closeReceiptPreview}
      >
        <Pressable
          style={[styles.receiptModalBackdrop, { paddingBottom: Math.max(insets.bottom + 16, 28) }]}
          onPress={closeReceiptPreview}
        >
          <Pressable style={styles.receiptModalBox} onPress={(e) => e.stopPropagation()}>
            <View style={styles.receiptModalHeader}>
              <View style={styles.receiptModalTitleCol}>
                <Text style={styles.receiptModalTitle}>Bukti Transfer</Text>
                {previewReceipt?.participantName ? (
                  <Text style={styles.receiptModalSubtitle} numberOfLines={1}>
                    {previewReceipt.participantName}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                style={styles.receiptModalCloseIconBtn}
                onPress={closeReceiptPreview}
                accessibilityRole="button"
                accessibilityLabel="Tutup bukti transfer"
                hitSlop={8}
              >
                <Text style={styles.receiptModalCloseIcon}>✕</Text>
              </TouchableOpacity>
            </View>

            {previewReceipt ? (
              <>
                <View style={styles.receiptModalMetaRow}>
                  <Text style={styles.receiptModalMetaText} numberOfLines={2}>
                    {[
                      previewReceipt.record.bank_detected || 'Bank tidak terbaca',
                      previewReceipt.record.detected_amount
                        ? `Rp ${previewReceipt.record.detected_amount.toLocaleString('id-ID')}`
                        : 'Nominal tidak terbaca',
                      fullTargetCostPerPlayer > 0
                        ? `Target Rp ${fullTargetCostPerPlayer.toLocaleString('id-ID')}`
                        : null
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <StatusBadge
                    label={
                      previewReceipt.record.payment_status === 'VERIFIED'
                        ? previewReceipt.record.verified_by
                          ? 'ACC Host'
                          : 'Auto OCR'
                        : previewReceipt.record.payment_status === 'REJECTED'
                        ? 'Ditolak'
                        : 'Menunggu'
                    }
                    variant={
                      previewReceipt.record.payment_status === 'VERIFIED'
                        ? 'credit'
                        : previewReceipt.record.payment_status === 'REJECTED'
                        ? 'slotWarning'
                        : 'urgent'
                    }
                    size="sm"
                  />
                </View>

                {previewReceipt.url ? (
                  <Image
                    source={{ uri: previewReceipt.url }}
                    style={styles.receiptPreviewImage}
                    resizeMode="contain"
                  />
                ) : (
                  <View style={styles.receiptPreviewEmpty}>
                    <Text style={styles.receiptPreviewEmptyText}>
                      Tidak ada lampiran foto struk pada data ini.
                    </Text>
                  </View>
                )}

                {isHostUser && previewReceipt.userId !== user?.id && (
                  <View style={styles.receiptModalActions}>
                    {previewReceipt.record.payment_status !== 'REJECTED' && (
                      <TouchableOpacity
                        style={[
                          styles.receiptModalRejectBtn,
                          verifyingUserId === previewReceipt.userId && styles.btnDisabled
                        ]}
                        activeOpacity={0.8}
                        disabled={verifyingUserId === previewReceipt.userId}
                        onPress={() => promptHostRejectReceipt(previewReceipt)}
                      >
                        {verifyingUserId === previewReceipt.userId ? (
                          <ActivityIndicator size="small" color={THEME.colors.danger} />
                        ) : (
                          <Text style={styles.receiptModalRejectText}>
                            Tolak Bukti Pembayaran
                          </Text>
                        )}
                      </TouchableOpacity>
                    )}

                    {previewReceipt.record.payment_status !== 'VERIFIED' && (
                      <TouchableOpacity
                        style={[
                          styles.receiptModalApproveBtn,
                          verifyingUserId === previewReceipt.userId && styles.btnDisabled
                        ]}
                        activeOpacity={0.8}
                        disabled={verifyingUserId === previewReceipt.userId}
                        onPress={() =>
                          handleHostVerifyReceipt(previewReceipt.userId, 'VERIFIED', true)
                        }
                      >
                        {verifyingUserId === previewReceipt.userId ? (
                          <ActivityIndicator size="small" color={THEME.colors.success} />
                        ) : (
                          <Text style={styles.receiptModalApproveText}>Tandai Lunas</Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                <TouchableOpacity
                  style={styles.receiptModalDoneBtn}
                  activeOpacity={0.8}
                  onPress={closeReceiptPreview}
                >
                  <Text style={styles.receiptModalDoneText}>Tutup</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Wave 4: Rating & Sportivitas Modal */}
      <RatingModal
        visible={isRatingVisible}
        sessionTitle={currentSession?.title}
        targets={reviewTargets}
        loading={isLoadingTargets}
        submitting={isSubmittingReviews}
        onClose={() => setIsRatingVisible(false)}
        onSubmit={handleSubmitReviews}
      />

      {/* Host Edit More Information Modal */}
      <Modal
        visible={isEditInfoOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!isSavingInfo) setIsEditInfoOpen(false);
        }}
      >
        <KeyboardAvoidingView
          style={[
            styles.editModalKeyboardWrap,
            editModalAndroidLift > 0 && { paddingBottom: editModalAndroidLift }
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          onLayout={onEditModalLayout}
        >
          <Pressable
            style={styles.editModalBackdrop}
            onPress={() => !isSavingInfo && setIsEditInfoOpen(false)}
          >
            <Pressable
              style={[
                styles.editModalSheet,
                {
                  paddingBottom: isEditModalKeyboardVisible
                    ? 14
                    : Math.max(insets.bottom + 18, 26)
                }
              ]}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.editModalHandle} />
              <Text style={styles.editModalTitle}>Edit More Information</Text>
              <Text style={styles.editModalSubtitle}>
                Perubahan langsung terlihat oleh seluruh pemain di lobi.
              </Text>

              <ScrollView
                style={styles.editModalScroll}
                contentContainerStyle={styles.editModalScrollContent}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.editModalFieldLabel}>TARGET LEVEL</Text>
                <View style={styles.editSkillChipRow}>
                  <TouchableOpacity
                    style={[
                      styles.editSkillChip,
                      editSkillLevels.length === 0 && styles.editSkillChipActive
                    ]}
                    activeOpacity={0.8}
                    onPress={() => setEditSkillLevels([])}
                  >
                    <Text
                      style={[
                        styles.editSkillChipText,
                        editSkillLevels.length === 0 && styles.editSkillChipTextActive
                      ]}
                    >
                      Semua Level
                    </Text>
                  </TouchableOpacity>
                  {LOBBY_SKILL_OPTIONS.map((lvl) => {
                    const active = editSkillLevels.includes(lvl);
                    return (
                      <TouchableOpacity
                        key={lvl}
                        style={[styles.editSkillChip, active && styles.editSkillChipActive]}
                        activeOpacity={0.8}
                        onPress={() => toggleEditSkillLevel(lvl)}
                      >
                        <Text
                          style={[
                            styles.editSkillChipText,
                            active && styles.editSkillChipTextActive
                          ]}
                        >
                          {lvl}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.editNotesHeader}>
                  <Text style={styles.editModalFieldLabel}>CATATAN HOST</Text>
                  <Text style={styles.editNotesCounter}>{editNotesInput.length}/500</Text>
                </View>
                <TextInput
                  style={styles.editNotesInput}
                  value={editNotesInput}
                  onChangeText={setEditNotesInput}
                  placeholder="Contoh: Lapang 2, bawa sepatu non-marking, info patungan kok..."
                  placeholderTextColor={THEME.colors.textMuted}
                  multiline
                  maxLength={500}
                  textAlignVertical="top"
                />
              </ScrollView>

              <View style={styles.editModalActions}>
                <TouchableOpacity
                  style={styles.editCancelBtn}
                  activeOpacity={0.8}
                  disabled={isSavingInfo}
                  onPress={() => setIsEditInfoOpen(false)}
                >
                  <Text style={styles.editCancelBtnText}>Batal</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.editSaveBtn, isSavingInfo && styles.btnDisabled]}
                  activeOpacity={0.85}
                  disabled={isSavingInfo}
                  onPress={handleSaveSessionInfo}
                >
                  {isSavingInfo ? (
                    <ActivityIndicator size="small" color={THEME.colors.textOnPrimary} />
                  ) : (
                    <Text style={styles.editSaveBtnText}>Simpan</Text>
                  )}
                </TouchableOpacity>
              </View>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* Player Spotlight Profile Sheet */}
      <PlayerProfileSheet
        visible={!!selectedPlayer}
        player={
          selectedPlayer
            ? {
                userId: selectedPlayer.userId,
                name: selectedPlayer.name,
                avatarUrl: selectedPlayer.avatarUrl,
                role: selectedPlayer.role,
                ovr: selectedPlayer.ovr,
                creditScore: selectedPlayer.karma,
                team: selectedPlayer.team,
                isHost: selectedPlayer.isHost
              }
            : null
        }
        isSelf={Boolean(selectedPlayer?.userId && selectedPlayer.userId === user?.id)}
        onClose={() => setSelectedPlayer(null)}
      />

      {/* Modern Bento Action Sheet & Confirmation Modal */}
      <CustomAlertModal
        visible={alertConfig.visible}
        type={alertConfig.type}
        title={alertConfig.title}
        message={alertConfig.message}
        contextBadge={alertConfig.contextBadge}
        primaryButtonText={alertConfig.primaryButtonText}
        secondaryButtonText={alertConfig.secondaryButtonText}
        onPrimaryPress={alertConfig.onPrimaryPress || closeAlert}
        onSecondaryPress={alertConfig.onSecondaryPress || closeAlert}
        onClose={closeAlert}
        isLoading={isLeaving || isCancellingSession}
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
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 8,
    paddingBottom: 120
  },

  // Top Bar (Figma SCR-11)
  // Roster Header & Editorial Underline Tabs
  rosterHeader: {
    marginBottom: 12
  },
  rosterTitleBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 10
  },
  rosterTitle: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 16,
    color: THEME.colors.text,
    letterSpacing: -0.2,
    includeFontPadding: false
  },
  rosterCountMeta: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11,
    color: THEME.colors.textMuted,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  teamTabRow: {
    flexDirection: 'row',
    gap: 22,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)'
  },
  teamTab: {
    paddingBottom: 9,
    position: 'relative'
  },
  teamTabText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 13,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  teamTabTextActive: {
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  teamTabIndicator: {
    position: 'absolute',
    bottom: -1,
    left: 0,
    right: 0,
    height: 2,
    borderRadius: 2
  },

  // Loading Skeleton Styles
  lobbySkeletonTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10
  },
  lobbySkeletonBackBtn: {
    width: 40,
    height: 40,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  lobbySkeletonHeroCard: {
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    padding: 18,
    marginBottom: 18
  },
  lobbySkeletonRowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10
  },
  lobbySkeletonTelemetry: {
    flexDirection: 'row',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border
  },
  lobbySkeletonTelemetryCol: {
    flex: 1,
    alignItems: 'center'
  },
  lobbySkeletonTabs: {
    flexDirection: 'row',
    gap: 22,
    paddingBottom: 9,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)'
  },
  playerSkeletonCard: {
    flex: 1,
    minHeight: 132,
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    padding: 13,
    justifyContent: 'space-between'
  },
  playerSkeletonTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  },
  playerSkeletonRail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border
  },

  // Roster Grid Section (Bento Player Cards)
  rosterSection: {
    marginBottom: 16
  },
  playerCardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4
  },
  playerCardGridItem: {
    width: '50%',
    padding: 4
  },
  playerCardGridItemFull: {
    width: '100%',
    padding: 4
  },

  // Empty State untuk filter Tim yang belum ada pemain
  emptyTeamStateCard: {
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    paddingVertical: 24,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10
  },
  emptyTeamIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10
  },
  emptyTeamStateTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.text,
    textAlign: 'center',
    includeFontPadding: false
  },
  emptyTeamStateSubtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 12,
    lineHeight: 16,
    includeFontPadding: false
  },

  // Empty Slot Card (Grid 2-Kolom Simetris / Horizontal Compact Bar jika genap)
  emptySlotCard: {
    flex: 1,
    minHeight: 132,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    padding: 13,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptySlotCardHorizontal: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12
  },
  emptySlotVerticalCenter: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptySlotHorizontalLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  emptySlotTextCol: {
    flex: 1
  },
  emptySlotTextColCenter: {
    alignItems: 'center'
  },
  emptySlotCardJoin: {
    backgroundColor: 'rgba(213, 255, 64, 0.03)',
    borderColor: 'rgba(213, 255, 64, 0.35)'
  },
  emptySlotCardInvite: {
    backgroundColor: THEME.colors.card,
    borderColor: THEME.colors.cardBorder
  },
  emptySlotPlusCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8
  },
  emptySlotPlusCircleInline: {
    marginBottom: 0
  },
  emptySlotPlusCircleJoin: {
    backgroundColor: 'rgba(213, 255, 64, 0.10)',
    borderColor: 'rgba(213, 255, 64, 0.45)'
  },
  emptySlotPlusCircleInvite: {
    backgroundColor: THEME.colors.cardElevated,
    borderColor: THEME.colors.borderStrong
  },
  emptySlotPlusText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 16,
    includeFontPadding: false
  },
  emptySlotPlusTextJoin: {
    color: THEME.colors.primary
  },
  emptySlotPlusTextInvite: {
    color: THEME.colors.textSecondary,
    fontSize: 13
  },
  emptySlotCardTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12.5,
    color: THEME.colors.text,
    textAlign: 'center',
    includeFontPadding: false
  },
  emptySlotCardTitleLeft: {
    textAlign: 'left'
  },
  emptySlotCardSubtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 10.5,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    marginTop: 2,
    includeFontPadding: false
  },
  emptySlotCardSubtitleLeft: {
    textAlign: 'left'
  },
  emptySlotActionPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  emptySlotActionPillJoin: {
    backgroundColor: THEME.colors.primarySoft,
    borderColor: THEME.colors.primaryBorder
  },
  emptySlotActionPillText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  emptySlotActionPillTextJoin: {
    color: THEME.colors.primary
  },
  emptySlotCardHint: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 9.5,
    marginTop: 5,
    textAlign: 'center',
    includeFontPadding: false
  },
  emptySlotCardHintJoin: {
    color: THEME.colors.primary
  },
  emptySlotCardHintInvite: {
    color: THEME.colors.textSecondary
  },

  // Action Buttons (Editorial Sync)
  actionBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8
  },
  hostActionsStack: {
    gap: 10,
    marginBottom: 14
  },
  balancerBtn: {
    backgroundColor: THEME.colors.primary,
    borderRadius: THEME.components.buttonPrimary.borderRadius,
    height: THEME.components.buttonPrimary.height,
    alignItems: 'center',
    justifyContent: 'center'
  },
  completeSessionBtn: {
    backgroundColor: THEME.colors.successSoft,
    borderWidth: 1,
    borderColor: THEME.colors.successBorder,
    borderRadius: THEME.radius.md,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center'
  },
  completeSessionBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12.5,
    color: THEME.colors.success,
    includeFontPadding: false
  },
  balancerBtnText: {
    ...THEME.typography.button,
    color: THEME.colors.textOnPrimary
  },
  shareBtn: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.md,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14
  },
  shareBtnText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12.5,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  btnDisabled: {
    opacity: 0.6
  },

  // Footer Action Box (Editorial Participation Pass)
  footerActionBox: {
    marginTop: 4
  },
  sectionGroupEyebrow: {
    ...THEME.typography.micro,
    color: THEME.colors.textMuted,
    marginBottom: 10,
    marginTop: 4
  },
  joinedBanner: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.lg,
    padding: 15
  },
  joinedBannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  joinedCheckBadge: {
    width: 36,
    height: 36,
    borderRadius: THEME.radius.md,
    backgroundColor: 'rgba(0, 245, 155, 0.12)',
    borderWidth: 1,
    borderColor: THEME.colors.successBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  joinedTextCol: {
    flex: 1
  },
  joinedBannerText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13.5,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  joinedSubtext: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textMuted,
    marginTop: 2,
    includeFontPadding: false
  },
  joinedTeamTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1
  },
  joinedTeamTagText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 10.5,
    includeFontPadding: false
  },
  leaveActionBox: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border
  },
  leaveSlotBtn: {
    height: 44,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.dangerBorder,
    backgroundColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  leaveSlotBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12.5,
    color: THEME.colors.danger,
    includeFontPadding: false
  },
  cancelSessionBtn: {
    height: 44,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.dangerBorder,
    backgroundColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  cancelSessionBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12.5,
    color: THEME.colors.danger,
    includeFontPadding: false
  },
  cancelledMatchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.dangerBorder,
    borderRadius: THEME.radius.lg,
    padding: 15
  },
  cancelledIconBox: {
    width: 36,
    height: 36,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.dangerFill,
    borderWidth: 1,
    borderColor: THEME.colors.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cancelledTextCol: {
    flex: 1
  },
  cancelledMatchTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13.5,
    color: THEME.colors.danger,
    includeFontPadding: false
  },
  cancelledMatchSubtext: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textMuted,
    marginTop: 2,
    lineHeight: 16,
    includeFontPadding: false
  },
  feedbackDoneBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.lg,
    padding: 15
  },
  ratingCtaBtn: {
    backgroundColor: THEME.colors.accent,
    height: THEME.components.buttonPrimary.height,
    borderRadius: THEME.components.buttonPrimary.borderRadius,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: THEME.colors.accentBorder
  },
  ratingCtaText: {
    ...THEME.typography.button,
    color: THEME.colors.text
  },

  // FR-12 Payment Receipt Gatekeeper Card
  paymentCard: {
    marginTop: 12,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.lg,
    padding: 16,
    gap: 10
  },
  paymentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  paymentTitleCol: {
    gap: 2
  },
  paymentEyebrow: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 10,
    color: THEME.colors.textMuted,
    letterSpacing: 0.7,
    includeFontPadding: false
  },
  paymentAmount: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 16,
    color: THEME.colors.text,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  paymentAmountUnit: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11.5,
    color: THEME.colors.textMuted
  },
  paymentOcrMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border
  },
  paymentOcrMetaText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false,
    flex: 1
  },
  paymentPreviewLink: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11.5,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  paymentUploadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2
  },
  uploadReceiptBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: THEME.colors.primary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  uploadReceiptBtnSecondary: {
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)'
  },
  uploadReceiptBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12.5,
    color: THEME.colors.textOnPrimary,
    includeFontPadding: false
  },
  cameraReceiptBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: 'rgba(213, 255, 64, 0.30)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  hostReceiptList: {
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border,
    gap: 8
  },
  hostReceiptTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  hostReceiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  hostReceiptInfo: {
    flex: 1,
    gap: 1
  },
  hostReceiptName: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12.5,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  hostReceiptSub: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  hostReceiptActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  hostReceiptLinkChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.primarySoft,
    borderWidth: 1,
    borderColor: THEME.colors.primaryBorder
  },
  hostReceiptLinkText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  hostMiniBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  hostMiniBtnVerify: {
    borderColor: THEME.colors.successBorder,
    backgroundColor: THEME.colors.successSoft
  },
  hostMiniBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  receiptModalBackdrop: {
    flex: 1,
    backgroundColor: THEME.colors.overlay,
    justifyContent: 'center',
    padding: 20
  },
  receiptModalBox: {
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    padding: 16,
    gap: 12
  },
  receiptModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  receiptModalTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 15,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  receiptModalClose: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  receiptModalCloseIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  receiptModalCloseIcon: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  receiptPreviewImage: {
    width: '100%',
    height: 310,
    borderRadius: 12,
    backgroundColor: THEME.colors.background
  },
  paymentRejectedNotice: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11.5,
    lineHeight: 16,
    color: THEME.colors.danger,
    includeFontPadding: false
  },
  receiptModalTitleCol: {
    flex: 1,
    gap: 2,
    paddingRight: 10
  },
  receiptModalSubtitle: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  receiptModalMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.border
  },
  receiptModalMetaText: {
    flex: 1,
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11.5,
    lineHeight: 16,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  receiptPreviewEmpty: {
    height: 140,
    borderRadius: 12,
    backgroundColor: THEME.colors.background,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16
  },
  receiptPreviewEmptyText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    includeFontPadding: false
  },
  receiptModalActions: {
    flexDirection: 'row',
    gap: 10
  },
  receiptModalRejectBtn: {
    flex: 1.45,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: THEME.colors.dangerFill,
    borderWidth: 1,
    borderColor: THEME.colors.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  receiptModalRejectText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12,
    color: THEME.colors.danger,
    textAlign: 'center',
    includeFontPadding: false
  },
  receiptModalApproveBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: THEME.colors.successSoft,
    borderWidth: 1,
    borderColor: THEME.colors.successBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  receiptModalApproveText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12,
    color: THEME.colors.success,
    textAlign: 'center',
    includeFontPadding: false
  },
  receiptModalDoneBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  receiptModalDoneText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.text,
    includeFontPadding: false
  },

  // Floating Chat Pill & Session Chat Shell
  flexContainer: {
    flex: 1
  },
  floatingChatPill: {
    position: 'absolute',
    right: THEME.spatial.screenPaddingHorizontal,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1.5,
    borderColor: THEME.colors.primaryBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 8
  },
  floatingChatText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  chatUnreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: THEME.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6
  },
  chatUnreadText: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 10.5,
    color: THEME.colors.textOnPrimary,
    includeFontPadding: false
  },
  chatShell: {
    flex: 1,
    backgroundColor: THEME.colors.background
  },
  chatTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.border
  },
  chatBackBtn: {
    width: 40,
    height: 40,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  chatHeaderTitleCol: {
    flex: 1,
    gap: 2
  },
  chatHeaderTitle: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 16,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  chatHeaderSub: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11.5,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },

  // Pre-Join Info & Sticky CTA Bar
  guestInfoSection: {
    marginTop: 4,
    marginBottom: 8
  },
  guestInfoCard: {
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.lg,
    padding: 15,
    gap: 12
  },
  guestLevelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  guestSpecLabel: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 9.5,
    letterSpacing: 0.6,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  guestLevelPills: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 6
  },
  guestLevelPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.primarySoft,
    borderWidth: 1,
    borderColor: THEME.colors.primaryBorder
  },
  guestLevelPillText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11.5,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  guestNotesBox: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border,
    gap: 5
  },
  guestNotesHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  editNotesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.primarySoft,
    borderWidth: 1,
    borderColor: THEME.colors.primaryBorder
  },
  editNotesBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  editModalKeyboardWrap: {
    flex: 1
  },
  editModalBackdrop: {
    flex: 1,
    backgroundColor: THEME.colors.overlay,
    justifyContent: 'flex-end'
  },
  editModalSheet: {
    maxHeight: '90%',
    backgroundColor: THEME.colors.card,
    borderTopLeftRadius: THEME.radius.xl,
    borderTopRightRadius: THEME.radius.xl,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 10
  },
  editModalScroll: {
    flexGrow: 0
  },
  editModalScrollContent: {
    gap: 10,
    paddingBottom: 4
  },
  editModalHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: THEME.colors.border,
    alignSelf: 'center',
    marginBottom: 4
  },
  editModalTitle: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 17,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  editModalSubtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: THEME.colors.textSecondary,
    marginBottom: 4,
    includeFontPadding: false
  },
  editModalFieldLabel: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 10,
    letterSpacing: 0.7,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  editSkillChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4
  },
  editSkillChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.background,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  editSkillChipActive: {
    backgroundColor: THEME.colors.primaryMuted,
    borderColor: THEME.colors.primary
  },
  editSkillChipText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  editSkillChipTextActive: {
    fontFamily: THEME.typography.fonts.bold,
    color: THEME.colors.primary
  },
  editNotesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  editNotesCounter: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 10.5,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  editNotesInput: {
    backgroundColor: THEME.colors.background,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: THEME.colors.text,
    minHeight: 96
  },
  editModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6
  },
  editCancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.background,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  editCancelBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13.5,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  editSaveBtn: {
    flex: 1.4,
    height: 46,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.primary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  editSaveBtnText: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 13.5,
    color: THEME.colors.textOnPrimary,
    includeFontPadding: false
  },
  guestNotesLabel: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 9.5,
    letterSpacing: 0.6,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  guestNotesText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  guestNotesEmptyText: {
    color: THEME.colors.textMuted
  },
  stickyJoinBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 12,
    backgroundColor: THEME.colors.card,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.cardBorder
  },
  stickyJoinPriceCol: {
    gap: 2
  },
  stickyJoinEyebrow: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 9.5,
    letterSpacing: 0.7,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  stickyJoinPrice: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 16,
    color: THEME.colors.text,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  stickyJoinPriceUnit: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11.5,
    color: THEME.colors.textMuted
  },
  stickyJoinBtn: {
    flex: 1,
    maxWidth: 210,
    height: 46,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18
  },
  stickyJoinBtnText: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 13.5,
    color: THEME.colors.textOnPrimary,
    includeFontPadding: false
  }
});
