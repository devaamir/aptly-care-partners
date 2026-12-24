// Centred yes/no dialog in the app's style (replaces the system Alert for
// confirmations). Same layout as the web's confirm modals: warning icon,
// title, message, then "keep" and "do it" buttons.
import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts } from '../styles/theme';
import { SIZE } from '../themes/sizes';

interface Props {
  visible: boolean;
  title: string;
  message: React.ReactNode;
  /** Small grey line under the message */
  hint?: string;
  cancelLabel?: string;
  confirmLabel: string;
  /** Label while working, e.g. "Deleting…" */
  busyLabel?: string;
  danger?: boolean;
  busy?: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
  /** Extra content, e.g. a reason field */
  children?: React.ReactNode;
}

const WarnIcon = ({ color }: { color: string }) => (
  <Svg width={SIZE(26)} height={SIZE(26)} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const ConfirmDialog: React.FC<Props> = ({
  visible,
  title,
  message,
  hint,
  cancelLabel = 'Go Back',
  confirmLabel,
  busyLabel,
  danger,
  busy,
  error,
  onCancel,
  onConfirm,
  children,
}) => (
  <Modal
    visible={visible}
    transparent
    animationType="fade"
    statusBarTranslucent
    onRequestClose={() => {
      if (!busy) onCancel();
    }}
  >
    <KeyboardAvoidingView
      style={st.overlay}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={st.dialog}>
        <View style={[st.icon, danger ? st.iconRed : st.iconAmber]}>
          <WarnIcon color={danger ? '#D92D20' : '#DC6803'} />
        </View>
        <Text allowFontScaling={false} style={st.title}>
          {title}
        </Text>
        <Text allowFontScaling={false} style={st.text}>
          {message}
        </Text>
        {hint ? (
          <Text allowFontScaling={false} style={st.hint}>
            {hint}
          </Text>
        ) : null}
        {children}
        {error ? (
          <Text allowFontScaling={false} style={st.error}>
            {error}
          </Text>
        ) : null}
        <View style={st.buttons}>
          <TouchableOpacity
            style={[st.btn, st.btnCancel]}
            onPress={onCancel}
            disabled={busy}
            activeOpacity={0.8}
          >
            <Text allowFontScaling={false} style={st.btnCancelText}>
              {cancelLabel}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[st.btn, danger ? st.btnDanger : st.btnPrimary]}
            onPress={onConfirm}
            disabled={busy}
            activeOpacity={0.85}
          >
            {busy ? (
              <View style={st.busyRow}>
                <ActivityIndicator size="small" color={colors.white} />
                {busyLabel ? (
                  <Text allowFontScaling={false} style={st.btnText}>
                    {busyLabel}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Text allowFontScaling={false} style={st.btnText}>
                {confirmLabel}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>
);

export const Bold: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Text style={st.bold}>{children}</Text>
);

const st = StyleSheet.create({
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
  icon: {
    width: SIZE(52),
    height: SIZE(52),
    borderRadius: SIZE(26),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SIZE(12),
  },
  iconRed: { backgroundColor: '#FEE4E2' },
  iconAmber: { backgroundColor: '#FEF0C7' },
  title: {
    fontSize: SIZE(17),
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
  hint: {
    fontSize: SIZE(12),
    fontFamily: fonts.regular,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: SIZE(6),
  },
  bold: { fontFamily: fonts.semiBold, color: colors.textPrimary },
  error: {
    fontSize: SIZE(12.5),
    fontFamily: fonts.medium,
    color: colors.danger,
    textAlign: 'center',
    marginTop: SIZE(10),
  },
  buttons: {
    flexDirection: 'row',
    gap: SIZE(10),
    marginTop: SIZE(18),
    alignSelf: 'stretch',
  },
  btn: {
    flex: 1,
    paddingVertical: SIZE(11),
    borderRadius: SIZE(10),
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnCancel: {
    borderWidth: 1,
    borderColor: '#D0D5DD',
    backgroundColor: colors.white,
  },
  btnCancelText: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.textPrimary,
  },
  btnPrimary: { backgroundColor: colors.primary },
  btnDanger: { backgroundColor: '#F04438' },
  btnText: {
    fontSize: SIZE(14),
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
  busyRow: { flexDirection: 'row', alignItems: 'center', gap: SIZE(6) },
});

export default ConfirmDialog;
