// "Modify schedule": a doctor's regular weekly sessions. Builds the diff
// (toAdd / toUpdate / toRemove) like the web ModifyScheduleModal; the caller saves it.
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { parseApiError } from '../../services/api';
import type { UpdateScheduleRequest } from '../../services/types';
import { colors } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { SwitchRow } from '../forms';
import { ActionButton, ErrorBanner, InfoBanner, Sheet } from '../ui';
import ShiftRows, {
  hm,
  humanizeTimes,
  validateShifts,
  type ShiftRow,
} from './ShiftRows';

export const WEEK_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export type WeeklyScheduleRow = {
  id: string;
  dayOfWeek: string;
  startTime: string;
  stopTime: string;
  tokenLimit: number;
};

interface Props {
  visible: boolean;
  schedules: WeeklyScheduleRow[];
  /** Throw to show the error in the sheet */
  onSave: (body: UpdateScheduleRequest) => Promise<void>;
  onClose: () => void;
  /** e.g. 'Wednesday': shown first */
  focusDay?: string;
  subtitle?: string;
}

const build = (schedules: WeeklyScheduleRow[]) => ({
  shifts: Object.fromEntries(
    WEEK_DAYS.map(day => [
      day,
      schedules
        .filter(s => s.dayOfWeek.toLowerCase() === day.toLowerCase())
        .map(s => ({
          id: s.id,
          startTime: hm(s.startTime),
          stopTime: hm(s.stopTime),
          tokenLimit: s.tokenLimit,
        })),
    ]),
  ) as Record<string, ShiftRow[]>,
  toggles: Object.fromEntries(
    WEEK_DAYS.map(day => [
      day,
      schedules.some(s => s.dayOfWeek.toLowerCase() === day.toLowerCase()),
    ]),
  ) as Record<string, boolean>,
});

const WeeklyScheduleSheet: React.FC<Props> = ({
  visible,
  schedules,
  onSave,
  onClose,
  focusDay,
  subtitle,
}) => {
  const [shifts, setShifts] = useState<Record<string, ShiftRow[]>>({});
  const [toggles, setToggles] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    const b = build(schedules);
    setShifts(b.shifts);
    setToggles(b.toggles);
    setError('');
  }, [visible, schedules]);

  const days = focusDay
    ? [focusDay, ...WEEK_DAYS.filter(d => d !== focusDay)]
    : WEEK_DAYS;

  const save = async () => {
    const toAdd: UpdateScheduleRequest['toAdd'] = [];
    const toUpdate: UpdateScheduleRequest['toUpdate'] = [];
    const kept = new Set<string>();
    for (const day of WEEK_DAYS) {
      if (!toggles[day]) continue;
      const v = validateShifts(shifts[day] ?? []);
      if (v.error) {
        setError(`${day}: ${v.error}`);
        return;
      }
      v.rows.forEach(s => {
        const startTime = `${s.startTime}:00`;
        const stopTime = `${s.stopTime}:00`;
        if (s.id) {
          kept.add(s.id);
          toUpdate.push({
            id: s.id,
            startTime,
            stopTime,
            tokenLimit: s.tokenLimit,
          });
        } else {
          toAdd.push({
            dayOfWeek: day.toLowerCase(),
            startTime,
            stopTime,
            tokenLimit: s.tokenLimit,
          });
        }
      });
    }
    const toRemove = schedules.map(s => s.id).filter(id => !kept.has(id));
    setSaving(true);
    setError('');
    try {
      await onSave({ toAdd, toUpdate, toRemove, force: false });
    } catch (err) {
      setError(
        humanizeTimes(
          parseApiError(err, 'Failed to save schedule. Please try again.')
            .message,
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      title="Modify schedule"
      subtitle={subtitle}
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <ActionButton
            label="Cancel"
            variant="outline"
            onPress={onClose}
            disabled={saving}
          />
          <ActionButton label="Save" onPress={save} loading={saving} />
        </>
      }
    >
      <InfoBanner message="Changes apply to every week from now on." />
      {days.map(day => (
        <View key={day} style={[st.day, day === focusDay && st.dayFocus]}>
          <SwitchRow
            label={day}
            hint={
              toggles[day]
                ? `${shifts[day]?.length ?? 0} session${
                    shifts[day]?.length === 1 ? '' : 's'
                  }`
                : 'Off'
            }
            value={!!toggles[day]}
            onChange={on => {
              setToggles(p => ({ ...p, [day]: on }));
              if (on && !shifts[day]?.length)
                setShifts(p => ({
                  ...p,
                  [day]: [
                    { startTime: '09:00', stopTime: '17:00', tokenLimit: 20 },
                  ],
                }));
            }}
          />
          {toggles[day] && (
            <ShiftRows
              rows={shifts[day] ?? []}
              onChange={rows => {
                setShifts(p => ({ ...p, [day]: rows }));
                if (!rows.length) setToggles(p => ({ ...p, [day]: false }));
              }}
              defaultNew={{
                startTime: '09:00',
                stopTime: '17:00',
                tokenLimit: 20,
              }}
            />
          )}
        </View>
      ))}
      <ErrorBanner message={error} />
    </Sheet>
  );
};

const st = StyleSheet.create({
  // One card per day
  day: {
    gap: SIZE(8),
    paddingVertical: SIZE(8),
    paddingHorizontal: SIZE(12),
    borderWidth: 1,
    borderColor: '#EAECF0',
    borderRadius: SIZE(12),
    backgroundColor: colors.white,
  },
  dayFocus: { borderColor: colors.primary, backgroundColor: '#F5F9FF' },
});

export default WeeklyScheduleSheet;
