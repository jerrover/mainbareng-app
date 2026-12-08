import React, { useEffect, useMemo, useState } from 'react';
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
import { THEME } from '../theme';
import CustomButton from './CustomButton';
import InputForm from './InputForm';
import { useKeyboardLift } from '../hooks/useKeyboardLift';
import { supabase } from '../services/supabase';
import { API_BASE_URL } from '../services/api';

export interface ForgotPasswordSheetProps {
  visible: boolean;
  onClose: () => void;
  onSent: (email: string) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Bottom sheet "Lupa kata sandi".
 * Mengirim email reset lewat Supabase Auth. Deep link balikannya
 * `mabar://reset-password` ditangkap App.tsx lalu diarahkan ke ResetPasswordScreen.
 */
export default function ForgotPasswordSheet({
  visible,
  onClose,
  onSent
}: ForgotPasswordSheetProps) {
  const insets = useSafeAreaInsets();
  const { androidLift, isKeyboardVisible, onContainerLayout } = useKeyboardLift(visible);
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setError(null);
      setSubmitting(false);
    }
  }, [visible]);

  const trimmed = email.trim();
  const isValid = EMAIL_RE.test(trimmed);

  const handleSend = async () => {
    if (!isValid) {
      setError('Format email belum benar.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { error: sbError } = await supabase.auth.resetPasswordForEmail(trimmed, {
        // Harus halaman web, bukan `mabar://`: custom scheme hanya hidup di dev
        // build, dan Expo Go tidak bisa membukanya. Halaman web ini yang lalu
        // menawarkan tombol "Buka Aplikasi Mabar".
        redirectTo: `${API_BASE_URL}/auth/reset-password`
      });
      if (sbError) throw sbError;
      onSent(trimmed);
    } catch (err: any) {
      const raw = String(err?.message || '');
      setError(
        raw.toLowerCase().includes('rate limit')
          ? 'Terlalu sering mencoba. Tunggu sekitar 1 menit lalu coba lagi.'
          : raw || 'Gagal mengirim email reset. Coba lagi sebentar lagi.'
      );
    } finally {
      setSubmitting(false);
    }
  };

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
                <Text style={styles.eyebrow}>PEMULIHAN AKUN</Text>
              </View>
              <Text style={styles.title}>Lupa Kata Sandi</Text>
              <Text style={styles.subtitle}>
                Masukkan email akunmu. Kami kirim tautan untuk membuat kata sandi baru.
              </Text>
            </View>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
              accessibilityRole="button"
              accessibilityLabel="Tutup"
            >
              <Text style={styles.closeIcon}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.bodyScroll}
            contentContainerStyle={styles.form}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            bounces={false}
            showsVerticalScrollIndicator={false}
          >
            <InputForm
              label="EMAIL"
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                if (error) setError(null);
              }}
              placeholder="nama@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              returnKeyType="send"
              onSubmitEditing={handleSend}
              editable={!submitting}
              error={error}
              helper="Tautan berlaku sekitar 1 jam dan hanya bisa dipakai sekali."
            />
          </ScrollView>

          <View
            style={[
              styles.footer,
              { paddingBottom: isKeyboardVisible ? 12 : Math.max(insets.bottom + 8, 20) }
            ]}
          >
            <CustomButton
              label="Kirim Tautan Reset"
              onPress={handleSend}
              loading={submitting}
              disabled={submitting || !isValid}
              fullWidth
              style={
                !submitting && !isValid
                  ? {
                      backgroundColor: '#1B1F2B',
                      borderWidth: 1,
                      borderColor: 'rgba(255, 255, 255, 0.09)',
                      opacity: 1
                    }
                  : undefined
              }
            />
            {!isKeyboardVisible && (
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onClose}
                disabled={submitting}
                accessibilityRole="button"
              >
                <Text style={styles.cancelText}>Batal</Text>
              </TouchableOpacity>
            )}
          </View>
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
    maxHeight: '90%',
    flexDirection: 'column',
    backgroundColor: '#161922',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(192, 194, 184, 0.18)',
    borderBottomWidth: 0,
    paddingTop: 10
  },
  bodyScroll: {
    flexGrow: 0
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
    gap: 12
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
  subtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: THEME.colors.textSecondary,
    marginTop: 4,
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
  form: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 18,
    paddingBottom: 22
  },
  footer: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 14,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: '#161922'
  },
  cancelBtn: {
    height: 42,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cancelText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 13,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  }
});
