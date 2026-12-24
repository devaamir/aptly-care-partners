// Manager: subscription status and checkout (opens the payment page in the browser).
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  createSubscriptionCheckout,
  getSubscriptionStatus,
  parseApiError,
} from '../../services/api';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { ActionButton, ErrorBanner, Pill, Sheet, uiStyles } from '../ui';

type PlanStatus =
  | 'none'
  | 'trial'
  | 'trialEnded'
  | 'active'
  | 'expiring'
  | 'expired';

// The status API gives subscriptionStatus and one end date (trialExpiresAt).
// 'active' = paid plan; anything else with an end date = free trial (what the
// admin panel shows as "Trial").
const planStatus = (
  sub: string | null,
  expiresAt: string | null,
): PlanStatus => {
  if (!expiresAt) return 'none';
  const days = (new Date(expiresAt).getTime() - Date.now()) / 86400000;
  if (sub === 'active') {
    if (days < 0) return 'expired';
    if (days <= 7) return 'expiring';
    return 'active';
  }
  return days < 0 ? 'trialEnded' : 'trial';
};

const BADGE: Record<PlanStatus, { label: string; bg: string; text: string }> = {
  none: { label: 'Not active', bg: '#F2F4F7', text: '#475467' },
  trial: { label: 'Trial', bg: '#EAF3FF', text: '#1D4ED8' },
  trialEnded: { label: 'Trial ended', bg: '#FEF3F2', text: '#B42318' },
  active: { label: 'Active', bg: '#ECFDF3', text: '#027A48' },
  expiring: { label: 'Expiring soon', bg: '#FFF4E5', text: '#B54708' },
  expired: { label: 'Expired', bg: '#FEF3F2', text: '#B42318' },
};

// Free trial: its own card (no plan name, price or Subscribe while it runs)
const SparkIcon = () => (
  <Svg width={SIZE(22)} height={SIZE(22)} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Zm6 12 .8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8L18 15Z"
      stroke="#2879E4"
      strokeWidth={1.7}
      strokeLinejoin="round"
    />
  </Svg>
);

const TRIAL_POINTS = [
  'All features included in your plan',
  'No payment needed during the trial',
];

const TrialCard = () => (
  <View style={st.trialCard}>
    <View style={st.trialTop}>
      <View style={st.trialIcon}>
        <SparkIcon />
      </View>
      <View style={st.trialPill}>
        <View style={st.trialDot} />
        <Text allowFontScaling={false} style={st.trialPillText}>
          Active
        </Text>
      </View>
    </View>
    <Text allowFontScaling={false} style={st.trialTitle}>
      Free trial
    </Text>
    <Text allowFontScaling={false} style={st.trialText}>
      Your clinic is on the Aptly Care free trial.
    </Text>
    <View style={st.trialList}>
      {TRIAL_POINTS.map(p => (
        <View key={p} style={st.trialRow}>
          <Svg
            width={SIZE(16)}
            height={SIZE(16)}
            viewBox="0 0 24 24"
            fill="none"
          >
            <Path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke="#12B76A"
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
          <Text allowFontScaling={false} style={st.trialPoint}>
            {p}
          </Text>
        </View>
      ))}
    </View>
  </View>
);

const BillingSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  inline?: boolean | 'page';
}> = ({ visible, onClose, inline }) => {
  const [loading, setLoading] = useState(true);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [sub, setSub] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    setError('');
    getSubscriptionStatus()
      .then(r => {
        setExpiresAt(r.data.trialExpiresAt);
        setSub(r.data.subscriptionStatus);
      })
      .catch(err =>
        setError(parseApiError(err, "Couldn't load the subscription.").message),
      )
      .finally(() => setLoading(false));
  }, [visible]);

  const status = planStatus(sub, expiresAt);

  const subscribe = () =>
    Alert.alert(
      'Subscribe to Professional Plan',
      '₹999/month, billed annually. The payment page opens in your browser.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: async () => {
            setBusy(true);
            setError('');
            try {
              const res = await createSubscriptionCheckout('monthly');
              await Linking.openURL(res.data.checkoutUrl);
            } catch (err) {
              setError(
                parseApiError(err, "Couldn't open the payment page.").message,
              );
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );

  return (
    <Sheet
      inline={inline}
      visible={visible}
      title="Billing & subscription"
      onClose={onClose}
    >
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : status === 'trial' ? (
        <TrialCard />
      ) : (
        <View style={uiStyles.card}>
          <View style={uiStyles.rowBetween}>
            <View>
              <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
                Professional Plan
              </Text>
              <Text allowFontScaling={false} style={uiStyles.muted}>
                Billed annually
              </Text>
            </View>
            <Pill {...BADGE[status]} />
          </View>
          {expiresAt && status !== 'none' ? (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              {
                {
                  trial: 'Trial ends ',
                  trialEnded: 'Trial ended on ',
                  expired: 'Expired on ',
                  active: 'Renews on ',
                  expiring: 'Renews on ',
                  none: '',
                }[status]
              }
              {new Date(expiresAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </Text>
          ) : null}
          {/* Paid plan or free trial running → say so; otherwise offer Subscribe. */}
          {status === 'active' || status === 'expiring' ? (
            <Text allowFontScaling={false} style={st.activeNote}>
              Your plan is active.
            </Text>
          ) : (
            <ActionButton
              label="Subscribe"
              onPress={subscribe}
              loading={busy}
              style={st.btn}
            />
          )}
        </View>
      )}
      <ErrorBanner message={error} />
    </Sheet>
  );
};

const st = StyleSheet.create({
  btn: { marginTop: SIZE(12) },
  trialCard: {
    backgroundColor: '#F5F9FF',
    borderWidth: 1,
    borderColor: '#D6E6FC',
    borderRadius: SIZE(16),
    padding: SIZE(16),
  },
  trialTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  trialIcon: {
    width: SIZE(44),
    height: SIZE(44),
    borderRadius: SIZE(12),
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#D6E6FC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trialPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    backgroundColor: '#ECFDF3',
    paddingHorizontal: SIZE(10),
    paddingVertical: SIZE(4),
    borderRadius: SIZE(20),
  },
  trialDot: {
    width: SIZE(6),
    height: SIZE(6),
    borderRadius: SIZE(3),
    backgroundColor: '#12B76A',
  },
  trialPillText: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: '#027A48',
  },
  trialTitle: {
    fontSize: SIZE(18),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: SIZE(14),
  },
  trialText: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    lineHeight: SIZE(19),
    marginTop: SIZE(4),
  },
  trialList: {
    marginTop: SIZE(14),
    paddingTop: SIZE(12),
    borderTopWidth: 1,
    borderTopColor: '#D6E6FC',
    gap: SIZE(9),
  },
  trialRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  trialPoint: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  activeNote: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: '#027A48',
    marginTop: SIZE(10),
  },
});

export default BillingSheet;
