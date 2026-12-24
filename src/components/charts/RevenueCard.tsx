// Dashboard "Total revenue": one month (picked from the list) with its daily line,
// compared with the month before. Only for roles that handle payments.
import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { DashboardRevenue } from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { formatMoney } from '../../utils/format';
import { Sheet } from '../ui';
import { ArrowDownIcon, TickIcon } from '../../assets/icons';
import { AreaChart } from './Charts';

export const monthName = (m: string) =>
  new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
  });
export const pct = (g: number) =>
  `${g > 0 ? '+' : ''}${Number.isInteger(g) ? g : g.toFixed(1)}%`;
const growthOf = (cur: number, prev: number) =>
  prev === 0 ? null : Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;

const RevenueCard: React.FC<{
  revenue: DashboardRevenue;
  loading: boolean;
  onPickMonth: (month: string) => void;
  onOpenAnalytics?: () => void;
}> = ({ revenue, loading, onPickMonth, onOpenAnalytics }) => {
  const sel = revenue.selectedMonth;
  const thisMonth = revenue.thisMonth.startDate.slice(0, 7);
  const isCurrent = sel.month === thisMonth;
  const [tapped, setTapped] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const canPick = revenue.availableMonths.length > 1;

  const compare = (() => {
    if (isCurrent)
      return {
        growth: revenue.thisMonth.growthPercentage,
        label: revenue.thisMonth.compareLabel,
      };
    const i = revenue.months.findIndex(m => m.month === sel.month);
    if (i <= 0) return null;
    const prev = revenue.months[i - 1];
    return { growth: growthOf(sel.net, prev.net), label: `vs ${prev.label}` };
  })();

  const day = tapped != null ? sel.daily[tapped] : null;

  return (
    <View style={[st.card, loading && st.dim]}>
      {/* Title with a small month picker on the right, like the web */}
      <View style={st.head}>
        <Text allowFontScaling={false} style={st.title}>
          Total revenue
        </Text>
        <View style={st.headRight}>
          {loading && <ActivityIndicator size="small" color={colors.primary} />}
          <TouchableOpacity
            style={st.monthChip}
            onPress={() => setPicking(true)}
            // Only one month so far (a new clinic): nothing to pick, so it's just a label
            disabled={!canPick}
            activeOpacity={0.7}
            accessibilityLabel="Change revenue month"
          >
            <Text
              allowFontScaling={false}
              style={st.monthChipText}
              numberOfLines={1}
            >
              {isCurrent ? 'This month' : monthName(sel.month)}
            </Text>
            {canPick && (
              <ArrowDownIcon
                width={SIZE(12)}
                height={SIZE(12)}
                color={colors.textSecondary}
              />
            )}
          </TouchableOpacity>
        </View>
      </View>
      <Sheet
        visible={picking}
        title="Revenue month"
        onClose={() => setPicking(false)}
      >
        <View>
          {revenue.availableMonths.map((m, i) => {
            const on = m === sel.month;
            return (
              <TouchableOpacity
                key={m}
                style={st.monthRow}
                onPress={() => {
                  setPicking(false);
                  setTapped(null);
                  if (!on) onPickMonth(m);
                }}
                activeOpacity={0.7}
              >
                <Text
                  allowFontScaling={false}
                  style={[st.monthRowText, on && st.monthRowOn]}
                >
                  {i === 0 && m === thisMonth
                    ? `This month · ${monthName(m)}`
                    : monthName(m)}
                </Text>
                {on && (
                  <TickIcon
                    width={SIZE(16)}
                    height={SIZE(16)}
                    color={colors.primary}
                  />
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </Sheet>
      <Text allowFontScaling={false} style={st.amount}>
        {formatMoney(sel.net)}
      </Text>
      <Text allowFontScaling={false} style={st.sub}>
        {compare?.growth != null ? (
          <Text style={compare.growth < 0 ? st.neg : st.pos}>
            {pct(compare.growth)}{' '}
          </Text>
        ) : sel.net > 0 && compare ? (
          <Text style={st.pos}>New </Text>
        ) : null}
        {compare?.label ?? ''}
      </Text>
      <Text allowFontScaling={false} style={st.sub}>
        {sel.paidCount} paid visit{sel.paidCount === 1 ? '' : 's'}
        {sel.refunded > 0 ? ` · ${formatMoney(sel.refunded)} refunded` : ''}
      </Text>
      {sel.collected === 0 && sel.refunded === 0 ? (
        <Text allowFontScaling={false} style={st.empty}>
          No payments recorded{' '}
          {isCurrent ? 'this month yet' : `in ${sel.label}`}.
        </Text>
      ) : (
        <>
          <AreaChart
            values={sel.daily.map(d => d.net)}
            labels={sel.daily.map(d => String(Number(d.date.slice(8))))}
            selected={tapped}
            onSelect={setTapped}
          />
          <Text allowFontScaling={false} style={st.sub}>
            {day
              ? `${new Date(`${day.date}T00:00:00`).toLocaleDateString(
                  'en-GB',
                  {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  },
                )}: ${formatMoney(day.net)} · ${day.paidCount} paid${
                  day.refunded > 0
                    ? ` · ${formatMoney(day.refunded)} refunded`
                    : ''
                }`
              : 'Tap the chart to see a day.'}
          </Text>
        </>
      )}
      {onOpenAnalytics && (
        <TouchableOpacity onPress={onOpenAnalytics} style={st.linkBtn}>
          <Text allowFontScaling={false} style={st.link}>
            View analytics →
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: SIZE(16),
    padding: SIZE(16),
    gap: SIZE(6),
    borderWidth: 1,
    borderColor: colors.border,
  },
  dim: { opacity: 0.6 },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  monthChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
    paddingVertical: SIZE(5),
    paddingHorizontal: SIZE(10),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBg,
  },
  monthChipText: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SIZE(13),
    borderBottomWidth: 1,
    borderBottomColor: '#F2F4F7',
  },
  monthRowText: {
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  monthRowOn: { color: colors.primary, fontFamily: fonts.semiBold },
  title: {
    fontSize: SIZE(15),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  amount: {
    fontSize: SIZE(24),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginTop: SIZE(4),
  },
  sub: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textSecondary,
  },
  pos: { color: '#027A48', fontFamily: fonts.semiBold },
  neg: { color: '#B42318', fontFamily: fonts.semiBold },
  empty: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textMuted,
    paddingVertical: SIZE(20),
    textAlign: 'center',
  },
  linkBtn: { alignSelf: 'flex-start', marginTop: SIZE(4) },
  link: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
});

export default RevenueCard;
