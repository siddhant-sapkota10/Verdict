import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { useAuth } from '../hooks/useAuth';
import { getUserDebateHistory } from '../lib/supabase';
import { DebateRecord } from '../types';

const GREEN = '#1DB954';
const RED = '#E63946';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';

function formatGuestLabel(userId: string) {
  return `Guest ${userId.slice(0, 8)}`;
}

function formatDate(date: string) {
  return new Date(date).toLocaleDateString();
}

export default function ProfileScreen() {
  const { user, profile, refreshProfile, currentUserId, sessionMode } = useAuth();
  const [history, setHistory] = useState<DebateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfileData = useCallback(async (isRefresh = false) => {
    if (!currentUserId || sessionMode !== 'supabase') {
      setHistory([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError(null);

    try {
      await refreshProfile();
      const debateHistory = await getUserDebateHistory(currentUserId);
      setHistory(debateHistory);
    } catch (loadError) {
      console.warn('loadProfileData failed:', loadError);
      setError('Unable to load your profile history right now.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentUserId, refreshProfile, sessionMode]);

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
                ? `🔥 ${profile?.current_streak ?? 0}`
                : '0'}
            </Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Best</Text>
            <Text style={styles.statValue}>{profile?.best_streak ?? 0}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Recent debates</Text>

        {sessionMode === 'local_guest' ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Supabase sync unavailable</Text>
            <Text style={styles.emptyText}>
              You are using local guest mode, so debate history and cloud profile stats
              are not being synced to Supabase yet.
            </Text>
          </View>
        ) : loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator size="small" color={GREEN} style={{ marginBottom: 12 }} />
            <Text style={styles.loadingText}>Loading your debate history...</Text>
          </View>
        ) : error ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>History unavailable</Text>
            <Text style={styles.emptyText}>{error}</Text>
          </View>
        ) : history.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No debates saved yet</Text>
            <Text style={styles.emptyText}>
              Finish a debate and its verdict will appear here.
            </Text>
          </View>
        ) : (
          history.map((debate) => {
            const didWin = debate.winner === 'user';

            return (
              <View key={debate.id} style={styles.historyCard}>
                <View style={styles.historyHeader}>
                  <Text
                    style={styles.historyTopic}
                    numberOfLines={2}
                  >
                    {debate.topic}
                  </Text>
                  <Text
                    style={[
                      styles.resultBadge,
                      { color: didWin ? GREEN : RED },
                    ]}
                  >
                    {didWin ? 'WIN' : 'LOSS'}
                  </Text>
                </View>

                <Text style={styles.historyMeta}>
                  Score {debate.user_total}-{debate.opponent_total}
                </Text>
                <Text style={styles.historyReason} numberOfLines={2}>
                  {debate.winner_reasoning}
                </Text>
                <Text style={styles.historyDate}>{formatDate(debate.created_at)}</Text>
              </View>
            );
          })
        )}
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
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: TEXT,
    marginBottom: 12,
    letterSpacing: -0.3,
  },
  loadingCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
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
  historyCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 10,
  },
  historyTopic: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: TEXT,
    lineHeight: 21,
  },
  resultBadge: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  historyMeta: {
    fontSize: 13,
    fontWeight: '600',
    color: TEXT_MUTED,
    marginBottom: 6,
  },
  historyReason: {
    fontSize: 13,
    fontWeight: '500',
    color: TEXT,
    lineHeight: 19,
    marginBottom: 10,
  },
  historyDate: {
    fontSize: 12,
    fontWeight: '500',
    color: TEXT_MUTED,
  },
});
