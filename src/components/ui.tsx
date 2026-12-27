// Small building blocks shared by the payment, cancel, reschedule, follow-up,
// edit-patient and leave forms.
import { ArrowDownIcon } from '../assets/icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type KeyboardTypeOptions,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../styles/theme';
import { SIZE } from '../themes/sizes';
import { ImageSourceHost } from './ImageSourcePicker';
import { MAX_SHEET_WIDTH, useLayout } from '../themes/layout';
import {
  formatDisplayDate,
  isISODate,
  parseISODate,
  toISODate,
} from '../utils/format';

// ─── Bottom sheet ─────────────────────────────────────────────────────────────
interface SheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Draw on the page instead of a pop-up: true = a titled card, 'page' = plain (the screen's header has the title) */
  inline?: boolean | 'page';
}

export const Sheet: React.FC<SheetProps> = ({
  visible,
  title,
  subtitle,
  onClose,
  children,
  footer,
  inline,
}) => {
  const insets = useSafeAreaInsets();
  // Tablets: a centred card (form-sheet style) instead of a bottom sheet
  const { isWide: centered } = useLayout();
  const bottomGap = centered ? SIZE(14) : Math.max(insets.bottom, SIZE(14));
  if (inline === 'page') {
    return (
      <View>
        {subtitle ? (
          <Text allowFontScaling={false} style={[s.subtitle, s.pageSubtitle]}>
            {subtitle}
          </Text>
        ) : null}
        <View style={s.pageBody}>{children}</View>
        {footer ? <View style={s.pageFooter}>{footer}</View> : null}
      </View>
    );
  }
  if (inline) {
    return (
      <View style={s.inlineCard}>
        <View style={[s.header, s.inlineHeader]}>
          <View style={s.flex}>
            <Text allowFontScaling={false} style={s.title} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text
                allowFontScaling={false}
                style={s.subtitle}
                numberOfLines={2}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={s.bodyContent}>{children}</View>
        {footer ? (
          <View style={[s.footer, s.inlineFooter]}>{footer}</View>
        ) : null}
      </View>
    );
  }
  return (
    <Modal
      visible={visible}
      transparent
      animationType={centered ? 'fade' : 'slide'}
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[s.overlay, centered && s.overlayCentered]}>
        <TouchableOpacity
          style={s.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[s.sheetWrap, centered && s.sheetWrapCentered]}
        >
          <View style={[s.sheet, centered && s.sheetCentered]}>
            {!centered && <View style={s.handle} />}
            <View style={s.header}>
              <View style={s.flex}>
                <Text
                  allowFontScaling={false}
                  style={s.title}
                  numberOfLines={1}
                >
                  {title}
                </Text>
                {subtitle ? (
                  <Text
                    allowFontScaling={false}
                    style={s.subtitle}
                    numberOfLines={2}
                  >
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                onPress={onClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text allowFontScaling={false} style={s.close}>
                  ✕
                </Text>
              </TouchableOpacity>
            </View>
            <ScrollView
              style={s.body}
              contentContainerStyle={s.bodyContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
            {footer ? (
              <View
                style={[s.footer, { paddingBottom: bottomGap }]}
              >
                {footer}
              </View>
            ) : (
              <View style={{ height: bottomGap }} />
            )}
          </View>
        </KeyboardAvoidingView>
        {/* Photo source chooser for pickers inside this sheet (shows above it) */}
        <ImageSourceHost />
      </View>
    </Modal>
  );
};

// ─── Buttons ──────────────────────────────────────────────────────────────────
interface ActionButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'outline';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

export const ActionButton: React.FC<ActionButtonProps> = ({
  label,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
}) => {
  const isDisabled = disabled || loading;
  const v = BUTTON_VARIANTS[variant];
  return (
    <TouchableOpacity
      style={[
        s.btn,
        { backgroundColor: v.bg, borderColor: v.border },
        isDisabled && s.btnDisabled,
        style,
      ]}
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.8}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.text} />
      ) : (
        <Text allowFontScaling={false} style={[s.btnText, { color: v.text }]}>
          {label}
        </Text>
      )}
    </TouchableOpacity>
  );
};

