import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Polyline } from 'react-native-svg';
import { THEME } from '../theme';
import { ApiSessionMessage } from '../services/api';

export interface SessionChatViewProps {
  messages: ApiSessionMessage[];
  currentUserId?: string;
  isLoading: boolean;
  canSend: boolean;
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
  isSending,
  onSend,
  onPressSender
}: SessionChatViewProps) {
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<ApiSessionMessage>>(null);
  const [draft, setDraft] = useState('');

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
          <View style={[styles.bubble, styles.bubbleMine]}>
            <Text style={styles.bubbleText}>{item.message}</Text>
            {timeStr ? (
              <Text style={[styles.timeText, styles.timeTextMine]}>{timeStr}</Text>
            ) : null}
          </View>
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

          <View
            style={[
              styles.bubble,
              styles.bubbleOther,
              clustered && styles.bubbleOtherClustered
            ]}
          >
            <Text style={styles.bubbleText}>{item.message}</Text>
            {timeStr ? <Text style={styles.timeText}>{timeStr}</Text> : null}
          </View>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.flexContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
    >
      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={THEME.colors.primary} />
          <Text style={styles.emptySubtext}>Memuat obrolan sesi...</Text>
        </View>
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
            Obrolan ditutup karena sesi sudah selesai atau dibatalkan.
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
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10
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
