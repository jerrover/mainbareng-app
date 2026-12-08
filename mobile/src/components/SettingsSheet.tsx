import React, { useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { THEME } from '../theme';
import CustomButton from './CustomButton';
import InputForm from './InputForm';
import { useKeyboardLift } from '../hooks/useKeyboardLift';
import { api, API_BASE_URL } from '../services/api';
import { supabase } from '../services/supabase';
import { useProfileStore } from '../store/profileStore';

export interface SettingsSheetProps {
  visible: boolean;
  initialName?: string;
  email?: string;
  onClose: () => void;
  onSavedProfile?: () => void;
  onSignOut?: () => void;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type ResetState = 'idle' | 'sending' | 'sent' | 'error';

export default function SettingsSheet({
  visible,
  initialName = '',
  email,
  onClose,
  onSavedProfile,
  onSignOut
}: SettingsSheetProps) {
  const insets = useSafeAreaInsets();
  const { androidLift, isKeyboardVisible, onContainerLayout } = useKeyboardLift(visible);

  const [name, setName] = useState(initialName);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [resetState, setResetState] = useState<ResetState>('idle');
  const [resetError, setResetError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setName(initialName);
    setSaveState('idle');
    setSaveError(null);
    setResetState('idle');
    setResetError(null);
  }, [visible, initialName]);

  const dirty = name.trim() !== initialName.trim();
  const canSave = dirty && name.trim().length >= 2;

  const handleSaveProfile = async () => {
    if (!canSave) return;
    setSaveState('saving');
    setSaveError(null);
    try {
      const updatedProfile = await api.updateMyProfile({
        full_name: name.trim()
      });
      useProfileStore.getState().syncFromApiProfile(updatedProfile);
      setSaveState('saved');
      onSavedProfile?.();
    } catch (err: any) {
      setSaveState('error');
      setSaveError(err?.message || 'Gagal menyimpan profil.');
    }
  };

  const handleSendResetPassword = async () => {
    const trimmedEmail = (email || '').trim();
    if (!trimmedEmail || resetState === 'sending') return;
    setResetState('sending');
    setResetError(null);
    try {
      const { error: sbError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${API_BASE_URL}/auth/reset-password`
      });
      if (sbError) {
        setResetState('error');
        setResetError(sbError.message || 'Gagal mengirim tautan ubah kata sandi.');
        return;
      }
      setResetState('sent');
    } catch (err: any) {
      setResetState('error');
      setResetError(err?.message || 'Terjadi kesalahan saat menghubungi server.');
    }
  };

  const handleLogoutPress = () => {
    onClose();
    onSignOut?.();
  };

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.overlay, androidLift > 0 && { paddingBottom: androidLift }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        onLayout={onContainerLayout}
      >
        <View style={styles.sheet}>
          <View style={styles.dragHandle} />

          <View style={styles.header}>
            <View style={styles.headerText}>
              <View style={styles.eyebrowRow}>
                <View style={styles.voltDot} />
                <Text style={styles.eyebrow}>PENGATURAN</Text>
              </View>
              <Text style={styles.title}>Akun &amp; Preferensi</Text>
            </View>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
              accessibilityRole="button"
              accessibilityLabel="Tutup pengaturan"
            >
              <Text style={styles.closeIcon}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={[
              styles.bodyContent,
              { paddingBottom: isKeyboardVisible ? 16 : Math.max(insets.bottom + 18, 28) }
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.sectionLabel}>PROFIL</Text>
            <View style={styles.card}>
              <InputForm
                label="NAMA LENGKAP"
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  if (saveState !== 'idle') setSaveState('idle');
                }}
                placeholder="Nama yang tampil di sesi"
                maxLength={60}
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
              />
              {email ? <Text style={styles.emailHint}>Masuk sebagai {email}</Text> : null}

              {saveError ? <Text style={styles.errorText}>{saveError}</Text> : null}
              {saveState === 'saved' ? (
                <Text style={styles.savedText}>Perubahan tersimpan.</Text>
              ) : null}

              <CustomButton
                label={saveState === 'saving' ? 'Menyimpan…' : 'Simpan Perubahan'}
                onPress={handleSaveProfile}
                disabled={!canSave || saveState === 'saving'}
                loading={saveState === 'saving'}
                fullWidth
              />
            </View>

            {email ? (
              <>
                <Text style={styles.sectionLabel}>KEAMANAN AKUN</Text>
                <View style={styles.card}>
                  <Text style={styles.securityDesc}>
                    Kami akan mengirim tautan untuk mengganti kata sandi ke email terdaftar ({email}).
                  </Text>
                  {resetError ? <Text style={styles.errorText}>{resetError}</Text> : null}
                  {resetState === 'sent' ? (
                    <Text style={styles.savedText}>
                      Tautan ubah kata sandi sudah dikirim ke email kamu. Cek kotak masuk atau folder spam kalau belum terlihat.
                    </Text>
                  ) : null}
                  <CustomButton
                    label={
                      resetState === 'sending'
                        ? 'Mengirim tautan…'
                        : resetState === 'sent'
                        ? 'Kirim Ulang Tautan'
                        : 'Ubah Kata Sandi'
                    }
                    variant="secondary"
                    size="sm"
                    onPress={handleSendResetPassword}
                    disabled={resetState === 'sending'}
                    loading={resetState === 'sending'}
                    fullWidth
                  />
                </View>
              </>
            ) : null}

            <Text style={styles.sectionLabel}>TENTANG</Text>
            <View style={styles.card}>
              <View style={styles.infoRow}>
                <Text style={styles.infoKey}>Versi aplikasi</Text>
                <Text style={styles.infoValue}>{appVersion}</Text>
              </View>
            </View>

            {onSignOut ? (
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.logoutBtn}
                onPress={handleLogoutPress}
                accessibilityRole="button"
                accessibilityLabel="Keluar Akun"
              >
                <Text style={styles.logoutBtnText}>Keluar Akun</Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(5, 7, 10, 0.85)'
  },
  sheet: {
    width: '100%',
    maxHeight: '92%',
    flexDirection: 'column',
    backgroundColor: '#161922',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(192, 194, 184, 0.18)',
    borderBottomWidth: 0,
    paddingTop: 10
  },
  dragHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    marginBottom: 14
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    gap: 12,
    paddingBottom: 8
  },
  headerText: {
    flex: 1
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7
  },
  voltDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: THEME.colors.primary
  },
  eyebrow: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 10,
    letterSpacing: 0.8,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  title: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 21,
    letterSpacing: -0.4,
    lineHeight: 26,
    color: '#FFFFFF',
    marginTop: 5,
    includeFontPadding: false
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#1B1F2B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  closeIcon: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 15,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  body: {
    flexGrow: 1,
    flexShrink: 1
  },
  bodyContent: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingBottom: 28,
    gap: 10
  },
  sectionLabel: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 10,
    letterSpacing: 0.9,
    color: THEME.colors.textMuted,
    marginTop: 8,
    includeFontPadding: false
  },
  card: {
    backgroundColor: '#141720',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
    padding: 14,
    gap: 12
  },
  emailHint: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  errorText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11.5,
    color: THEME.colors.danger,
    includeFontPadding: false
  },
  savedText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 11.5,
    color: THEME.colors.success,
    includeFontPadding: false
  },
  securityDesc: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  infoKey: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12.5,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  infoValue: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12.5,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  logoutBtn: {
    marginTop: 8,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: THEME.colors.dangerBorder,
    backgroundColor: THEME.colors.dangerFill,
    alignItems: 'center',
    justifyContent: 'center'
  },
  logoutBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13.5,
    color: THEME.colors.danger,
    includeFontPadding: false
  }
});
