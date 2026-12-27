// Settings menu. Same sections as the web's tabs, laid out the mobile way:
// grouped rows, each opening its own page (SettingsSectionScreen) with a back arrow.
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Alert,
} from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import type { SharedStackParamList } from '../../navigation/types';
import type { SettingsSection } from './SettingsSectionScreen';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { BuildingIcon, RightArrowIcon } from '../../assets/icons';
import DeviceInfo from 'react-native-device-info';
import { MAX_COLUMN_WIDTH } from '../../themes/layout';

interface Props {
  onSwitchProfile: () => void;
}

// ─── Row icons: one set, same colour and line width ───────────────────────────
const ICON = SIZE(18);
const INK = '#344054';
const line = {
  stroke: INK,
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};
const Ico: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Svg width={ICON} height={ICON} viewBox="0 0 24 24" fill="none">
    {children}
  </Svg>
);
const ICONS = {
  // Photos: a picture with another behind it
  photo: (
    <Ico>
      <Rect x={6.5} y={3} width={14.5} height={13} rx={2} {...line} />
      <Path d="M6.5 13l3.5-3.5 3 3 2-2 6 6" {...line} />
      <Circle cx={16.5} cy={7.5} r={1.2} {...line} />
      <Path d="M3 7.5V18a3 3 0 003 3h10.5" {...line} />
    </Ico>
  ),
  // Follow-ups: a "come back" arrow (return visit)
  followUp: (
    <Ico>
      <Path d="M3.5 12a8.5 8.5 0 1 0 2.5-6l-2.5 2.5" {...line} />
      <Path d="M3.5 3.5v5h5" {...line} />
      <Path d="M12 8v4.2l2.8 1.8" {...line} />
    </Ico>
  ),
  // Payments (fee): banknote
  fee: (
    <Ico>
      <Rect x={2.5} y={6} width={19} height={12} rx={2} {...line} />
      <Circle cx={12} cy={12} r={2.5} {...line} />
      <Path d="M6 12h.01M18 12h.01" {...line} />
    </Ico>
  ),
  // Billing: receipt
  billing: (
    <Ico>
      <Path
        d="M5.5 2.5v19l2.2-1.4 2.1 1.4 2.2-1.4 2.2 1.4 2.1-1.4 2.2 1.4v-19l-2.2 1.4-2.1-1.4-2.2 1.4-2.2-1.4-2.1 1.4z"
        {...line}
      />
      <Path d="M9 8.5h6M9 12h6M9 15.5h3.5" {...line} />
    </Ico>
  ),
  // Leave: calendar with a cross
  leave: (
    <Ico>
      <Rect x={3} y={4.5} width={18} height={16.5} rx={2} {...line} />
      <Path d="M3 9.5h18M8 2.5v4M16 2.5v4M10 13l4 4M14 13l-4 4" {...line} />
    </Ico>
  ),
  // My profile & schedule: person
  profile: (
    <Ico>
      <Circle cx={12} cy={8} r={4} {...line} />
      <Path d="M4.5 21c1.4-3.8 4.2-5.7 7.5-5.7s6.1 1.9 7.5 5.7" {...line} />
    </Ico>
  ),
  // Switch Profile: building
  switch: (
    <Ico>
      <Path
        d="M4 21V5a2 2 0 012-2h8a2 2 0 012 2v16M16 9h2a2 2 0 012 2v10M2.5 21h19"
        {...line}
      />
      <Path d="M8 7h4M8 11h4M8 15h4" {...line} />
    </Ico>
  ),
};

