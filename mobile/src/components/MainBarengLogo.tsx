import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { THEME } from '../theme';

export default function MainBarengLogo({ compact = false }: { compact?: boolean }) {
  return (
    <View style={[styles.brand, compact && styles.compactBrand]} accessible accessibilityLabel="MainBareng">
      <View style={[styles.mark, compact && styles.compactMark]}>
        <Text style={[styles.initial, compact && styles.compactText]}>M</Text>
      </View>
      <Text style={[styles.name, compact && styles.compactText]} numberOfLines={1}>
        MainBareng
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: {
    minHeight: THEME.components.buttonPrimary.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spatial.gridUnit
  },
  mark: {
    width: 30,
    height: 30,
    borderRadius: THEME.radius.sm,
    borderTopRightRadius: THEME.radius.xs,
    borderBottomLeftRadius: THEME.radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.colors.primary
  },
  initial: {
    ...THEME.typography.h3,
    color: THEME.colors.textOnPrimary
  },
  name: {
    ...THEME.typography.cardTitle,
    fontFamily: THEME.typography.fonts.extraBold,
    letterSpacing: -0.6,
    color: THEME.colors.text
  },
  compactBrand: {
    minHeight: 24,
    flexShrink: 0,
    gap: THEME.spatial.gridUnit * 0.75
  },
  compactMark: {
    width: 24,
    height: 24
  },
  compactText: {
    fontSize: 13,
    lineHeight: 18,
    includeFontPadding: false
  }
});
