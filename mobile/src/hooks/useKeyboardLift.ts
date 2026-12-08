import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, LayoutChangeEvent, Platform, ScrollView } from 'react-native';

/**
 * Tracks soft keyboard height and calculates the adaptive bottom padding needed
 * on Android (e.g. Edge-to-Edge dialogs/modals where adjustResize does not shrink
 * the container), avoiding double-lifting when the window already resized.
 */
export function useKeyboardLift(isActive = true) {
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [currentHeight, setCurrentHeight] = useState(0);
  const baseHeightRef = useRef(0);
  const keyboardHeightRef = useRef(0);

  useEffect(() => {
    if (!isActive) {
      keyboardHeightRef.current = 0;
      setKeyboardHeight(0);
      return;
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const nextHeight = e.endCoordinates?.height ?? 0;
      keyboardHeightRef.current = nextHeight;
      setKeyboardHeight(nextHeight);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardHeightRef.current = 0;
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [isActive]);

  const onContainerLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    setCurrentHeight(h);
    if (keyboardHeightRef.current === 0 && h > 0) {
      baseHeightRef.current = h;
    }
  }, []);

  let androidLift = 0;
  if (Platform.OS === 'android' && keyboardHeight > 0) {
    const alreadyResized =
      baseHeightRef.current > 0 && currentHeight > 0
        ? Math.max(0, baseHeightRef.current - currentHeight)
        : 0;
    androidLift = Math.max(0, keyboardHeight - alreadyResized);
  }

  return {
    keyboardHeight,
    androidLift,
    isKeyboardVisible: keyboardHeight > 0,
    onContainerLayout
  };
}

/**
 * Keeps the currently focused field inside a ScrollView scrolled cleanly into
 * view both on focus and after the keyboard finishes animating open.
 */
export function useFocusedFieldAutoScroll(
  scrollViewRef: React.RefObject<React.ComponentRef<typeof ScrollView> | null>,
  keyboardHeight: number,
  topOffset = 20
) {
  const fieldYRef = useRef<Record<string, number>>({});
  const focusedKeyRef = useRef<string | null>(null);

  const registerFieldY = useCallback((key: string, y: number) => {
    fieldYRef.current[key] = y;
  }, []);

  const scrollKeyIntoView = useCallback(
    (key: string) => {
      const y = fieldYRef.current[key];
      if (typeof y !== 'number') return;
      requestAnimationFrame(() => {
        scrollViewRef.current?.scrollTo({
          y: Math.max(0, y - topOffset),
          animated: true
        });
      });
    },
    [scrollViewRef, topOffset]
  );

  const handleFieldFocus = useCallback(
    (key: string) => {
      focusedKeyRef.current = key;
      scrollKeyIntoView(key);
    },
    [scrollKeyIntoView]
  );

  const handleFieldBlur = useCallback((key: string) => {
    if (focusedKeyRef.current === key) {
      focusedKeyRef.current = null;
    }
  }, []);

  const clearFocus = useCallback(() => {
    focusedKeyRef.current = null;
  }, []);

  useEffect(() => {
    if (keyboardHeight <= 0 || !focusedKeyRef.current) return;
    const activeKey = focusedKeyRef.current;
    const timer = setTimeout(() => {
      scrollKeyIntoView(activeKey);
    }, 60);
    return () => clearTimeout(timer);
  }, [keyboardHeight, scrollKeyIntoView]);

  return {
    registerFieldY,
    handleFieldFocus,
    handleFieldBlur,
    clearFocus
  };
}