const BUTTON_VARIANTS = {
  primary: { bg: colors.primary, border: colors.primary, text: colors.white },
  secondary: {
    bg: colors.primaryLight,
    border: colors.primaryLight,
    text: colors.primary,
  },
  danger: { bg: colors.danger, border: colors.danger, text: colors.white },
  outline: {
    bg: colors.white,
    border: colors.border,
    text: colors.textPrimary,
  },
};

// ─── Chips (single choice) ────────────────────────────────────────────────────
interface ChipsProps<T extends string> {
  options: Array<{ value: T; label: string; disabled?: boolean }>;
  value: T | null | undefined;
  onChange: (v: T) => void;
  /** false = one line (put it in a horizontal ScrollView) */
  wrap?: boolean;
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
  wrap = true,
}: ChipsProps<T>) {
  return (
    <View style={[s.chips, !wrap && s.chipsNoWrap]}>
      {options.map(o => {
        const active = o.value === value;
        return (
          <TouchableOpacity
            key={o.value}
            style={[
              s.chip,
              active && s.chipActive,
              o.disabled && s.btnDisabled,
            ]}
            onPress={() => onChange(o.value)}
            disabled={o.disabled}
            activeOpacity={0.75}
          >
            <Text
              allowFontScaling={false}
              style={[s.chipText, active && s.chipTextActive]}
            >
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ─── Labels, fields, messages ─────────────────────────────────────────────────
export const Label: React.FC<{
  children: React.ReactNode;
  optional?: boolean;
  required?: boolean;
}> = ({ children, optional, required }) => (
  <Text allowFontScaling={false} style={s.label}>
    {children}
    {required ? <Text style={s.required}> *</Text> : null}
    {optional ? <Text style={s.optional}> (optional)</Text> : null}
  </Text>
);

interface FieldProps {
  label?: string;
  optional?: boolean;
  /** Red * after the label */
  required?: boolean;
  /** Fixed text inside the box on the left, e.g. +91 */
  prefix?: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  error?: string;
  hint?: string;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  maxLength?: number;
  editable?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}

export const Field: React.FC<FieldProps> = ({
  label,
  optional,
  required,
  prefix,
  error,
  hint,
  multiline,
  editable = true,
  ...rest
}) => (
  <View style={s.field}>
    {label ? (
      <Label optional={optional} required={required}>
        {label}
      </Label>
    ) : null}
    {prefix ? (
      <View
        style={[
          s.input,
          s.prefixBox,
          !!error && s.inputError,
          !editable && s.inputDisabled,
        ]}
      >
        <Text allowFontScaling={false} style={s.prefixText}>
          {prefix}
        </Text>
        <TextInput
          allowFontScaling={false}
          style={s.prefixInput}
          placeholderTextColor={colors.placeholder}
          editable={editable}
          {...rest}
        />
      </View>
    ) : (
      <TextInput
        allowFontScaling={false}
        style={[
          s.input,
          multiline && s.inputMulti,
          !!error && s.inputError,
          !editable && s.inputDisabled,
        ]}
        placeholderTextColor={colors.placeholder}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        editable={editable}
        {...rest}
      />
    )}
    {error ? (
      <FieldError message={error} />
    ) : hint ? (
      <Text allowFontScaling={false} style={s.hint}>
        {hint}
      </Text>
    ) : null}
  </View>
);

export const FieldError: React.FC<{ message?: string }> = ({ message }) =>
  message ? (
    <Text allowFontScaling={false} style={s.fieldError}>
      {message}
    </Text>
  ) : null;

export const ErrorBanner: React.FC<{ message?: string }> = ({ message }) =>
  message ? (
    <View style={s.errorBanner}>
      <Text allowFontScaling={false} style={s.errorBannerText}>
        {message}
      </Text>
    </View>
  ) : null;

export const InfoBanner: React.FC<{
  message: string;
  tone?: 'info' | 'warning' | 'success';
}> = ({ message, tone = 'info' }) => {
  const t = BANNER_TONES[tone];
  return (
    <View
      style={[s.infoBanner, { backgroundColor: t.bg, borderColor: t.border }]}
    >
      <Text
        allowFontScaling={false}
        style={[s.infoBannerText, { color: t.text }]}
      >
        {message}
      </Text>
    </View>
  );
};

const BANNER_TONES = {
  info: { bg: '#EFF8FF', border: '#B2DDFF', text: '#175CD3' },
  warning: { bg: '#FFFAEB', border: '#FEDF89', text: '#B54708' },
  success: { bg: '#ECFDF3', border: '#ABEFC6', text: '#027A48' },
};

export const Pill: React.FC<{ label: string; bg: string; text: string }> = ({
  label,
  bg,
  text,
}) => (
  <View style={[s.pill, { backgroundColor: bg }]}>
    <Text allowFontScaling={false} style={[s.pillText, { color: text }]}>
      {label}
    </Text>
  </View>
);

// ─── Date field with an inline month calendar ─────────────────────────────────
// Inline (not a second Modal) so it works inside a Sheet on iOS.
interface DateFieldProps {
  label?: string;
  value: string; // YYYY-MM-DD or ''
  onChange: (iso: string) => void;
  minDate?: string;
  maxDate?: string;
  error?: string;
  placeholder?: string;
  /** Internal: render only the box ('button') or only the calendar ('calendar'). Used by DateRangeField. */
  part?: 'button' | 'calendar';
  /** part='button': caret up / highlighted */
  active?: boolean;
  onPressButton?: () => void;
  /** part='calendar': called after a day is picked */
  onPicked?: () => void;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const pad2 = (n: number) => String(n).padStart(2, '0');
// Last day of a month as YYYY-MM-DD (for min / max checks)
const monthEndISO = (y: number, m: number) =>
  `${y}-${pad2(m + 1)}-${pad2(new Date(y, m + 1, 0).getDate())}`;

export const DateField: React.FC<DateFieldProps> = ({
  label,
  value,
  onChange,
  minDate,
  maxDate,
  error,
  placeholder = 'Select a date',
  part,
  active,
  onPressButton,
  onPicked,
}) => {
  const [openState, setOpen] = useState(false);
  const open =
    part === 'calendar' ? true : part === 'button' ? !!active : openState;
  const initial = parseISODate(value) ?? parseISODate(minDate) ?? new Date();
  const [month, setMonth] = useState(
    new Date(initial.getFullYear(), initial.getMonth(), 1),
  );
  // Tap the title: days → months → years, to jump far quickly
  const [view, setView] = useState<'days' | 'months' | 'years'>('days');
  const year = month.getFullYear();
  const yearStart = year - (year % 12); // 12 years per page
  const monthOut = (y: number, m: number) =>
    (!!minDate && monthEndISO(y, m) < minDate) ||
    (!!maxDate && `${y}-${pad2(m + 1)}-01` > maxDate);
  const yearOut = (y: number) =>
    (!!minDate && `${y}-12-31` < minDate) ||
    (!!maxDate && `${y}-01-01` > maxDate);
  const step = (dir: 1 | -1) =>
    setMonth(m =>
      view === 'days'
        ? new Date(m.getFullYear(), m.getMonth() + dir, 1)
        : new Date(
            m.getFullYear() + dir * (view === 'years' ? 12 : 1),
            m.getMonth(),
            1,
          ),
    );
  const title =
    view === 'days'
      ? month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : view === 'months'
      ? String(year)
      : `${yearStart} – ${yearStart + 11}`;
  const selMonth = isISODate(value) ? value.slice(0, 7) : '';
  const todayIso = toISODate(new Date());

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const days = new Date(
      month.getFullYear(),
      month.getMonth() + 1,
      0,
    ).getDate();
    const list: Array<string | null> = Array(first.getDay()).fill(null);
    for (let d = 1; d <= days; d++) {
      list.push(toISODate(new Date(month.getFullYear(), month.getMonth(), d)));
    }
    while (list.length % 7) list.push(null);
    return list;
  }, [month]);

  const isDisabled = (iso: string) =>
    (!!minDate && iso < minDate) || (!!maxDate && iso > maxDate);

  return (
    <View style={s.field}>
      {label && part !== 'calendar' ? <Label>{label}</Label> : null}
      {part !== 'calendar' && (
        <TouchableOpacity
          style={[
            s.input,
            s.dateInput,
            !!error && s.inputError,
            part === 'button' && active && s.dateInputActive,
          ]}
          onPress={() => {
            if (part === 'button') {
              onPressButton?.();
              return;
            }
            setOpen(o => !o);
            setView('days');
            const d = parseISODate(value);
            if (d) setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
          }}
          activeOpacity={0.8}
        >
          <Text
            allowFontScaling={false}
            style={[
              s.dateText,
              !isISODate(value) && { color: colors.placeholder },
            ]}
          >
            {isISODate(value) ? formatDisplayDate(value) : placeholder}
          </Text>
          <ArrowDownIcon
            width={SIZE(16)}
            height={SIZE(16)}
            color={colors.textSecondary}
            style={open ? s.caretOpen : undefined}
          />
        </TouchableOpacity>
      )}
      {open && part !== 'button' && (
        <View style={s.calendar}>
          <View style={s.calHeader}>
            <TouchableOpacity
              onPress={() => step(-1)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text allowFontScaling={false} style={s.calNav}>
                ‹
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.calTitleBtn}
              disabled={view === 'years'}
              onPress={() => setView(v => (v === 'days' ? 'months' : 'years'))}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel={
                view === 'days' ? 'Choose month and year' : 'Choose year'
              }
            >
              <Text allowFontScaling={false} style={s.calTitle}>
                {title}
              </Text>
              {view !== 'years' && (
                <ArrowDownIcon
                  width={SIZE(14)}
                  height={SIZE(14)}
                  color={colors.textSecondary}
                />
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => step(1)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text allowFontScaling={false} style={s.calNav}>
                ›
              </Text>
            </TouchableOpacity>
          </View>
          {view === 'months' && (
            <View style={s.calPickGrid}>
              {MONTHS_SHORT.map((name, m) => {
                const out = monthOut(year, m);
                const selected = selMonth === `${year}-${pad2(m + 1)}`;
                const current =
                  todayIso.slice(0, 7) === `${year}-${pad2(m + 1)}`;
                return (
                  <TouchableOpacity
                    key={name}
                    style={s.calPickCell}
                    disabled={out}
                    onPress={() => {
                      setMonth(new Date(year, m, 1));
                      setView('days');
                    }}
                  >
                    <View
                      style={[
                        s.calPickPill,
                        current && !selected && s.calDotToday,
                        selected && s.calDotSelected,
                      ]}
                    >
                      <Text
                        allowFontScaling={false}
                        style={[
                          s.calDay,
                          out && s.calDayDisabled,
                          current && !selected && s.calDayToday,
                          selected && s.calDaySelected,
                        ]}
                      >
                        {name}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
          {view === 'years' && (
            <View style={s.calPickGrid}>
              {Array.from({ length: 12 }, (_, i) => yearStart + i).map(y => {
                const out = yearOut(y);
                const selected = selMonth.slice(0, 4) === String(y);
                const current = todayIso.slice(0, 4) === String(y);
                return (
                  <TouchableOpacity
                    key={y}
                    style={s.calPickCell}
                    disabled={out}
                    onPress={() => {
                      setMonth(new Date(y, month.getMonth(), 1));
                      setView('months');
                    }}
                  >
                    <View
                      style={[
                        s.calPickPill,
                        current && !selected && s.calDotToday,
                        selected && s.calDotSelected,
                      ]}
                    >
                      <Text
                        allowFontScaling={false}
                        style={[
                          s.calDay,
                          out && s.calDayDisabled,
                          current && !selected && s.calDayToday,
                          selected && s.calDaySelected,
                        ]}
                      >
                        {y}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
          {view === 'days' && (
            <>
              <View style={s.calRow}>
                {WEEKDAYS.map((w, i) => (
                  <Text key={i} allowFontScaling={false} style={s.calWeekday}>
                    {w}
                  </Text>
                ))}
              </View>
              {/* One row per week: 7 equal cells, so no day wraps onto the next line */}
              {Array.from({ length: cells.length / 7 }, (_, w) => (
                <View key={w} style={s.calRow}>
                  {cells.slice(w * 7, w * 7 + 7).map((iso, i) => {
                    if (!iso) return <View key={i} style={s.calCell} />;
                    const disabled = isDisabled(iso);
                    const selected = iso === value;
                    const today = iso === toISODate(new Date());
                    return (
                      <TouchableOpacity
                        key={i}
                        style={s.calCell}
                        disabled={disabled}
                        onPress={() => {
                          onChange(iso);
                          setOpen(false);
                          onPicked?.();
                        }}
                      >
                        <View
                          style={[
                            s.calDot,
                            today && !selected && s.calDotToday,
                            selected && s.calDotSelected,
                          ]}
                        >
                          <Text
                            allowFontScaling={false}
                            style={[
                              s.calDay,
                              disabled && s.calDayDisabled,
                              today && !selected && s.calDayToday,
                              selected && s.calDaySelected,
                            ]}
                          >
                            {Number(iso.slice(8))}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </>
          )}
        </View>
      )}
      <FieldError message={error} />
    </View>
  );
};

// ─── From / To on one line, one full-width calendar below ─────────────────────
interface DateRangeFieldProps {
  from: string;
  to: string;
  onChangeFrom: (iso: string) => void;
  onChangeTo: (iso: string) => void;
  fromLabel?: string;
  toLabel?: string;
  minDate?: string;
  maxDate?: string;
}

export const DateRangeField: React.FC<DateRangeFieldProps> = ({
  from,
  to,
  onChangeFrom,
  onChangeTo,
  fromLabel = 'From',
  toLabel = 'To',
  minDate,
  maxDate,
}) => {
  const [editing, setEditing] = useState<'from' | 'to' | null>(null);
  const toggle = (w: 'from' | 'to') => setEditing(e => (e === w ? null : w));
  return (
    <View>
      <View style={s.rangeRow}>
        <View style={s.flex}>
          <DateField
            part="button"
            label={fromLabel}
            value={from}
            onChange={onChangeFrom}
            active={editing === 'from'}
            onPressButton={() => toggle('from')}
          />
        </View>
        <View style={s.flex}>
          <DateField
            part="button"
            label={toLabel}
            value={to}
            onChange={onChangeTo}
            active={editing === 'to'}
            onPressButton={() => toggle('to')}
          />
        </View>
      </View>
      {editing && (
        <DateField
          key={editing}
          part="calendar"
          value={editing === 'from' ? from : to}
          onChange={editing === 'from' ? onChangeFrom : onChangeTo}
          minDate={editing === 'to' ? from || minDate : minDate}
          maxDate={maxDate}
          // Picking From moves straight on to To
          onPicked={() => setEditing(e => (e === 'from' ? 'to' : null))}
        />
      )}
    </View>
  );
};

// ─── Screen-level states ──────────────────────────────────────────────────────
export const Centered: React.FC<{ children?: React.ReactNode }> = ({
  children,
}) => (
  <View style={s.centered}>
    {children ?? <ActivityIndicator size="large" color={colors.primary} />}
  </View>
);

export const EmptyState: React.FC<{ title: string; subtitle?: string }> = ({
  title,
  subtitle,
}) => (
  <View style={s.centered}>
    <Text allowFontScaling={false} style={s.emptyTitle}>
      {title}
    </Text>
    {subtitle ? (
      <Text allowFontScaling={false} style={s.emptySubtitle}>
        {subtitle}
      </Text>
    ) : null}
  </View>
);

export const uiStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SIZE(10) },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flex1: { flex: 1 },
  card: {
    backgroundColor: colors.white,
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(14),
  },
  sectionTitle: {
    fontSize: SIZE(15),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  muted: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  body: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  divider: { height: 1, backgroundColor: '#EAECF0', marginVertical: SIZE(10) },
});

const s = StyleSheet.create({
  flex: { flex: 1 },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(16,24,40,0.45)',
  },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheetWrap: { width: '100%', maxWidth: MAX_SHEET_WIDTH, alignSelf: 'center', maxHeight: '92%' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: SIZE(20),
    borderTopRightRadius: SIZE(20),
    maxHeight: '100%',
  },
  overlayCentered: { justifyContent: 'center', padding: SIZE(24) },
  sheetWrapCentered: { maxHeight: '88%' },
  sheetCentered: { borderRadius: SIZE(20), overflow: 'hidden', paddingTop: SIZE(6) },
  handle: {
    alignSelf: 'center',
    width: SIZE(40),
    height: SIZE(4),
    borderRadius: 2,
    backgroundColor: '#D0D5DD',
    marginTop: SIZE(8),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: SIZE(18),
    paddingTop: SIZE(12),
    paddingBottom: SIZE(10),
    borderBottomWidth: 1,
    borderBottomColor: '#F2F4F7',
    gap: SIZE(12),
  },
  title: {
    fontSize: SIZE(17),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  close: { fontSize: SIZE(16), color: colors.textMuted, paddingTop: SIZE(2) },
  body: { flexGrow: 0 },
  bodyContent: {
    paddingHorizontal: SIZE(18),
    paddingTop: SIZE(14),
    paddingBottom: SIZE(8),
    gap: SIZE(14),
  },
  inlineCard: {
    backgroundColor: colors.white,
    borderRadius: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
    overflow: 'hidden',
  },
  inlineHeader: { paddingTop: SIZE(14) },
  pageSubtitle: { marginBottom: SIZE(12) },
  pageBody: { gap: SIZE(14) },
  pageFooter: { flexDirection: 'row', gap: SIZE(10), marginTop: SIZE(18) },
  inlineFooter: { paddingBottom: SIZE(14) },
  footer: {
    paddingHorizontal: SIZE(18),
    paddingTop: SIZE(12),
    borderTopWidth: 1,
    borderTopColor: '#F2F4F7',
    flexDirection: 'row',
    gap: SIZE(10),
  },
  btn: {
    flex: 1,
    minHeight: SIZE(46),
    borderRadius: SIZE(10),
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SIZE(12),
  },
  btnDisabled: { opacity: 0.5 },
  btnText: { fontSize: SIZE(14), fontFamily: fonts.semiBold },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SIZE(8) },
  chipsNoWrap: { flexWrap: 'nowrap' },
  chip: {
    paddingVertical: SIZE(8),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipActive: { borderColor: colors.primary, backgroundColor: '#E9F2FF' },
  chipText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  chipTextActive: { color: colors.primary, fontFamily: fonts.semiBold },
  label: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
    marginBottom: SIZE(6),
  },
  optional: { fontFamily: fonts.regular, color: colors.textMuted },
  required: { color: '#F04438' },
  statusFill: { position: 'absolute', top: 0, left: 0, right: 0 },
  prefixBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 0,
  },
  prefixText: {
    paddingHorizontal: SIZE(12),
    alignSelf: 'stretch',
    textAlignVertical: 'center',
    lineHeight: SIZE(42),
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  prefixInput: {
    flex: 1,
    paddingHorizontal: SIZE(12),
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  field: {},
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(10),
    backgroundColor: colors.inputBg,
    paddingHorizontal: SIZE(12),
    minHeight: SIZE(44),
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  inputMulti: { minHeight: SIZE(80), paddingTop: SIZE(10) },
  inputError: { borderColor: colors.danger },
  inputDisabled: { color: colors.textMuted, backgroundColor: '#F2F4F7' },
  hint: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    marginTop: SIZE(4),
  },
  fieldError: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.danger,
    marginTop: SIZE(4),
  },
  errorBanner: {
    backgroundColor: '#FEF3F2',
    borderWidth: 1,
    borderColor: '#FECDCA',
    borderRadius: SIZE(10),
    padding: SIZE(10),
  },
  errorBannerText: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: '#B42318',
  },
  infoBanner: { borderWidth: 1, borderRadius: SIZE(10), padding: SIZE(10) },
  infoBannerText: { fontSize: SIZE(13), fontFamily: fonts.medium },
  pill: {
    paddingVertical: SIZE(3),
    paddingHorizontal: SIZE(8),
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  pillText: { fontSize: SIZE(11), fontFamily: fonts.semiBold },
  dateInput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateText: {
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  caretOpen: { transform: [{ rotate: '180deg' }] },
  dateInputActive: { borderColor: colors.primary },
  rangeRow: { flexDirection: 'row', gap: SIZE(10) },
  calendar: {
    marginTop: SIZE(8),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(12),
    padding: SIZE(10),
    backgroundColor: colors.white,
  },
  calHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SIZE(6),
  },
  calNav: {
    fontSize: SIZE(22),
    color: colors.primary,
    paddingHorizontal: SIZE(8),
  },
  calTitle: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  calTitleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
    paddingVertical: SIZE(4),
    paddingHorizontal: SIZE(10),
    borderRadius: SIZE(8),
    backgroundColor: colors.inputBg,
  },
  calPickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingVertical: SIZE(4),
  },
  // 3 per row: a third of the width minus a hair, so rounding never wraps
  calPickCell: {
    width: '33.33%',
    height: SIZE(52),
    alignItems: 'center',
    justifyContent: 'center',
  },
  calPickPill: {
    minWidth: SIZE(72),
    height: SIZE(38),
    borderRadius: SIZE(19),
    paddingHorizontal: SIZE(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  calRow: { flexDirection: 'row' },
  calWeekday: {
    flex: 1,
    textAlign: 'center',
    fontSize: SIZE(11),
    fontFamily: fonts.semiBold,
    color: colors.textMuted,
    paddingVertical: SIZE(4),
  },
  calCell: {
    flex: 1,
    height: SIZE(40),
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Fixed size so it's always a true circle (calendars are full width now)
  calDot: {
    width: SIZE(34),
    height: SIZE(34),
    borderRadius: SIZE(17),
    alignItems: 'center',
    justifyContent: 'center',
  },
  calDotToday: { borderWidth: 1, borderColor: colors.primary },
  calDotSelected: { backgroundColor: colors.primary },
  calDay: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  calDayDisabled: { color: '#D0D5DD' },
  calDayToday: { color: colors.primary, fontFamily: fonts.semiBold },
  calDaySelected: { color: colors.white, fontFamily: fonts.bold },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SIZE(24),
  },
  emptyTitle: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: SIZE(4),
  },
});

// ─── Status bar strip ─────────────────────────────────────────────────────────
// Paints the area behind the status bar (the top safe-area padding) so it joins
// the screen's header. Put it first inside a SafeAreaView with the 'top' edge.
export const StatusBarFill: React.FC<{ color?: string }> = ({
  color = colors.white,
}) => {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="none"
      style={[s.statusFill, { height: insets.top, backgroundColor: color }]}
    />
  );
};
