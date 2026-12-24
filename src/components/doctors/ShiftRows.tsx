// Editable list of sessions (start, end, max tokens). Used by the weekly and
// one-date schedule sheets.
import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import Svg, { Path } from 'react-native-svg';
import { normalizeTime, TimeField } from '../forms';

export type ShiftRow = {
  id?: string;
  startTime: string;
  stopTime: string;
  tokenLimit: number;
};

/** "09:00:00" → "09:00" */
export const hm = (t: string) => t.slice(0, 5);
/** "09:00" → "09:00:00" */
export const hms = (t: string) => (t.length === 5 ? `${t}:00` : t);

export const to12h = (t: string) => {
  const [h, m] = t.slice(0, 5).split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${
    h >= 12 ? 'PM' : 'AM'
  }`;
};

/** Server messages carry "14:00:00"; show them as "2:00 PM" */
export const humanizeTimes = (msg: string) =>
  msg.replace(/\b(\d{2}:\d{2}):\d{2}\b/g, (_, x) => to12h(x));

/** First problem in the rows, or '' when they're fine. Also normalises the times in place. */
export const validateShifts = (
  rows: ShiftRow[],
): { rows: ShiftRow[]; error: string } => {
  const out: ShiftRow[] = [];
  for (const r of rows) {
    const start = normalizeTime(r.startTime);
    const stop = normalizeTime(r.stopTime);
    if (!start || !stop)
      return { rows, error: 'Pick a start and end time for every session.' };
    if (stop <= start)
      return {
        rows,
        error: `End time must be after start time (${to12h(start)}).`,
      };
    const limit = Number(r.tokenLimit);
    if (!Number.isInteger(limit) || limit < 1)
      return { rows, error: 'Max tokens must be at least 1.' };
    out.push({ ...r, startTime: start, stopTime: stop, tokenLimit: limit });
  }
  return { rows: out, error: '' };
};

interface Props {
  rows: ShiftRow[];
  onChange: (rows: ShiftRow[]) => void;
  defaultNew?: ShiftRow;
  emptyText?: string;
}

const ShiftRows: React.FC<Props> = ({
  rows,
  onChange,
  defaultNew = { startTime: '09:00', stopTime: '12:00', tokenLimit: 20 },
  emptyText = 'No sessions. Add one below.',
}) => {
  const update = (i: number, patch: Partial<ShiftRow>) =>
    onChange(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  return (
    <View style={st.wrap}>
      {rows.length === 0 && (
        <Text allowFontScaling={false} style={st.empty}>
          {emptyText}
        </Text>
      )}
      {rows.map((r, i) => (
        // One line per session: start – end, max tokens, remove
        <View key={r.id ?? `new-${i}`} style={st.row}>
          <TimeField
            compact
            value={r.startTime}
            onChange={v => update(i, { startTime: v })}
          />
          <Text allowFontScaling={false} style={st.dash}>
            –
          </Text>
          <TimeField
            compact
            value={r.stopTime}
            onChange={v => update(i, { stopTime: v })}
          />
          <View style={st.tokens}>
            <TextInput
              allowFontScaling={false}
              style={st.input}
              value={String(r.tokenLimit || '')}
              onChangeText={v =>
                update(i, { tokenLimit: Number(v.replace(/\D/g, '')) || 0 })
              }
              keyboardType="number-pad"
              maxLength={4}
              placeholder="0"
              placeholderTextColor={colors.placeholder}
            />
            <Text allowFontScaling={false} style={st.tokensLabel}>
              tokens
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => onChange(rows.filter((_, idx) => idx !== i))}
            style={st.remove}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Remove session"
          >
            <Svg
              width={SIZE(16)}
              height={SIZE(16)}
              viewBox="0 0 24 24"
              fill="none"
            >
              <Path
                d="M4 7h16M10 11v6M14 11v6M9 7V4.5h6V7"
                stroke={colors.danger}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Path
                d="M6 7l1 12.5A1.5 1.5 0 008.5 21h7a1.5 1.5 0 001.5-1.5L18 7"
                stroke={colors.danger}
                strokeWidth={1.8}
                strokeLinejoin="round"
              />
            </Svg>
          </TouchableOpacity>
        </View>
      ))}
      <TouchableOpacity onPress={() => onChange([...rows, { ...defaultNew }])}>
        <Text allowFontScaling={false} style={st.add}>
          + Add session
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: { gap: SIZE(8) },
  empty: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SIZE(6) },
  dash: { fontSize: SIZE(14), color: colors.textMuted },
  tokens: {
    flexDirection: 'row',
    alignItems: 'center',
    height: SIZE(40),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(10),
    backgroundColor: colors.inputBg,
    paddingHorizontal: SIZE(8),
  },
  input: {
    minWidth: SIZE(26),
    padding: 0,
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
    textAlign: 'right',
  },
  tokensLabel: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    marginLeft: SIZE(3),
  },
  remove: {
    width: SIZE(34),
    height: SIZE(34),
    borderRadius: SIZE(17),
    backgroundColor: '#FEF3F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
    paddingVertical: SIZE(2),
  },
});

export default ShiftRows;
