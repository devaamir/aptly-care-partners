// Shown once per app launch when the store has a newer version.
// major: can't be closed. minor: "Later" (asks again next launch) or
// "Don't show again". patch: "Later" closes it for good for that version.
import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  Linking,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  checkForUpdate,
  skipUpdate,
  type UpdateInfo,
} from '../services/appUpdate';
import { colors, fonts } from '../styles/theme';
import { SIZE } from '../themes/sizes';

const COPY: Record<UpdateInfo['level'], { title: string; text: string }> = {
  major: {
    title: 'Update required',
    text: 'This version of Aptly Care is no longer supported. Please update to keep using the app.',
  },
  minor: {
    title: 'New version available',
    text: 'A new version of Aptly Care is ready with new features and improvements.',
  },
  patch: {
    title: 'Update available',
    text: 'A small update with fixes and improvements is ready.',
  },
};

const UpdateIcon = () => (
  <Svg width={SIZE(26)} height={SIZE(26)} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"
      stroke={colors.primary}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const UpdateModal: React.FC = () => {
  const [info, setInfo] = useState<UpdateInfo | null>(null);

  // Once per launch
  useEffect(() => {
    let alive = true;
    checkForUpdate().then(i => {
      if (alive) setInfo(i);
    });
    return () => {
      alive = false;
    };
  }, []);

  const forced = info?.level === 'major';

  // Android back button can't close a required update
  useEffect(() => {
    if (!forced) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [forced]);

  if (!info) return null;
  const copy = COPY[info.level];

  const update = () => {
    Linking.openURL(info.storeUrl).catch(() => {});
    // Required updates stay open so the app can't be used until updated
    if (!forced) setInfo(null);
  };

  const later = () => {
    // Patch: closing means "not for this version"
    if (info.level === 'patch') skipUpdate(info);
    setInfo(null);
  };

  const neverForThis = () => {
    skipUpdate(info);
    setInfo(null);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!forced) later();
      }}
    >
      <View style={st.overlay}>
        <View style={st.card}>
          <View style={st.icon}>
            <UpdateIcon />
          </View>
          <Text allowFontScaling={false} style={st.title}>
            {copy.title}
          </Text>
          <Text allowFontScaling={false} style={st.text}>
            {copy.text}
          </Text>
          <Text allowFontScaling={false} style={st.version}>
            Version {info.installed} → {info.latest}
          </Text>

          <TouchableOpacity
            style={st.primary}
            onPress={update}
            activeOpacity={0.85}
          >
            <Text allowFontScaling={false} style={st.primaryText}>
              Update now
            </Text>
          </TouchableOpacity>

          {!forced && (
            <TouchableOpacity
              style={st.secondary}
              onPress={later}
              activeOpacity={0.7}
            >
              <Text allowFontScaling={false} style={st.secondaryText}>
                Later
              </Text>
            </TouchableOpacity>
          )}
          {info.level === 'minor' && (
            <TouchableOpacity
              onPress={neverForThis}
              hitSlop={8}
              activeOpacity={0.7}
            >
              <Text allowFontScaling={false} style={st.link}>
                Don't show again for this version
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
};

const st = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(16,24,40,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SIZE(24),
  },
  card: {
    width: '100%',
    maxWidth: SIZE(380),
    backgroundColor: colors.white,
    borderRadius: SIZE(18),
    padding: SIZE(22),
    alignItems: 'center',
  },
  icon: {
    width: SIZE(56),
    height: SIZE(56),
    borderRadius: SIZE(28),
    backgroundColor: '#EAF3FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SIZE(14),
  },
  title: {
    fontSize: SIZE(18),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  text: {
    fontSize: SIZE(13.5),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: SIZE(20),
    marginTop: SIZE(8),
  },
  version: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: colors.textMuted,
    marginTop: SIZE(10),
  },
  primary: {
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    borderRadius: SIZE(10),
    paddingVertical: SIZE(12),
    alignItems: 'center',
    marginTop: SIZE(18),
  },
  primaryText: {
    fontSize: SIZE(14.5),
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
  secondary: {
    alignSelf: 'stretch',
    borderRadius: SIZE(10),
    borderWidth: 1,
    borderColor: '#D0D5DD',
    paddingVertical: SIZE(11),
    alignItems: 'center',
    marginTop: SIZE(10),
  },
  secondaryText: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  link: {
    fontSize: SIZE(12.5),
    fontFamily: fonts.medium,
    color: colors.textMuted,
    marginTop: SIZE(14),
    textDecorationLine: 'underline',
  },
});

export default UpdateModal;
