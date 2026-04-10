import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import HomeScreen from '../screens/HomeScreen';
import JoinRoomScreen from '../screens/JoinRoomScreen';
import DebateRoomScreen from '../screens/DebateRoomScreen';
import RoomVerdictScreen from '../screens/RoomVerdictScreen';
import AIDebateScreen from '../screens/AIDebateScreen';
import AIVerdictScreen from '../screens/AIVerdictScreen';
import OnboardingScreen from '../screens/OnboardingScreen';
import ProfileScreen from '../screens/ProfileScreen';
import { getHasSeenOnboarding } from '../lib/onboarding';
import { RootStackParamList, BottomTabParamList } from '../types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<BottomTabParamList>();

const BG = '#0d0d0d';
const GREEN = '#1DB954';
const TEXT_MUTED = '#888888';

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: '#111', borderTopColor: '#222' },
        tabBarActiveTintColor: GREEN,
        tabBarInactiveTintColor: TEXT_MUTED,
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export default function Navigation() {
  const [checkingOnboarding, setCheckingOnboarding] = useState(true);
  const [hasSeenOnboarding, setHasSeenOnboarding] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function check() {
      const seen = await getHasSeenOnboarding();
      if (mounted) {
        setHasSeenOnboarding(seen);
        setCheckingOnboarding(false);
      }
    }
    void check();
    return () => { mounted = false; };
  }, []);

  if (checkingOnboarding) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={styles.center}>
          <ActivityIndicator size="small" color={GREEN} style={styles.loader} />
          <Text style={styles.loadingText}>Loading ProveBall...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{ headerShown: false }}
        initialRouteName={hasSeenOnboarding ? 'MainTabs' : 'Onboarding'}
      >
        <Stack.Screen name="Onboarding" component={OnboardingScreen} />
        <Stack.Screen name="MainTabs" component={MainTabs} />
        <Stack.Screen name="JoinRoom" component={JoinRoomScreen} />
        <Stack.Screen
          name="DebateRoom"
          component={DebateRoomScreen}
          options={{ gestureEnabled: false, fullScreenGestureEnabled: false }}
        />
        <Stack.Screen name="RoomVerdict" component={RoomVerdictScreen} />
        <Stack.Screen
          name="AIDebate"
          component={AIDebateScreen}
          options={{ gestureEnabled: false, fullScreenGestureEnabled: false }}
        />
        <Stack.Screen name="AIVerdict" component={AIVerdictScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BG,
  },
  loader: {
    marginBottom: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '600',
    color: TEXT_MUTED,
  },
});
