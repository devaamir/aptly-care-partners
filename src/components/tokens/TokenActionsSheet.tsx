import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  Linking,
  Text,
  TouchableOpacity,
  View,
  StyleSheet,
} from 'react-native';
import { ErrorBanner, Pill, Sheet } from '../ui';
import CancelTokenSheet from './CancelTokenSheet';
import PaymentSheet from './PaymentSheet';
import RescheduleSheet from './RescheduleSheet';
import EditPatientSheet from './EditPatientSheet';
import FollowUpSheet from './FollowUpSheet';
import { useFeatures } from '../../context/FeaturesContext';
import { drName, formatAge, linkId, paymentBadge } from '../../utils/format';
import { CallIcon } from '../PatientActionsSheet';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import type { TokenRef } from './types';

type Mode =
  | 'menu'
  | 'cancel'
  | 'payment'
  | 'reschedule'
  | 'edit'
  | 'followUp'
  | null;

interface Props {
  /** The token to act on. The menu opens when this is set. */
  token: TokenRef | null;
  onClose: () => void;
  /** Reload the list (after a change, or when the token no longer exists). */
  onChanged: () => void;
  /** Update one row in place (payment or patient fields). */
  onPatched?: (id: string, patch: Partial<TokenRef>) => void;
  /** Leave out to hide "Visit history" (the Queue doesn't show it) */
  onOpenHistory?: (
    patientId: string,
    patientName: string,
    patientPhone?: string,
    patient?: { gender?: string | null; dateOfBirth?: string | null },
  ) => void;
}

