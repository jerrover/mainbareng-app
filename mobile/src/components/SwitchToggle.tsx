import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { THEME } from '../theme';

export interface SwitchToggleProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}

/**
 * Toggle minimal bergaya Bento: track gelap + knob volt saat aktif.
 * Dipakai di SettingsSheet (React Native tidak punya switch yang bisa di-style penuh).
 */
export default function SwitchToggle({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel
}: SwitchToggleProps) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => !disabled && onValueChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.track,
        value && styles.trackOn,
        disabled && styles.trackDisabled
      ]}
    >
      <View style={[styles.knob, value && styles.knobOn]} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  track: {
    width: 46,
    height: 27,
    borderRadius: THEME.radius.full,
    backgroundColor: '#1B1F2B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    justifyContent: 'center',
    paddingHorizontal: 3
  },
  trackOn: {
    backgroundColor: THEME.colors.primarySoft,
    borderColor: THEME.colors.primaryBorder
  },
  trackDisabled: {
    opacity: 0.45
  },
  knob: {
    width: 19,
    height: 19,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.textMuted
  },
  knobOn: {
    backgroundColor: THEME.colors.primary,
    transform: [{ translateX: 19 }]
  }
});
