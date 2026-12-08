import React, { useEffect } from 'react';
import {
  AccessibilityInfo,
  Animated,
  DimensionValue,
  Easing,
  StyleProp,
  View,
  ViewStyle
} from 'react-native';
import { THEME } from '../theme';

type SkeletonTone = 'default' | 'subtle' | 'strong';

const TONE_BG: Record<SkeletonTone, string> = {
  default: 'rgba(255, 255, 255, 0.12)',
  subtle: 'rgba(255, 255, 255, 0.08)',
  strong: 'rgba(255, 255, 255, 0.18)'
};

const PULSE_MIN = 0.38;
const PULSE_MAX = 0.85;

// Shared ref-counted pulse so every visible skeleton block breathes in sync
// and zero animations run when no skeleton is mounted.
const sharedPulse = new Animated.Value(PULSE_MIN);
let activeSkeletonCount = 0;
let activeLoop: Animated.CompositeAnimation | null = null;
let reduceMotionChecked = false;
let reduceMotionEnabled = false;

function startSharedPulseIfNeeded() {
  if (activeLoop || reduceMotionEnabled) return;

  if (!reduceMotionChecked) {
    reduceMotionChecked = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotionEnabled = enabled;
        if (enabled && activeLoop) {
          activeLoop.stop();
          activeLoop = null;
          sharedPulse.setValue(0.6);
        }
      })
      .catch(() => {});
  }

  activeLoop = Animated.loop(
    Animated.sequence([
      Animated.timing(sharedPulse, {
        toValue: PULSE_MAX,
        duration: 750,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true
      }),
      Animated.timing(sharedPulse, {
        toValue: PULSE_MIN,
        duration: 750,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true
      })
    ])
  );
  activeLoop.start();
}

function useSharedSkeletonOpacity(): Animated.Value {
  useEffect(() => {
    activeSkeletonCount += 1;
    if (activeSkeletonCount === 1) {
      startSharedPulseIfNeeded();
    }

    return () => {
      activeSkeletonCount = Math.max(0, activeSkeletonCount - 1);
      if (activeSkeletonCount === 0 && activeLoop) {
        activeLoop.stop();
        activeLoop = null;
        sharedPulse.setValue(reduceMotionEnabled ? 0.6 : PULSE_MIN);
      }
    };
  }, []);

  return sharedPulse;
}

export interface SkeletonBoxProps {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  tone?: SkeletonTone;
  style?: StyleProp<ViewStyle>;
}

/** Animated rectangular/rounded skeleton placeholder synced via shared pulse. */
export function SkeletonBox({
  width = '100%',
  height = 14,
  borderRadius = 6,
  tone = 'default',
  style
}: SkeletonBoxProps) {
  const opacity = useSharedSkeletonOpacity();

  return (
    <Animated.View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: TONE_BG[tone],
          opacity
        },
        style
      ]}
    />
  );
}

export interface SkeletonCircleProps {
  size: number;
  tone?: SkeletonTone;
  style?: StyleProp<ViewStyle>;
}

/** Circular skeleton placeholder (avatars, radar chart, badges). */
export function SkeletonCircle({
  size,
  tone = 'default',
  style
}: SkeletonCircleProps) {
  return (
    <SkeletonBox
      width={size}
      height={size}
      borderRadius={size / 2}
      tone={tone}
      style={style}
    />
  );
}

export interface SkeletonGroupProps {
  label?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/** Accessible wrapper for a skeleton section announcing loading state cleanly. */
export function SkeletonGroup({
  label = 'Memuat konten...',
  style,
  children
}: SkeletonGroupProps) {
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
      style={style}
    >
      {children}
    </View>
  );
}

export default SkeletonBox;
