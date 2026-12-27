// One Settings page (opened from the Settings menu): Clinic Profile, Photos,
// Follow-ups, Payments or Billing. The title is in the top bar; Clinic Profile
// gets an "Edit" button there for managers.
import React, { useCallback, useLayoutEffect, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useFocusEffect,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { NavigationProp, RouteProp } from '@react-navigation/native';
import type { SharedStackParamList } from '../../navigation/types';
import { useAppContext } from '../../context/AppContext';
import { useFeatures } from '../../context/FeaturesContext';
import ClinicProfileSheet from '../../components/settings/ClinicProfileSheet';
import ClinicPhotosSheet from '../../components/settings/ClinicPhotosSheet';
import FollowUpSettingsSheet from '../../components/settings/FollowUpSettingsSheet';
import FeeEditSettingsSheet from '../../components/settings/FeeEditSettingsSheet';
import BillingSheet from '../../components/settings/BillingSheet';
import { BuildingIcon } from '../../assets/icons';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { MAX_COLUMN_WIDTH } from '../../themes/layout';

export type SettingsSection =
  | 'profile'
  | 'photos'
  | 'followUps'
  | 'payments'
  | 'billing';

export const SECTION_TITLES: Record<SettingsSection, string> = {
  profile: 'Clinic Profile',
  photos: 'Photos',
  followUps: 'Follow-ups',
  payments: 'Payments',
  billing: 'Billing',
};

/** "+91 98765 43210" from whatever the server stored */
export const withCode = (phone?: string | null) => {
  const d = (phone ?? '').replace(/\D/g, '');
  if (!d) return '';
  return `+91 ${d.length > 10 ? d.slice(-10) : d}`;
};

// One label + value, like the web's info rows
const Info: React.FC<{
  label: string;
  value?: string | null;
  half?: boolean;
}> = ({ label, value, half }) => (
  <View style={[st.info, half && st.infoHalf]}>
    <Text allowFontScaling={false} style={st.infoLabel}>
      {label}
    </Text>
    <Text allowFontScaling={false} style={st.infoValue}>
      {value && String(value).trim() ? value : '—'}
    </Text>
  </View>
);

const ClinicProfileView: React.FC = () => {
  const { activeContext } = useAppContext();
  const { isOn } = useFeatures();
  const clinic = activeContext?.medicalCenter;
  if (!clinic) return null;
  const owner = clinic.creatorManager;
  const hasCoords = !!(clinic.latitude || clinic.longitude);
  return (
    <>
      <View style={st.card}>
        <Text allowFontScaling={false} style={st.sectionTitle}>
          Basic Information
        </Text>
        <View style={st.hero}>
          {clinic.profilePicture ? (
            <Image source={{ uri: clinic.profilePicture }} style={st.avatar} />
          ) : (
            <View style={[st.avatar, st.avatarEmpty]}>
              <BuildingIcon
                width={SIZE(28)}
                height={SIZE(28)}
                stroke={colors.primary}
              />
            </View>
          )}
          <View style={st.flex}>
            <Text allowFontScaling={false} style={st.heroName}>
              {clinic.name}
            </Text>
            {clinic.medicalSystem?.name ? (
              <Text allowFontScaling={false} style={st.heroSub}>
                {clinic.medicalSystem.name}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={st.grid}>
          <Info
            half
            label="Phone Number"
            value={withCode(clinic.phoneNumber)}
          />
          <Info half label="Email" value={clinic.emailAddress} />
          <Info half label="Website" value={clinic.websiteUrl} />
          {isOn('open24Hours') && (
            <Info
              half
              label="Open 24 hours"
              value={clinic.isOpen24Hours ? 'Yes' : 'No'}
            />
          )}
          <Info
            label="Specialty"
            value={clinic.specialties?.map(sp => sp.name).join(', ')}
          />
          <Info label="About Clinic" value={clinic.about} />
          <Info label="Address" value={clinic.address} />
          {hasCoords && (
            <>
              <Info
                half
                label="Latitude"
                value={String(clinic.latitude ?? '')}
              />
              <Info
                half
                label="Longitude"
                value={String(clinic.longitude ?? '')}
              />
            </>
          )}
        </View>
      </View>

      <View style={st.card}>
        <Text allowFontScaling={false} style={st.sectionTitle}>
          Owner Details
        </Text>
        <View style={st.grid}>
          <Info label="Owner Name" value={owner?.name} />
          <Info
            half
            label="Phone Number"
            value={withCode(owner?.phoneNumber)}
          />
          <Info half label="Email" value={owner?.emailAddress} />
        </View>
      </View>
    </>
  );
};

const SettingsSectionScreen: React.FC = () => {
  const route = useRoute<RouteProp<SharedStackParamList, 'SettingsSection'>>();
  const navigation = useNavigation<NavigationProp<SharedStackParamList>>();
  const { activeContext, refreshActiveContext } = useAppContext();
  const section = route.params.section;
  // Latest clinic details (e.g. edited on the web) each time a page opens
  useFocusEffect(
    useCallback(() => {
      refreshActiveContext();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const isManager = activeContext?.role === 'medical-center-manager';
  const [editing, setEditing] = useState(false);
  const goBack = useCallback(() => navigation.goBack(), [navigation]);

  // "Edit" in the top bar for the profile (managers)
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight:
        section === 'profile' && isManager
          ? () => (
              <TouchableOpacity
                onPress={() => setEditing(true)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text allowFontScaling={false} style={st.headerBtn}>
                  Edit
                </Text>
              </TouchableOpacity>
            )
          : undefined,
    });
  }, [navigation, section, isManager]);

  return (
    <SafeAreaView style={st.safe} edges={['bottom', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={st.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {section === 'profile' && <ClinicProfileView />}
        {/* If a switch turns off while open, these call onClose: go back to the menu */}
        {section === 'photos' && (
          <ClinicPhotosSheet inline="page" visible onClose={goBack} />
        )}
        {section === 'followUps' && (
          <FollowUpSettingsSheet inline="page" visible onClose={goBack} />
        )}
        {section === 'payments' && (
          <FeeEditSettingsSheet inline="page" visible onClose={goBack} />
        )}
        {section === 'billing' && (
          <BillingSheet inline="page" visible onClose={goBack} />
        )}
      </ScrollView>
      {section === 'profile' && (
        <ClinicProfileSheet
          visible={editing}
          onClose={() => setEditing(false)}
        />
      )}
    </SafeAreaView>
  );
};

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.pageBg },
  content: {
    width: '100%',
    maxWidth: MAX_COLUMN_WIDTH,
    alignSelf: 'center',
    padding: SIZE(16),
    paddingBottom: SIZE(40),
    gap: SIZE(12),
  },
  flex: { flex: 1 },
  headerBtn: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(16),
  },
  sectionTitle: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: SIZE(14),
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(14),
    marginBottom: SIZE(16),
  },
  heroName: {
    fontSize: SIZE(17),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  heroSub: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  avatar: { width: SIZE(72), height: SIZE(72), borderRadius: SIZE(36) },
  avatarEmpty: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: SIZE(14),
    columnGap: SIZE(12),
  },
  info: { width: '100%' },
  infoHalf: { width: '47%', flexGrow: 1 },
  infoLabel: {
    fontSize: SIZE(11),
    fontFamily: fonts.medium,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  infoValue: {
    fontSize: SIZE(14),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
    marginTop: SIZE(4),
  },
});

export default SettingsSectionScreen;
