import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { Chips, FieldError, Label, uiStyles } from '../ui';
import { useAppContext } from '../../context/AppContext';
import { getDoctorSchedule, parseApiError } from '../../services/api';
import type { DoctorSchedule } from '../../services/types';
import { colors } from '../../styles/theme';
import { formatTime12h, isISODate, todayISO } from '../../utils/format';

interface Props {
  doctorId?: string;
  date: string;
  value: string | null;
  onChange: (scheduleId: string | null) => void;
  error?: string;
}

const hasEnded = (s: DoctorSchedule, date: string) => {
  if (date !== todayISO()) return false;
  const [h, m] = s.stopTime.split(':').map(Number);
  const stop = new Date();
  stop.setHours(h, m, 0, 0);
  return new Date() > stop;
};

/** Lists a doctor's sessions on a date and lets the user pick one. */
const SchedulePicker: React.FC<Props> = ({ doctorId, date, value, onChange, error }) => {
  const { activeContext } = useAppContext();
  const clinicId = activeContext?.medicalCenter?.id;
  const [schedules, setSchedules] = useState<DoctorSchedule[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let alive = true;
    onChange(null);
    setSchedules([]);
    setLoadError('');
    if (!doctorId || !clinicId || !isISODate(date)) return;
    setLoading(true);
    getDoctorSchedule(doctorId, date, clinicId)
      .then(res => {
        if (!alive) return;
        const list = res.data ?? [];
        setSchedules(list);
        const first = list.find(s => s.remainingTokenCount > 0 && !hasEnded(s, date));
        if (first) onChange(first.id);
      })
      .catch(err => alive && setLoadError(parseApiError(err).message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [doctorId, clinicId, date]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <Label>Session</Label>
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : loadError ? (
        <FieldError message={loadError} />
      ) : schedules.length === 0 ? (
        <Text allowFontScaling={false} style={uiStyles.muted}>
          {isISODate(date) ? 'No sessions on this date.' : 'Pick a date first.'}
        </Text>
      ) : (
        <Chips
          options={schedules.map(s => {
            const ended = hasEnded(s, date);
            const full = s.remainingTokenCount <= 0;
            return {
              value: s.id,
              label: `${formatTime12h(s.startTime)} – ${formatTime12h(s.stopTime)}${
                ended ? ' · ended' : full ? ' · full' : ` · ${s.remainingTokenCount} left`
              }`,
              disabled: ended || full,
            };
          })}
          value={value}
          onChange={onChange}
        />
      )}
      <FieldError message={error} />
    </>
  );
};

export default SchedulePicker;
