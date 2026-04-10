import React, { useCallback, useState } from 'react';
import {
  Alert,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { useAuth } from '../hooks/useAuth';
import { resetOnboarding } from '../lib/onboarding';

const GREEN = '#1DB954';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';

function formatGuestLabel(userId: string) {
  return `Guest ${userId.slice(0, 8)}`;
}


export default function ProfileScreen() {
  const { user, profile, refreshProfile, currentUserId, sessionMode } = useAuth();
  const [refreshing, setRefreshing] = useState(false);

  const loadProfileData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      await refreshProfile();
    } catch (e) {
      console.warn('refreshProfile failed:', e);
    } finally {
      setRefreshing(false);
    }
  }, [refreshProfile]);

  useFocusEffect(
    useCallback(() => {
      loadProfileData();
    }, [loadProfileData]),
  );

  const displayName =
    profile?.username ||
    (currentUserId ? formatGuestLabel(currentUserId) : 'Guest');
  const subtitle =
    sessionMode === 'supabase' && user?.id
      ? `Supabase user ID: ${user.id}`
      : currentUserId
        ? `Local guest ID: ${currentUserId}`
        : 'Connecting...';

  async function handleResetOnboarding() {
    await resetOnboarding();
    Alert.alert(
      'Onboarding reset',
      'Restart the app to see onboarding again.',
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadProfileData(true)}
            tintColor={GREEN}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerCard}>
          <Text style={styles.title}>{displayName}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
          <TouchableOpacity
            style={styles.resetButton}
            onPress={() => {
              void handleResetOnboarding();
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.resetButtonText}>Reset onboarding</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>ELO</Text>
            <Text style={styles.statValue}>{profile?.elo ?? 1200}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Record</Text>
            <Text style={styles.statValue}>
              {profile?.wins ?? 0}W-{profile?.losses ?? 0}L
            </Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Streak</Text>
            <Text style={styles.statValue}>
              {(profile?.current_streak ?? 0) > 0
                ? `\uD83D\uDD25 ${profile?.current_streak ?? 0}`
                : '0'}
            </Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Best</Text>
            <Text style={styles.statValue}>{profile?.best_streak ?? 0}</Text>
          </View>
        </View>

        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Room history coming soon</Text>
          <Text style={styles.emptyText}>
            Your completed ProveBall debates will appear here.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  headerCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: '900',
    color: TEXT,
    marginBottom: 8,
    letterSpacing: -0.8,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: TEXT_MUTED,
    lineHeight: 18,
  },
  resetButton: {
    alignSelf: 'flex-start',
    marginTop: 14,
    backgroundColor: '#121212',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  resetButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: GREEN,
    letterSpacing: 0.2,
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 24,
  },
  statCard: {
    flex: 1,
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 16,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: TEXT_MUTED,
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '800',
    color: TEXT,
  },
  emptyCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 20,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: TEXT,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    lineHeight: 20,
  },
});