const TokenActionsSheet: React.FC<Props> = ({
  token: tokenProp,
  onClose,
  onChanged,
  onPatched,
  onOpenHistory,
}) => {
  const { isOn } = useFeatures();
  const [mode, setMode] = useState<Mode>(null);
  const [token, setToken] = useState<TokenRef | null>(null);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (tokenProp) {
      setToken(tokenProp);
      setError('');
      setMode('menu');
    } else {
      setMode(null);
    }
  }, [tokenProp?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // iOS can't present a modal while another is closing, so close first.
  const switchTo = (next: Mode) => {
    setMode(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMode(next), 350);
  };

  const close = () => {
    setMode(null);
    onClose();
  };

  const gone = () => {
    close();
    onChanged();
  };

  if (!token) return null;

  const status = token.tokenStatus;
  const patientId = token.patient.id;

  const items: Array<{
    key: string;
    label: string;
    onPress: () => void;
    danger?: boolean;
  }> = [];
  if (isOn('payments')) {
    items.push({
      key: 'payment',
      label: 'Payment',
      onPress: () => switchTo('payment'),
    });
  }
  // Same rules as the web
  const waiting = status === 'pending' || status === 'skipped';
  const movedOut = !!token.movedTo;
  const CLINIC_ROLES = ['medical-center-manager', 'staff-member', 'doctor'];
  // The queue feed may not say who booked it; then it's offered and the server decides
  const staffBooked = token.creatorRole
    ? CLINIC_ROLES.includes(token.creatorRole)
    : true;

  if (
    isOn('appointments.reschedule') &&
    token.doctorId &&
    waiting &&
    !movedOut
  ) {
    items.push({
      key: 'reschedule',
      label: 'Move to another day',
      onPress: () => switchTo('reschedule'),
    });
  }
  if (isOn('followUps') && (status === 'done' || status === 'ongoing')) {
    items.push({
      key: 'followUp',
      label: 'Book follow-up',
      onPress: () => switchTo('followUp'),
    });
  }
  if (isOn('editPatient') && patientId && waiting && staffBooked) {
    items.push({
      key: 'edit',
      label: 'Edit patient',
      onPress: () => switchTo('edit'),
    });
  }
  if (isOn('patients.history') && patientId && onOpenHistory) {
    items.push({
      key: 'history',
      label: 'Visit history',
      onPress: () => {
        close();
        onOpenHistory(
          patientId,
          token.patient.name,
          token.patient.phoneNumber,
          {
            gender: token.patient.gender,
            dateOfBirth: token.patient.dateOfBirth,
          },
        );
      },
    });
  }
  if (waiting && !movedOut) {
    items.push({
      key: 'cancel',
      label: 'Cancel token',
      danger: true,
      onPress: () => switchTo('cancel'),
    });
  }

  const isFollowUp = !!linkId(token.followUpOf);
  const phone = token.patient.phoneNumber?.trim();
  const gender = token.patient.gender
    ? token.patient.gender[0].toUpperCase() + token.patient.gender.slice(1)
    : '';
  const age = token.patient.dateOfBirth
    ? formatAge(token.patient.dateOfBirth)
    : '';
  const meta = [phone, age, gender].filter(Boolean).join('  •  ');

  return (
    <>
      <Sheet
        visible={mode === 'menu'}
        onClose={close}
        title={`Token #${String(token.tokenNumber).padStart(2, '0')}`}
        subtitle={token.doctorName ? drName(token.doctorName) : undefined}
      >
        {/* Patient card, like the web */}
        <View style={styles.card}>
          <Image source={userProfileImg} style={styles.avatar} />
          <Text allowFontScaling={false} style={styles.name} numberOfLines={1}>
            {token.patient.name}
          </Text>
          <Text allowFontScaling={false} style={styles.meta} numberOfLines={1}>
            {meta || '—'}
          </Text>
          <View style={styles.tags}>
            {isOn('payments') && <Pill {...paymentBadge(token)} />}
            {isFollowUp && (
              <Pill label="Follow-up" bg="#F4F3FF" text="#5925DC" />
            )}
          </View>
          {phone ? (
            <TouchableOpacity
              style={styles.callBtn}
              onPress={() => Linking.openURL(`tel:${phone}`)}
              activeOpacity={0.8}
              accessibilityLabel={`Call ${token.patient.name}`}
            >
              <CallIcon color={colors.textPrimary} size={SIZE(18)} />
              <Text allowFontScaling={false} style={styles.callText}>
                Call
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <ErrorBanner message={error} />
        <View style={styles.list}>
          {items.map(i => (
            <TouchableOpacity
              key={i.key}
              style={styles.item}
              onPress={i.onPress}
              activeOpacity={0.7}
            >
              <Text
                allowFontScaling={false}
                style={[styles.itemText, i.danger && styles.itemDanger]}
              >
                {i.label}
              </Text>
            </TouchableOpacity>
          ))}
          {items.length === 0 && (
            <Text allowFontScaling={false} style={styles.empty}>
              No actions for this token.
            </Text>
          )}
        </View>
      </Sheet>

      <CancelTokenSheet
        token={token}
        visible={mode === 'cancel'}
        onClose={close}
        onCancelled={() => {
          onPatched?.(token.id, { tokenStatus: 'cancelled' });
          close();
          onChanged();
        }}
        onGone={gone}
      />
      <PaymentSheet
        token={token}
        visible={mode === 'payment'}
        onClose={close}
        onUpdated={p => {
          setToken(t => (t ? { ...t, ...p } : t));
          onPatched?.(token.id, p);
        }}
        onGone={gone}
      />
      <RescheduleSheet
        token={token}
        visible={mode === 'reschedule'}
        onClose={close}
        onMoved={onChanged}
        onGone={gone}
      />
      <EditPatientSheet
        token={token}
        visible={mode === 'edit'}
        onClose={close}
        onSaved={p => {
          const patient = {
            ...token.patient,
            name: p.name,
            gender: p.gender,
            dateOfBirth: p.dateOfBirth,
          };
          onPatched?.(token.id, { patient });
          close();
          onChanged();
        }}
      />
      <FollowUpSheet
        token={token}
        visible={mode === 'followUp'}
        onClose={close}
        onBooked={onChanged}
      />
    </>
  );
};

const userProfileImg = require('../../assets/images/user-profile.png');

const styles = StyleSheet.create({
  card: { alignItems: 'center', gap: SIZE(6), paddingBottom: SIZE(4) },
  avatar: {
    width: SIZE(72),
    height: SIZE(72),
    borderRadius: SIZE(36),
    backgroundColor: '#EEF0F4',
  },
  name: {
    fontSize: SIZE(18),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: SIZE(4),
  },
  meta: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  callBtn: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SIZE(8),
    marginTop: SIZE(8),
    paddingVertical: SIZE(12),
    borderRadius: SIZE(10),
    backgroundColor: '#F0F1F3',
  },
  callText: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  tags: {
    flexDirection: 'row',
    gap: SIZE(6),
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  list: { borderTopWidth: 1, borderTopColor: '#F2F4F7' },
  item: {
    paddingVertical: SIZE(14),
    borderBottomWidth: 1,
    borderBottomColor: '#F2F4F7',
  },
  itemText: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  itemDanger: { color: colors.danger },
  empty: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    paddingVertical: SIZE(12),
  },
});

export default TokenActionsSheet;