// One tappable row: icon, title, one-line description, arrow
const Row: React.FC<{
  icon: React.ReactNode;
  title: string;
  hint: string;
  onPress: () => void;
  last?: boolean;
  disabled?: boolean;
}> = ({ icon, title, hint, onPress, last, disabled }) => (
  <TouchableOpacity
    style={[styles.row, last && styles.rowLast, disabled && styles.rowOff]}
    onPress={onPress}
    disabled={disabled}
    activeOpacity={0.7}
  >
    <View style={styles.rowIcon}>{icon}</View>
    <View style={styles.flex}>
      <Text allowFontScaling={false} style={styles.rowTitle}>
        {title}
      </Text>
      <Text allowFontScaling={false} style={styles.rowHint} numberOfLines={1}>
        {hint}
      </Text>
    </View>
    {!disabled && (
      <RightArrowIcon
        width={SIZE(14)}
        height={SIZE(14)}
        stroke={colors.textMuted}
      />
    )}
  </TouchableOpacity>
);

const SettingsScreen: React.FC<Props> = ({ onSwitchProfile }) => {
  const {
    activeContext,
    activeDoctor,
    logout,
    contexts,
    refreshActiveContext,
  } = useAppContext();
  // How many profiles this login has (kept in memory only, so fetch it
  // after an app restart). Until known, Switch Profile stays enabled.
  const [profileCount, setProfileCount] = useState<number | null>(
    contexts.length || null,
  );
  // Each time Settings opens: reload the profiles and this clinic's details,
  // so changes made on the web show here too.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      refreshActiveContext().then(list => {
        if (alive && list) setProfileCount(list.length);
      });
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const onlyOneProfile = profileCount !== null && profileCount <= 1;
  const { isOn } = useFeatures();
  const navigation = useNavigation<NavigationProp<SharedStackParamList>>();
  const clinic = activeContext?.medicalCenter;
  const role = activeContext?.role;
  const isManager = role === 'medical-center-manager';
  const staffOrManager = !!role && role !== 'doctor';
  const open = (section: SettingsSection) =>
    navigation.navigate('SettingsSection', { section });

  // Same rules as the web's tabs
  const clinicRows: Array<React.ComponentProps<typeof Row>> = [
    // Clinic Profile is the card at the top, so it isn't repeated here
    ...(staffOrManager && (isOn('clinicPhotos') || isOn('clinicLogo'))
      ? [
          {
            icon: ICONS.photo,
            title: 'Photos',
            hint: 'Clinic photos and logo',
            onPress: () => open('photos'),
          },
        ]
      : []),
    ...(isOn('followUps')
      ? [
          {
            icon: ICONS.followUp,
            title: 'Follow-ups',
            hint: 'Follow-up visit fees',
            onPress: () => open('followUps'),
          },
        ]
      : []),
    ...(isManager && isOn('payments') && isOn('payments.editFee')
      ? [
          {
            icon: ICONS.fee,
            title: 'Payments',
            hint: 'Who can change the fee',
            onPress: () => open('payments'),
          },
        ]
      : []),
    ...(isManager
      ? [
          {
            icon: ICONS.billing,
            title: 'Billing',
            hint: 'Plan and subscription',
            onPress: () => open('billing'),
          },
        ]
      : []),
  ];

  const accountRows: Array<React.ComponentProps<typeof Row>> = [
    ...(isOn('leave')
      ? [
          {
            icon: ICONS.leave,
            title: role === 'doctor' ? 'My leave' : 'Leave management',
            hint:
              role === 'doctor'
                ? 'Apply for and track your leave'
                : "Doctors' leave requests",
            onPress: () => navigation.navigate('Leaves'),
          },
        ]
      : []),
    ...(activeDoctor && isOn('doctors')
      ? [
          {
            icon: ICONS.profile,
            title: 'My profile & schedule',
            hint: 'Your details and weekly sessions',
            onPress: () =>
              navigation.navigate('DoctorProfile', {
                doctorId: activeDoctor.id,
                doctorName: activeDoctor.name,
              }),
          },
        ]
      : []),
    {
      icon: ICONS.switch,
      title: 'Switch Profile',
      hint: onlyOneProfile
        ? 'You have only one profile'
        : 'Another clinic or role',
      onPress: onSwitchProfile,
      disabled: onlyOneProfile,
    },
  ];

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await logout();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Who and where: tap to open the clinic profile */}
        {clinic && (
          <TouchableOpacity
            style={styles.hero}
            onPress={() => open('profile')}
            activeOpacity={0.8}
          >
            {clinic.profilePicture ? (
              <Image
                source={{ uri: clinic.profilePicture }}
                style={styles.heroAvatar}
              />
            ) : (
              <View style={[styles.heroAvatar, styles.heroAvatarEmpty]}>
                <BuildingIcon
                  width={SIZE(24)}
                  height={SIZE(24)}
                  stroke={colors.primary}
                />
              </View>
            )}
            <View style={styles.flex}>
              <Text
                allowFontScaling={false}
                style={styles.heroName}
                numberOfLines={1}
              >
                {clinic.name}
              </Text>
              <Text
                allowFontScaling={false}
                style={styles.heroSub}
                numberOfLines={1}
              >
                {activeDoctor
                  ? `Signed in as ${activeDoctor.name}`
                  : [clinic.medicalSystem?.name, clinic.emailAddress]
                      .filter(Boolean)
                      .join(' · ')}
              </Text>
              <Text allowFontScaling={false} style={styles.heroLink}>
                View clinic profile
              </Text>
            </View>
            <RightArrowIcon
              width={SIZE(14)}
              height={SIZE(14)}
              stroke={colors.textMuted}
            />
          </TouchableOpacity>
        )}

        {clinicRows.length > 0 && (
          <>
            <Text allowFontScaling={false} style={styles.groupTitle}>
              Clinic
            </Text>
            <View style={styles.group}>
              {clinicRows.map((r, i) => (
                <Row key={r.title} {...r} last={i === clinicRows.length - 1} />
              ))}
            </View>
          </>
        )}

        <Text allowFontScaling={false} style={styles.groupTitle}>
          Account
        </Text>
        <View style={styles.group}>
          {accountRows.map((r, i) => (
            <Row key={r.title} {...r} last={i === accountRows.length - 1} />
          ))}
        </View>

        {/* Pinned to the bottom, away from the other rows, to avoid accidental taps */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={handleLogout}
            activeOpacity={0.8}
          >
            <Text allowFontScaling={false} style={styles.logoutText}>
              Logout
            </Text>
          </TouchableOpacity>

          <Text allowFontScaling={false} style={styles.version}>
            Aptly Clinic v{DeviceInfo.getVersion()}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.pageBg },
  content: {
    width: '100%',
    maxWidth: MAX_COLUMN_WIDTH,
    alignSelf: 'center',
    flexGrow: 1,
    padding: SIZE(16),
    paddingBottom: SIZE(24),
  },
  footer: { marginTop: 'auto', paddingTop: SIZE(40) },
  flex: { flex: 1 },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    padding: SIZE(14),
    borderRadius: SIZE(14),
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#EAECF0',
    marginBottom: SIZE(18),
  },
  heroAvatar: { width: SIZE(52), height: SIZE(52), borderRadius: SIZE(26) },
  heroAvatarEmpty: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroName: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  heroLink: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.primary,
    marginTop: SIZE(4),
  },
  heroSub: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  groupTitle: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: SIZE(8),
    marginLeft: SIZE(4),
  },
  group: {
    backgroundColor: colors.white,
    borderRadius: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
    paddingHorizontal: SIZE(14),
    marginBottom: SIZE(18),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    paddingVertical: SIZE(12),
    borderBottomWidth: 1,
    borderBottomColor: '#F2F4F7',
  },
  rowLast: { borderBottomWidth: 0 },
  rowOff: { opacity: 0.45 },
  rowIcon: {
    backgroundColor: '#F2F4F7',
    width: SIZE(36),
    height: SIZE(36),
    borderRadius: SIZE(10),
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  rowHint: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(1),
  },
  logoutBtn: {
    backgroundColor: '#FEF3F2',
    borderRadius: SIZE(14),
    paddingVertical: SIZE(14),
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FECDCA',
  },
  logoutText: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: colors.danger,
  },
  version: {
    textAlign: 'center',
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    marginTop: SIZE(14),
  },
});

export default SettingsScreen;
