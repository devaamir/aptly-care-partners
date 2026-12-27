// Revenue analytics (switch `analytics`, payment roles). Same data and rules as
// the web Analytics page: a date range, grouped series, methods, busiest days,
// per-doctor and per-collector totals.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import { getDoctors, getRevenueAnalytics } from '../../services/api';
import type {
  AppointmentDoctor,
  PaymentMethod,
  RevenueAnalytics,
  RevenueGroupBy,
} from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { formatMoney, paymentMethodLabel, roleLabel } from '../../utils/format';
import { BarChart, ShareBars } from '../../components/charts/Charts';
import { Segmented, SelectField } from '../../components/forms';
import { MAX_CONTENT_WIDTH } from '../../themes/layout';
import {
  ActionButton,
  Chips,
  DateRangeField,
  EmptyState,
  ErrorBanner,
  uiStyles,
} from '../../components/ui';

const todayIST = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const monthStart = (d: string, back = 0) => {
  const x = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() - back);
  return x.toISOString().slice(0, 10);
};
const daysIn = (a: string, b: string) =>
  Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000,
  ) + 1;
const MAX_DAYS = 366;

const rangeText = (a: string, b: string) => {
  const withYear =
    a.slice(0, 4) !== b.slice(0, 4) || a.slice(0, 4) !== todayIST().slice(0, 4);
  const f = (d: string, o: Intl.DateTimeFormatOptions) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', {
      timeZone: 'UTC',
      ...o,
    });
  const yr = withYear ? { year: 'numeric' as const } : {};
  if (a === b) return f(a, { day: 'numeric', month: 'short', ...yr });
  if (a.slice(0, 7) === b.slice(0, 7))
    return `${f(a, { day: 'numeric' })}–${f(b, {
      day: 'numeric',
      month: 'short',
      ...yr,
    })}`;
  return `${f(a, { day: 'numeric', month: 'short' })} – ${f(b, {
    day: 'numeric',
    month: 'short',
    ...yr,
  })}`;
};

type Preset = 'today' | '7d' | 'month' | 'lastMonth' | '3m' | 'year' | 'custom';
const PRESETS: Array<{ value: Preset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: 'month', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: '3m', label: 'Last 3 months' },
  { value: 'year', label: 'This year' },
  { value: 'custom', label: 'Custom' },
];
const presetRange = (p: Exclude<Preset, 'custom'>): [string, string] => {
  const t = todayIST();
  switch (p) {
    case 'today':
      return [t, t];
    case '7d':
      return [addDays(t, -6), t];
    case 'month':
      return [monthStart(t), t];
    case 'lastMonth':
      return [monthStart(t, 1), addDays(monthStart(t), -1)];
    case '3m':
      return [monthStart(t, 2), t];
    case 'year':
      return [`${t.slice(0, 4)}-01-01`, t];
  }
};
const autoGroup = (days: number): RevenueGroupBy =>
  days <= 31 ? 'day' : days <= 120 ? 'week' : 'month';
const money = (n: number | null | undefined) =>
  n == null ? '—' : formatMoney(n);
const METHOD_COLOR: Record<PaymentMethod, string> = {
  cash: '#2E6BE6',
  upi: '#E8833A',
  card: '#8E5BD9',
};

const Compare: React.FC<{
  growth?: number | null;
  cur: number | null;
  prev: number | null;
  fmt: (n: number) => string;
}> = ({ growth, cur, prev, fmt }) => {
  if (!prev)
    return (
      <Text allowFontScaling={false} style={st.kpiSub}>
        {cur
          ? 'New · nothing in the previous period'
          : 'Nothing in either period'}
      </Text>
    );
  const g = growth ?? 0;
  return (
    <Text allowFontScaling={false} style={st.kpiSub}>
      <Text style={g > 0 ? st.up : g < 0 ? st.down : undefined}>
        {g > 0 ? '↑' : g < 0 ? '↓' : '→'} {Math.abs(g)}%
      </Text>{' '}
      vs {fmt(prev)}
    </Text>
  );
};

