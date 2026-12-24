// App update check: compares the installed version with the one live in the
// store and says how important the update is.
//
//   major (1.x.x → 2.0.0)  must update, the modal can't be closed
//   minor (1.0.x → 1.2.0)  can close; shows again on the next launch unless
//                           the user picks "Don't show again" for that version
//   patch (1.0.0 → 1.0.1)  can close; once closed it won't show again for
//                           that version
//
// The latest version comes from the stores themselves:
//   iOS     the App Store's official lookup API
//   Android the Play Store app page (no official API; if Google changes the
//           page and the version can't be read, the check is skipped)
// Any failure (offline, store not reachable) means no modal.
import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type UpdateLevel = 'major' | 'minor' | 'patch';

export interface UpdateInfo {
  level: UpdateLevel;
  installed: string;
  latest: string;
  storeUrl: string;
}

const BUNDLE_ID = 'com.aptly.aptlyclinic';
// The App Store lookup is per country; the app is listed in India.
const APP_STORE_COUNTRY = 'in';
const PLAY_URL = `https://play.google.com/store/apps/details?id=${BUNDLE_ID}`;

const parse = (v: string) =>
  v
    .trim()
    .split('.')
    .map(n => parseInt(n, 10) || 0)
    .concat([0, 0, 0])
    .slice(0, 3);

/** How big the jump from `installed` to `latest` is, or null if up to date. */
export const updateLevel = (
  installed: string,
  latest: string,
): UpdateLevel | null => {
  const [a1, b1, c1] = parse(installed);
  const [a2, b2, c2] = parse(latest);
  if (a2 !== a1) return a2 > a1 ? 'major' : null;
  if (b2 !== b1) return b2 > b1 ? 'minor' : null;
  if (c2 !== c1) return c2 > c1 ? 'patch' : null;
  return null;
};

const withTimeout = (url: string, ms = 8000) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(t));
};

const latestFromAppStore = async (): Promise<{
  version: string;
  url: string;
} | null> => {
  const res = await withTimeout(
    `https://itunes.apple.com/lookup?bundleId=${BUNDLE_ID}&country=${APP_STORE_COUNTRY}&t=${Date.now()}`,
  );
  const json = await res.json();
  const app = json?.results?.[0];
  return app?.version ? { version: app.version, url: app.trackViewUrl } : null;
};

const latestFromPlayStore = async (): Promise<{
  version: string;
  url: string;
} | null> => {
  const res = await withTimeout(`${PLAY_URL}&hl=en&gl=in`);
  const html = await res.text();
  // The version sits in the page data as [[["1.2.3"]]
  const m = html.match(/\[\[\["(\d+(?:\.\d+){1,3})"\]\]/);
  return m ? { version: m[1], url: PLAY_URL } : null;
};

const DISMISS_KEY = (level: UpdateLevel, version: string) =>
  `appUpdateDismissed:${level}:${version}`;

/** Check the store; null when there's nothing to show. */
export const checkForUpdate = async (): Promise<UpdateInfo | null> => {
  try {
    const installed = DeviceInfo.getVersion();
    const store =
      Platform.OS === 'ios'
        ? await latestFromAppStore()
        : await latestFromPlayStore();
    if (!store) return null;
    const level = updateLevel(installed, store.version);
    if (!level) return null;
    // Major can never be skipped; minor/patch only if the user chose so
    if (level !== 'major') {
      const skipped = await AsyncStorage.getItem(
        DISMISS_KEY(level, store.version),
      );
      if (skipped) return null;
    }
    return { level, installed, latest: store.version, storeUrl: store.url };
  } catch {
    return null;
  }
};

/** Don't show this version's prompt again (patch on close, minor on request). */
export const skipUpdate = (info: UpdateInfo) =>
  AsyncStorage.setItem(DISMISS_KEY(info.level, info.latest), '1');
