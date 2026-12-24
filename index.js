/**
 * @format
 */

import React from 'react';
import { AppRegistry, Text, TextInput } from 'react-native';
import notifee, { EventType, AndroidImportance, AndroidVisibility } from '@notifee/react-native';
import {
  getMessaging,
  setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import App from './App';
import { addToInbox } from './src/services/notificationInbox';
import { name as appName } from './app.json';

// Background handlers must be registered before AppRegistry
setBackgroundMessageHandler(getMessaging(), async remoteMessage => {
  console.log('[FCM] Background message received:', remoteMessage);
  await addToInbox(remoteMessage);

  const { notification, data } = remoteMessage;
  const title = notification?.title ?? data?.title;
  const body = notification?.body ?? data?.body;

  if (!title && !body) return;

  await notifee.createChannel({
    id: 'aptly_default',
    name: 'General',
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    vibration: true,
    sound: 'default',
  });

  await notifee.displayNotification({
    title: title ?? 'Aptly Clinic',
    body: body ?? '',
    data: data,
    android: {
      channelId: 'aptly_default',
      smallIcon: 'ic_launcher',
      pressAction: { id: 'default' },
      importance: AndroidImportance.HIGH,
    },
    ios: {
      sound: 'default',
      foregroundPresentationOptions: { badge: true, sound: true, banner: true, list: true },
    },
  });
});

notifee.onBackgroundEvent(async ({ type, detail }) => {
  if (type === EventType.PRESS) {
    console.log('[Notifee] Background notification pressed:', detail.notification?.data);
  }
});

const originalTextRender = Text.render;
Text.render = function (...args) {
  const origin = originalTextRender.apply(this, args);
  return React.cloneElement(origin, { allowFontScaling: false });
};

const originalTextInputRender = TextInput.render;
TextInput.render = function (...args) {
  const origin = originalTextInputRender.apply(this, args);
  return React.cloneElement(origin, { allowFontScaling: false });
};

AppRegistry.registerComponent(appName, () => App);
