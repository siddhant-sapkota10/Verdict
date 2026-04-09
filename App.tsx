import React from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';

import Navigation from './src/navigation';
import { useAuth } from './src/hooks/useAuth';
import { AuthProvider } from './src/providers/AuthProvider';

const BG = '#0d0d0d';
const GREEN = '#1DB954';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';

function AppGate() {
  const { initializing, retryInitialization, sessionMode } = useAuth();

  if (!initializing) {
    return (
      <>
        <Navigation />
        {sessionMode === 'local_guest' && (
          <View style={styles.localGuestBanner}>
            <Text style={styles.localGuestTitle}>Local guest mode</Text>
            <Text style={styles.localGuestText}>
              Supabase guest auth is unavailable, so the app is continuing locally.
            </Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => {
                retryInitialization().catch((error) => {
                  console.warn('retryInitialization failed:', error);
                });
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.retryButtonText}>Retry Supabase Guest Sign-In</Text>
            </TouchableOpacity>
          </View>
        )}
      </>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      <View style={styles.center}>
        {initializing ? (
          <>
            <ActivityIndicator size="large" color={GREEN} style={styles.loader} />
            <Text style={styles.title}>Setting up your guest account...</Text>
            <Text style={styles.subtitle}>
              Restoring your Supabase session and profile.
            </Text>
          </>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppGate />
      <ExpoStatusBar style="light" />
    </AuthProvider>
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
    paddingHorizontal: 28,
    backgroundColor: BG,
  },
  loader: {
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryButton: {
    marginTop: 12,
    backgroundColor: GREEN,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignSelf: 'flex-start',
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#000000',
  },
  localGuestBanner: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 18,
    backgroundColor: '#171717',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  localGuestTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: GREEN,
    marginBottom: 4,
  },
  localGuestText: {
    fontSize: 12,
    fontWeight: '500',
    color: TEXT_MUTED,
    lineHeight: 17,
  },
});
