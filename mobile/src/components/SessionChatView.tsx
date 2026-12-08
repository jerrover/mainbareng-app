import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Polyline } from 'react-native-svg';
import { THEME } from '../theme';
import { ApiSessionMessage } from '../services/api';
import { SkeletonBox, SkeletonCircle, SkeletonGroup } from './Skeleton';

export interface SessionChatViewProps {
  messages: ApiSessionMessage[];
  currentUserId?: string;
  isLoading: boolean;
  canSend: boolean;
  chatClosesAt?: string | null;
  closeReason?: 'expired' | 'cancelled' | null;
  isSending: boolean;
  onSend: (text: string) => Promise<void>;
  onPressSender?: (message: ApiSessionMessage) => void;
}

const QUICK_REPLIES = [
  'OTW lokasi',
  'Udah nyampe nih',
  'Patungan udah transfer ya',
  'Main di court mana?'
];

const CLUSTER_GAP_MS = 5 * 60 * 1000;
const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatCloseDateShort(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getDate()} ${MONTH_SHORT_ID[d.getMonth()]}`;
}
const URL_SPLIT_REGEX = /(https?:\/\/[^\s]+)/gi;
const TRAILING_PUNCT_REGEX = /[.,!?;:)\]]+$/;

function splitMessageParts(text: string): Array<{ text: string; url?: string }> {
  const parts: Array<{ text: string; url?: string }> = [];
  let lastIndex = 0;

  for (const match of text.matchAll(URL_SPLIT_REGEX)) {
    const idx = match.index ?? 0;
    const raw = match[0];
    if (idx > lastIndex) {
      parts.push({ text: text.slice(lastIndex, idx) });
    }

    const trailingMatch = raw.match(TRAILING_PUNCT_REGEX);
    const trailing = trailingMatch ? trailingMatch[0] : '';
    const cleanUrl = trailing ? raw.slice(0, -trailing.length) : raw;

    if (cleanUrl) {
      parts.push({ text: cleanUrl, url: cleanUrl });
    }
    if (trailing) {
      parts.push({ text: trailing });
    }
    lastIndex = idx + raw.length;
  }

  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex) });
  }

  return parts.length > 0 ? parts : [{ text }];
}

function formatMessageTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getHours().toString().padStart(2, '0')}:${d
      .getMinutes()
      .toString()
      .padStart(2, '0')}`;
  } catch {
    return '';
  }
}

