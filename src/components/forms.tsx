// Form controls used by the doctor, schedule and settings screens.
// They sit inline (no nested Modal) so they work inside a Sheet on iOS.
import { ArrowDownIcon } from '../assets/icons';
import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { colors, fonts } from '../styles/theme';
import { SIZE } from '../themes/sizes';
import { FieldError, Label } from './ui';

interface Option {
  id: string;
  name: string;
}

// ─── Searchable multi-select (specialties, qualifications, people) ───────────
interface MultiSelectProps {
  label?: string;
  /** Red * after the label */
  required?: boolean;
  options: Option[];
  selected: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  /** How many matches to list under the search box */
  maxResults?: number;
}

export const MultiSelectField: React.FC<MultiSelectProps> = ({
  label,
  required,
  options,
  selected,
  onChange,
  placeholder = 'Search…',
  error,
  disabled,
  maxResults,
}) => {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const byId = useMemo(() => new Map(options.map(o => [o.id, o])), [options]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options
      .filter(o => !selected.includes(o.id))
      .filter(o => !q || o.name.toLowerCase().includes(q))
      .slice(0, maxResults ?? Infinity);
  }, [options, selected, query, maxResults]);

  return (
    <View style={s.field}>
      {label ? <Label required={required}>{label}</Label> : null}
      {/* Chosen items as chips, with the search box in the same field (like the web) */}
      <View
        style={[
          s.input,
          s.multiBox,
          !!error && s.inputError,
          disabled && s.multiBoxOff,
        ]}
      >
        {selected.map(id => (
          <View key={id} style={s.chip}>
            <Text allowFontScaling={false} style={s.chipText} numberOfLines={1}>
              {byId.get(id)?.name ?? '—'}
            </Text>
            {!disabled && (
              <TouchableOpacity
                onPress={() => onChange(selected.filter(x => x !== id))}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel={`Remove ${byId.get(id)?.name ?? ''}`}
              >
                <Text allowFontScaling={false} style={s.chipX}>
                  ✕
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
        {!disabled && (
          <TextInput
            allowFontScaling={false}
            style={s.multiInput}
            value={query}
            onChangeText={setQuery}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={selected.length ? '' : placeholder}
            placeholderTextColor={colors.placeholder}
            autoCorrect={false}
          />
        )}
      </View>
      {!disabled && (focused || query.length > 0) && (
        // Every match, in a list that scrolls inside the form (about 6 rows tall)
        <ScrollView
          style={[s.dropdown, s.dropdownScroll]}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator
        >
          {matches.length === 0 ? (
            <Text allowFontScaling={false} style={s.empty}>
              No results
            </Text>
          ) : (
            matches.map(o => (
              <TouchableOpacity
                key={o.id}
                style={s.option}
                onPress={() => {
                  onChange([...selected, o.id]);
                  setQuery('');
                }}
              >
                <Text allowFontScaling={false} style={s.optionText}>
                  {o.name}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}
      <FieldError message={error} />
    </View>
  );
};

// ─── Single select (opens a list in place) ───────────────────────────────────
interface SelectProps {
  label?: string;
  /** Red * after the label */
  required?: boolean;
  options: Option[];
  value: string | null | undefined;
  onChange: (id: string) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  /** Show a search box when the list is long */
  searchable?: boolean;
}

export const SelectField: React.FC<SelectProps> = ({
  label,
  required,
  options,
  value,
  onChange,
  placeholder = 'Select',
  error,
  disabled,
  searchable,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const current = options.find(o => o.id === value);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter(o => o.name.toLowerCase().includes(q)) : options;
  }, [options, query]);

  return (
    <View style={s.field}>
      {label ? <Label required={required}>{label}</Label> : null}
      <TouchableOpacity
        style={[
          s.input,
          s.selectBox,
          !!error && s.inputError,
          disabled && s.disabled,
        ]}
        onPress={() => setOpen(o => !o)}
        disabled={disabled}
        activeOpacity={0.8}
      >
        <Text
          allowFontScaling={false}
          style={[s.selectText, !current && { color: colors.placeholder }]}
          numberOfLines={1}
        >
          {current?.name ?? placeholder}
        </Text>
        <ArrowDownIcon
          width={SIZE(16)}
          height={SIZE(16)}
          color={colors.textSecondary}
          style={open ? s.caretOpen : undefined}
        />
      </TouchableOpacity>
      {open && (
        <View style={s.dropdown}>
          {searchable && (
            <TextInput
              allowFontScaling={false}
              style={[s.input, s.dropdownSearch]}
              value={query}
              onChangeText={setQuery}
              placeholder="Search…"
              placeholderTextColor={colors.placeholder}
              autoCorrect={false}
            />
          )}
          {/* Search stays on top; the options scroll under it */}
          <ScrollView
            style={s.dropdownScroll}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
          >
            {list.length === 0 ? (
              <Text allowFontScaling={false} style={s.empty}>
                No results
              </Text>
            ) : (
              list.map(o => (
                <TouchableOpacity
                  key={o.id}
                  style={[s.option, o.id === value && s.optionActive]}
                  onPress={() => {
                    onChange(o.id);
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  <Text
                    allowFontScaling={false}
                    style={[s.optionText, o.id === value && s.optionTextActive]}
                  >
                    {o.name}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      )}
      <FieldError message={error} />
    </View>
  );
};

// ─── Time (stored as HH:mm, 24 hour; shown and picked as 12 hour) ───────────────────────────────────────────────────
/** "0930" / "9:30" / "09:30" → "09:30"; null when not a valid time */
export const normalizeTime = (raw: string): string | null => {
  const m = raw.trim().match(/^(\d{1,2}):?(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
};

interface TimeFieldProps {
  label?: string;
  /** "HH:MM", 24 hour (what the server uses) */
  value: string;
  onChange: (t: string) => void;
  error?: string;
  /** Smaller box, for rows with several fields */
  compact?: boolean;
}

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const pad = (n: number) => String(n).padStart(2, '0');
/** "17:30" → { h: 5, m: 30, pm: true } */
const split12 = (v: string) => {
  const n = normalizeTime(v) ?? '09:00';
  const [H, M] = n.split(':').map(Number);
  return { h: H % 12 || 12, m: M, pm: H >= 12 };
};
const join24 = (h: number, m: number, pm: boolean) =>
  `${pad((h % 12) + (pm ? 12 : 0))}:${pad(m)}`;
export const label12 = (v: string) => {
  if (!normalizeTime(v)) return '';
  const { h, m, pm } = split12(v);
  return `${h}:${pad(m)} ${pm ? 'PM' : 'AM'}`;
};

// One scrolling column of choices in the time picker
const TimeCol: React.FC<{
  items: Array<{ key: string; text: string; on: boolean; pick: () => void }>;
}> = ({ items }) => (
  <ScrollView
    style={s.timeCol}
    contentContainerStyle={s.timeColContent}
    showsVerticalScrollIndicator={false}
  >
    {items.map(it => (
      <TouchableOpacity
        key={it.key}
        style={[s.timeOpt, it.on && s.timeOptOn]}
        onPress={it.pick}
      >
        <Text
          allowFontScaling={false}
          style={[s.timeOptText, it.on && s.timeOptTextOn]}
        >
          {it.text}
        </Text>
      </TouchableOpacity>
    ))}
  </ScrollView>
);

/** Tap to pick a time: hour, minute (5-minute steps) and AM/PM. Stores 24-hour "HH:MM". */
export const TimeField: React.FC<TimeFieldProps> = ({
  label,
  value,
  onChange,
  error,
  compact,
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(split12(value));
  const show = () => {
    const d = split12(value);
    // A minute off the 5-minute grid (e.g. 09:07) stays as it is
    setDraft(d);
    setOpen(true);
  };
  return (
    <View style={[s.field, s.flex]}>
      {label ? <Label>{label}</Label> : null}
      <TouchableOpacity
        style={[
          s.input,
          s.timeBtn,
          compact && s.timeBtnCompact,
          !!error && s.inputError,
        ]}
        onPress={show}
        activeOpacity={0.75}
      >
        <Text
          allowFontScaling={false}
          style={[
            s.timeBtnText,
            !normalizeTime(value) && { color: colors.placeholder },
          ]}
        >
          {label12(value) || 'Select'}
        </Text>
      </TouchableOpacity>
      <FieldError message={error} />
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <TouchableOpacity
          style={s.timeOverlay}
          activeOpacity={1}
          onPress={() => setOpen(false)}
        >
          <TouchableOpacity activeOpacity={1} style={s.timeBox}>
            <Text allowFontScaling={false} style={s.timeTitle}>
              {label ?? 'Time'}
            </Text>
            <Text allowFontScaling={false} style={s.timePreview}>
              {draft.h}:{pad(draft.m)} {draft.pm ? 'PM' : 'AM'}
            </Text>
            <View style={s.timeCols}>
              <TimeCol
                items={HOURS.map(h => ({
                  key: `h${h}`,
                  text: String(h),
                  on: draft.h === h,
                  pick: () => setDraft(d => ({ ...d, h })),
                }))}
              />
              <TimeCol
                items={[...new Set([...MINUTES, draft.m])]
                  .sort((x, y) => x - y)
                  .map(m => ({
                    key: `m${m}`,
                    text: pad(m),
                    on: draft.m === m,
                    pick: () => setDraft(d => ({ ...d, m })),
                  }))}
              />
              <View style={s.timeAmPm}>
                {[false, true].map(pm => (
                  <TouchableOpacity
                    key={String(pm)}
                    style={[s.timeOpt, draft.pm === pm && s.timeOptOn]}
                    onPress={() => setDraft(d => ({ ...d, pm }))}
                  >
                    <Text
                      allowFontScaling={false}
                      style={[
                        s.timeOptText,
                        draft.pm === pm && s.timeOptTextOn,
                      ]}
                    >
                      {pm ? 'PM' : 'AM'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={s.timeBtns}>
              <TouchableOpacity
                style={[s.timeAction, s.timeCancel]}
                onPress={() => setOpen(false)}
              >
                <Text allowFontScaling={false} style={s.timeCancelText}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.timeAction, s.timeDone]}
                onPress={() => {
                  onChange(join24(draft.h, draft.m, draft.pm));
                  setOpen(false);
                }}
              >
                <Text allowFontScaling={false} style={s.timeDoneText}>
                  Done
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

// ─── Switch row ──────────────────────────────────────────────────────────────
export const SwitchRow: React.FC<{
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}> = ({ label, hint, value, onChange, disabled }) => (
  <View style={s.switchRow}>
    <View style={s.flex}>
      <Text allowFontScaling={false} style={s.switchLabel}>
        {label}
      </Text>
      {hint ? (
        <Text allowFontScaling={false} style={s.switchHint}>
          {hint}
        </Text>
      ) : null}
    </View>
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      trackColor={{ true: colors.primary, false: '#D0D5DD' }}
      thumbColor={colors.white}
    />
  </View>
);

// ─── Segmented tabs ──────────────────────────────────────────────────────────
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={s.segment}>
      {options.map(o => {
        const active = o.value === value;
        return (
          <TouchableOpacity
            key={o.value}
            style={[s.segmentItem, active && s.segmentItemActive]}
            onPress={() => onChange(o.value)}
            activeOpacity={0.8}
          >
            <Text
              allowFontScaling={false}
              style={[s.segmentText, active && s.segmentTextActive]}
              numberOfLines={1}
            >
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  timeBtn: { justifyContent: 'center' },
  timeBtnCompact: { minHeight: SIZE(40), paddingHorizontal: SIZE(10) },
  timeBtnText: {
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  timeOverlay: {
    flex: 1,
    backgroundColor: 'rgba(16,24,40,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SIZE(24),
  },
  timeBox: {
    width: '100%',
    maxWidth: SIZE(340),
    backgroundColor: colors.white,
    borderRadius: SIZE(16),
    padding: SIZE(16),
  },
  timeTitle: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  timePreview: {
    fontSize: SIZE(26),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    textAlign: 'center',
    marginVertical: SIZE(8),
  },
  timeCols: { flexDirection: 'row', gap: SIZE(8), height: SIZE(220) },
  timeCol: { flex: 1, backgroundColor: '#F9FAFB', borderRadius: SIZE(10) },
  timeColContent: { padding: SIZE(4), gap: SIZE(2) },
  timeAmPm: {
    flex: 1,
    gap: SIZE(6),
    padding: SIZE(4),
    backgroundColor: '#F9FAFB',
    borderRadius: SIZE(10),
  },
  timeOpt: {
    paddingVertical: SIZE(9),
    borderRadius: SIZE(8),
    alignItems: 'center',
  },
  timeOptOn: { backgroundColor: colors.primary },
  timeOptText: {
    fontSize: SIZE(15),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  timeOptTextOn: { color: colors.white, fontFamily: fonts.bold },
  timeBtns: { flexDirection: 'row', gap: SIZE(10), marginTop: SIZE(14) },
  timeAction: {
    flex: 1,
    height: SIZE(42),
    borderRadius: SIZE(10),
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeCancel: { borderWidth: 1, borderColor: colors.border },
  timeCancelText: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
  },
  timeDone: { backgroundColor: colors.primary },
  timeDoneText: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
  flex: { flex: 1 },
  field: { gap: SIZE(6) },
  input: {
    minHeight: SIZE(44),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(10),
    backgroundColor: colors.inputBg,
    paddingHorizontal: SIZE(12),
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  inputError: { borderColor: colors.danger },
  disabled: { opacity: 0.6 },
  selectBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectText: {
    flex: 1,
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  caretOpen: { transform: [{ rotate: '180deg' }] },
  dropdown: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(10),
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  dropdownScroll: { maxHeight: SIZE(280), flexGrow: 0 },
  dropdownSearch: { margin: SIZE(8), minHeight: SIZE(38) },
  option: {
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(11),
    borderTopWidth: 1,
    borderTopColor: '#F2F4F7',
  },
  optionActive: { backgroundColor: colors.primaryLight },
  optionText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  optionTextActive: { color: colors.primary, fontFamily: fonts.semiBold },
  empty: {
    padding: SIZE(12),
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SIZE(6) },
  multiBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SIZE(6),
    paddingVertical: SIZE(6),
    paddingHorizontal: SIZE(8),
  },
  multiBoxOff: { opacity: 0.7 },
  multiInput: {
    flexGrow: 1,
    minWidth: SIZE(80),
    minHeight: SIZE(30),
    paddingVertical: 0,
    paddingHorizontal: SIZE(4),
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    backgroundColor: '#EAECF0',
    borderRadius: 999,
    paddingHorizontal: SIZE(10),
    paddingVertical: SIZE(5),
    maxWidth: '100%',
  },
  chipText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  chipX: { fontSize: SIZE(11), color: colors.textSecondary },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(12) },
  switchLabel: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  switchHint: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: '#F2F4F7',
    borderRadius: SIZE(10),
    padding: SIZE(3),
  },
  segmentItem: {
    flex: 1,
    paddingVertical: SIZE(8),
    borderRadius: SIZE(8),
    alignItems: 'center',
  },
  segmentItemActive: {
    backgroundColor: colors.white,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentText: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
  },
  segmentTextActive: { color: colors.textPrimary },
});
