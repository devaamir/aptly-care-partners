import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  type ViewStyle,
} from 'react-native';
import type { Appointment } from '../../services/types';
import Badge, { tokenStatusVariant } from '../Badge';
import { Pill } from '../ui';
import { ThreeDotsIcon } from '../../assets/icons';
import { drName, formatAge, linkId, paymentBadge } from '../../utils/format';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';

// The appointments list as a table on tablets, same columns as the web.
// 'full' (landscape) shows every column; 'compact' (portrait) drops
// Appointment ID, Age and Booking method, and puts the date under the session.

export type TableDensity = 'full' | 'compact';

const userProfileImg = require('../../assets/images/user-profile.png');
const doctorProfileImg = require('../../assets/images/doctor-profile.png');

type ColKey =
  | 'id'
  | 'patient'
  | 'age'
  | 'date'
  | 'session'
  | 'token'
  | 'doctor'
  | 'booking'
  | 'status'
  | 'payment'
  | 'actions';

const COL_FLEX: Record<ColKey, number> = {
  id: 1,
  patient: 1.6,
  age: 0.5,
  date: 1.3,
  session: 1.9,
  token: 0.6,
  doctor: 1.7,
  booking: 1,
  status: 1.1,
  payment: 1.2,
  actions: 0.35,
};

const LABELS: Record<ColKey, string> = {
  id: 'ID',
  patient: 'Patient',
  age: 'Age',
  date: 'Date',
  session: 'Session',
  token: 'Token',
  doctor: 'Doctor',
  booking: 'Booking',
  status: 'Status',
  payment: 'Payment',
  actions: '',
};

const columnsFor = (density: TableDensity, paymentsOn: boolean): ColKey[] => {
  const cols: ColKey[] =
    density === 'full'
      ? [
          'id',
          'patient',
          'age',
          'date',
          'session',
          'token',
          'doctor',
          'booking',
          'status',
          'payment',
          'actions',
        ]
      : [
          'token',
          'patient',
          'session',
          'doctor',
          'status',
          'payment',
          'actions',
        ];
  return paymentsOn ? cols : cols.filter(c => c !== 'payment');
};

const cell = (key: ColKey): ViewStyle => ({ flex: COL_FLEX[key] });

export const AppointmentsTableHeader: React.FC<{
  density: TableDensity;
  paymentsOn: boolean;
}> = ({ density, paymentsOn }) => (
  <View style={[st.row, st.headerRow]}>
    {columnsFor(density, paymentsOn).map(key => (
      <View key={key} style={[st.cell, cell(key)]}>
        <Text allowFontScaling={false} style={st.headerText} numberOfLines={1}>
          {LABELS[key].toUpperCase()}
        </Text>
      </View>
    ))}
  </View>
);

interface RowProps {
  item: Appointment;
  density: TableDensity;
  paymentsOn: boolean;
  /** Pre-formatted by the screen (same helpers as its cards) */
  session: string;
  date: string;
  last: boolean;
  onManage: () => void;
}

