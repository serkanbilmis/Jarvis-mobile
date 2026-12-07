/** Yerel bildirimlerle hatırlatıcılar (internet/sunucu gerekmez) */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { JarvisSystem, isAvailable as sysAvailable } from '../../modules/jarvis-system';

const CHANNEL = 'jarvis-hatirlatici';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }) as any,
});

export async function setupNotifications(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'JARVIS hatırlatıcıları',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 300, 200, 300],
      lightColor: '#00E5FF',
      sound: 'default',
    });
  }
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

/** Android 12+ tam zamanlı alarm izni yoksa ayar ekranını açar */
export function ensureExactAlarms(): boolean {
  if (!sysAvailable) return true;
  if (JarvisSystem.canScheduleExactAlarms()) return true;
  JarvisSystem.openExactAlarmSettings();
  return false;
}

export async function scheduleReminder(text: string, at: Date): Promise<string> {
  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'JARVIS hatırlatıyor',
      body: text,
      sound: 'default',
      priority: Notifications.AndroidNotificationPriority.HIGH,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: at,
      channelId: CHANNEL,
    },
  });
}

export async function cancelReminder(id: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
}
