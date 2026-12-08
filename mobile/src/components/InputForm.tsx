import React, { useState } from 'react';
import {
  KeyboardTypeOptions,
  ReturnKeyTypeOptions,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle
} from 'react-native';
import { THEME } from '../theme';

export interface InputFormProps {
  label?: string;
  value: string;
  onChangeText?: (text: string) => void;
  placeholder?: string;
  helper?: string;
  error?: string | null;
  leftIcon?: string;
  rightIcon?: string;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  maxLength?: number;
  multiline?: boolean;
  editable?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  showCounter?: boolean;
  returnKeyType?: ReturnKeyTypeOptions;
  onFocus?: () => void;
  onBlur?: () => void;
  onSubmitEditing?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
}

export default function InputForm({
  label,
  value,
  onChangeText,
  placeholder,
  helper,
  error,
  leftIcon,
  rightIcon,
  secureTextEntry = false,
  keyboardType = 'default',
  maxLength,
  multiline = false,
  editable = true,
  autoCapitalize = 'sentences',
  showCounter = false,
  returnKeyType,
  onFocus,
  onBlur,
  onSubmitEditing,
  style,
  testID,
  inputRef
}: InputFormProps) {
  const [focused, setFocused] = useState(false);
  const hasError = Boolean(error);
  const borderColor = hasError
    ? THEME.colors.danger
    : focused
      ? THEME.colors.borderActive
      : THEME.colors.cardBorder;
  const labelColor = focused && !hasError ? THEME.colors.primary : THEME.colors.textSecondary;
  const hasLabelRow = Boolean(label) || (showCounter && Boolean(maxLength));

  return (
    <View style={style}>
      {hasLabelRow ? (
        <View style={styles.labelRow}>
          {label ? <Text style={[styles.label, { color: labelColor }]}>{label}</Text> : <View />}
          {showCounter && maxLength ? (
            <Text style={styles.counter}>
              {value.length} / {maxLength}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View
        style={[
          styles.box,
          multiline && styles.multilineBox,
          { borderColor, opacity: editable ? 1 : 0.6 }
        ]}
      >
        {leftIcon ? <Text style={styles.leftIcon}>{leftIcon}</Text> : null}
        <TextInput
          ref={inputRef}
          testID={testID}
          style={[
            styles.input,
            multiline && styles.multilineInput,
            focused && value.length > 0 && styles.inputFocused
          ]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={THEME.colors.textMuted}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          maxLength={maxLength}
          multiline={multiline}
          editable={editable}
          autoCapitalize={autoCapitalize}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          onFocus={() => {
            setFocused(true);
            onFocus?.();
          }}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          selectionColor={THEME.colors.primary}
          cursorColor={THEME.colors.primary}
        />
        {rightIcon ? <Text style={styles.rightIcon}>{rightIcon}</Text> : null}
      </View>

      {hasError ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : helper ? (
        <Text style={styles.helperText}>{helper}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6
  },
  label: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    includeFontPadding: false
  },
  counter: {
    ...THEME.typography.caption,
    color: THEME.colors.textMuted
  },
  box: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.cardElevated,
    borderWidth: 1,
    borderRadius: THEME.radius.md,
    paddingHorizontal: 16
  },
  multilineBox: {
    minHeight: 96,
    alignItems: 'flex-start',
    paddingVertical: 12
  },
  input: {
    flex: 1,
    ...THEME.typography.body,
    color: THEME.colors.text,
    paddingVertical: 0
  },
  inputFocused: {
    fontFamily: THEME.typography.fonts.semiBold
  },
  multilineInput: {
    textAlignVertical: 'top'
  },
  leftIcon: {
    fontFamily: THEME.typography.fonts.bold,
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginRight: 8,
    includeFontPadding: false
  },
  rightIcon: {
    fontFamily: THEME.typography.fonts.semiBold,
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginLeft: 8,
    includeFontPadding: false
  },
  helperText: {
    ...THEME.typography.caption,
    color: THEME.colors.textMuted,
    marginTop: 6
  },
  errorText: {
    ...THEME.typography.caption,
    color: THEME.colors.danger,
    marginTop: 6
  }
});
