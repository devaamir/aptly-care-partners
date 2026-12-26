import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  type KeyboardTypeOptions,
  type ViewStyle,
} from 'react-native';
import { colors, typography, spacing, radius, fonts } from '../styles/theme';
import { SIZE } from '../themes/sizes';
import SecurityEyeIcon from '../assets/icons/security-eye.svg';
import EyeOpenIcon from '../assets/icons/eye-open.svg';

interface InputFieldProps {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
  editable?: boolean;
  multiline?: boolean;
  numberOfLines?: number;
  error?: string;
  style?: ViewStyle;
  rightElement?: React.ReactNode;
  leftIcon?: React.ReactNode;
}

const InputField: React.FC<InputFieldProps> = ({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  keyboardType = 'default',
  autoCapitalize = 'none',
  autoCorrect = false,
  editable = true,
  multiline = false,
  numberOfLines = 1,
  error,
  style,
  rightElement,
  leftIcon,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = secureTextEntry;

  return (
    <View style={[styles.container, style]}>
      {label ? (
        <Text allowFontScaling={false} style={styles.label}>
          {label}
        </Text>
      ) : null}
      <View style={[styles.inputWrapper, error ? styles.inputError : null]}>
        {leftIcon && <View style={styles.leftIcon}>{leftIcon}</View>}
        <TextInput
          allowFontScaling={false}
          style={[
            styles.input,
            multiline && styles.multiline,
            !editable && styles.disabled,
          ]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          secureTextEntry={isPassword && !showPassword}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          editable={editable}
          multiline={multiline}
          numberOfLines={multiline ? numberOfLines : undefined}
          textAlignVertical={multiline ? 'top' : 'center'}
        />
        {isPassword && (
          <TouchableOpacity
            onPress={() => setShowPassword(v => !v)}
            style={styles.eyeButton}
          >
            {showPassword ? (
              <EyeOpenIcon width={20} height={20} />
            ) : (
              <SecurityEyeIcon width={20} height={20} />
            )}
          </TouchableOpacity>
        )}
        {rightElement && !isPassword && (
          <View style={styles.rightElement}>{rightElement}</View>
        )}
      </View>
      {error ? (
        <Text allowFontScaling={false} style={styles.errorText}>
          {error}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.base,
  },
  label: {
    fontSize: typography.fontSizeSm,
    fontFamily: fonts.medium,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.inputBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
  },
  input: {
    flex: 1,
    fontSize: SIZE(14),
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    paddingVertical: spacing.md,
    minHeight: 46,
  },
  multiline: {
    minHeight: 90,
    paddingTop: spacing.md,
  },
  disabled: {
    color: colors.textSecondary,
  },
  inputError: {
    borderColor: colors.danger,
  },
  eyeButton: {
    paddingLeft: spacing.sm,
    paddingVertical: spacing.sm,
  },
  rightElement: {
    paddingLeft: spacing.sm,
  },
  leftIcon: {
    paddingRight: spacing.sm,
  },
  errorText: {
    fontSize: typography.fontSizeXs,
    color: colors.danger,
    marginTop: spacing.xs,
  },
});

export default InputField;
