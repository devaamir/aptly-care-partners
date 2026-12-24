import { useState, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import {
  bootstrapNotifications,
  requestPermission,
  getFCMToken,
  onFCMTokenRefresh,
  registerForegroundHandler,
  registerNotifeeEventHandler,
  getInitialNotificationData,
} from '../services/NotificationService';
import { registerDeviceToken } from '../services/api';
import { useAppContext } from '../context/AppContext';

interface UseNotificationsResult {
  fcmToken: string | null;
  initialNotificationData: Record<string, string | undefined> | null;
}

async function sendTokenToServer(token: string) {
  try {
    const result = await registerDeviceToken(token, Platform.OS as 'ios' | 'android');
    if (result.success) {
      console.log('[useNotifications] Device token registered successfully:', token);
    } else {
      console.warn('[useNotifications] Device token registration returned success: false');
    }
  } catch (e) {
    console.warn('[useNotifications] Failed to register device token:', e);
  }
}

export function useNotifications(
  onNotificationPress?: (data?: Record<string, string | undefined>) => void,
): UseNotificationsResult {
  const { accessToken, fcmToken, setFcmToken } = useAppContext();
  const [initialNotificationData, setInitialNotificationData] = useState<
    Record<string, string | undefined> | null
  >(null);

  const onPressRef = useRef(onNotificationPress);
  onPressRef.current = onNotificationPress;

  // One-time setup: channels, permission, handlers
  useEffect(() => {
    let unsubForegroundFCM: (() => void) | undefined;
    let unsubNotifeeEvent: (() => void) | undefined;
    let unsubTokenRefresh: (() => void) | undefined;

    async function setup() {
      await bootstrapNotifications();

      const granted = await requestPermission();
      if (!granted) {
        console.warn('[useNotifications] Notification permission denied');
        return;
      }

      const token = await getFCMToken();
      setFcmToken(token);

      unsubTokenRefresh = onFCMTokenRefresh(async newToken => {
        setFcmToken(newToken);
      });

      unsubForegroundFCM = registerForegroundHandler(data =>
        onPressRef.current?.(data),
      );

      unsubNotifeeEvent = registerNotifeeEventHandler(data =>
        onPressRef.current?.(data),
      );

      const initialData = await getInitialNotificationData();
      if (initialData) {
        setInitialNotificationData(initialData);
        onPressRef.current?.(initialData);
      }
    }

    setup().catch(err => console.error('[useNotifications] Setup error:', err));

    return () => {
      unsubForegroundFCM?.();
      unsubNotifeeEvent?.();
      unsubTokenRefresh?.();
    };
  }, []);

  // Send token to backend whenever both accessToken and fcmToken are available
  useEffect(() => {
    if (!accessToken || !fcmToken) return;
    sendTokenToServer(fcmToken).catch(() => {});
  }, [accessToken, fcmToken]);

  return { fcmToken, initialNotificationData };
}
