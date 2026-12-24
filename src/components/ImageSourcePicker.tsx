// "Take photo / Choose from gallery" chooser, styled like the app instead of the
// system alert. pickImage() asks the top-most mounted host. Every Sheet mounts
// one inside its own Modal (so it shows above the sheet), and App mounts one
// for screens without a sheet.
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraIcon } from '../assets/icons';
import { colors, fonts } from '../styles/theme';
import { SIZE } from '../themes/sizes';

export type ImageSource = 'camera' | 'gallery';
type Ask = (title: string) => Promise<ImageSource | null>;

// Most recently mounted host last
const hosts: Ask[] = [];

/** Asks where the picture should come from. Falls back to the gallery if no host is mounted. */
export const askImageSource = (title = 'Add photo'): Promise<ImageSource | null> => {
  const top = hosts[hosts.length - 1];
  return top ? top(title) : Promise.resolve('gallery');
};

const GalleryIcon: React.FC<{ color: string; size: number }> = ({ color, size }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x={3} y={4} width={18} height={16} rx={3} stroke={color} strokeWidth={1.6} />
    <Circle cx={9} cy={9.5} r={1.8} stroke={color} strokeWidth={1.6} />
    <Path d="M4 17l4.5-4.5a1.5 1.5 0 012.1 0L14 16l2-2a1.5 1.5 0 012.1 0L21 17" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const ImageSourceHost: React.FC = () => {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState<string | null>(null);
  const resolver = useRef<((s: ImageSource | null) => void) | null>(null);

  useEffect(() => {
    const ask: Ask = t =>
      new Promise(resolve => {
        resolver.current?.(null); // a previous question left open
        resolver.current = resolve;
        setTitle(t);
      });
    hosts.push(ask);
    return () => {
      const i = hosts.lastIndexOf(ask);
      if (i >= 0) hosts.splice(i, 1);
      resolver.current?.(null);
      resolver.current = null;
    };
  }, []);

  if (title === null) return null;

  const answer = (s: ImageSource | null) => {
    const r = resolver.current;
    resolver.current = null;
    setTitle(null);
    // Let the panel close before the camera / gallery opens
    setTimeout(() => r?.(s), 250);
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <TouchableOpacity style={st.backdrop} activeOpacity={1} onPress={() => answer(null)} />
      <View style={[st.panel, { paddingBottom: Math.max(insets.bottom, SIZE(16)) }]}>
        <View style={st.handle} />
        <Text allowFontScaling={false} style={st.title}>
          {title}
        </Text>
        <TouchableOpacity style={st.option} activeOpacity={0.7} onPress={() => answer('camera')}>
          <View style={st.iconWrap}>
            <CameraIcon width={SIZE(20)} height={SIZE(20)} color={colors.primary} fill={colors.primary} />
          </View>
          <Text allowFontScaling={false} style={st.optionText}>
            Take photo
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={st.option} activeOpacity={0.7} onPress={() => answer('gallery')}>
          <View style={st.iconWrap}>
            <GalleryIcon color={colors.primary} size={SIZE(20)} />
          </View>
          <Text allowFontScaling={false} style={st.optionText}>
            Choose from gallery
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={st.cancel} activeOpacity={0.7} onPress={() => answer(null)}>
          <Text allowFontScaling={false} style={st.cancelText}>
            Cancel
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(16,24,40,0.45)' },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.white,
    borderTopLeftRadius: SIZE(20),
    borderTopRightRadius: SIZE(20),
    paddingHorizontal: SIZE(16),
    paddingTop: SIZE(8),
    gap: SIZE(8),
  },
  handle: {
    alignSelf: 'center',
    width: SIZE(40),
    height: SIZE(4),
    borderRadius: SIZE(2),
    backgroundColor: '#D0D5DD',
    marginBottom: SIZE(6),
  },
  title: { fontSize: SIZE(17), fontFamily: fonts.bold, color: colors.textPrimary, marginBottom: SIZE(4) },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    paddingVertical: SIZE(12),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconWrap: {
    width: SIZE(38),
    height: SIZE(38),
    borderRadius: SIZE(19),
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { fontSize: SIZE(15), fontFamily: fonts.semiBold, color: colors.textPrimary },
  cancel: { alignItems: 'center', paddingVertical: SIZE(14) },
  cancelText: { fontSize: SIZE(15), fontFamily: fonts.semiBold, color: colors.textSecondary },
});