const Card: React.FC<{
  title: string;
  sub?: string;
  children: React.ReactNode;
}> = ({ title, sub, children }) => (
  <View style={st.card}>
    <Text allowFontScaling={false} style={st.cardTitle}>
      {title}
    </Text>
    {sub ? (
      <Text allowFontScaling={false} style={uiStyles.muted}>
        {sub}
      </Text>
    ) : null}
    <View style={st.cardBody}>{children}</View>
  </View>
);

const AnalyticsScreen: React.FC = () => {
  const { activeContext } = useAppContext();
  const { isOn } = useFeatures();
  const isDoctor = activeContext?.role?.toLowerCase() === 'doctor';
  const clinicId = activeContext?.medicalCenter?.id;
  const paymentsOn = isOn('payments');
  const refundsOn = isOn('payments.refunds');
  const creditsOn = isOn('payments.credits');

  const [preset, setPreset] = useState<Preset>('month');
  const [[startDate, endDate], setRange] = useState<[string, string]>(() =>
    presetRange('month'),
  );
  const [groupBy, setGroupBy] = useState<RevenueGroupBy>(() =>
    autoGroup(daysIn(...presetRange('month'))),
  );
  const [doctorId, setDoctorId] = useState('');
  const [doctors, setDoctors] = useState<AppointmentDoctor[]>([]);
  const [data, setData] = useState<RevenueAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const days = daysIn(startDate, endDate);
  const rangeError =
    startDate > endDate
      ? 'The start date is after the end date.'
      : days > MAX_DAYS
      ? `Pick at most ${MAX_DAYS} days.`
      : endDate > todayIST()
      ? "The end date can't be in the future."
      : null;

  useEffect(() => {
    if (isDoctor || !clinicId) return;
    getDoctors(clinicId)
      .then(r => r.success && setDoctors(r.data))
      .catch(() => {});
  }, [clinicId, isDoctor]);

  const load = (refresh = false) => {
    if (rangeError || !paymentsOn) return;
    const id = ++reqId.current;
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    getRevenueAnalytics({
      startDate,
      endDate,
      groupBy,
      doctorId: doctorId || undefined,
    })
      .then(r => {
        if (id === reqId.current && r.success) setData(r.data);
      })
      .catch(
        (err: {
          response?: { status?: number; data?: { message?: string } };
        }) => {
          if (id !== reqId.current) return;
          const status = err?.response?.status;
          setError(
            status === 403
              ? 'forbidden'
              : status === 400
              ? err.response?.data?.message ??
                'Please check your connection and try again.'
              : 'Please check your connection and try again.',
          );
        },
      )
      .finally(() => {
        if (id === reqId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [
    startDate,
    endDate,
    groupBy,
    doctorId,
    clinicId,
    paymentsOn,
  ]);

  const pickPreset = (p: Preset) => {
    setPreset(p);
    if (p === 'custom') return;
    const r = presetRange(p);
    setRange(r);
    setGroupBy(autoGroup(daysIn(...r)));
  };
  const setCustom = (which: 0 | 1, value: string) => {
    if (!value) return;
    const next: [string, string] =
      which === 0 ? [value, endDate] : [startDate, value];
    setRange(next);
    if (next[0] <= next[1]) setGroupBy(autoGroup(daysIn(...next)));
  };

  const t = data?.totals;
  const g = data?.growth ?? {};
  const empty = !!t && t.collected === 0 && t.refunded === 0;
  const methodTotal = useMemo(
    () => (data?.byMethod ?? []).reduce((n, m) => n + m.collected, 0),
    [data],
  );
  const weekdays = useMemo(
    () =>
      (data?.byWeekday ?? []).map(w => ({
        ...w,
        avg: w.days ? Math.round(w.net / w.days) : null,
      })),
    [data],
  );
  const weekdayMax = Math.max(0, ...weekdays.map(w => w.avg ?? 0));
  const busiest = weekdays.find(
    w => w.avg != null && w.avg === weekdayMax && weekdayMax > 0,
  );

  if (!paymentsOn)
    return (
      <SafeAreaView style={st.safe} edges={['bottom']}>
        <EmptyState
          title="Payments aren't enabled for this clinic"
          subtitle="Revenue analytics is built from payments recorded at the desk."
        />
      </SafeAreaView>
    );
  if (error === 'forbidden')
    return (
      <SafeAreaView style={st.safe} edges={['bottom']}>
        <EmptyState
          title="Revenue isn't available for your role"
          subtitle="Only roles that handle payments at this clinic can see revenue. Ask your clinic manager if you need access."
        />
      </SafeAreaView>
    );

  return (
    <SafeAreaView style={st.safe} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={st.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={colors.primary}
          />
        }
      >
        {/* One scrolling row of ranges, edge to edge */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={st.presetScroll}
          contentContainerStyle={st.presetRow}
        >
          <Chips
            options={PRESETS}
            value={preset}
            onChange={pickPreset}
            wrap={false}
          />
        </ScrollView>
        {/* From and To side by side; the calendar opens full width below */}
        {preset === 'custom' && (
          <DateRangeField
            from={startDate}
            to={endDate}
            onChangeFrom={v => setCustom(0, v)}
            onChangeTo={v => setCustom(1, v)}
          />
        )}
        <ErrorBanner message={rangeError ?? undefined} />
        {!isDoctor && doctors.length > 1 && (
          <SelectField
            options={[
              { id: '', name: 'All doctors' },
              ...doctors.map(d => ({ id: d.id, name: d.name })),
            ]}
            value={doctorId}
            onChange={setDoctorId}
            placeholder="All doctors"
          />
        )}
        <Segmented
          options={[
            { value: 'day', label: 'Daily' },
            { value: 'week', label: 'Weekly' },
            { value: 'month', label: 'Monthly' },
          ]}
          value={groupBy}
          onChange={setGroupBy}
        />
        {data && (
          <Text allowFontScaling={false} style={st.context}>
            {rangeText(data.range.startDate, data.range.endDate)}
            <Text style={uiStyles.muted}>
              {' '}
              · compared with{' '}
              {rangeText(
                data.previousRange.startDate,
                data.previousRange.endDate,
              )}
            </Text>
          </Text>
        )}

        {error ? (
          <View style={st.card}>
            <Text allowFontScaling={false} style={st.cardTitle}>
              Couldn't load revenue
            </Text>
            <Text allowFontScaling={false} style={uiStyles.muted}>
              {error}
            </Text>
            <ActionButton
              label="Try again"
              variant="outline"
              onPress={() => load()}
            />
          </View>
        ) : !data || !t ? (
          loading ? (
            <Text allowFontScaling={false} style={uiStyles.muted}>
              Loading…
            </Text>
          ) : null
        ) : (
          <View style={[st.body, loading && st.dim]}>
            {/* KPIs */}
            <View style={st.kpis}>
              <View style={[st.kpi, st.kpiHero]}>
                <Text allowFontScaling={false} style={st.kpiLabel}>
                  Net revenue
                </Text>
                <Text allowFontScaling={false} style={st.kpiValue}>
                  {money(t.net)}
                </Text>
                <Compare
                  growth={g.net}
                  cur={t.net}
                  prev={data.previous.net}
                  fmt={formatMoney}
                />
                <Text allowFontScaling={false} style={st.kpiSub}>
                  {formatMoney(t.collected)} collected
                  {t.refunded > 0
                    ? ` · ${formatMoney(t.refunded)} refunded`
                    : ''}
                </Text>
              </View>
              <View style={st.kpi}>
                <Text allowFontScaling={false} style={st.kpiLabel}>
                  Paid visits
                </Text>
                <Text allowFontScaling={false} style={st.kpiValue}>
                  {t.paidCount}
                </Text>
                <Compare
                  growth={g.paidCount}
                  cur={t.paidCount}
                  prev={data.previous.paidCount}
                  fmt={String}
                />
              </View>
              <View style={st.kpi}>
                <Text allowFontScaling={false} style={st.kpiLabel}>
                  Average per visit
                </Text>
                <Text allowFontScaling={false} style={st.kpiValue}>
                  {money(t.avgPerVisit)}
                </Text>
                {t.avgPerVisit != null ? (
                  <Compare
                    growth={g.avgPerVisit}
                    cur={t.avgPerVisit}
                    prev={data.previous.avgPerVisit}
                    fmt={formatMoney}
                  />
                ) : (
                  <Text allowFontScaling={false} style={st.kpiSub}>
                    No paid visits
                  </Text>
                )}
              </View>
              <View style={[st.kpi, t.pendingCount > 0 && st.kpiWarn]}>
                <Text allowFontScaling={false} style={st.kpiLabel}>
                  To collect
                </Text>
                <Text allowFontScaling={false} style={st.kpiValue}>
                  {t.pendingCount > 0
                    ? `~${formatMoney(t.pendingEstimate)}`
                    : '₹0'}
                </Text>
                <Text allowFontScaling={false} style={st.kpiSub}>
                  {t.pendingCount > 0
                    ? `${t.pendingCount} visit${
                        t.pendingCount === 1 ? '' : 's'
                      } seen but unpaid`
                    : 'Every visit is paid'}
                </Text>
              </View>
            </View>

            <Card
              title="Revenue over time"
              sub={`Net, ${
                groupBy === 'day'
                  ? 'per day'
                  : groupBy === 'week'
                  ? 'per week (Mon–Sun)'
                  : 'per month'
              }`}
            >
              {empty ? (
                <Text allowFontScaling={false} style={uiStyles.muted}>
                  No payments recorded in {data.range.label}.
                </Text>
              ) : (
                <BarChart
                  groups={data.series.map(s => [s.net])}
                  labels={data.series.map(s => s.label)}
                  seriesColors={['#2E6BE6']}
                  height={SIZE(180)}
                />
              )}
            </Card>

            <Card title="Payment methods" sub="Money collected">
              {methodTotal === 0 ? (
                <Text allowFontScaling={false} style={uiStyles.muted}>
                  No money collected.
                </Text>
              ) : (
                <ShareBars
                  rows={data.byMethod.map(m => ({
                    label: `${paymentMethodLabel(m.method)} · ${Math.round(
                      (m.collected / methodTotal) * 100,
                    )}% · ${m.count} payment${m.count === 1 ? '' : 's'}`,
                    value: m.collected,
                    display: formatMoney(m.collected),
                    color: METHOD_COLOR[m.method],
                  }))}
                />
              )}
            </Card>

            <Card
              title="Busiest days"
              sub={
                busiest
                  ? `${busiest.name} · avg ${formatMoney(busiest.avg!)}`
                  : 'Average net per day'
              }
            >
              <ShareBars
                rows={weekdays.map(w => ({
                  label: w.name,
                  value: w.avg ?? 0,
                  display: w.avg == null ? '—' : formatMoney(w.avg),
                  color: busiest?.weekday === w.weekday ? '#2E6BE6' : '#A4BCFD',
                }))}
              />
            </Card>

            {!isDoctor && (
              <Card title="By doctor">
                {data.byDoctor.length === 0 ? (
                  <Text allowFontScaling={false} style={uiStyles.muted}>
                    No revenue in this range.
                  </Text>
                ) : (
                  data.byDoctor.map(d => (
                    <View key={d.id} style={st.tableRow}>
                      <View style={uiStyles.flex1}>
                        <Text allowFontScaling={false} style={st.rowName}>
                          {d.name ?? 'Unknown doctor'}
                        </Text>
                        <Text allowFontScaling={false} style={uiStyles.muted}>
                          {d.paidCount} paid · avg {money(d.avgPerVisit)}
                          {d.pendingCount
                            ? ` · to collect ${d.pendingCount} (~${formatMoney(
                                d.pendingEstimate,
                              )})`
                            : ''}
                        </Text>
                      </View>
                      <Text allowFontScaling={false} style={st.rowValue}>
                        {formatMoney(d.net)}
                      </Text>
                    </View>
                  ))
                )}
              </Card>
            )}

            <Card
              title="Collected by staff"
              sub="For cash checks: cash taken minus cash refunded"
            >
              {data.byCollector.length === 0 ? (
                <Text allowFontScaling={false} style={uiStyles.muted}>
                  Nobody collected money in this range.
                </Text>
              ) : (
                data.byCollector.map((c, i) => (
                  <View key={c.id ?? `x${i}`} style={st.tableRow}>
                    <View style={uiStyles.flex1}>
                      <Text allowFontScaling={false} style={st.rowName}>
                        {c.name ?? 'Unknown'}
                        {c.role ? (
                          <Text style={uiStyles.muted}>
                            {' '}
                            · {roleLabel(c.role)}
                          </Text>
                        ) : null}
                      </Text>
                      <Text allowFontScaling={false} style={uiStyles.muted}>
                        Cash {formatMoney(c.cash)} · UPI {formatMoney(c.upi)} ·
                        Card {formatMoney(c.card)}
                        {c.refunded
                          ? ` · refunded −${formatMoney(c.refunded)}`
                          : ''}
                      </Text>
                      <Text allowFontScaling={false} style={uiStyles.muted}>
                        Cash in hand:{' '}
                        <Text style={st.strong}>
                          {formatMoney(c.cashInHand)}
                        </Text>
                      </Text>
                    </View>
                    <Text allowFontScaling={false} style={st.rowValue}>
                      {formatMoney(c.collected)}
                    </Text>
                  </View>
                ))
              )}
            </Card>

            <View style={st.kpis}>
              {refundsOn && (
                <View style={st.kpi}>
                  <Text allowFontScaling={false} style={st.kpiLabel}>
                    Refunds
                  </Text>
                  <Text allowFontScaling={false} style={st.miniValue}>
                    {formatMoney(t.refunded)}
                  </Text>
                  <Text allowFontScaling={false} style={st.kpiSub}>
                    {t.refundedCount} refund{t.refundedCount === 1 ? '' : 's'}
                  </Text>
                </View>
              )}
              {creditsOn && (
                <View style={st.kpi}>
                  <Text allowFontScaling={false} style={st.kpiLabel}>
                    Carried credit used
                  </Text>
                  <Text allowFontScaling={false} style={st.miniValue}>
                    {formatMoney(t.carriedUsed)}
                  </Text>
                  <Text allowFontScaling={false} style={st.kpiSub}>
                    Paid earlier, not counted again
                  </Text>
                </View>
              )}
              <View style={st.kpi}>
                <Text allowFontScaling={false} style={st.kpiLabel}>
                  Kept on cancellation
                </Text>
                <Text allowFontScaling={false} style={st.miniValue}>
                  {formatMoney(t.keptAmount)}
                </Text>
                <Text allowFontScaling={false} style={st.kpiSub}>
                  {t.keptCount} token{t.keptCount === 1 ? '' : 's'}
                  {t.movedCount ? ` · ${t.movedCount} moved (not counted)` : ''}
                </Text>
              </View>
              {creditsOn && (
                <View style={st.kpi}>
                  <Text allowFontScaling={false} style={st.kpiLabel}>
                    Open credits
                  </Text>
                  <Text allowFontScaling={false} style={st.miniValue}>
                    {formatMoney(t.openCreditTotal)}
                  </Text>
                  <Text allowFontScaling={false} style={st.kpiSub}>
                    Owed to patients for a later visit
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.pageBg },
  content: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    padding: SIZE(16),
    gap: SIZE(12),
    paddingBottom: SIZE(40),
  },
  row: { flexDirection: 'row', gap: SIZE(10) },
  presetScroll: { marginHorizontal: -SIZE(16), flexGrow: 0 },
  presetRow: { paddingHorizontal: SIZE(16) },
  context: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  body: { gap: SIZE(12) },
  dim: { opacity: 0.6 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: SIZE(10) },
  kpi: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: colors.white,
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.border,
    padding: SIZE(12),
    gap: SIZE(4),
  },
  kpiHero: { width: '100%', borderColor: colors.primary },
  kpiWarn: { borderColor: '#FEDF89', backgroundColor: '#FFFAEB' },
  kpiLabel: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  kpiValue: {
    fontSize: SIZE(20),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  miniValue: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  kpiSub: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  up: { color: '#027A48', fontFamily: fonts.semiBold },
  down: { color: '#B42318', fontFamily: fonts.semiBold },
  card: {
    backgroundColor: colors.white,
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.border,
    padding: SIZE(14),
    gap: SIZE(4),
  },
  cardTitle: {
    fontSize: SIZE(15),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  cardBody: { marginTop: SIZE(8), gap: SIZE(8) },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(10),
    paddingVertical: SIZE(8),
    borderTopWidth: 1,
    borderTopColor: '#F2F4F7',
  },
  rowName: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  rowValue: {
    fontSize: SIZE(14),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  strong: { fontFamily: fonts.semiBold, color: colors.textPrimary },
});

export default AnalyticsScreen;
