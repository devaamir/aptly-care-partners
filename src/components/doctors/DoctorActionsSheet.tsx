// "⋯" menu for a doctor row (Doctors tab), and the delete confirmation.
// Same choices as the web: Enable/Disable, and Delete (blocked when the doctor has appointments).
import React from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Sheet } from '../ui';
import { colors, fonts } from '../../styles/theme';
import { SIZE } from '../../themes/sizes';

type IconProps = { color: string };
// "No entry" sign: the doctor stops taking bookings
const BanIcon: React.FC<IconProps> = ({ color }) => (
  <Svg width={SIZE(20)} height={SIZE(20)} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.8} />
    <Path
      d="M5.6 5.6l12.8 12.8"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
    />
  </Svg>
);
const CheckIcon: React.FC<IconProps> = ({ color }) => (
  <Svg width={SIZE(20)} height={SIZE(20)} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.8} />
    <Path
      d="m8 12.5 2.7 2.7L16 9.8"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);
const TrashIcon: React.FC<IconProps> = ({ color }) => (
  <Svg width={SIZE(20)} height={SIZE(20)} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 7h16M10 11v6M14 11v6M9 7V4.5h6V7"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M6 7l1 12.5A1.5 1.5 0 008.5 21h7a1.5 1.5 0 001.5-1.5L18 7"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

const RED = '#D92D20';

interface MenuProps {
  doctor: {
    name: string;
    status?: string;
    hasAppointments?: boolean;
    invitationStatus?: string;
  } | null;
  /** Show Enable / Disable (manager, switch on, not a pending invite) */
  canToggle: boolean;
  /** Delete is blocked while the doctor has appointments (only enforced when disabling is available) */
  deleteBlocked: boolean;
  isManager: boolean;
  onClose: () => void;
  onToggle: () => void;
  onDelete: () => void;
}

export const DoctorActionsSheet: React.FC<MenuProps> = ({
  doctor,
  canToggle,
  deleteBlocked,
  isManager,
  onClose,
  onToggle,
  onDelete,
}) => {
  const inactive = doctor?.status === 'inactive';
  // Run the action once the sheet has started closing
  const then = (fn: () => void) => () => {
    onClose();
    setTimeout(fn, 250);
  };
  return (
    <Sheet visible={!!doctor} title={doctor?.name ?? ''} onClose={onClose}>
      <View style={st.list}>
        {canToggle && (
          <TouchableOpacity
            style={st.row}
            activeOpacity={0.7}
            onPress={then(onToggle)}
          >
            <View style={[st.icon, inactive ? st.iconGreen : st.iconAmber]}>
              {inactive ? (
                <CheckIcon color="#027A48" />
              ) : (
                <BanIcon color="#B54708" />
              )}
            </View>
            <View style={st.flex}>
              <Text allowFontScaling={false} style={st.title}>
                {inactive ? 'Enable' : 'Disable'}
              </Text>
              <Text allowFontScaling={false} style={st.sub}>
                {inactive
                  ? 'Can take bookings again'
                  : 'Stops new bookings for this doctor'}
              </Text>
            </View>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[st.row, deleteBlocked && st.rowDisabled]}
          activeOpacity={0.7}
          disabled={deleteBlocked}
          onPress={then(onDelete)}
        >
          <View style={[st.icon, st.iconRed]}>
            <TrashIcon color={deleteBlocked ? '#FDA29B' : RED} />
          </View>
          <View style={st.flex}>
            <Text
              allowFontScaling={false}
              style={[st.title, st.danger, deleteBlocked && st.dangerOff]}
            >
              Delete
            </Text>
            <Text allowFontScaling={false} style={st.sub}>
              {deleteBlocked
                ? `Has appointments${isManager ? ', disable instead' : ''}`
                : 'Remove this doctor from the clinic'}
            </Text>
          </View>
        </TouchableOpacity>
      </View>
    </Sheet>
  );
};

interface ConfirmProps {
  name: string | null;
  loading: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

/** "Delete Doctor" confirmation, as on the web */
export const DeleteDoctorDialog: React.FC<ConfirmProps> = ({
  name,
  loading,
  error,
  onCancel,
  onConfirm,
}) => (
  <Modal
    visible={!!name}
    transparent
    animationType="fade"
    onRequestClose={loading ? () => {} : onCancel}
  >
    <View style={st.overlay}>
      <View style={st.dialog}>
        <View style={[st.icon, st.iconRed, st.dialogIcon]}>
          <TrashIcon color={RED} />
        </View>
        <Text allowFontScaling={false} style={st.dialogTitle}>
          Delete Doctor
        </Text>
        <Text allowFontScaling={false} style={st.dialogText}>
          Are you sure you want to remove <Text style={st.bold}>{name}</Text>{' '}
          from this clinic? This action cannot be undone.
        </Text>
        {!!error && (
          <Text allowFontScaling={false} style={st.error}>
            {error}
          </Text>
        )}
        <View style={st.buttons}>
          <TouchableOpacity
            style={[st.btn, st.btnCancel]}
            onPress={onCancel}
            disabled={loading}
          >
            <Text allowFontScaling={false} style={st.btnCancelText}>
              Cancel
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[st.btn, st.btnDelete]}
            onPress={onConfirm}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={colors.white} size="small" />
            ) : (
              <Text allowFontScaling={false} style={st.btnDeleteText}>
                Delete
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  </Modal>
);

const st = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: SIZE(10) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    padding: SIZE(12),
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowDisabled: { backgroundColor: '#F9FAFB' },
  icon: {
    width: SIZE(40),
    height: SIZE(40),
    borderRadius: SIZE(20),
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconAmber: { backgroundColor: '#FFFAEB' },
  iconGreen: { backgroundColor: '#ECFDF3' },
  iconRed: { backgroundColor: '#FEF3F2' },
  title: {
    fontSize: SIZE(15),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  danger: { color: RED },
  dangerOff: { color: '#FDA29B' },
  sub: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginTop: SIZE(1),
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(16,24,40,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SIZE(24),
  },
  dialog: {
    width: '100%',
    maxWidth: SIZE(380),
    backgroundColor: colors.white,
    borderRadius: SIZE(16),
    padding: SIZE(20),
    alignItems: 'center',
  },
  dialogIcon: { marginBottom: SIZE(12) },
  dialogTitle: {
    fontSize: SIZE(16),
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginBottom: SIZE(6),
  },
  dialogText: {
    fontSize: SIZE(13),
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: SIZE(19),
  },
  bold: { fontFamily: fonts.bold, color: colors.textPrimary },
  error: {
    alignSelf: 'stretch',
    marginTop: SIZE(12),
    fontSize: SIZE(12),
    fontFamily: fonts.medium,
    color: RED,
    backgroundColor: '#FEF3F2',
    borderRadius: SIZE(8),
    padding: SIZE(10),
  },
  buttons: {
    flexDirection: 'row',
    gap: SIZE(10),
    marginTop: SIZE(20),
    alignSelf: 'stretch',
  },
  btn: {
    flex: 1,
    height: SIZE(44),
    borderRadius: SIZE(10),
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnCancel: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  btnCancelText: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
  },
  btnDelete: { backgroundColor: '#F04438' },
  btnDeleteText: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
});
