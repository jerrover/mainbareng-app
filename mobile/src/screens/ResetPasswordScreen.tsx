import React, { useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { THEME } from '../theme';
import CustomButton from '../components/CustomButton';
import InputForm from '../components/InputForm';
import { useFocusedFieldAutoScroll, useKeyboardLift } from '../hooks/useKeyboardLift';
import { supabase } from '../services/supabase';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'ResetPassword'>;

const MIN_LENGTH = 8;

interface Rule {
  key: string;
  label: string;
  passed: (v: string) => boolean;
}

const RULES: Rule[] = [
  { key: 'len', label: 'Minimal 8 karakter', passed: (v) => v.length >= MIN_LENGTH },
  { key: 'letter', label: 'Ada huruf', passed: (v) => /[a-zA-Z]/.test(v) },
  { key: 'digit', label: 'Ada angka', passed: (v) => /\d/.test(v) }
];

/**
 * Layar reset kata sandi.
 * Dibuka dari deep link `mabar://reset-password` setelah user klik email Supabase.
 * Supabase menaruh sesi sementara di URL fragment; client SDK sudah menukarnya
 * menjadi sesi recovery, jadi kita cukup memanggil updateUser({ password }).
 */
export default function ResetPasswordScreen({ navigation }: Props) {
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const formYRef = useRef(0);
  const { keyboardHeight, isKeyboardVisible } = useKeyboardLift();
  const { registerFieldY, handleFieldFocus, handleFieldBlur } = useFocusedFieldAutoScroll(
    scrollViewRef,
    keyboardHeight,
    20
  );
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const passed = useMemo(() => RULES.filter((r) => r.passed(password)), [password]);
  const allPassed = passed.length === RULES.length;
  const matches = password.length > 0 && password === confirm;
  const canSubmit = allPassed && matches && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const { error: sbError } = await supabase.auth.updateUser({ password });
      if (sbError) throw sbError;
      setDone(true);
    } catch (err: any) {
      const raw = String(err?.message || '');
      setError(
        raw.toLowerCase().includes('session')
          ? 'Sesi pemulihan sudah kedaluwarsa. Minta tautan baru dari layar masuk.'
          : raw || 'Gagal menyimpan kata sandi baru.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.flex}
          contentContainerStyle={[
            styles.content,
            Platform.OS === 'android' &&
              isKeyboardVisible && { paddingBottom: keyboardHeight + 32 }
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.eyebrowRow}>
              <View style={styles.voltDot} />
              <Text style={styles.eyebrow}>PEMULIHAN AKUN</Text>
            </View>
            <Text style={styles.title}>Kata Sandi Baru</Text>
            <Text style={styles.subtitle}>
              Buat kata sandi baru untuk akun Mabar kamu. Setelah tersimpan, kamu langsung
              bisa masuk lagi.
            </Text>
          </View>

          {done ? (
            <View style={styles.successCard}>
              <Text style={styles.successTitle}>Kata sandi tersimpan</Text>
              <Text style={styles.successBody}>
                Gunakan kata sandi baru saat masuk. Kalau kamu masih login di perangkat lain,
                sesi di sana akan diminta masuk ulang.
              </Text>
            </View>
          ) : (
            <View
              style={styles.form}
              onLayout={(e) => {
                formYRef.current = e.nativeEvent.layout.y;
              }}
            >
              <View
                onLayout={(e) =>
                  registerFieldY('password', formYRef.current + e.nativeEvent.layout.y)
                }
              >
                <InputForm
                  label="KATA SANDI BARU"
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    if (error) setError(null);
                  }}
                  placeholder="Minimal 8 karakter"
                  secureTextEntry
                  autoCapitalize="none"
                  returnKeyType="next"
                  onFocus={() => handleFieldFocus('password')}
                  onBlur={() => handleFieldBlur('password')}
                  editable={!submitting}
                />
              </View>

              <View style={styles.rules}>
                {RULES.map((rule) => {
                  const ok = rule.passed(password);
                  return (
                    <View key={rule.key} style={styles.ruleRow}>
                      <Text style={[styles.ruleDot, ok && styles.ruleDotOk]}>
                        {ok ? '✓' : '•'}
                      </Text>
                      <Text style={[styles.ruleText, ok && styles.ruleTextOk]}>{rule.label}</Text>
                    </View>
                  );
                })}
              </View>

              <View
                onLayout={(e) =>
                  registerFieldY('confirm', formYRef.current + e.nativeEvent.layout.y)
                }
              >
                <InputForm
                  label="ULANGI KATA SANDI"
                  value={confirm}
                  onChangeText={(v) => {
                    setConfirm(v);
                    if (error) setError(null);
                  }}
                  placeholder="Ketik ulang kata sandi baru"
                  secureTextEntry
                  autoCapitalize="none"
                  returnKeyType="done"
                  onFocus={() => handleFieldFocus('confirm')}
                  onBlur={() => handleFieldBlur('confirm')}
                  onSubmitEditing={canSubmit ? handleSubmit : Keyboard.dismiss}
                  editable={!submitting}
                  error={
                    confirm.length > 0 && !matches ? 'Kedua kata sandi belum sama.' : error
                  }
                />
              </View>
            </View>
          )}
        </ScrollView>

        {(!isKeyboardVisible || done) && (
          <View style={styles.footer}>
            {done ? (
              <CustomButton
                label="Kembali ke Halaman Masuk"
                onPress={() =>
                  navigation.reset({
                    index: 1,
                    routes: [{ name: 'Welcome' }, { name: 'Auth', params: { initialMode: 'signin' } }]
                  })
                }
                fullWidth
              />
            ) : (
              <CustomButton
                label="Simpan Kata Sandi"
                onPress={handleSubmit}
                loading={submitting}
                disabled={!canSubmit}
                fullWidth
              />
            )}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.background
  },
  flex: {
    flex: 1
  },
  content: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 28,
    paddingBottom: 24
  },
  header: {
    marginBottom: 22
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
    fontSize: 24,
    letterSpacing: -0.6,
    lineHeight: 30,
    color: THEME.colors.text,
    marginTop: 6,
    includeFontPadding: false
  },
  subtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: THEME.colors.textSecondary,
    marginTop: 6,
    includeFontPadding: false
  },
  form: {
    gap: 14
  },
  rules: {
    gap: 5,
    paddingLeft: 2
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7
  },
  ruleDot: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 11,
    color: THEME.colors.textMuted,
    width: 12,
    includeFontPadding: false
  },
  ruleDotOk: {
    color: THEME.colors.success
  },
  ruleText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11.5,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  ruleTextOk: {
    color: THEME.colors.success
  },
  successCard: {
    backgroundColor: '#141720',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(0, 245, 155, 0.35)',
    borderTopColor: 'rgba(0, 245, 155, 0.55)',
    padding: 16,
    gap: 6
  },
  successTitle: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 16,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  successBody: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12.5,
    lineHeight: 19,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  footer: {
    paddingHorizontal: THEME.spatial.screenPaddingHorizontal,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: THEME.colors.background
  }
});
