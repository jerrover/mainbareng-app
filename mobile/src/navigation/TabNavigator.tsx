import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import {
  createBottomTabNavigator,
  BottomTabBarButtonProps
} from '@react-navigation/bottom-tabs';
import { THEME } from '../theme';
import { MainTabParamList } from './types';
import { useAuthStore } from '../store/authStore';
import { useProfileStore } from '../store/profileStore';
import { useReviewBadgeStore } from '../store/reviewBadgeStore';
import { useChatUnreadStore } from '../store/chatUnreadStore';

import ExploreScreen from '../screens/ExploreScreen';
import CreateSessionScreen from '../screens/CreateSessionScreen';
import MySessionsScreen from '../screens/MySessionsScreen';
import VenuesScreen from '../screens/VenuesScreen';
import ProfileScreen from '../screens/ProfileScreen';

const Tab = createBottomTabNavigator<MainTabParamList>();

function ExploreTabIcon({ color, focused }: { color: string; focused: boolean }) {
  const sw = focused ? 2 : 1.85;
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9.5} stroke={color} strokeWidth={sw} />
      <Polygon
        points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function SessionsTabIcon({ color, focused }: { color: string; focused: boolean }) {
  const sw = focused ? 2 : 1.85;
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={5} width={18} height={15} rx={3} stroke={color} strokeWidth={sw} />
      <Line x1={3} y1={10} x2={21} y2={10} stroke={color} strokeWidth={sw} />
      <Line x1={8} y1={3} x2={8} y2={7} stroke={color} strokeWidth={sw} strokeLinecap="round" />
      <Line x1={16} y1={3} x2={16} y2={7} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    </Svg>
  );
}

function VenuesTabIcon({ color, focused }: { color: string; focused: boolean }) {
  const sw = focused ? 2 : 1.85;
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={10} r={2.8} stroke={color} strokeWidth={sw} />
    </Svg>
  );
}

