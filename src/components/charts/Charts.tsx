// Small SVG charts (react-native-svg): an area line and grouped bars.
// They size themselves to their container's width.
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';

const useWidth = () => {
  const [w, setW] = useState(0);
  return [w, (e: { nativeEvent: { layout: { width: number } } }) => setW(e.nativeEvent.layout.width)] as const;
};

/** Every nth label, so they don't overlap */
const labelStep = (count: number, width: number, minGap = 34) => Math.max(1, Math.ceil(count / Math.max(1, width / minGap)));

export const AreaChart: React.FC<{
  values: number[];
  labels: string[];
  height?: number;
  color?: string;
  /** Tapped point index (for a caption under the chart) */
  selected?: number | null;
  onSelect?: (i: number) => void;
}> = ({ values, labels, height = SIZE(150), color = '#039855', selected, onSelect }) => {
  const [w, onLayout] = useWidth();
  const pad = 6;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const n = values.length;
  const x = (i: number) => (n <= 1 ? w / 2 : pad + (i * (w - pad * 2)) / (n - 1));
  const y = (v: number) => pad + (1 - (v - min) / (max - min || 1)) * (height - pad * 2);
  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = n ? `${line} L${x(n - 1).toFixed(1)},${height} L${x(0).toFixed(1)},${height} Z` : '';
  const step = labelStep(n, w);

  return (
    <View onLayout={onLayout}>
      {w > 0 && n > 0 && (
        <Svg
          width={w}
          height={height}
          onPress={undefined}
          onStartShouldSetResponder={() => !!onSelect}
          onResponderGrant={e => {
            if (!onSelect || n === 0) return;
            const i = Math.round(((e.nativeEvent.locationX - pad) / (w - pad * 2)) * (n - 1));
            onSelect(Math.max(0, Math.min(n - 1, i)));
          }}
        >
          <Defs>
            <LinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.28} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {[0.25, 0.5, 0.75].map(f => (
            <Line key={f} x1={0} x2={w} y1={height * f} y2={height * f} stroke="#F0F0F0" strokeDasharray="3 3" />
          ))}
          <Path d={area} fill="url(#areaGrad)" />
          <Path d={line} stroke={color} strokeWidth={2} fill="none" />
          {selected != null && selected < n && (
            <>
              <Line x1={x(selected)} x2={x(selected)} y1={0} y2={height} stroke="#C1C7D0" strokeDasharray="3 3" />
              <Rect x={x(selected) - 4} y={y(values[selected]) - 4} width={8} height={8} rx={4} fill={color} stroke="#fff" strokeWidth={2} />
            </>
          )}
        </Svg>
      )}
      <View style={st.labels}>
        {labels.map((l, i) =>
          i % step === 0 || i === n - 1 ? (
            <Text
              key={i}
              allowFontScaling={false}
              style={[st.label, { left: Math.max(0, Math.min(w - 30, x(i) - 15)) }]}
            >
              {l}
            </Text>
          ) : null,
        )}
      </View>
    </View>
  );
};

export const BarChart: React.FC<{
  /** One group per label; each group has one value per series */
  groups: number[][];
  labels: string[];
  seriesColors: string[];
  height?: number;
  stacked?: boolean;
}> = ({ groups, labels, seriesColors, height = SIZE(140), stacked }) => {
  const [w, onLayout] = useWidth();
  const n = groups.length;
  const max = Math.max(1, ...groups.map(g => (stacked ? g.reduce((a, b) => a + Math.max(0, b), 0) : Math.max(0, ...g))));
  const slot = n ? w / n : 0;
  const series = groups[0]?.length ?? 0;
  const barW = stacked ? Math.max(3, slot * 0.55) : Math.max(2, (slot * 0.7) / Math.max(1, series));
  const step = labelStep(n, w, 28);

  return (
    <View onLayout={onLayout}>
      {w > 0 && n > 0 && (
        <Svg width={w} height={height}>
          {[0.25, 0.5, 0.75].map(f => (
            <Line key={f} x1={0} x2={w} y1={height * f} y2={height * f} stroke="#F0F0F0" strokeDasharray="3 3" />
          ))}
          {groups.map((g, i) => {
            if (stacked) {
              let acc = 0;
              return g.map((v, j) => {
                const h = (Math.max(0, v) / max) * (height - 4);
                acc += h;
                return (
                  <Rect
                    key={`${i}-${j}`}
                    x={i * slot + (slot - barW) / 2}
                    y={height - acc}
                    width={barW}
                    height={h}
                    rx={2}
                    fill={seriesColors[j]}
                  />
                );
              });
            }
            const start = i * slot + (slot - barW * series) / 2;
            return g.map((v, j) => {
              const h = (Math.max(0, v) / max) * (height - 4);
              return (
                <Rect key={`${i}-${j}`} x={start + j * barW} y={height - h} width={barW - 1} height={h} rx={2} fill={seriesColors[j]} />
              );
            });
          })}
        </Svg>
      )}
      <View style={st.labels}>
        {labels.map((l, i) =>
          i % step === 0 ? (
            <Text
              key={i}
              allowFontScaling={false}
              style={[st.label, { left: Math.max(0, Math.min(w - 30, i * slot + slot / 2 - 15)) }]}
            >
              {l}
            </Text>
          ) : null,
        )}
      </View>
    </View>
  );
};

/** Horizontal share bars, e.g. collection by payment method */
export const ShareBars: React.FC<{ rows: Array<{ label: string; value: number; display: string; color?: string }> }> = ({
  rows,
}) => {
  const max = Math.max(1, ...rows.map(r => r.value));
  return (
    <View style={st.shareWrap}>
      {rows.map(r => (
        <View key={r.label} style={st.shareRow}>
          <View style={st.shareHead}>
            <Text allowFontScaling={false} style={st.shareLabel} numberOfLines={1}>
              {r.label}
            </Text>
            <Text allowFontScaling={false} style={st.shareValue}>
              {r.display}
            </Text>
          </View>
          <View style={st.shareTrack}>
            <View
              style={[
                st.shareFill,
                { width: `${(Math.max(0, r.value) / max) * 100}%`, backgroundColor: r.color ?? colors.primary },
              ]}
            />
          </View>
        </View>
      ))}
    </View>
  );
};

const st = StyleSheet.create({
  labels: { height: SIZE(18), marginTop: SIZE(4) },
  label: { position: 'absolute', width: 30, textAlign: 'center', fontSize: SIZE(10), fontFamily: fonts.medium, color: '#7E8695' },
  shareWrap: { gap: SIZE(10) },
  shareRow: { gap: SIZE(4) },
  shareHead: { flexDirection: 'row', justifyContent: 'space-between', gap: SIZE(8) },
  shareLabel: { flex: 1, fontSize: SIZE(12), fontFamily: fonts.medium, color: colors.textPrimary },
  shareValue: { fontSize: SIZE(12), fontFamily: fonts.semiBold, color: colors.textPrimary },
  shareTrack: { height: SIZE(6), borderRadius: SIZE(3), backgroundColor: '#F2F4F7', overflow: 'hidden' },
  shareFill: { height: '100%', borderRadius: SIZE(3) },
});
