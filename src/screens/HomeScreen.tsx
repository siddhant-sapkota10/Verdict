import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { FOOTBALL_TOPICS } from '../constants/topics';
import { useAuth } from '../hooks/useAuth';
import { RootStackParamList, DebateTopic } from '../types';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'MainTabs'>;

const GREEN = '#1DB954';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';

const HOT_TOPIC = FOOTBALL_TOPICS[0];
const MORE_TOPICS = FOOTBALL_TOPICS.slice(1, 9);

export default function HomeScreen() {
  const navigation = useNavigation<NavProp>();
  const { profile } = useAuth();

  function goToDebate(topic: DebateTopic) {
    navigation.navigate('Debate', { topicId: topic.id, topic: topic.title });
  }

  const elo = profile?.elo ?? 1200;
  const wins = profile?.wins ?? 0;
  const losses = profile?.losses ?? 0;
  const currentStreak = profile?.current_streak ?? 0;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Header ── */}
        <View style={styles.header}>
          <Text style={styles.appName}>Verdict</Text>
          <View style={styles.statsRow}>
            <View style={styles.eloBadge}>
              <Text style={styles.eloLabel}>ELO</Text>
              <Text style={styles.eloValue}>{elo}</Text>
            </View>
            <View style={styles.record}>
              <Text style={styles.recordWins}>{wins}W</Text>
              <Text style={styles.recordSep}> – </Text>
              <Text style={styles.recordLosses}>{losses}L</Text>
            </View>
            <View style={styles.streakBadge}>
              <Text style={styles.streakValue}>
                {currentStreak > 0 ? `🔥 ${currentStreak}` : 'Bounce back'}
              </Text>
            </View>
          </View>
        </View>

        {/* ── Daily Hot Topic ── */}
        <View style={styles.hotCard}>
          <View style={styles.hotLabelRow}>
            <View style={styles.hotDot} />
            <Text style={styles.hotLabel}>TODAY'S HOT TOPIC</Text>
          </View>
          <Text style={styles.hotTitle}>{HOT_TOPIC.title}</Text>
          <TouchableOpacity
            style={styles.debateThisBtn}
            onPress={() => goToDebate(HOT_TOPIC)}
            activeOpacity={0.85}
          >
            <Text style={styles.debateThisText}>Debate This</Text>
          </TouchableOpacity>
        </View>

        {/* ── More Topics ── */}
        <Text style={styles.sectionHeader}>More topics</Text>

        {MORE_TOPICS.map((topic) => (
          <View key={topic.id} style={styles.topicCard}>
            <Text style={styles.topicTitle}>{topic.title}</Text>
            <TouchableOpacity
              style={styles.debateBtn}
              onPress={() => goToDebate(topic)}
              activeOpacity={0.8}
            >
              <Text style={styles.debateBtnText}>Debate</Text>
            </TouchableOpacity>
          </View>
        ))}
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
    paddingHorizontal: 16,
    paddingBottom: 40,
  },

  // Header
  header: {
    paddingTop: 20,
    paddingBottom: 24,
  },
  appName: {
    fontSize: 34,
    fontWeight: '900',
    color: TEXT,
    letterSpacing: -1,
    marginBottom: 12,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  eloBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: GREEN,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    gap: 6,
  },
  eloLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: GREEN,
    letterSpacing: 1,
  },
  eloValue: {
    fontSize: 14,
    fontWeight: '800',
    color: TEXT,
  },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recordWins: {
    fontSize: 16,
    fontWeight: '800',
    color: GREEN,
  },
  recordSep: {
    fontSize: 16,
    fontWeight: '400',
    color: TEXT_MUTED,
  },
  recordLosses: {
    fontSize: 16,
    fontWeight: '800',
    color: '#e74c3c',
  },
  streakBadge: {
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  streakValue: {
    fontSize: 12,
    fontWeight: '700',
    color: TEXT,
  },

  // Hot topic card
  hotCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: GREEN,
    borderRadius: 16,
    padding: 20,
    marginBottom: 28,
  },
  hotLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  hotDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: GREEN,
  },
  hotLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: GREEN,
    letterSpacing: 1.5,
  },
  hotTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: TEXT,
    lineHeight: 30,
    marginBottom: 20,
  },
  debateThisBtn: {
    backgroundColor: GREEN,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  debateThisText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#000000',
    letterSpacing: 0.3,
  },

  // Section header
  sectionHeader: {
    fontSize: 20,
    fontWeight: '800',
    color: TEXT,
    marginBottom: 12,
    letterSpacing: -0.3,
  },

  // Topic cards
  topicCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  topicTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: TEXT,
    lineHeight: 21,
  },
  debateBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: GREEN,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  debateBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: GREEN,
  },
});