function getInitials(name: string): string {
  const parts = (name || 'P').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function isClusteredWithPrev(current: ApiSessionMessage, prev?: ApiSessionMessage): boolean {
  if (!prev || prev.user_id !== current.user_id) return false;
  const curMs = new Date(current.created_at).getTime();
  const prevMs = new Date(prev.created_at).getTime();
  if (Number.isNaN(curMs) || Number.isNaN(prevMs)) return false;
  return Math.abs(curMs - prevMs) < CLUSTER_GAP_MS;
}

function ChatAvatar({
  uri,
  name,
  isHost
}: {
  uri?: string | null;
  name: string;
  isHost: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [uri]);

  return (
    <View style={[styles.avatarWrap, isHost && styles.avatarWrapHost]}>
      {uri && !imageFailed ? (
        <Image
          source={{ uri }}
          style={styles.avatarImg}
          onError={() => setImageFailed(true)}
        />
      ) : (
        <Text style={[styles.avatarInitials, isHost && styles.avatarInitialsHost]}>
          {getInitials(name)}
        </Text>
      )}
    </View>
  );
}

export default function SessionChatView({
  messages,
  currentUserId,
  isLoading,
  canSend,
  chatClosesAt,
  closeReason,
  isSending,
  onSend,
  onPressSender
}: SessionChatViewProps) {
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<ApiSessionMessage>>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [draft, setDraft] = useState('');
  const [copiedBannerVisible, setCopiedBannerVisible] = useState(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyMessage = async (text: string) => {
    if (!text) return;
    try {
      await Clipboard.setStringAsync(text);
      setCopiedBannerVisible(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedBannerVisible(false);
      }, 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleOpenLink = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  const renderBubbleText = (text: string) => {
    const parts = splitMessageParts(text);
    return (
      <Text style={styles.bubbleText}>
        {parts.map((part, idx) =>
          part.url ? (
            <Text
              key={`${idx}-${part.url}`}
              style={styles.linkText}
              onPress={() => handleOpenLink(part.url!)}
            >
              {part.text}
            </Text>
          ) : (
            <React.Fragment key={idx}>{part.text}</React.Fragment>
          )
        )}
      </Text>
    );
  };

  const handleSendText = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || !canSend || isSending) return;
    setDraft('');
    await onSend(trimmed);
  };

  const renderMessageItem = ({
    item,
    index
  }: {
    item: ApiSessionMessage;
    index: number;
  }) => {
    const isMine = Boolean(currentUserId && item.user_id === currentUserId);
    const prev = index > 0 ? messages[index - 1] : undefined;
    const clustered = isClusteredWithPrev(item, prev);
    const timeStr = formatMessageTime(item.created_at);
    const rowSpacingStyle = index > 0 ? { marginTop: clustered ? 4 : 12 } : undefined;

    if (isMine) {
      return (
        <View style={[styles.msgRow, styles.msgRowMine, rowSpacingStyle]}>
          <TouchableOpacity
            activeOpacity={0.85}
            delayLongPress={250}
            onLongPress={() => void handleCopyMessage(item.message)}
            style={[styles.bubble, styles.bubbleMine]}
            accessibilityHint="Tahan untuk menyalin pesan"
          >
            {renderBubbleText(item.message)}
            {timeStr ? (
              <Text style={[styles.timeText, styles.timeTextMine]}>{timeStr}</Text>
            ) : null}
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={[styles.otherRowWrap, rowSpacingStyle]}>
        {!clustered ? (
          <TouchableOpacity
            activeOpacity={onPressSender ? 0.75 : 1}
            disabled={!onPressSender}
            onPress={() => onPressSender?.(item)}
            accessibilityLabel={`Lihat profil ${item.sender_name}`}
          >
            <ChatAvatar
              uri={item.sender_avatar_url}
              name={item.sender_name}
              isHost={item.is_host}
            />
          </TouchableOpacity>
        ) : (
          <View style={styles.avatarSpacer} />
        )}

        <View style={styles.otherContentCol}>
          {!clustered ? (
            <TouchableOpacity
              style={styles.senderRow}
              activeOpacity={onPressSender ? 0.75 : 1}
              disabled={!onPressSender}
              onPress={() => onPressSender?.(item)}
            >
              <Text style={styles.senderName} numberOfLines={1}>
                {item.sender_name}
              </Text>
              {item.is_host ? <Text style={styles.hostTag}>· Host</Text> : null}
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.85}
            delayLongPress={250}
            onLongPress={() => void handleCopyMessage(item.message)}
            style={[
              styles.bubble,
              styles.bubbleOther,
              clustered && styles.bubbleOtherClustered
            ]}
            accessibilityHint="Tahan untuk menyalin pesan"
          >
            {renderBubbleText(item.message)}
            {timeStr ? <Text style={styles.timeText}>{timeStr}</Text> : null}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const closeDateLabel = formatCloseDateShort(chatClosesAt);

  return (
    <KeyboardAvoidingView
      style={styles.flexContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
    >
      {canSend && closeDateLabel ? (
        <View style={styles.graceNoticeBanner}>
          <Text style={styles.graceNoticeText}>
            Obrolan tetap dibuka hingga {closeDateLabel} untuk koordinasi patungan atau info lanjutan.
          </Text>
        </View>
      ) : null}

      {isLoading ? (
        <SkeletonGroup label="Memuat obrolan sesi..." style={styles.skeletonList}>
          <View style={styles.otherRowWrap}>
            <SkeletonCircle size={30} />
            <View style={styles.otherContentCol}>
              <SkeletonBox width={88} height={10} />
              <View style={[styles.bubble, styles.bubbleOther, styles.skeletonBubble]}>
                <SkeletonBox width={186} height={12} />
                <SkeletonBox width={122} height={12} style={{ marginTop: 4 }} />
              </View>
            </View>
          </View>

          <View style={[styles.msgRow, styles.msgRowMine]}>
            <View style={[styles.bubble, styles.bubbleOther, styles.skeletonBubbleMine]}>
              <SkeletonBox width={156} height={12} />
            </View>
          </View>

          <View style={styles.otherRowWrap}>
            <SkeletonCircle size={30} />
            <View style={styles.otherContentCol}>
              <SkeletonBox width={72} height={10} />
              <View style={[styles.bubble, styles.bubbleOther, styles.skeletonBubble]}>
                <SkeletonBox width={210} height={12} />
              </View>
            </View>
          </View>

          <View style={[styles.msgRow, styles.msgRowMine]}>
            <View style={[styles.bubble, styles.bubbleOther, styles.skeletonBubbleMine]}>
              <SkeletonBox width={132} height={12} />
              <SkeletonBox width={92} height={12} style={{ marginTop: 4 }} />
            </View>
          </View>
        </SkeletonGroup>
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessageItem}
          contentContainerStyle={[
            styles.listContent,
            messages.length === 0 && styles.emptyListContent
          ]}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => {
            if (messages.length > 0) {
              listRef.current?.scrollToEnd({ animated: true });
            }
          }}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Belum Ada Obrolan</Text>
              <Text style={styles.emptySubtext}>
                Koordinasi lapangan, patungan, atau janjian ketemu bareng peserta lain di sini.
              </Text>
            </View>
          }
        />
      )}

      {copiedBannerVisible ? (
        <View style={styles.copiedToastWrap} pointerEvents="none">
          <View style={styles.copiedToast}>
            <Text style={styles.copiedToastText}>Pesan disalin</Text>
          </View>
        </View>
      ) : null}

      {canSend ? (
        <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom + 10, 14) }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickReplyRow}
            keyboardShouldPersistTaps="handled"
          >
            {QUICK_REPLIES.map((chip) => (
              <TouchableOpacity
                key={chip}
                activeOpacity={0.75}
                style={styles.quickChip}
                onPress={() => handleSendText(chip)}
                disabled={isSending}
              >
                <Text style={styles.quickChipText}>{chip}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.textInput}
              placeholder="Tulis pesan ke lobby..."
              placeholderTextColor={THEME.colors.textMuted}
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={500}
              returnKeyType="send"
            />

            <TouchableOpacity
              style={[
                styles.sendBtn,
                (!draft.trim() || isSending) && styles.sendBtnDisabled
              ]}
              activeOpacity={0.8}
              onPress={() => handleSendText(draft)}
              disabled={!draft.trim() || isSending}
              accessibilityLabel="Kirim Pesan"
            >
              {isSending ? (
                <ActivityIndicator size="small" color={THEME.colors.textOnPrimary} />
              ) : (
                <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M22 2L11 13"
                    stroke={THEME.colors.textOnPrimary}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <Polyline
                    points="22 2 15 22 11 13 2 9 22 2"
                    stroke={THEME.colors.textOnPrimary}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.closedBanner,
            { paddingBottom: Math.max(insets.bottom + 12, 16) }
          ]}
        >
          <Text style={styles.closedBannerText}>
            {closeReason === 'cancelled'
              ? 'Obrolan ditutup (sesi dibatalkan).'
              : 'Obrolan ditutup (lewat 7 hari).'}
          </Text>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexContainer: {
    flex: 1
  },
  skeletonList: {
    flex: 1,
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 14,
    gap: 14
  },
  skeletonBubble: {
    paddingVertical: 11,
    paddingHorizontal: 13
  },
  skeletonBubbleMine: {
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderBottomRightRadius: THEME.radius.xs,
    borderTopLeftRadius: THEME.radius.lg
  },
  graceNoticeBanner: {
    marginHorizontal: THEME.spatial.screenPaddingHorizontal,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.primarySoft,
    borderWidth: 1,
    borderColor: THEME.colors.primaryBorder
  },
  graceNoticeText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 11.5,
    lineHeight: 16,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  listContent: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 10,
    paddingBottom: 14
  },
  emptyListContent: {
    flexGrow: 1,
    justifyContent: 'center'
  },
  emptyCard: {
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    padding: 20,
    alignItems: 'center',
    gap: 6
  },
  emptyTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 14,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  emptySubtext: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    lineHeight: 17,
    includeFontPadding: false
  },

  msgRow: {
    maxWidth: '82%',
    gap: 3
  },
  msgRowMine: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end'
  },
  otherRowWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    maxWidth: '88%',
    alignSelf: 'flex-start'
  },
  otherContentCol: {
    flexShrink: 1,
    alignItems: 'flex-start',
    gap: 3
  },
  avatarWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginTop: 2
  },
  avatarWrapHost: {
    borderColor: THEME.colors.primaryBorder
  },
  avatarImg: {
    width: '100%',
    height: '100%'
  },
  avatarInitials: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 10.5,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  avatarInitialsHost: {
    color: THEME.colors.primary
  },
  avatarSpacer: {
    width: 30
  },
  senderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    paddingHorizontal: 2
  },
  senderName: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  hostTag: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 10.5,
    color: THEME.colors.primary,
    includeFontPadding: false
  },

  bubble: {
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9,
    gap: 4
  },
  bubbleMine: {
    backgroundColor: THEME.colors.primarySoft,
    borderColor: THEME.colors.primaryBorder,
    borderBottomRightRadius: THEME.radius.xs
  },
  bubbleOther: {
    backgroundColor: THEME.colors.card,
    borderColor: THEME.colors.cardBorder,
    borderTopLeftRadius: THEME.radius.xs
  },
  bubbleOtherClustered: {
    borderTopLeftRadius: THEME.radius.lg
  },
  bubbleText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 13,
    color: THEME.colors.text,
    lineHeight: 18,
    includeFontPadding: false
  },
  linkText: {
    color: THEME.colors.primary,
    textDecorationLine: 'underline',
    fontFamily: THEME.typography.fonts.medium
  },
  copiedToastWrap: {
    position: 'absolute',
    bottom: 112,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 20
  },
  copiedToast: {
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.primaryBorder,
    borderRadius: THEME.radius.full,
    paddingHorizontal: 14,
    paddingVertical: 7
  },
  copiedToastText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11.5,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  timeText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 9.5,
    color: THEME.colors.textMuted,
    alignSelf: 'flex-end',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false
  },
  timeTextMine: {
    color: THEME.colors.textSecondary
  },

  composerWrap: {
    backgroundColor: THEME.colors.card,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border,
    paddingTop: 10,
    gap: 8
  },
  quickReplyRow: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    gap: 8
  },
  quickChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder
  },
  quickChipText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal
  },
  textInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 104,
    backgroundColor: THEME.colors.cardElevated,
    borderRadius: THEME.radius.md,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 13,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: THEME.radius.md,
    backgroundColor: THEME.colors.primary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sendBtnDisabled: {
    opacity: 0.45
  },

  closedBanner: {
    backgroundColor: THEME.colors.card,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border,
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 12,
    alignItems: 'center'
  },
  closedBannerText: {
    fontFamily: THEME.typography.fonts.medium,
    fontSize: 12,
    color: THEME.colors.textMuted,
    textAlign: 'center',
    includeFontPadding: false
  }
});
