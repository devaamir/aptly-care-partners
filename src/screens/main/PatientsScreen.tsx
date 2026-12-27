import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Image,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import type { SharedStackParamList } from '../../navigation/types';
import { useFeatures } from '../../context/FeaturesContext';
import BookingSheet from '../../components/booking/BookingSheet';
import PatientActionsSheet from '../../components/PatientActionsSheet';
import { capitalize, formatAge } from '../../utils/format';
import { getPatients, searchPatients } from '../../services/api';
import type { Patient } from '../../services/types';
import { colors, typography, spacing, radius, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import Svg, { Path } from 'react-native-svg';

const userProfileImg = require('../../assets/images/user-profile.png');
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBarFill } from '../../components/ui';
import { AppHeader } from '../../components/AppHeader';
import GridFlatList from '../../components/GridFlatList';

const PatientsScreen: React.FC = () => {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const navigation = useNavigation<NavigationProp<SharedStackParamList>>();
  const { isOn } = useFeatures();
  const [booking, setBooking] = useState<{
    patient: Patient;
    followUp: boolean;
  } | null>(null);

  // Tapped patient: shows the actions sheet
  const [selected, setSelected] = useState<Patient | null>(null);
  const openPatient = (p: Patient) => setSelected(p);

  const fetchPatients = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await getPatients();
      if (res.success) setPatients(res.data);
    } catch {
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPatients();
  }, []);

  const handleSearch = async (val: string) => {
    setSearch(val);
    if (!val.trim()) {
      fetchPatients();
      return;
    }
    // Search by phone only when it looks like a phone number
    if (/^\d{5,}$/.test(val.trim())) {
      setSearching(true);
      try {
        const res = await searchPatients(val.trim());
        if (res.success) setPatients(res.data);
      } catch {
      } finally {
        setSearching(false);
      }
    } else {
      // Local name filter
      setPatients(prev =>
        prev.filter(p => p.name.toLowerCase().includes(val.toLowerCase())),
      );
    }
  };

  // Compact row; tapping it opens the full details (chevron shows it's tappable)
  const renderItem = ({ item }: { item: Patient }) => {
    const sub = [
      item.referenceId,
      formatAge(item.dateOfBirth),
      capitalize(item.gender),
    ]
      .filter(Boolean)
      .join(' • ');
    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.7}
        onPress={() => openPatient(item)}
        accessibilityRole="button"
        accessibilityHint="Opens patient details"
      >
        <Image source={userProfileImg} style={styles.avatar} />
        <View style={styles.info}>
          <Text
            allowFontScaling={false}
            style={styles.patientName}
            numberOfLines={1}
          >
            {item.name}
          </Text>
          {!!sub && (
            <Text allowFontScaling={false} style={styles.sub} numberOfLines={1}>
              {sub}
            </Text>
          )}
        </View>
        <Svg width={SIZE(20)} height={SIZE(20)} viewBox="0 0 24 24" fill="none">
          <Path
            d="M9 6l6 6-6 6"
            stroke={colors.textMuted}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBarFill />
      {/* Page title, like the other tabs */}
      <AppHeader title="Patients" inset={false} border={false} />
      {/* Search + Add */}
      <View style={styles.topRow}>
        <TextInput
          allowFontScaling={false}
          style={styles.searchInput}
          value={search}
          onChangeText={handleSearch}
          placeholder="Search by name or phone..."
          placeholderTextColor={colors.placeholder}
        />
        {searching && (
          <ActivityIndicator
            size="small"
            color={colors.primary}
            style={styles.searchSpinner}
          />
        )}
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : patients.length === 0 ? (
        <View style={styles.centered}>
          <Text allowFontScaling={false} style={styles.emptyText}>
            No patients found.
          </Text>
        </View>
      ) : (
        <GridFlatList
          data={patients}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchPatients(true)}
              tintColor={colors.primary}
            />
          }
        />
      )}

      <PatientActionsSheet
        patient={selected}
        canBook={isOn('booking')}
        canFollowUp={
          isOn('followUps') &&
          (selected?.visitCount == null || selected.visitCount > 0)
        }
        age={selected ? formatAge(selected.dateOfBirth) : ''}
        onClose={() => setSelected(null)}
        onBook={(p, followUp) => setBooking({ patient: p, followUp })}
        onHistory={p =>
          navigation.navigate('PatientHistory', {
            patientId: p.id,
            patientName: p.name,
            patientPhone: p.phoneNumber,
            patient: {
              referenceId: p.referenceId,
              gender: p.gender,
              dateOfBirth: p.dateOfBirth,
              deletedAt: p.deletedAt,
            },
          })
        }
      />
      <BookingSheet
        visible={!!booking}
        initialPatient={booking?.patient}
        startFollowUp={booking?.followUp}
        onClose={() => setBooking(null)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.pageBg },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    fontSize: typography.fontSizeSm,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchSpinner: { marginHorizontal: spacing.xs },
  list: { padding: spacing.base, gap: spacing.sm },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    paddingVertical: SIZE(12),
    paddingHorizontal: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
  },
  avatar: {
    width: SIZE(44),
    height: SIZE(44),
    borderRadius: radius.full,
  },
  info: { flex: 1 },
  patientName: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  sub: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    marginTop: SIZE(1),
  },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: typography.fontSizeBase, color: colors.textMuted },
});

export default PatientsScreen;
