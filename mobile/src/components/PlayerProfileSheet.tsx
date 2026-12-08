import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { THEME } from '../theme';
import { api, ApiPublicPlayerProfile } from '../services/api';
import RadarChart, { getPointGrade } from './RadarChart';
import StatusBadge from './StatusBadge';
import { SkeletonBox, SkeletonCircle, SkeletonGroup } from './Skeleton';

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
  isSelf?: boolean;
  onClose: () => void;
}

function formatActivityName(raw: string): string {
  const key = (raw || '').trim().toLowerCase();
  if (key === 'mlbb') return 'MLBB';
  if (key === 'valorant') return 'Valorant';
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
  isSelf = false,
  onClose
}: PlayerProfileSheetProps) {
  const insets = useSafeAreaInsets();
  const { width, height: windowHeight } = useWindowDimensions();

  const [details, setDetails] = useState<ApiPublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const translateY = useRef(new Animated.Value(0)).current;
  const scrollOffsetRef = useRef(0);
  const [scrollLayoutHeight, setScrollLayoutHeight] = useState(0);
  const [scrollContentHeight, setScrollContentHeight] = useState(0);
  const isScrollable = scrollContentHeight > scrollLayoutHeight + 4;
  const isScrollableRef = useRef(false);
  isScrollableRef.current = isScrollable;

  const windowHeightRef = useRef(windowHeight);
  windowHeightRef.current = windowHeight;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const dismissWithSlide = useRef(() => {
    Animated.timing(translateY, {
      toValue: windowHeightRef.current,
      duration: 180,
      useNativeDriver: true
    }).start(() => {
      onCloseRef.current();
    });
  }).current;

  const shouldHandleDownSwipe = (_: any, gestureState: { dx: number; dy: number }) =>
    (!isScrollableRef.current || scrollOffsetRef.current <= 2) &&
    gestureState.dy > 6 &&
    Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.1;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !isScrollableRef.current,
      onStartShouldSetPanResponderCapture: () => !isScrollableRef.current,
      onMoveShouldSetPanResponder: shouldHandleDownSwipe,
      onMoveShouldSetPanResponderCapture: shouldHandleDownSwipe,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, gestureState) => {
        translateY.setValue(Math.max(0, gestureState.dy));
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 65 || gestureState.vy > 0.35) {
          dismissWithSlide();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            bounciness: 4,
            useNativeDriver: true
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateY, {
          toValue: 0,
          bounciness: 4,
          useNativeDriver: true
        }).start();
      }
    })
  ).current;

  const topPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: (_, g) => g.dy > 2 && Math.abs(g.dy) >= Math.abs(g.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, gestureState) => {
        translateY.setValue(Math.max(0, gestureState.dy));
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 65 || gestureState.vy > 0.35) {
          dismissWithSlide();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            bounciness: 4,
            useNativeDriver: true
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateY, {
          toValue: 0,
          bounciness: 4,
          useNativeDriver: true
        }).start();
      }
    })
  ).current;

  useEffect(() => {
    if (!visible || !player) {
      return;
    }

    translateY.setValue(0);
    scrollOffsetRef.current = 0;
    setScrollLayoutHeight(0);
    setScrollContentHeight(0);
    setImageFailed(false);
    setDetails(null);
    setLoadError(null);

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

  const radarSize = Math.min(250, Math.max(210, width - 96));

  if (!player) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdropTouch} activeOpacity={1} onPress={onClose} />

        <Animated.View
          collapsable={false}
          {...panResponder.panHandlers}
          style={[
            styles.sheet,
            {
              paddingBottom: Math.max(insets.bottom + 18, 26),
              transform: [{ translateY }]
            }
          ]}
        >
          <View collapsable={false} style={styles.sheetTopFixed} {...topPanResponder.panHandlers}>
            <View style={styles.dragHandleZone}>
              <View style={styles.dragHandle} />
            </View>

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
                {loading && !details ? (
                  <SkeletonBox width={30} height={16} style={{ marginBottom: 2 }} />
                ) : (
                  <Text style={styles.statValue}>{totalMatches}</Text>
                )}
                <Text style={styles.statLabel}>Total Match</Text>
              </View>
              <View style={[styles.statCell, styles.statCellMiddle]}>
                {loading && !details ? (
                  <SkeletonBox width={36} height={16} style={{ marginBottom: 2 }} />
                ) : (
                  <Text style={[styles.statValue, { color: THEME.colors.success }]}>
                    {`${showUpRate}%`}
                  </Text>
                )}
                <Text style={styles.statLabel}>Show-up</Text>
              </View>
              <View style={styles.statCell}>
                <Text style={[styles.statValue, { color: THEME.colors.primary }]}>{creditScore}</Text>
                <Text style={styles.statLabel}>Credit Score</Text>
              </View>
            </View>
          </View>

          <ScrollView
            scrollEnabled={isScrollable}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onLayout={(e) => setScrollLayoutHeight(e.nativeEvent.layout.height)}
            onContentSizeChange={(_, h) => setScrollContentHeight(h)}
            onScroll={(e) => {
              scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
            }}
            onScrollEndDrag={(e) => {
              if (
                e.nativeEvent.contentOffset.y <= 0 &&
                (e.nativeEvent.velocity?.y ?? 0) < -0.25
              ) {
                dismissWithSlide();
              }
            }}
          >

            {/* 5-Axis OVR Radar Chart */}
            <View style={styles.bentoSection}>
                  <View style={styles.sectionHeadRow}>
                    <Text style={styles.sectionEyebrow}>5-AXIS PERFORMA & SPORTIVITAS</Text>
                    {details?.ovr_profile && !details.ovr_profile.is_calibrated ? (
                      <Text style={styles.calibrationHint}>Kalibrasi Awal</Text>
                    ) : null}
                  </View>

                  {loading && !details ? (
                    <SkeletonGroup label="Memuat statistik performa..." style={styles.loadingBox}>
                      <SkeletonCircle size={Math.round(radarSize * 0.62)} />
                      <View style={styles.radarSkeletonPills}>
                        {[0, 1, 2, 3, 4].map((idx) => (
                          <SkeletonBox key={idx} width={38} height={10} />
                        ))}
                      </View>
                    </SkeletonGroup>
                  ) : details?.ovr_profile?.radar?.length ? (
                    <View style={styles.radarCenter} pointerEvents="none">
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
                  {loading && !details ? (
                    <SkeletonGroup label="Memuat spesialisasi olahraga..." style={styles.activitiesList}>
                      {[0, 1].map((idx) => (
                        <View key={idx} style={styles.activityRow}>
                          <View style={styles.activityInfo}>
                            <SkeletonBox width={96} height={13} tone="subtle" />
                            <SkeletonBox width={132} height={11} tone="subtle" style={{ marginTop: 4 }} />
                          </View>
                          <SkeletonBox width={74} height={22} borderRadius={THEME.radius.sm} tone="subtle" />
                        </View>
                      ))}
                    </SkeletonGroup>
                  ) : details?.activities?.length ? (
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
          </ScrollView>
        </Animated.View>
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
    maxHeight: '90%'
  },
  sheetTopFixed: {
    gap: 12,
    paddingBottom: 12
  },
  dragHandleZone: {
    paddingTop: 4,
    paddingBottom: 2,
    alignItems: 'center'
  },
  dragHandle: {
    width: 44,
    height: 4,
    borderRadius: THEME.radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.28)'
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
    paddingVertical: 16,
    alignItems: 'center',
    gap: 14
  },
  radarSkeletonPills: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8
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
  }
});
