// One header for the whole app, drawn by us so Android and iOS look the same.
// Used two ways:
//  - stack pages: `appStackHeader` (native-stack `header` option) adds the back
//    button and keeps `title` / `headerRight` from setOptions working;
//  - tab pages: <AppHeader title=… /> at the top of the screen (no back).
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import type { NativeStackHeaderProps } from '@react-navigation/native-stack';
import { getHeaderTitle } from '@react-navigation/elements';
import { SIZE } from '../themes/sizes';
import { colors, fonts, radius } from '../styles/theme';

const BackIcon = () => (
  <Svg width={SIZE(20)} height={SIZE(20)} viewBox="0 0 24 24" fill="none">
    <Path
      d="M15 18l-6-6 6-6"
      stroke={colors.textPrimary}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

interface Props {
  title: string;
  /** Shows the back button */
  onBack?: () => void;
  /** Small grey count next to the title, e.g. number of doctors */
  count?: number | string;
  /** Buttons on the right */
  right?: React.ReactNode;
  /** Pad for the status bar. Off when the screen's SafeAreaView already does. */
  inset?: boolean;
  /** Draw the bottom line (default on) */
  border?: boolean;
}

export const AppHeader: React.FC<Props> = ({
  title,
  onBack,
  count,
  right,
  inset = true,
  border = true,
}) => {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        st.wrap,
        inset && { paddingTop: insets.top },
        border && st.border,
      ]}
    >
      <View style={st.bar}>
        {onBack && (
          <TouchableOpacity
            onPress={onBack}
            style={st.back}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <BackIcon />
          </TouchableOpacity>
        )}
        <Text allowFontScaling={false} style={st.title} numberOfLines={1}>
          {title}
        </Text>
        {count !== undefined && count !== null && (
          <View style={st.count}>
            <Text allowFontScaling={false} style={st.countText}>
              {count}
            </Text>
          </View>
        )}
        <View style={st.flex1} />
        {right}
      </View>
    </View>
  );
};

/** native-stack `header` option: every stack page gets AppHeader */
export const appStackHeader = ({
  navigation,
  route,
  options,
  back,
}: NativeStackHeaderProps) => (
  <AppHeader
    title={getHeaderTitle(options, route.name)}
    onBack={back ? navigation.goBack : undefined}
    right={options.headerRight?.({
      canGoBack: !!back,
      tintColor: colors.textPrimary,
    })}
  />
);

const st = StyleSheet.create({
  wrap: { backgroundColor: colors.white },
  border: { borderBottomWidth: 1, borderBottomColor: '#EAECF0' },
  bar: {
    minHeight: SIZE(56),
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZE(16),
    gap: SIZE(10),
  },
  back: {
    width: SIZE(36),
    height: SIZE(36),
    borderRadius: SIZE(10),
    backgroundColor: '#F2F4F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flexShrink: 1,
    fontSize: SIZE(18),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    letterSpacing: -0.2,
  },
  count: {
    backgroundColor: '#F1F4F9',
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(2),
    borderRadius: radius.full,
  },
  countText: {
    fontSize: SIZE(11),
    fontFamily: fonts.bold,
    color: colors.textSecondary,
  },
  flex1: { flex: 1 },
});