export const AppointmentsTableRow: React.FC<RowProps> = ({
  item,
  density,
  paymentsOn,
  session,
  date,
  last,
  onManage,
}) => {
  const pay = paymentsOn ? paymentBadge(item) : null;
  const online = item.creatorRole === 'patient';
  const isFollowUp = !!linkId(item.followUpOf);
  const movedFrom = !!linkId(item.movedFrom);
  const movedTo = !!linkId(item.movedTo);
  const specialty = item.doctor?.specialties?.[0]?.name;

  const render = (key: ColKey) => {
    switch (key) {
      case 'id':
        return (
          <Text allowFontScaling={false} style={st.text} numberOfLines={1}>
            {item.referenceId || '—'}
          </Text>
        );
      case 'patient':
        return (
          <View style={st.person}>
            <Image source={userProfileImg} style={st.avatar} />
            <View style={st.flex}>
              <Text allowFontScaling={false} style={st.name} numberOfLines={1}>
                {item.patient?.name || 'Unnamed Patient'}
              </Text>
              <Text allowFontScaling={false} style={st.sub} numberOfLines={1}>
                {item.patient?.phoneNumber || '—'}
              </Text>
              {(isFollowUp || movedFrom || movedTo) && (
                <View style={st.tags}>
                  {isFollowUp && (
                    <Pill label="Follow-up" bg="#F4F3FF" text="#5925DC" />
                  )}
                  {movedFrom && (
                    <Pill label="Rescheduled" bg="#EFF8FF" text="#175CD3" />
                  )}
                  {movedTo && (
                    <Pill label="Moved" bg="#F2F4F7" text="#475467" />
                  )}
                </View>
              )}
            </View>
          </View>
        );
      case 'age':
        return (
          <Text allowFontScaling={false} style={st.text} numberOfLines={1}>
            {formatAge(item.patient?.dateOfBirth).replace(' yrs', '') || '—'}
          </Text>
        );
      case 'date':
        return (
          <Text allowFontScaling={false} style={st.text} numberOfLines={1}>
            {date}
          </Text>
        );
      case 'session':
        return (
          <View>
            <Text allowFontScaling={false} style={st.text} numberOfLines={1}>
              {session}
            </Text>
            {density === 'compact' && (
              <Text allowFontScaling={false} style={st.sub} numberOfLines={1}>
                {date}
              </Text>
            )}
          </View>
        );
      case 'token':
        return (
          <View style={st.token}>
            <Text allowFontScaling={false} style={st.tokenText}>
              {String(item.tokenNumber ?? '').padStart(2, '0') || '—'}
            </Text>
          </View>
        );
      case 'doctor':
        return (
          <View style={st.person}>
            <Image
              source={
                item.doctor?.profilePicture
                  ? { uri: item.doctor.profilePicture }
                  : doctorProfileImg
              }
              style={st.avatar}
            />
            <View style={st.flex}>
              <Text allowFontScaling={false} style={st.name} numberOfLines={1}>
                {drName(item.doctor?.name)}
              </Text>
              {specialty ? (
                <Text allowFontScaling={false} style={st.sub} numberOfLines={1}>
                  {specialty}
                </Text>
              ) : null}
            </View>
          </View>
        );
      case 'booking':
        return online ? (
          <Pill label="Online" bg="#EFF8FF" text="#175CD3" />
        ) : (
          <Pill label="Offline" bg="#FDF2FA" text="#C11574" />
        );
      case 'status':
        return (
          <Badge
            label={item.tokenStatus}
            variant={tokenStatusVariant(item.tokenStatus)}
          />
        );
      case 'payment':
        return pay ? <Pill {...pay} /> : null;
      case 'actions':
        return (
          <TouchableOpacity
            onPress={onManage}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Manage token"
            style={st.dots}
          >
            <ThreeDotsIcon width={SIZE(18)} height={SIZE(18)} />
          </TouchableOpacity>
        );
    }
  };

  return (
    <TouchableOpacity
      style={[st.row, st.bodyRow, last && st.lastRow]}
      activeOpacity={0.7}
      onPress={onManage}
    >
      {columnsFor(density, paymentsOn).map(key => (
        <View key={key} style={[st.cell, cell(key)]}>
          {render(key)}
        </View>
      ))}
    </TouchableOpacity>
  );
};

const st = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZE(12),
    backgroundColor: colors.white,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#EAECF0',
  },
  headerRow: {
    backgroundColor: '#F9FAFB',
    borderTopWidth: 1,
    borderTopLeftRadius: SIZE(14),
    borderTopRightRadius: SIZE(14),
    paddingVertical: SIZE(12),
    borderBottomWidth: 1,
  },
  bodyRow: {
    paddingVertical: SIZE(12),
    borderBottomWidth: 1,
    borderBottomColor: '#F2F4F7',
  },
  lastRow: {
    borderBottomColor: '#EAECF0',
    borderBottomLeftRadius: SIZE(14),
    borderBottomRightRadius: SIZE(14),
  },
  cell: { paddingHorizontal: SIZE(6), alignItems: 'flex-start' },
  headerText: {
    fontSize: SIZE(11),
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
    letterSpacing: 0.3,
  },
  text: {
    fontSize: SIZE(13),
    fontFamily: fonts.medium,
    color: colors.textPrimary,
  },
  person: { flexDirection: 'row', alignItems: 'center', gap: SIZE(8) },
  avatar: {
    width: SIZE(32),
    height: SIZE(32),
    borderRadius: SIZE(16),
    backgroundColor: '#EDF4FE',
  },
  name: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  sub: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(1),
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZE(4),
    marginTop: SIZE(4),
  },
  token: {
    minWidth: SIZE(32),
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(5),
    borderRadius: SIZE(8),
    backgroundColor: '#F2F4F7',
    alignItems: 'center',
  },
  tokenText: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  dots: { alignSelf: 'flex-end', padding: SIZE(4) },
});
