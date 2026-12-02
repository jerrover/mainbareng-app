import React, { useEffect, useRef } from 'react';
import { View, ActivityIndicator, Linking } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  useFonts,
  Sora_400Regular,
  Sora_500Medium,
  Sora_600SemiBold,
  Sora_700Bold,
  Sora_800ExtraBold
} from '@expo-google-fonts/sora';
import RootNavigator, { navigationRef } from './src/navigation/RootNavigator';
import { supabase } from './src/services/supabase';
import { useAuthStore } from './src/store/authStore';
import { THEME } from './src/theme';

const queryClient = new QueryClient();

export default function App() {
  const setSession = useAuthStore((s) => s.setSession);
  const isAuthLoading = useAuthStore((s) => s.isLoading);

  const [fontsLoaded] = useFonts({
    Sora: Sora_400Regular,
    'Sora-Regular': Sora_400Regular,
    'Sora-Medium': Sora_500Medium,
    'Sora-SemiBold': Sora_600SemiBold,
    'Sora-Bold': Sora_700Bold,
    'Sora-ExtraBold': Sora_800ExtraBold
  });

  useEffect(() => {
    // 1. Initial session check
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    }).catch((err) => {
      console.warn('[Mabar App] Error getting initial session:', err);
      setSession(null);
    });

    // 2. Real-time auth listener for login/logout/refresh
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [setSession]);

  // 3. Deep link handler: mabar://reset-password dari email Supabase
  // detectSessionInUrl dimatikan di client, jadi token recovery di URL fragment
  // harus diproses manual lewat setSession() sebelum updateUser() bisa dipakai.
  useEffect(() => {
    let cancelled = false;

    const handleRecoveryUrl = async (url?: string | null) => {
      if (!url || cancelled) return;
      if (!url.includes('reset-password')) return;

      const fragment = url.split('#')[1] ?? url.split('?')[1] ?? '';
      const params = new URLSearchParams(fragment);
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      const type = params.get('type');

      if (accessToken && refreshToken) {
        try {
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken
          });
        } catch (err) {
          console.warn('[Mabar App] Gagal memasang sesi recovery:', err);
        }
      } else if (type === 'recovery') {
        console.warn('[Mabar App] Tautan recovery tanpa token; sesi mungkin kedaluwarsa.');
      }

      if (cancelled) return;
      if (navigationRef.isReady()) {
        navigationRef.navigate('ResetPassword');
      }
    };

    Linking.getInitialURL().then(handleRecoveryUrl).catch(() => {});

    const sub = Linking.addEventListener('url', (event) => {
      void handleRecoveryUrl(event.url);
    });

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  if (!fontsLoaded || isAuthLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: THEME.colors.background,
          justifyContent: 'center',
          alignItems: 'center'
        }}
      >
        <ActivityIndicator size="large" color={THEME.colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="light" />
        <NavigationContainer ref={navigationRef}>
          <RootNavigator />
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
