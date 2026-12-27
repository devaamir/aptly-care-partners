import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Image,
  TextInput,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { deleteDoctor, getDoctors, parseApiError } from '../../services/api';
import type {
  AppointmentDoctor,
  DoctorStatusResult,
} from '../../services/types';
import { useFeatures } from '../../context/FeaturesContext';
import DoctorFormSheet from '../../components/doctors/DoctorFormSheet';
import DoctorStatusSheet from '../../components/doctors/DoctorStatusSheet';
import {
  DeleteDoctorDialog,
  DoctorActionsSheet,
} from '../../components/doctors/DoctorActionsSheet';
import DoctorSchedulesView from '../../components/doctors/DoctorSchedulesView';
import { Segmented } from '../../components/forms';
import { formatDateTime } from '../../utils/format';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import { useAppContext } from '../../context/AppContext';
import type { SharedStackParamList } from '../../navigation/types';
import { colors, fonts } from '../../styles/theme';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { StatusBarFill } from '../../components/ui';
import { AppHeader } from '../../components/AppHeader';
import { SIZE } from '../../themes/sizes';
import { SearchIcon, DoctorsIcon } from '../../assets/icons';
import GridFlatList from '../../components/GridFlatList';

const doctorProfileImg = require('../../assets/images/doctor-profile.png');

const STATUS_STYLE = {
  active: { label: 'Active', bg: '#ECFDF3', text: '#027A48' },
  inactive: { label: 'Disabled', bg: '#F2F4F7', text: '#475467' },
  pending: { label: 'Invite pending', bg: '#FFFAEB', text: '#B54708' },
};

