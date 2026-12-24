// Queue screen: "Not confirmed (n)" for the selected session today. Opens the
// list; each booking opens Confirm / Log call / Move / Cancel.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
} from 'react-native';
import { useFeatures } from '../../context/FeaturesContext';
import { getUnconfirmedBookings } from '../../services/api';
import type {
  CreatedAppointment,
  UnconfirmedBooking,
} from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { CALL_RESULT_LABELS, timeAgo } from '../../utils/unconfirmed';
import { Sheet, uiStyles } from '../ui';
import UnconfirmedActionsSheet from './UnconfirmedActionsSheet';

interface Props {
  scheduleId: string;
  date: string;
  /** Free tokens left in the session; 0 disables Confirm */
  freeTokens?: number | null;
  /** A token was given or a booking changed: refresh the queue */
  onChanged?: (appointment?: CreatedAppointment) => void;
}

const UnconfirmedQueueBar: React.FC<Props> = ({
  scheduleId,
  date,
  freeTokens,
  onChanged,
}) => {
  const { isOn } = useFeatures();
  const on = isOn('booking.unconfirmed');
  const [list, setList] = useState<UnconfirmedBooking[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<UnconfirmedBooking | null>(null);

  const load = useCallback(async () => {
    if (!on) return;
    setLoading(true);
    try {
      const res = await getUnconfirmedBookings({
        date,
        doctorScheduleId: scheduleId,
        status: ['open'],
      });
      if (res.success) setList(res.data);
    } catch {
      // the bar just stays as it was
    } finally {
      setLoading(false);
    }
  }, [on, date, scheduleId]);

  useEffect(() => {
    setList([]);
    load();
  }, [load]);

  if (!on || list.length === 0) return null;

  const after = (msg: string, title = 'Done', appt?: CreatedAppointment) => {
    setPicked(null);
    Alert.alert(title, msg);
    load();
    onChanged?.(appt);
  };

  return (
    <>
      <TouchableOpacity
        style={st.bar}
        activeOpacity={0.8}
        onPress={() => setOpen(true)}
      >
        <Text allowFontScaling={false} style={st.barText}>
          {list.length} not confirmed for this session
        </Text>
        <Text allowFontScaling={false} style={st.barLink}>
          View
        </Text>
      </TouchableOpacity>

      <Sheet
        visible={open && !picked}
        title="Not confirmed"
        subtitle="Patients who will call on the day. Confirm to give the next token."
        onClose={() => setOpen(false)}
      >
        {loading && <ActivityIndicator color={colors.primary} />}
        {list.map(b => (
          <TouchableOpacity
            key={b.id}
            style={uiStyles.card}
            activeOpacity={0.8}
            onPress={() => setPicked(b)}
          >
            <Text allowFontScaling={false} style={uiStyles.sectionTitle}>
              {b.patient.name}
            </Text>
            <Text allowFontScaling={false} style={uiStyles.muted}>
              +91 {b.patient.phoneNumber}
              {b.callAttempts
                ? ` · ${b.callAttempts} call${b.callAttempts > 1 ? 's' : ''}${
                    b.lastCallResult
                      ? ` (${CALL_RESULT_LABELS[b.lastCallResult]})`
                      : ''
                  }${b.lastCalledAt ? ` ${timeAgo(b.lastCalledAt)}` : ''}`
                : ' · not called yet'}
            </Text>
            {b.note ? (
              <Text allowFontScaling={false} style={uiStyles.muted}>
                Note: {b.note}
              </Text>
            ) : null}
          </TouchableOpacity>
        ))}
      </Sheet>

      <UnconfirmedActionsSheet
        booking={picked}
        freeTokens={freeTokens}
        onClose={() => setPicked(null)}
        onChanged={msg => after(msg)}
        onConfirmed={appt =>
          after(
            `Token ${String(appt.tokenNumber).padStart(2, '0')} given to ${
              appt.patient?.name ?? 'the patient'
            }.`,
            'Token given',
            appt,
          )
        }
        onStale={msg => after(msg, 'Booking changed')}
      />
    </>
  );
};

const st = StyleSheet.create({
  bar: {
    marginHorizontal: SIZE(16),
    paddingVertical: SIZE(10),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(10),
    backgroundColor: '#FFF4E5',
    borderWidth: 1,
    borderColor: '#FEDF89',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  barText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: '#B54708',
    flex: 1,
  },
  barLink: {
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.primary,
  },
});

export default UnconfirmedQueueBar;
