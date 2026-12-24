import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { useAppContext } from './AppContext';
import {
  getClinicFeatures,
  getPaymentSettings,
  onFeatureDisabled,
} from '../services/api';
import type { FeatureKey } from '../services/types';

// Opt-in keys: ON only when the value is exactly true (same list as the web
// dashboard's OPT_IN_KEYS). Every other key that isn't in the list counts as ON.
const STRICT_KEYS = new Set([
  'booking.unconfirmed',
  'clinicPhotos',
  'clinicLogo',
  'doctors.disable',
  'payments.editFee',
]);

export const isFeatureEnabled = (
  features: Record<string, boolean>,
  key: FeatureKey | string,
): boolean => {
  // A child key (queue.skip) is off whenever its parent (queue) is off.
  const parts = key.split('.');
  for (let i = 1; i <= parts.length; i++) {
    const k = parts.slice(0, i).join('.');
    const v = features[k];
    if (STRICT_KEYS.has(k) ? v !== true : v === false) return false;
  }
  return true;
};

interface FeaturesContextValue {
  features: Record<string, boolean>;
  loaded: boolean;
  isOn: (key: FeatureKey) => boolean;
  reload: () => Promise<void>;
  paymentRoles: string[];
  /** payments is on and the user's role may mark payments. */
  canMarkPayments: boolean;
}

const FeaturesContext = createContext<FeaturesContextValue>({
  features: {},
  loaded: false,
  isOn: key => isFeatureEnabled({}, key),
  reload: async () => {},
  paymentRoles: [],
  canMarkPayments: false,
});

export const FeaturesProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const { accessToken, activeContext } = useAppContext();
  const clinicId = activeContext?.medicalCenter?.id;
  const role = activeContext?.role;

  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState(false);
  const [paymentRoles, setPaymentRoles] = useState<string[]>([]);
  const requestId = useRef(0);

  const reload = useCallback(async () => {
    if (!accessToken || !clinicId) return;
    const id = ++requestId.current;
    let next: Record<string, boolean> | null = null;
    try {
      const res = await getClinicFeatures();
      if (id !== requestId.current) return;
      if (res.success && res.data?.features) {
        next = res.data.features;
        setFeatures(next);
      }
    } catch {
      // Keep the last known switches.
    } finally {
      if (id === requestId.current) setLoaded(true);
    }

    if (isFeatureEnabled(next ?? {}, 'payments')) {
      try {
        const res = await getPaymentSettings();
        if (id !== requestId.current) return;
        if (res.success) setPaymentRoles(res.data?.paymentRoles ?? []);
      } catch {
        // Keep the last known roles.
      }
    } else if (id === requestId.current) {
      setPaymentRoles([]);
    }
  }, [accessToken, clinicId]);

  // Load after login and after switching clinic.
  useEffect(() => {
    if (!accessToken || !clinicId) {
      requestId.current++;
      setFeatures({});
      setPaymentRoles([]);
      setLoaded(false);
      return;
    }
    reload();
  }, [accessToken, clinicId, reload]);

  // Reload when the app comes back to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') reload();
    });
    return () => sub.remove();
  }, [reload]);

  // Reload when the server says a feature is switched off.
  useEffect(() => onFeatureDisabled(() => reload()), [reload]);

  const value = useMemo<FeaturesContextValue>(() => {
    const isOn = (key: FeatureKey) => isFeatureEnabled(features, key);
    return {
      features,
      loaded,
      isOn,
      reload,
      paymentRoles,
      canMarkPayments:
        isOn('payments') && !!role && paymentRoles.includes(role),
    };
  }, [features, loaded, reload, paymentRoles, role]);

  return (
    <FeaturesContext.Provider value={value}>{children}</FeaturesContext.Provider>
  );
};

export const useFeatures = () => useContext(FeaturesContext);
