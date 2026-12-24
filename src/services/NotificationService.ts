import { addToInbox } from './notificationInbox';
import notifee, {
  AndroidImportance,
  AndroidVisibility,
  AuthorizationStatus,
  EventType,
} from '@notifee/react-native';
import {
  getMessaging,
  getToken,
  onMessage,
  onTokenRefresh,
  onNotificationOpenedApp,
  getInitialNotification as fcmGetInitialNotification,
} from '@react-native-firebase/messaging';
export const CHANNEL_ID = {
  DEFAULT: 'aptly_default',
  APPOINTMENTS: 'aptly_appointments',
  REMINDERS: 'aptly_reminders',
} as const;


export async function bootstrapNotifications(): Promise<void> {
  await notifee.createChannel({
    id: CHANNEL_ID.DEFAULT,
    name: 'General',
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    vibration: true,
    sound: 'default',
  });
  await notifee.createChannel({
    id: CHANNEL_ID.APPOINTMENTS,
    name: 'Appointments',
    description: 'Appointment confirmations and updates',
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    vibration: true,
    sound: 'default',
  });
  await notifee.createChannel({
    id: CHANNEL_ID.REMINDERS,
    name: 'Reminders',
    description: 'Appointment reminders',
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    vibration: true,
    sound: 'default',
  });
}

export async function requestPermission(): Promise<boolean> {
  const settings = await notifee.requestPermission({
    sound: true,
    badge: true,
    alert: true,
    announcement: true,
  });
  return (
    settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
    settings.authorizationStatus === AuthorizationStatus.PROVISIONAL
  );
}

export async function getFCMToken(): Promise<string | null> {
  try {
    const token = await getToken(getMessaging());
    console.warn('[FCM Token]', token);
    return token;
  } catch (error) {
    console.warn('[FCM Token] Failed to get token:', error);
    return null;
  }
}

export function onFCMTokenRefresh(callback: (token: string) => void): () => void {
  return onTokenRefresh(getMessaging(), callback);
}

export interface LocalNotificationOptions {
  title: string;
  body: string;
  channelId?: string;
  data?: Record<string, string>;
  badgeCount?: number;
}

export async function displayNotification({
  title,
  body,
  channelId = CHANNEL_ID.DEFAULT,
  data,
  badgeCount,
}: LocalNotificationOptions): Promise<void> {
  await notifee.displayNotification({
    title,
    body,
    data,
    android: {
      channelId,
      smallIcon: 'ic_launcher',
      pressAction: { id: 'default' },
      importance: AndroidImportance.HIGH,
    },
    ios: {
      sound: 'default',
      ...(typeof badgeCount === 'number' && badgeCount >= 0 ? { badgeCount } : {}),
      foregroundPresentationOptions: {
        badge: true,
        sound: true,
        banner: true,
        list: true,
      },
    },
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function displayFCMMessage(remoteMessage: any): Promise<void> {
  console.log('[FCM] Foreground message received:', JSON.stringify(remoteMessage));
  const { notification, data } = remoteMessage;

  const title = notification?.title ?? data?.title;
  const body = notification?.body ?? data?.body;

  if (!title && !body) {
    console.warn('[FCM] Message has no displayable content, dropping:', JSON.stringify({ notification, data }));
    return;
  }

  let channelId = CHANNEL_ID.DEFAULT;
  if (data?.type === 'appointment') {
    channelId = CHANNEL_ID.APPOINTMENTS;
  } else if (data?.type === 'reminder') {
    channelId = CHANNEL_ID.REMINDERS;
  }

  await displayNotification({
    title: title ?? 'Aptly Clinic',
    body: body ?? '',
    channelId,
    data: data as Record<string, string> | undefined,
  });
}

export function registerForegroundHandler(
  onPress?: (data?: Record<string, string | undefined>) => void,
): () => void {
  const unsubMessage = onMessage(getMessaging(), async remoteMessage => {
    await addToInbox(remoteMessage);
    await displayFCMMessage(remoteMessage);
  });

  const unsubOpened = onNotificationOpenedApp(getMessaging(), remoteMessage => {
    onPress?.(remoteMessage.data as Record<string, string | undefined>);
  });

  return () => {
    unsubMessage();
    unsubOpened();
  };
}

export function registerNotifeeEventHandler(
  onPress?: (data?: Record<string, string | undefined>) => void,
): () => void {
  return notifee.onForegroundEvent(({ type, detail }) => {
    if (type === EventType.PRESS) {
      onPress?.(detail.notification?.data as Record<string, string | undefined>);
    }
  });
}

export async function getInitialNotificationData(): Promise<Record<
  string,
  string | undefined
> | null> {
  const notifeeInitial = await notifee.getInitialNotification();
  if (notifeeInitial) {
    return notifeeInitial.notification.data as Record<string, string | undefined>;
  }

  const fcmInitial = await fcmGetInitialNotification(getMessaging());
  if (fcmInitial) {
    return fcmInitial.data as Record<string, string | undefined>;
  }

  return null;
}
