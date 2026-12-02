import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { loadPreferences } from './preferences';

const REMINDER_CHANNEL_ID = 'mabar-reminders';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false
  })
});

export interface NotificationPermissionResult {
  granted: boolean;
  canAskAgain: boolean;
  channelReady: boolean;
}

export async function ensureNotificationPermission(): Promise<NotificationPermissionResult> {
  if (Platform.OS === 'web') {
    return { granted: false, canAskAgain: false, channelReady: false };
  }

  const prefs = await loadPreferences();
  let channelReady = false;
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
        name: 'Pengingat Sesi Mabar',
        importance: Notifications.AndroidImportance.HIGH,
        // Preferensi "Getar Saat Notifikasi" benar-benar dipakai di sini.
        enableVibrate: prefs.hapticFeedback,
        vibrationPattern: prefs.hapticFeedback ? [0, 250, 250, 250] : undefined,
        sound: prefs.hapticFeedback ? 'default' : null
      });
      channelReady = true;
    } catch (err) {
      // Expo Go Android on newer SDKs can reject setNotificationChannelAsync;
      // local scheduling still works using the container default channel.
      console.warn('[Notifications] Channel setup skipped:', err);
    }
  }

  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') {
      return { granted: true, canAskAgain: existing.canAskAgain, channelReady };
    }

    const requested = await Notifications.requestPermissionsAsync();
    return {
      granted: requested.status === 'granted',
      canAskAgain: requested.canAskAgain,
      channelReady
    };
  } catch (err) {
    console.warn('[Notifications] Permission check failed:', err);
    return { granted: false, canAskAgain: false, channelReady };
  }
}

export interface ReminderSessionInput {
  sessionId: string;
  title: string;
  venueName: string;
  startTime: string;
}

type ReminderStage = '24h' | '2h';

async function scheduleStageIfNeeded(
  session: ReminderSessionInput,
  stage: ReminderStage,
  triggerMs: number,
  scheduledKeys: Set<string>,
  channelReady: boolean
): Promise<void> {
  const key = `${session.sessionId}:${stage}`;
  if (scheduledKeys.has(key)) return;

  const isOneDay = stage === '24h';
  const title = isOneDay
    ? `Besok Mabar: ${session.title}`
    : `2 Jam Lagi Kickoff: ${session.title}`;
  const body = isOneDay
    ? `Jangan lupa jadwal main besok di ${session.venueName}.`
    : `Siap-siap menuju ${session.venueName}! Datang tepat waktu biar Credit Score aman.`;

  const trigger: Notifications.NotificationTriggerInput =
    Platform.OS === 'android' && channelReady
      ? {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(triggerMs),
          channelId: REMINDER_CHANNEL_ID
        }
      : {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(triggerMs)
        };

  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
      data: { sessionId: session.sessionId, stage }
    },
    trigger
  });
}

export async function scheduleSessionReminder(session: ReminderSessionInput): Promise<void> {
  if (Platform.OS === 'web' || !session.sessionId) return;
  if (!(await loadPreferences()).remindersEnabled) return;

  const perm = await ensureNotificationPermission();
  if (!perm.granted) return;

  const kickoffMs = new Date(session.startTime).getTime();
  if (Number.isNaN(kickoffMs)) return;

  const nowMs = Date.now();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  const existingKeys = new Set(
    scheduled
      .map((req) => {
        const sid = req.content.data?.sessionId;
        const stage = req.content.data?.stage;
        return typeof sid === 'string' && typeof stage === 'string' ? `${sid}:${stage}` : null;
      })
      .filter((k): k is string => k !== null)
  );

  if (kickoffMs - ONE_DAY_MS > nowMs + 30_000) {
    await scheduleStageIfNeeded(
      session,
      '24h',
      kickoffMs - ONE_DAY_MS,
      existingKeys,
      perm.channelReady
    );
  }

  if (kickoffMs - TWO_HOURS_MS > nowMs + 30_000) {
    await scheduleStageIfNeeded(
      session,
      '2h',
      kickoffMs - TWO_HOURS_MS,
      existingKeys,
      perm.channelReady
    );
  }
}

export async function syncSessionReminders(activeSessions: ReminderSessionInput[]): Promise<void> {
  if (Platform.OS === 'web') return;

  const prefs = await loadPreferences();
  if (!prefs.remindersEnabled) {
    // Pengingat dimatikan: bersihkan jadwal lama supaya tidak ada notifikasi nyasar.
    const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(
      scheduled.map((req) =>
        Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {})
      )
    );
    return;
  }

  const perm = await ensureNotificationPermission();
  if (!perm.granted) return;

  const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  const activeIds = new Set(activeSessions.map((s) => s.sessionId));
  const existingKeys = new Set<string>();

  for (const req of scheduled) {
    const sid = req.content.data?.sessionId;
    const stage = req.content.data?.stage;
    if (typeof sid === 'string') {
      if (!activeIds.has(sid)) {
        await Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {});
      } else if (typeof stage === 'string') {
        existingKeys.add(`${sid}:${stage}`);
      }
    }
  }

  const nowMs = Date.now();
  for (const session of activeSessions) {
    const kickoffMs = new Date(session.startTime).getTime();
    if (Number.isNaN(kickoffMs)) continue;

    if (kickoffMs - ONE_DAY_MS > nowMs + 30_000) {
      await scheduleStageIfNeeded(
        session,
        '24h',
        kickoffMs - ONE_DAY_MS,
        existingKeys,
        perm.channelReady
      );
    }
    if (kickoffMs - TWO_HOURS_MS > nowMs + 30_000) {
      await scheduleStageIfNeeded(
        session,
        '2h',
        kickoffMs - TWO_HOURS_MS,
        existingKeys,
        perm.channelReady
      );
    }
  }
}

export async function cancelSessionReminder(sessionId: string): Promise<void> {
  if (Platform.OS === 'web' || !sessionId) return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const matching = scheduled.filter((req) => req.content.data?.sessionId === sessionId);
    await Promise.all(
      matching.map((req) => Notifications.cancelScheduledNotificationAsync(req.identifier))
    );
  } catch (err) {
    console.warn('[Notifications] Failed to cancel reminder:', err);
  }
}

/**
 * Kirim notifikasi tes instan (delay 2 detik) untuk membuktikan izin,
 * channel, dan getar benar-benar bekerja di perangkat ini.
 */
export async function sendTestNotification(haptic: boolean = true): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Tes Notifikasi Mabar',
        body: haptic
          ? 'Kalau kamu lihat ini + HP bergetar, pengingat sesi siap dipakai.'
          : 'Kalau kamu lihat ini, pengingat sesi siap dipakai (getar dimatikan).',
        sound: haptic ? 'default' : undefined,
        data: { sessionId: 'test', stage: 'test' }
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 2
      }
    });
    return true;
  } catch (err) {
    console.warn('[Notifications] Test notification failed:', err);
    return false;
  }
}

/** Jumlah pengingat yang sedang terjadwal di perangkat (untuk verifikasi cepat). */
export async function getScheduledReminderCount(): Promise<number> {
  if (Platform.OS === 'web') return 0;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    return scheduled.filter((req) => req.content.data?.stage !== 'test').length;
  } catch {
    return 0;
  }
}
