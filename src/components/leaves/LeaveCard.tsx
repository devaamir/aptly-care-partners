import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Pill, uiStyles } from '../ui';
import { getLeaveStatusPill } from '../StatusPill';
import type { Leave } from '../../services/types';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';
import { formatDisplayDate } from '../../utils/format';

const doctorProfileImg = require('../../assets/images/doctor-profile.png');

export type LeaveAction = 'edit' | 'cancel' | 'approve' | 'reject' | 'delete';

/** Today as YYYY-MM-DD in local time (leave dates are calendar dates). */
const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Same rules as the web's Leave Management page:
 * - Approve / Reject: manager or staff, pending, not created by a manager
 * - Cancel: pending or approved, not started yet
 * - Edit / Delete: not started yet, and pending (anyone) or approved (manager only)
 * Past, rejected and cancelled leaves have no actions.
 */
export const leaveActionsFor = (leave: Leave, role?: string): LeaveAction[] => {
  const isManager = role === 'medical-center-manager';
  const isAdmin = isManager || role === 'staff-member';
  const upcoming = leave.startDate >= todayYmd();
  const pending = leave.status === 'Pending';
  const approved = leave.status === 'Approved';
  const out: LeaveAction[] = [];
  if (isAdmin && pending && leave.creatorRole !== 'medical-center-manager') {
    out.push('approve', 'reject');
  }
  const canChange = upcoming && (pending || (approved && isManager));
  if (canChange) out.push('edit');
  if (upcoming && (pending || approved)) out.push('cancel');
  if (canChange) out.push('delete');
  return out;
};

const LABELS: Record<LeaveAction, string> = {
  approve: 'Approve',
  reject: 'Reject',
  edit: 'Edit',
  cancel: 'Cancel',
  delete: 'Delete',
};

interface Props {
  leave: Leave;
  /** Signed-in role, e.g. 'medical-center-manager', 'staff-member', 'doctor' */
  role?: string;
  showDoctor?: boolean;
  busy?: boolean;
  onAction: (action: LeaveAction, leave: Leave) => void;
}

const LeaveCard: React.FC<Props> = ({
  leave,
  role,
  showDoctor = true,
  busy,
  onAction,
}) => {
  const actions = leaveActionsFor(leave, role);
  const range =
    leave.startDate === leave.endDate
      ? formatDisplayDate(leave.startDate)
      : `${formatDisplayDate(leave.startDate)} – ${formatDisplayDate(
          leave.endDate,
        )}`;

  return (
    <View style={[uiStyles.card, styles.card, busy && styles.busy]}>
      <View style={uiStyles.row}>
        {showDoctor && (
          <Image
            source={
              leave.doctor?.profilePicture
                ? { uri: leave.doctor.profilePicture }
                : doctorProfileImg
            }
            style={styles.avatar}
          />
        )}
        <View style={uiStyles.flex1}>
          {showDoctor && (
            <Text
              allowFontScaling={false}
              style={styles.name}
              numberOfLines={1}
            >
              {leave.doctor?.name ?? 'Doctor'}
              {leave.doctor?.specialty ? (
                <Text style={styles.specialty}>
                  {' '}
                  · {leave.doctor.specialty}
                </Text>
              ) : null}
            </Text>
          )}
          <Text allowFontScaling={false} style={styles.range}>
            {range}
          </Text>
          <Text allowFontScaling={false} style={uiStyles.muted}>
            {leave.duration}
          </Text>
        </View>
        <Pill {...getLeaveStatusPill(leave.status)} />
      </View>

      {leave.reason ? (
        <Text allowFontScaling={false} style={styles.reason}>
          {leave.reason}
        </Text>
      ) : null}
      {leave.status === 'Rejected' && leave.rejectionReason ? (
        <Text allowFontScaling={false} style={styles.rejection}>
          Rejected: {leave.rejectionReason}
        </Text>
      ) : null}
      <Text allowFontScaling={false} style={styles.meta}>
        Applied {formatDisplayDate(leave.appliedDate)}
        {leave.creatorRole === 'doctor' ? ' by the doctor' : ' by the clinic'}
      </Text>

      {actions.length > 0 && (
        <View style={styles.actions}>
          {actions.map(a => (
            <TouchableOpacity
              key={a}
              style={[
                styles.btn,
                a === 'approve' && styles.btnPrimary,
                (a === 'reject' || a === 'delete') && styles.btnDanger,
              ]}
              onPress={() => onAction(a, leave)}
              disabled={busy}
              activeOpacity={0.75}
            >
              <Text
                allowFontScaling={false}
                style={[
                  styles.btnText,
                  a === 'approve' && styles.btnTextPrimary,
                  (a === 'reject' || a === 'delete') && styles.btnTextDanger,
                ]}
              >
                {LABELS[a]}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { marginBottom: SIZE(10) },
  busy: { opacity: 0.6 },
  avatar: {
    width: SIZE(40),
    height: SIZE(40),
    borderRadius: SIZE(20),
    backgroundColor: '#EEF2F6',
  },
  name: {
    fontSize: SIZE(14),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  specialty: {
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    fontSize: SIZE(12),
  },
  range: {
    fontSize: SIZE(13),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
    marginTop: SIZE(2),
  },
  reason: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    marginTop: SIZE(10),
  },
  rejection: {
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: '#B42318',
    marginTop: SIZE(6),
  },
  meta: {
    fontSize: SIZE(11),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    marginTop: SIZE(6),
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZE(8),
    marginTop: SIZE(12),
  },
  btn: {
    paddingVertical: SIZE(7),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  btnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  btnDanger: { borderColor: '#FECDCA' },
  btnText: {
    fontSize: SIZE(12),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  btnTextPrimary: { color: colors.white },
  btnTextDanger: { color: colors.danger },
});

export default LeaveCard;
