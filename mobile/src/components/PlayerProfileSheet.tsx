import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { THEME } from '../theme';
import {
  api,
  ApiPublicPlayerProfile,
  ReportReasonCategory
} from '../services/api';
import CustomButton from './CustomButton';
import InputForm from './InputForm';
import RadarChart, { getPointGrade } from './RadarChart';
import StatusBadge from './StatusBadge';

export interface SpotlightPlayerSummary {
  userId?: string;
  name: string;
  avatarUrl?: string | null;
  role: string;
  ovr: number;
  creditScore: number;
  team: 'A' | 'B' | null;
  isHost?: boolean;
}

export interface PlayerProfileSheetProps {
  visible: boolean;
  player: SpotlightPlayerSummary | null;
  sessionId?: string;
  isSelf?: boolean;
  onClose: () => void;
  onReported?: (message: string) => void;
}

const REPORT_REASONS: Array<{ key: ReportReasonCategory; label: string }> = [
  { key: 'no_show', label: 'Mangkir / No-Show' },
  { key: 'harassment', label: 'Kasar / Toxic' },
  { key: 'cheating', label: 'Curang / Smurfing' },
  { key: 'hate_speech', label: 'Ujaran Kebencian' },
  { key: 'other', label: 'Lainnya' }
];

function formatActivityName(raw: string): string {
  const key = (raw || '').trim().toLowerCase();
  if (key === 'mlbb') return 'MLBB';
  if (key === 'mini_soccer') return 'Mini Soccer';
  if (!key) return 'Olahraga';
  return key
    .split(/[_\s]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getCreditTierInfo(score: number): {
  label: string;
  variant: 'credit' | 'urgent' | 'slotWarning';
} {
  if (score >= 90) return { label: 'Teladan', variant: 'credit' };
  if (score >= 70) return { label: 'Terpercaya', variant: 'urgent' };
  return { label: 'Waspada', variant: 'slotWarning' };
}

export default function PlayerProfileSheet({
  visible,
  player,
  sessionId,
  isSelf = false,
  onClose,
  onReported
}: PlayerProfileSheetProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [details, setDetails] = useState<ApiPublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  // FR-14 inline report composer state
  const [isReportingMode, setIsReportingMode] = useState(false);
  const [selectedReason, setSelectedReason] = useState<ReportReasonCategory>('no_show');
  const [reportNote, setReportNote] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !player) {
      return;
    }

    setImageFailed(false);
    setDetails(null);
    setLoadError(null);
    setIsReportingMode(false);
    setSelectedReason('no_show');
    setReportNote('');
    setReportError(null);

    if (!player.userId) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    api
      .getPlayerPublicProfile(player.userId)
      .then((res) => {
        if (!cancelled) {
          setDetails(res);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setLoadError(err?.message || 'Detail statistik belum tersedia.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [visible, player]);

  const displayName = details?.full_name || player?.name || 'Pemain Mabar';
  const avatarUrl = details?.avatar_url ?? player?.avatarUrl ?? null;
  const creditScore = details?.credit_score ?? player?.creditScore ?? 100;
  const ovrValue = details?.ovr_profile?.ovr ?? player?.ovr ?? 80;
  const ovrTier = getPointGrade(ovrValue);
  const ovrGrade = details?.ovr_profile?.grade ?? ovrTier.grade;
  const totalMatches = details?.total_sessions_completed ?? details?.ovr_profile?.matches_played ?? 0;
  const showUpRate = Math.round(Number(details?.show_up_rate ?? 100));
  const tierInfo = getCreditTierInfo(creditScore);

  const initials = useMemo(() => {
    return displayName
      .trim()
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }, [displayName]);

  const radarSize = Math.min(276, Math.max(220, width - 84));

  const handleSubmitReport = async () => {
    if (!player?.userId) return;
    setIsSubmittingReport(true);
    setReportError(null);
    try {
      const res = await api.reportPlayer(player.userId, {
        session_id: sessionId,
        reason_category: selectedReason,
        description: reportNote.trim() || undefined
      });
      onClose();
      onReported?.(res.message);
    } catch (err: any) {
      setReportError(err?.message || 'Gagal mengirim laporan.');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  if (!player) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdropTouch} activeOpacity={1} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom + 18, 26) }
          ]}
        >
          <View style={styles.dragHandle} />

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Header Identity + OVR Score Box */}
            <View style={styles.profileHeader}>
              <View style={styles.profileLeft}>
                <View style={styles.avatarLg}>
                  {avatarUrl && !imageFailed ? (
                    <Image
                      source={{ uri: avatarUrl }}
                      style={styles.avatarImage}
                      onError={() => setImageFailed(true)}
                    />
                  ) : (
                    <Text style={styles.avatarInitials}>{initials}</Text>
                  )}
                </View>

                <View style={styles.identityCol}>
                  <View style={styles.nameRow}>
                    <Text style={styles.playerName} numberOfLines={1}>
                      {displayName}
                    </Text>
                    {player.isHost ? (
                      <Text style={styles.hostInlineTag}>· Host</Text>
                    ) : isSelf ? (
                      <Text style={styles.selfInlineTag}>· Kamu</Text>
                    ) : null}
                  </View>

                  <View style={styles.metaRow}>
                    <StatusBadge
                      label={tierInfo.label}
                      variant={tierInfo.variant}
                      size="sm"
                    />
                    <Text style={styles.roleSubtitle} numberOfLines={1}>
                      {player.role || 'Flex Player'}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.ovrBox}>
                <Text style={styles.ovrValue}>{ovrValue}</Text>
                <Text style={styles.ovrLabel}>OVR · {ovrGrade}</Text>
              </View>
            </View>

            {/* 3-Column Telemetry Strip */}
            <View style={styles.statsStrip}>
              <View style={styles.statCell}>
                <Text style={styles.statValue}>{loading && !details ? '—' : totalMatches}</Text>
                <Text style={styles.statLabel}>Total Match</Text>
              </View>
              <View style={[styles.statCell, styles.statCellMiddle]}>
                <Text style={[styles.statValue, { color: THEME.colors.success }]}>
                  {loading && !details ? '—' : `${showUpRate}%`}
                </Text>
                <Text style={styles.statLabel}>Show-up</Text>
              </View>
              <View style={styles.statCell}>
                <Text style={[styles.statValue, { color: THEME.colors.primary }]}>{creditScore}</Text>
                <Text style={styles.statLabel}>Credit Score</Text>
              </View>
            </View>

            {isReportingMode ? (
              <View style={styles.bentoSection}>
                <Text style={styles.sectionEyebrow}>LAPORKAN PEMAIN</Text>
                <Text style={styles.reportHint}>
                  Pilih alasan laporan terhadap {displayName}. Tim moderasi akan meninjau secara rahasia.
                </Text>

                <View style={styles.reasonChipsWrap}>
                  {REPORT_REASONS.map((item) => {
                    const active = selectedReason === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        activeOpacity={0.75}
                        onPress={() => setSelectedReason(item.key)}
                        style={[
                          styles.reasonChip,
                          active && styles.reasonChipActive
                        ]}
                      >
                        <Text
                          style={[
                            styles.reasonChipText,
                            active && styles.reasonChipTextActive
                          ]}
                        >
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <InputForm
                  label="Catatan Tambahan (Opsional)"
                  placeholder="Ceritakan singkat kejadiannya..."
                  value={reportNote}
                  onChangeText={setReportNote}
                  multiline
                  maxLength={300}
                  showCounter
                />

                {reportError ? (
                  <Text style={styles.errorText}>{reportError}</Text>
                ) : null}

                <View style={styles.footerGrid}>
                  <CustomButton
                    label="Batal"
                    variant="secondary"
                    size="sm"
                    fullWidth={false}
                    style={styles.flexBtn}
                    onPress={() => setIsReportingMode(false)}
                    disabled={isSubmittingReport}
                  />
                  <CustomButton
                    label="Kirim Laporan"
                    variant="danger"
                    size="sm"
                    fullWidth={false}
                    style={styles.flexBtnWide}
                    loading={isSubmittingReport}
                    onPress={handleSubmitReport}
                  />
                </View>
              </View>
            ) : (
              <>
                {/* 5-Axis OVR Radar Chart */}
                <View style={styles.bentoSection}>
                  <View style={styles.sectionHeadRow}>
                    <Text style={styles.sectionEyebrow}>5-AXIS PERFORMA & SPORTIVITAS</Text>
                    {details?.ovr_profile && !details.ovr_profile.is_calibrated ? (
                      <Text style={styles.calibrationHint}>Kalibrasi Awal</Text>
                    ) : null}
                  </View>

                  {loading && !details ? (
                    <View style={styles.loadingBox}>
                      <ActivityIndicator size="small" color={THEME.colors.primary} />
                      <Text style={styles.loadingText}>Memuat statistik performa...</Text>
                    </View>
                  ) : details?.ovr_profile?.radar?.length ? (
                    <View style={styles.radarCenter}>
                      <RadarChart
                        data={details.ovr_profile.radar}
                        size={radarSize}
                        accentColor={THEME.colors.primary}
                      />
                    </View>
                  ) : (
                    <Text style={styles.emptyInfoText}>
                      {loadError || 'Statistik 5-axis akan terisi setelah pemain menyelesaikan sesi.'}
                    </Text>
                  )}
                </View>

                {/* Sport & Game Identity List */}
                <View style={styles.bentoSection}>
                  <Text style={styles.sectionEyebrow}>SPESIALISASI OLAHRAGA</Text>
                  {details?.activities?.length ? (
                    <View style={styles.activitiesList}>
                      {details.activities.map((act) => {
                        const subParts = [
                          act.preferred_role,
                          act.in_game_name
                            ? `${act.in_game_name}${act.game_id_tag ? ` (${act.game_id_tag})` : ''}`
                            : null
                        ].filter(Boolean);

                        return (
                          <View key={act.activity_type} style={styles.activityRow}>
                            <View style={styles.activityInfo}>
                              <Text style={styles.activityTitle}>
                                {formatActivityName(act.activity_type)}
                              </Text>
                              <Text style={styles.activitySub} numberOfLines={1}>
                                {subParts.length ? subParts.join(' · ') : 'Pemain Umum'}
                              </Text>
                            </View>
                            <StatusBadge
                              label={act.skill_rating_level || 'Beginner'}
                              variant="brand"
                              size="sm"
                            />
                          </View>
                        );
                      })}
                    </View>
                  ) : (
                    <View style={styles.activityRow}>
                      <View style={styles.activityInfo}>
                        <Text style={styles.activityTitle}>Role di Sesi Ini</Text>
                        <Text style={styles.activitySub}>{player.role || 'Flex Player'}</Text>
                      </View>
                      <StatusBadge
                        label={player.team ? `Tim ${player.team}` : 'Terdaftar'}
                        variant="neutral"
                        size="sm"
                      />
                    </View>
                  )}
                </View>
              </>
            )}
          </ScrollView>

          {/* Bottom Actions */}
          {!isReportingMode && (
            <View style={styles.footerGrid}>
              {!isSelf && player.userId ? (
                <TouchableOpacity
                  style={styles.reportGhostBtn}
                  activeOpacity={0.75}
                  onPress={() => setIsReportingMode(true)}
                >
                  <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"
                      stroke={THEME.colors.danger}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <Path
                      d="M4 22v-7"
                      stroke={THEME.colors.danger}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                  <Text style={styles.reportGhostBtnText}>Laporkan</Text>
                </TouchableOpacity>
              ) : null}

              <CustomButton
                label="Tutup"
                variant="secondary"
                size="sm"
                fullWidth={!(!isSelf && player.userId)}
                style={!isSelf && player.userId ? styles.flexBtnWide : undefined}
                onPress={onClose}
              />
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: THEME.colors.overlay,
    justifyContent: 'flex-end'
  },
  backdropTouch: {
    flex: 1
  },
  sheet: {
    backgroundColor: THEME.colors.cardElevated,
    borderTopLeftRadius: THEME.radius.xl,
    borderTopRightRadius: THEME.radius.xl,
    borderTopWidth: 1,
    borderColor: THEME.colors.cardBorder,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '86%'
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: THEME.radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignSelf: 'center',
    marginBottom: 14
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 12
  },

  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  profileLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  avatarLg: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: THEME.colors.card,
    borderWidth: 1.8,
    borderColor: THEME.colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  avatarImage: {
    width: '100%',
    height: '100%'
  },
  avatarInitials: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 18,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  identityCol: {
    flex: 1,
    gap: 4
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4
  },
  playerName: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 17,
    color: THEME.colors.text,
    flexShrink: 1,
    includeFontPadding: false
  },
  hostInlineTag: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11.5,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  selfInlineTag: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11.5,
    color: THEME.colors.success,
    includeFontPadding: false
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap'
  },
  roleSubtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11.5,
    color: THEME.colors.textMuted,
    flexShrink: 1,
    includeFontPadding: false
  },
  ovrBox: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: THEME.radius.md + 2,
    backgroundColor: THEME.colors.card,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center',
    minWidth: 64
  },
  ovrValue: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 22,
    color: THEME.colors.primary,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  ovrLabel: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 9.5,
    color: THEME.colors.textMuted,
    marginTop: 2,
    includeFontPadding: false
  },

  statsStrip: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    paddingVertical: 12,
    paddingHorizontal: 8
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  statCellMiddle: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: THEME.colors.border
  },
  statValue: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 15,
    color: THEME.colors.text,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  statLabel: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 10.5,
    color: THEME.colors.textMuted,
    marginTop: 3,
    includeFontPadding: false
  },

  bentoSection: {
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    padding: 14,
    gap: 10
  },
  sectionHeadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  sectionEyebrow: {
    ...THEME.typography.micro,
    color: THEME.colors.textMuted
  },
  calibrationHint: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 10.5,
    color: THEME.colors.warning,
    includeFontPadding: false
  },
  loadingBox: {
    paddingVertical: 22,
    alignItems: 'center',
    gap: 8
  },
  loadingText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11.5,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  radarCenter: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyInfoText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textMuted,
    lineHeight: 18,
    includeFontPadding: false
  },

  activitiesList: {
    gap: 8
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: THEME.colors.cardElevated,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  activityInfo: {
    flex: 1,
    gap: 2
  },
  activityTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  activitySub: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },

  reportHint: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    lineHeight: 17,
    includeFontPadding: false
  },
  reasonChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  reasonChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  reasonChipActive: {
    backgroundColor: THEME.colors.dangerFill,
    borderColor: THEME.colors.dangerBorder
  },
  reasonChipText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11.5,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  reasonChipTextActive: {
    color: THEME.colors.danger
  },
  errorText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11.5,
    color: THEME.colors.danger,
    includeFontPadding: false
  },

  footerGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 6
  },
  flexBtn: {
    flex: 1
  },
  flexBtnWide: {
    flex: 1.25
  },
  reportGhostBtn: {
    flex: 1,
    height: 40,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.dangerBorder,
    backgroundColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  reportGhostBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12.5,
    color: THEME.colors.danger,
    includeFontPadding: false
  }
});