const DoctorsScreen: React.FC = () => {
  const { activeContext } = useAppContext();
  const { isOn, reload: reloadFeatures } = useFeatures();
  const isManager = activeContext?.role === 'medical-center-manager';
  const disableOn = isOn('doctors.disable');
  const schedulesOn = isOn('doctors.schedules');
  const navigation = useNavigation<NavigationProp<SharedStackParamList>>();
  const [tab, setTab] = useState<'list' | 'schedules'>('list');
  const [doctors, setDoctors] = useState<AppointmentDoctor[]>([]);
  const [filtered, setFiltered] = useState<AppointmentDoctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [statusTarget, setStatusTarget] = useState<{
    doctor: AppointmentDoctor;
    mode: 'disable' | 'enable';
  } | null>(null);

  const fetchDoctors = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await getDoctors(activeContext?.medicalCenter.id);
        if (res.success) {
          // The server sends a doctor once per pending invitation; list each once
          const unique = res.data.filter(
            (d, i, all) => all.findIndex(x => x.id === d.id) === i,
          );
          setDoctors(unique);
        }
      } catch {
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeContext?.medicalCenter.id],
  );

  useEffect(() => {
    fetchDoctors();
  }, [fetchDoctors]);

  useEffect(() => {
    if (!schedulesOn && tab === 'schedules') setTab('list');
  }, [schedulesOn, tab]);

  // ⋯ menu and delete confirmation (styled like the web's)
  const [menuFor, setMenuFor] = useState<AppointmentDoctor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppointmentDoctor | null>(
    null,
  );
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const closeDelete = () => {
    setDeleteTarget(null);
    setDeleteError(null);
  };
  const handleDelete = async () => {
    const d = deleteTarget;
    if (!d) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await deleteDoctor(d.id);
      setDoctors(prev => prev.filter(x => x.id !== d.id));
      closeDelete();
    } catch (err) {
      const e = parseApiError(err, "Couldn't delete the doctor. Try again.");
      // Someone booked (or removed) meanwhile: the row is out of date
      if (
        e.code === 'DOCTOR_HAS_APPOINTMENTS' ||
        e.code === 'DOCTOR_NOT_FOUND'
      ) {
        closeDelete();
        fetchDoctors(true);
        Alert.alert("Couldn't delete", e.message);
      } else setDeleteError(e.message);
    } finally {
      setDeleteLoading(false);
    }
  };

  const openMenu = (d: AppointmentDoctor) => setMenuFor(d);

  const onStatusDone = (r: DoctorStatusResult) => {
    const name = statusTarget?.doctor.name ?? 'Doctor';
    setDoctors(prev =>
      prev.map(d =>
        d.id !== r.doctorId
          ? d
          : {
              ...d,
              status: r.status,
              disabledAt: r.disabledAt,
              disabledBy: r.disabledBy,
              disableReason: r.disableReason,
            },
      ),
    );
    setStatusTarget(null);
    const n = r.cancelledAppointmentCount;
    Alert.alert(
      r.status === 'inactive' ? 'Doctor disabled' : 'Doctor enabled',
      r.status === 'inactive'
        ? `${name} disabled${
            n > 0
              ? `. ${n} upcoming appointment${n === 1 ? '' : 's'} cancelled.`
              : '.'
          }`
        : `${name} can take bookings again.`,
    );
  };

  const onStatusStale = (message: string) => {
    setStatusTarget(null);
    Alert.alert('List out of date', message);
    reloadFeatures();
    fetchDoctors(true);
  };

  useEffect(() => {
    if (!search.trim()) {
      setFiltered(doctors);
      return;
    }
    const q = search.toLowerCase();
    setFiltered(
      doctors.filter(
        d =>
          d.name.toLowerCase().includes(q) ||
          d.specialties.some(s => s.name.toLowerCase().includes(q)),
      ),
    );
  }, [search, doctors]);

  const renderItem = ({ item }: { item: AppointmentDoctor }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() =>
        navigation.navigate('DoctorProfile', {
          doctorId: item.id,
          doctorName: item.name,
        })
      }
    >
      <Image
        source={
          item.profilePicture ? { uri: item.profilePicture } : doctorProfileImg
        }
        style={styles.avatar}
      />

      <View style={styles.info}>
        <Text
          allowFontScaling={false}
          style={styles.doctorName}
          numberOfLines={1}
        >
          {item.name.startsWith('Dr.') ? item.name : `Dr. ${item.name}`}
        </Text>
        <Text
          allowFontScaling={false}
          style={styles.specialty}
          numberOfLines={1}
        >
          {item.specialties.map(s => s.name).join(', ') || 'General Medicine'}
        </Text>
        <View style={styles.metaRow}>
          <Text allowFontScaling={false} style={styles.metaText}>
            {item.yearsOfExperience} yrs exp
          </Text>
          <View style={styles.metaDot} />
          <Text allowFontScaling={false} style={styles.metaText}>
            ₹{item.consultationFee}
          </Text>
          {(() => {
            const st =
              item.invitationStatus === 'pending'
                ? STATUS_STYLE.pending
                : item.status === 'inactive'
                ? STATUS_STYLE.inactive
                : null;
            return st ? (
              <View style={[styles.statusPill, { backgroundColor: st.bg }]}>
                <Text
                  allowFontScaling={false}
                  style={[styles.statusText, { color: st.text }]}
                >
                  {st.label}
                </Text>
              </View>
            ) : null;
          })()}
        </View>
        {item.status === 'inactive' && item.disabledAt && (
          <Text
            allowFontScaling={false}
            style={styles.disabledLine}
            numberOfLines={2}
          >
            Disabled {formatDateTime(item.disabledAt)}
            {item.disabledBy ? ` by ${item.disabledBy.name}` : ''}
            {item.disableReason ? ` · ${item.disableReason}` : ''}
          </Text>
        )}
      </View>
      <TouchableOpacity
        onPress={() => openMenu(item)}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        style={styles.menuBtn}
        accessibilityLabel={`More options for ${item.name}`}
      >
        {/* Vertical ⋮ */}
        <Svg width={SIZE(20)} height={SIZE(20)} viewBox="0 0 24 24">
          <Circle cx={12} cy={5} r={1.8} fill={colors.textMuted} />
          <Circle cx={12} cy={12} r={1.8} fill={colors.textMuted} />
          <Circle cx={12} cy={19} r={1.8} fill={colors.textMuted} />
        </Svg>
      </TouchableOpacity>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBarFill />
      {/* Header */}
      <AppHeader
        title="Doctors"
        count={doctors.length}
        inset={false}
        right={
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setShowAdd(true)}
            activeOpacity={0.8}
          >
            <Text allowFontScaling={false} style={styles.addBtnText}>
              + Add
            </Text>
          </TouchableOpacity>
        }
      />

      {schedulesOn && (
        <View style={styles.tabs}>
          <Segmented
            options={[
              { value: 'list', label: 'Doctors' },
              { value: 'schedules', label: 'Schedules' },
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>
      )}

      {tab === 'schedules' && schedulesOn ? (
        <DoctorSchedulesView />
      ) : (
        <>
          {/* Search Bar */}
          <View style={styles.searchContainer}>
            <View style={styles.searchBox}>
              <SearchIcon
                width={SIZE(16)}
                height={SIZE(16)}
                stroke={colors.textMuted}
              />
              <TextInput
                allowFontScaling={false}
                style={styles.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Search doctors or specialty..."
                placeholderTextColor={colors.placeholder}
                autoCorrect={false}
              />
              {search.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearch('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text allowFontScaling={false} style={styles.clearText}>
                    ✕
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Content */}
          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text allowFontScaling={false} style={styles.loadingText}>
                Loading doctors...
              </Text>
            </View>
          ) : filtered.length === 0 ? (
            <View style={styles.centered}>
              <View style={styles.emptyIconCircle}>
                <DoctorsIcon
                  width={SIZE(28)}
                  height={SIZE(28)}
                  stroke={colors.textMuted}
                />
              </View>
              <Text allowFontScaling={false} style={styles.emptyTitle}>
                {search ? 'No doctors found' : 'No doctors yet'}
              </Text>
              <Text allowFontScaling={false} style={styles.emptySubtitle}>
                {search
                  ? 'Try adjusting your search query.'
                  : 'Doctors assigned to this clinic will appear here.'}
              </Text>
            </View>
          ) : (
            <GridFlatList
              data={filtered}
              keyExtractor={item => item.id}
              renderItem={renderItem}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => fetchDoctors(true)}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                />
              }
            />
          )}
        </>
      )}

      <DoctorFormSheet
        visible={showAdd}
        onClose={() => setShowAdd(false)}
        onCreated={() => fetchDoctors(true)}
      />
      <DoctorActionsSheet
        doctor={menuFor}
        canToggle={
          !!menuFor &&
          disableOn &&
          isManager &&
          menuFor.invitationStatus !== 'pending'
        }
        deleteBlocked={!!menuFor && disableOn && !!menuFor.hasAppointments}
        isManager={isManager}
        onClose={() => setMenuFor(null)}
        onToggle={() => {
          const d = menuFor;
          if (d)
            setStatusTarget({
              doctor: d,
              mode: d.status === 'inactive' ? 'enable' : 'disable',
            });
        }}
        onDelete={() => setDeleteTarget(menuFor)}
      />
      <DeleteDoctorDialog
        name={deleteTarget?.name ?? null}
        loading={deleteLoading}
        error={deleteError}
        onCancel={closeDelete}
        onConfirm={handleDelete}
      />
      <DoctorStatusSheet
        doctor={statusTarget?.doctor ?? null}
        mode={statusTarget?.mode ?? 'disable'}
        onClose={() => setStatusTarget(null)}
        onDone={onStatusDone}
        onStale={onStatusStale}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.pageBg,
  },
  searchContainer: {
    backgroundColor: colors.white,
    paddingHorizontal: SIZE(16),
    paddingTop: SIZE(10),
    paddingBottom: SIZE(10),
    borderBottomWidth: 1,
    borderBottomColor: '#EAECF0',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.inputBg,
    borderRadius: SIZE(10),
    paddingHorizontal: SIZE(12),
    height: SIZE(42),
    borderWidth: 1,
    borderColor: '#EAECF0',
    gap: SIZE(8),
  },
  searchInput: {
    flex: 1,
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  clearText: {
    fontSize: SIZE(13),
    fontFamily: fonts.bold,
    color: colors.textMuted,
    padding: SIZE(2),
  },
  list: {
    padding: SIZE(16),
    gap: SIZE(12),
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: SIZE(14),
    borderWidth: 1,
    borderColor: '#EAECF0',
    padding: SIZE(14),
    gap: SIZE(12),
  },
  avatar: {
    width: SIZE(48),
    height: SIZE(48),
    borderRadius: SIZE(24),
    borderWidth: 1,
    borderColor: '#EAECF0',
    backgroundColor: '#EDF4FE',
  },
  info: {
    flex: 1,
    gap: SIZE(6),
  },
  doctorName: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  specialty: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
  },
  metaText: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  metaDot: {
    width: SIZE(3),
    height: SIZE(3),
    borderRadius: SIZE(2),
    backgroundColor: colors.textMuted,
  },
  addBtn: {
    backgroundColor: colors.primary,
    borderRadius: SIZE(8),
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(7),
  },
  addBtnText: {
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: SIZE(13),
  },
  tabs: {
    backgroundColor: colors.white,
    paddingHorizontal: SIZE(16),
    paddingTop: SIZE(10),
  },
  statusPill: {
    paddingHorizontal: SIZE(7),
    paddingVertical: SIZE(2),
    borderRadius: 999,
    marginLeft: SIZE(4),
  },
  statusText: { fontSize: SIZE(10), fontFamily: fonts.bold },
  disabledLine: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
  },
  menuBtn: {
    paddingHorizontal: SIZE(4),
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SIZE(24),
  },
  loadingText: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(10),
  },
  emptyIconCircle: {
    width: SIZE(60),
    height: SIZE(60),
    borderRadius: SIZE(30),
    backgroundColor: '#EAECF0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SIZE(12),
  },
  emptyTitle: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginBottom: SIZE(4),
  },
  emptySubtitle: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: SIZE(18),
  },
});

export default DoctorsScreen;
