import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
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
}

const QUICK_REPLIES = [
  'OTW lokasi',
  'Udah nyampe nih',
  'Patungan udah transfer ya',
  'Main di court mana?'
];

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

export default function SessionChatView({
  messages,
  currentUserId,
  isLoading,
  canSend,
  isSending,
  onSend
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

  const renderMessageItem = ({ item }: { item: ApiSessionMessage }) => {
    const isMine = Boolean(currentUserId && item.user_id === currentUserId);
    const timeStr = formatMessageTime(item.created_at);

    return (
      <View style={[styles.msgRow, isMine ? styles.msgRowMine : styles.msgRowOther]}>
        {!isMine ? (
          <View style={styles.senderRow}>
            <Text style={styles.senderName} numberOfLines={1}>
              {item.sender_name}
            </Text>
            {item.is_host ? <Text style={styles.hostTag}>· Host</Text> : null}
          </View>
        ) : null}

        <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleOther]}>
          <Text style={styles.bubbleText}>{item.message}</Text>
          {timeStr ? (
            <Text style={[styles.timeText, isMine && styles.timeTextMine]}>{timeStr}</Text>
          ) : null}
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
    paddingBottom: 14,
    gap: 10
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
  msgRowOther: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start'
  },
  senderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    paddingHorizontal: 4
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
    borderBottomLeftRadius: THEME.radius.xs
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
