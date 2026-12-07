import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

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

  let channelReady = false;
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
        name: 'Pengingat Sesi Mabar',
        importance: Notifications.AndroidImportance.HIGH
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

function formatKickoffClock(startTimeIso: string): string {
  const d = new Date(startTimeIso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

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
  const clock = formatKickoffClock(session.startTime);
  const timeSuffix = clock ? ` mulai jam ${clock}` : '';
  const title = isOneDay ? `Besok main di ${session.venueName}` : '2 jam lagi main';
  const body = isOneDay
    ? `Sesi ${session.title}${timeSuffix}.`
    : `${session.title} di ${session.venueName}${timeSuffix}.`;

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
