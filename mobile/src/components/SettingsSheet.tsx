import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
import SwitchToggle from './SwitchToggle';
import { api } from '../services/api';
import {
  DEFAULT_PREFERENCES,
  AppPreferences,
  loadPreferences,
  savePreferences
} from '../services/preferences';
import {
  ensureNotificationPermission,
  sendTestNotification,
  getScheduledReminderCount
} from '../services/notifications';

export interface SettingsSheetProps {
  visible: boolean;
  initialName?: string;
  initialPhone?: string;
  email?: string;
  onClose: () => void;
  onSavedProfile?: () => void;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export default function SettingsSheet({
  visible,
  initialName = '',
  initialPhone = '',
  email,
  onClose,
  onSavedProfile
}: SettingsSheetProps) {
  const insets = useSafeAreaInsets();

  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [permissionBlocked, setPermissionBlocked] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [scheduledCount, setScheduledCount] = useState<number | null>(null);

  useEffect(() => {
    if (!visible) return;
    setName(initialName);
    setPhone(initialPhone);
    setSaveState('idle');
    setSaveError(null);
    setPermissionBlocked(null);
    loadPreferences().then((p) => {
      setPrefs(p);
      setPrefsLoaded(true);
    });
  }, [visible, initialName, initialPhone]);

  const nameChanged = name.trim() !== initialName.trim();
  const phoneChanged = phone.trim() !== (initialPhone || '').trim();
  const dirty = nameChanged || phoneChanged;
  const canSave = dirty && name.trim().length >= 2;

  const handleSaveProfile = async () => {
    if (!canSave) return;
    setSaveState('saving');
    setSaveError(null);
    try {
      await api.updateMyProfile({
        full_name: name.trim(),
        phone_number: phone.trim() || null
      });
      setSaveState('saved');
      onSavedProfile?.();
    } catch (err: any) {
      setSaveState('error');
      setSaveError(err?.message || 'Gagal menyimpan profil.');
    }
  };

  const updatePrefs = async (patch: Partial<AppPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    await savePreferences(next);
  };

  const handleToggleReminders = async (next: boolean) => {
    setPermissionBlocked(null);
    if (!next) {
      await updatePrefs({ remindersEnabled: false });
      return;
    }
    const perm = await ensureNotificationPermission();
    if (!perm.granted) {
      setPermissionBlocked(
        perm.canAskAgain
          ? 'Izin notifikasi belum diberikan. Coba lagi dan pilih "Izinkan".'
          : 'Izin notifikasi diblokir. Aktifkan lewat Pengaturan HP → Aplikasi → Mabar → Notifikasi.'
      );
      return;
    }
    await updatePrefs({ remindersEnabled: true });
  };

  const handleSendTestNotification = async () => {
    setTestResult(null);
    const perm = await ensureNotificationPermission();
    if (!perm.granted) {
      setPermissionBlocked(
        perm.canAskAgain
          ? 'Izin notifikasi belum diberikan. Coba lagi dan pilih "Izinkan".'
          : 'Izin notifikasi diblokir. Aktifkan lewat Pengaturan HP → Aplikasi → Mabar → Notifikasi.'
      );
      return;
    }
    const ok = await sendTestNotification(prefs.hapticFeedback);
    setTestResult(
      ok
        ? 'Notifikasi tes dikirim. Cek notifikasi HP kamu sekarang.'
        : 'Gagal mengirim notifikasi tes di perangkat ini.'
    );
    setScheduledCount(await getScheduledReminderCount());
  };

  const refreshScheduledCount = async () => {
    setScheduledCount(await getScheduledReminderCount());
  };

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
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
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Tutup pengaturan"
            >
              <Text style={styles.closeIcon}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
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
              />
              <InputForm
                label="NOMOR HANDPHONE"
                value={phone}
                onChangeText={(v) => {
                  setPhone(v.replace(/[^0-9]/g, ''));
                  if (saveState !== 'idle') setSaveState('idle');
                }}
                placeholder="0812xxxxxxx"
                keyboardType="phone-pad"
                maxLength={16}
                helper="Dipakai host untuk menghubungi kamu kalau ada perubahan jadwal."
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

            <Text style={styles.sectionLabel}>NOTIFIKASI</Text>
            <View style={styles.card}>
              {!prefsLoaded ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={THEME.colors.primary} />
                  <Text style={styles.loadingText}>Memuat preferensi…</Text>
                </View>
              ) : (
                <>
                  <View style={styles.row}>
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle}>Pengingat Sesi</Text>
                      <Text style={styles.rowSubtitle}>
                        Notifikasi otomatis sebelum sesi dimulai.
                      </Text>
                    </View>
                    <SwitchToggle
                      value={prefs.remindersEnabled}
                      onValueChange={handleToggleReminders}
                      accessibilityLabel="Pengingat sesi"
                    />
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.row}>
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle}>Getar Saat Notifikasi</Text>
                      <Text style={styles.rowSubtitle}>
                        Android saja. iOS mengikuti pengaturan sistem.
                      </Text>
                    </View>
                    <SwitchToggle
                      value={prefs.hapticFeedback}
                      onValueChange={(v) => updatePrefs({ hapticFeedback: v })}
                      accessibilityLabel="Getar saat notifikasi"
                    />
                  </View>

                  {permissionBlocked ? (
                    <Text style={styles.warningText}>{permissionBlocked}</Text>
                  ) : null}

                  <View style={styles.divider} />

                  <View style={styles.testRow}>
                    <TouchableOpacity
                      style={styles.testBtn}
                      onPress={handleSendTestNotification}
                      accessibilityRole="button"
                    >
                      <Text style={styles.testBtnText}>Kirim Notifikasi Tes</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.testBtnGhost}
                      onPress={refreshScheduledCount}
                      accessibilityRole="button"
                    >
                      <Text style={styles.testBtnGhostText}>Cek Jadwal</Text>
                    </TouchableOpacity>
                  </View>

                  {scheduledCount !== null ? (
                    <Text style={styles.testHint}>
                      {scheduledCount} pengingat terjadwal di perangkat ini.
                    </Text>
                  ) : null}
                  {testResult ? <Text style={styles.testHint}>{testResult}</Text> : null}
                </>
              )}
            </View>

            <Text style={styles.sectionLabel}>TENTANG</Text>
            <View style={styles.card}>
              <View style={styles.infoRow}>
                <Text style={styles.infoKey}>Versi aplikasi</Text>
                <Text style={styles.infoValue}>{appVersion}</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.infoRow}>
                <Text style={styles.infoKey}>Layanan</Text>
                <Text style={styles.infoValue}>Mabar · IF670</Text>
              </View>
            </View>

            <Text style={styles.note}>
              Data profil disimpan di server Mabar. Pengaturan notifikasi disimpan di perangkat
              ini.
            </Text>
          </ScrollView>
        </View>
      </View>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  rowText: {
    flex: 1,
    gap: 2
  },
  rowTitle: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13.5,
    color: THEME.colors.text,
    includeFontPadding: false
  },
  rowSubtitle: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11.5,
    lineHeight: 17,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.07)'
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  loadingText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 12,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  testRow: {
    flexDirection: 'row',
    gap: 8
  },
  testBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: THEME.colors.primarySoft,
    borderWidth: 1,
    borderColor: THEME.colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8
  },
  testBtnText: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 12,
    color: THEME.colors.primary,
    includeFontPadding: false
  },
  testBtnGhost: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#1B1F2B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  testBtnGhostText: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12,
    color: THEME.colors.textSecondary,
    includeFontPadding: false
  },
  testHint: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    lineHeight: 16,
    color: THEME.colors.textMuted,
    includeFontPadding: false
  },
  warningText: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11.5,
    lineHeight: 17,
    color: THEME.colors.warning,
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
  note: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 11,
    lineHeight: 17,
    color: THEME.colors.textMuted,
    marginTop: 6,
    includeFontPadding: false
  }
});
