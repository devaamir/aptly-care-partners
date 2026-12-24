// Actions for a patient (Patients tab): book a token or follow-up, see visits, call.
// Replaces the system alert so it looks like the rest of the app.
import React from 'react';
import {
  Image,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Sheet } from './ui';
import { AppointmentIcon } from '../assets/icons';
import type { Patient } from '../services/types';
import { formatShortDob } from '../utils/format';
import { colors, fonts } from '../styles/theme';
import { SIZE } from '../themes/sizes';

const userProfileImg = require('../assets/images/user-profile.png');

type IconProps = { color: string; size: number };
// Small line icons drawn here so their colour can follow the row
const FollowUpIcon: React.FC<IconProps> = ({ color, size }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M20 12a8 8 0 11-2.34-5.66"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
    />
    <Path
      d="M20 4v4.5h-4.5"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M12 8v4l2.5 2"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);
const HistoryIcon: React.FC<IconProps> = ({ color, size }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M7 3.5h7l4 4V20a.5.5 0 01-.5.5h-10.5A1.5 1.5 0 015.5 19V5A1.5 1.5 0 017 3.5z"
      stroke={color}
      strokeWidth={1.7}
      strokeLinejoin="round"
    />
    <Path
      d="M9 11h6M9 14.5h6M9 18h3.5"
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
    />
  </Svg>
);
// Outline phone, to match the other line icons
export const CallIcon: React.FC<IconProps> = ({ color, size }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M5 4h3.2l1.6 4-2 1.2a10.5 10.5 0 006 6l1.2-2 4 1.6V18a2 2 0 01-2 2A15 15 0 013 6a2 2 0 012-2z"
      stroke={color}
      strokeWidth={1.7}
      strokeLinejoin="round"
    />
  </Svg>
);
const Chevron: React.FC<IconProps> = ({ color, size }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M9 6l6 6-6 6"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

// One action: icon, title and a line on what it does
const Row: React.FC<{
  icon: React.ReactNode;
  title: string;
  sub: string;
  primary?: boolean;
  onPress: () => void;
}> = ({ icon, title, sub, primary, onPress }) => (
  <TouchableOpacity
    style={[st.row, primary && st.rowPrimary]}
    activeOpacity={0.7}
    onPress={onPress}
  >
    <View style={[st.iconWrap, primary && st.iconWrapPrimary]}>{icon}</View>
    <View style={st.rowText}>
      <Text allowFontScaling={false} style={st.rowTitle}>
        {title}
      </Text>
      <Text allowFontScaling={false} style={st.rowSub}>
        {sub}
      </Text>
    </View>
    <Chevron color={colors.textMuted} size={SIZE(18)} />
  </TouchableOpacity>
);

interface Props {
  patient: Patient | null;
  canBook: boolean;
  canFollowUp: boolean;
  age: string;
  onClose: () => void;
  onBook: (p: Patient, followUp: boolean) => void;
  onHistory: (p: Patient) => void;
}

const PatientActionsSheet: React.FC<Props> = ({
  patient,
  canBook,
  canFollowUp,
  age,
  onClose,
  onBook,
  onHistory,
}) => {
  const p = patient;
  // Run the action once the sheet has started closing
  const then = (fn: () => void) => () => {
    onClose();
    setTimeout(fn, 250);
  };
  const active = !p?.deletedAt;
  const facts = p
    ? [
        {
          label: 'Phone number',
          value: p.phoneNumber ? `+91 ${p.phoneNumber}` : '—',
        },
        {
          label: 'Gender',
          value: p.gender
            ? p.gender.charAt(0).toUpperCase() + p.gender.slice(1)
            : '—',
        },
        { label: 'Date of birth', value: formatShortDob(p.dateOfBirth) },
        { label: 'Age', value: age || '—' },
        { label: 'Last visit', value: formatShortDob(p.lastVisitDate) },
        {
          label: 'Visits',
          value: p.visitCount != null ? String(p.visitCount) : '—',
        },
      ]
    : [];

  return (
    <Sheet visible={!!p} title="Patient details" onClose={onClose}>
      {p && (
        <>
          {/* Who: name, status, ID, call */}
          <View style={st.card}>
            <Image source={userProfileImg} style={st.avatar} />
            <View style={st.flex}>
              <View style={st.nameRow}>
                <Text
                  allowFontScaling={false}
                  style={st.name}
                  numberOfLines={1}
                >
                  {p.name}
                </Text>
                <View style={[st.badge, !active && st.badgeOff]}>
                  <View style={[st.badgeDot, !active && st.badgeDotOff]} />
                  <Text
                    allowFontScaling={false}
                    style={[st.badgeText, !active && st.badgeTextOff]}
                  >
                    {active ? 'Active' : 'Inactive'}
                  </Text>
                </View>
              </View>
              {!!p.referenceId && (
                <Text allowFontScaling={false} style={st.meta}>
                  {p.referenceId}
                </Text>
              )}
            </View>
            {!!p.phoneNumber && (
              <TouchableOpacity
                style={st.callBtn}
                onPress={() => Linking.openURL(`tel:+91${p.phoneNumber}`)}
                accessibilityLabel={`Call ${p.name}`}
              >
                <CallIcon color={colors.primary} size={SIZE(16)} />
                <Text allowFontScaling={false} style={st.callText}>
                  Call
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Details, as in the web's Patient Details panel */}
          <View style={st.facts}>
            {facts.map((f, i) => (
              <View
                key={f.label}
                style={[st.fact, i % 2 === 1 && st.factRight]}
              >
                <Text allowFontScaling={false} style={st.factLabel}>
                  {f.label}
                </Text>
                <Text
                  allowFontScaling={false}
                  style={st.factValue}
                  numberOfLines={1}
                >
                  {f.value}
                </Text>
              </View>
            ))}
          </View>

          {/* What to do */}
          <View style={st.actions}>
            {canBook && (
              <Row
                primary
                icon={
                  <AppointmentIcon
                    width={SIZE(20)}
                    height={SIZE(20)}
                    color={colors.white}
                    stroke={colors.white}
                  />
                }
                title="Book token"
                sub="New visit for this patient"
                onPress={then(() => onBook(p, false))}
              />
            )}
            {canBook && canFollowUp && (
              <Row
                icon={<FollowUpIcon color={colors.primary} size={SIZE(20)} />}
                title="Book follow-up"
                sub="Linked to an earlier visit"
                onPress={then(() => onBook(p, true))}
              />
            )}
            <Row
              icon={<HistoryIcon color={colors.primary} size={SIZE(20)} />}
              title="Visit history"
              sub="Past tokens, payments and follow-ups"
              onPress={then(() => onHistory(p))}
            />
          </View>
        </>
      )}
    </Sheet>
  );
};

export default PatientActionsSheet;

const st = StyleSheet.create({
  flex: { flex: 1 },
  card: { flexDirection: 'row', alignItems: 'center', gap: SIZE(12) },
  avatar: { width: SIZE(52), height: SIZE(52), borderRadius: SIZE(26) },
  name: {
    fontSize: SIZE(17),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  meta: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(5),
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(2),
    borderRadius: SIZE(999),
    backgroundColor: '#ECFDF3',
  },
  badgeOff: { backgroundColor: '#F2F4F7' },
  badgeDot: {
    width: SIZE(6),
    height: SIZE(6),
    borderRadius: SIZE(3),
    backgroundColor: '#12B76A',
  },
  badgeDotOff: { backgroundColor: '#98A2B3' },
  badgeText: { fontSize: SIZE(11), fontFamily: fonts.medium, color: '#027A48' },
  badgeTextOff: { color: '#475467' },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(12),
    paddingVertical: SIZE(4),
    paddingHorizontal: SIZE(14),
  },
  fact: { width: '50%', paddingVertical: SIZE(8), paddingRight: SIZE(8) },
  factRight: {
    paddingLeft: SIZE(12),
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  factLabel: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textMuted,
  },
  factValue: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
    marginTop: SIZE(2),
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    paddingVertical: SIZE(8),
    paddingHorizontal: SIZE(14),
    borderRadius: SIZE(999),
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.white,
  },
  callText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  actions: { gap: SIZE(10), marginTop: SIZE(4) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    padding: SIZE(12),
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  rowPrimary: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  iconWrap: {
    width: SIZE(40),
    height: SIZE(40),
    borderRadius: SIZE(20),
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapPrimary: { backgroundColor: colors.primary },
  rowText: { flex: 1 },
  rowTitle: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  rowSub: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(1),
  },
});