function ProfileTabIcon({ color, focused }: { color: string; focused: boolean }) {
  const sw = focused ? 2 : 1.85;
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={8} r={3.8} stroke={color} strokeWidth={sw} />
      <Path
        d="M5 20a7 7 0 0 1 14 0"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// Custom Center Action FAB with Geometric Plus (Figma 31:10378)
function CenterActionButton({ onPress }: BottomTabBarButtonProps) {
  return (
    <TouchableOpacity
      style={styles.centerFabContainer}
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityLabel="Buat Sesi Mabar Baru"
    >
      <View style={styles.centerFab}>
        {/* Mathematically Centered Geometric Plus Crossbars */}
        <View style={styles.plusCrossBox}>
          <View style={styles.plusBarHorizontal} />
          <View style={styles.plusBarVertical} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default function TabNavigator() {
  const insets = useSafeAreaInsets();
  const { user } = useAuthStore();
  const fetchProfile = useProfileStore((s) => s.fetchProfile);
  const pendingReviewCount = useReviewBadgeStore((s) => s.pendingCount);
  const refreshPendingReviews = useReviewBadgeStore((s) => s.refreshPendingReviews);
  const totalUnreadChat = useChatUnreadStore((s) => s.totalUnread);
  const refreshChatUnread = useChatUnreadStore((s) => s.refreshChatUnread);

  useEffect(() => {
    void fetchProfile(user);
    refreshPendingReviews(user?.id);
    refreshChatUnread(user?.id);
  }, [user, fetchProfile, refreshPendingReviews, refreshChatUnread]);

  // Safe area bottom inset untuk navbar Android (3 tombol / gesture pill)
  const safeBottom = Math.max(insets.bottom, 16);

  return (
    <Tab.Navigator
      initialRouteName="Explore"
      screenOptions={{
        headerShown: false,
        tabBarStyle: [
          styles.tabBarFullWidth,
          {
            paddingBottom: safeBottom,
            height: 60 + safeBottom
          }
        ],
        tabBarActiveTintColor: THEME.colors.primary,
        tabBarInactiveTintColor: THEME.colors.textMuted,
        tabBarLabelStyle: styles.tabBarLabel,
        tabBarItemStyle: styles.tabBarItem
      }}
    >
      {/* 1. Explore (Figma 31:10366) */}
      <Tab.Screen
        name="Explore"
        component={ExploreScreen}
        options={{
          tabBarLabel: 'Explore',
          tabBarIcon: ({ color, focused }) => (
            <ExploreTabIcon color={color} focused={focused} />
          )
        }}
      />

      {/* 2. Sesi Saya (Figma 35:1543 · SCR-17) */}
      <Tab.Screen
        name="MySessions"
        component={MySessionsScreen}
        options={{
          tabBarLabel: 'Sesi Saya',
          tabBarIcon: ({ color, focused }) => (
            <View style={styles.iconWithBadgeWrap}>
              <SessionsTabIcon color={color} focused={focused} />
              {totalUnreadChat > 0 && <View style={styles.chatUnreadDot} />}
              {pendingReviewCount > 0 && (
                <View style={styles.reviewBadge}>
                  <Text style={styles.reviewBadgeText}>
                    {pendingReviewCount > 9 ? '9+' : String(pendingReviewCount)}
                  </Text>
                </View>
              )}
            </View>
          )
        }}
      />

      {/* 3. Center Action Button: Buat Sesi (Figma 31:10378 - Exact Dead Center) */}
      <Tab.Screen
        name="Create"
        component={CreateSessionScreen}
        options={{
          tabBarLabel: () => null,
          tabBarStyle: { display: 'none' },
          tabBarButton: (props) => <CenterActionButton {...props} />
        }}
      />

      {/* 4. Venues Catalog (Figma 31:10382) */}
      <Tab.Screen
        name="Venues"
        component={VenuesScreen}
        options={{
          tabBarLabel: 'Venues',
          tabBarIcon: ({ color, focused }) => (
            <VenuesTabIcon color={color} focused={focused} />
          )
        }}
      />

      {/* 5. Profil (Figma 31:10387) */}
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: 'Profil',
          tabBarIcon: ({ color, focused }) => (
            <ProfileTabIcon color={color} focused={focused} />
          )
        }}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  // Full-Width Glass Dock (Linear / Strava style)
  tabBarFullWidth: {
    backgroundColor: THEME.colors.card, // #12141A
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border, // rgba(255, 255, 255, 0.08) hairline
    paddingHorizontal: 8,
    paddingTop: 6,
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.35,
    shadowRadius: 8
  },
  tabBarItem: {
    height: 48,
    justifyContent: 'center',
    alignItems: 'center'
  },
  tabBarLabel: {
    fontFamily: THEME.typography.fonts.regular,
    fontSize: 10,
    marginTop: 2,
    includeFontPadding: false
  },
  iconWithBadgeWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center'
  },
  reviewBadge: {
    position: 'absolute',
    top: -4,
    right: -11,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: THEME.colors.primary,
    borderWidth: 1.5,
    borderColor: THEME.colors.card,
    alignItems: 'center',
    justifyContent: 'center'
  },
  reviewBadgeText: {
    fontFamily: THEME.typography.fonts.extraBold,
    fontSize: 9,
    color: THEME.colors.textOnPrimary,
    includeFontPadding: false,
    textAlign: 'center'
  },
  chatUnreadDot: {
    position: 'absolute',
    top: -2,
    left: -6,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: THEME.colors.success,
    borderWidth: 1.5,
    borderColor: THEME.colors.card
  },

  // Center Action Button FAB (Sleek circular Neon Volt hero button)
  centerFabContainer: {
    flex: 1,
    top: -8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  centerFab: {
    width: 44,
    height: 44,
    borderRadius: THEME.radius.full,
    backgroundColor: THEME.colors.primary,
    borderWidth: 3,
    borderColor: THEME.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: THEME.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8
  },
  plusCrossBox: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  plusBarHorizontal: {
    position: 'absolute',
    width: 14,
    height: 2.5,
    borderRadius: 1.5,
    backgroundColor: THEME.colors.textOnPrimary
  },
  plusBarVertical: {
    position: 'absolute',
    width: 2.5,
    height: 14,
    borderRadius: 1.5,
    backgroundColor: THEME.colors.textOnPrimary
  }
});
