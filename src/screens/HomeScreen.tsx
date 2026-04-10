import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { FOOTBALL_TOPICS } from '../constants/topics';
import { useAuth } from '../hooks/useAuth';
import { fetchTopics } from '../lib/roomDebate';
import { DebateTopic, RootStackParamList } from '../types';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'MainTabs'>;

const GREEN = '#1DB954';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';

const PAGE_SIZE = 8;

export default function HomeScreen() {
  const navigation = useNavigation<NavProp>();
  const { profile } = useAuth();

  const [topics, setTopics] = useState<DebateTopic[]>([]);
  const [loading, setLoading] = useState(true);
  const allTopicsRef = useRef<DebateTopic[]>([]);
  const pageRef = useRef(0);

  const loadTopics = useCallback(async () => {
    setLoading(true);
    const remote = await fetchTopics(80); // fetch a large batch once
    if (remote.length > 0) {
      allTopicsRef.current = remote;
    } else {
      allTopicsRef.current = FOOTBALL_TOPICS; // local fallback
    }
    pageRef.current = 0;
    setTopics(allTopicsRef.current.slice(0, PAGE_SIZE));
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadTopics();
  }, [loadTopics]);

  function handleReshuffle() {
    const all = allTopicsRef.current;
    if (all.length === 0) return;
    const nextPage = (pageRef.current + 1) % Math.ceil(all.length / PAGE_SIZE);
    pageRef.current = nextPage;
    const start = nextPage * PAGE_SIZE;
    setTopics(all.slice(start, start + PAGE_SIZE));
  }

  function handleSelectTopic(topic: DebateTopic) {
    Alert.alert(
      'Choose your opponent',
      topic.motion,
      [
        {
          text: 'vs AI',
          onPress: () =>
            navigation.navigate('AIDebate', {
              topicMotion: topic.motion,
              topicId: topic.id,
            }),
        },
        {
          text: 'vs Player',
          onPress: () =>
            navigation.navigate('DebateRoom', {
              topicMotion: topic.motion,
              topicId: topic.id,
            }),
        },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  }

  const elo = profile?.elo ?? 1200;
  const wins = profile?.wins ?? 0;
  const losses = profile?.losses ?? 0;
  const streak = profile?.current_streak ?? 0;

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
          <View style={styles.appNameRow}>
            <Image
              source={require('../../assets/logo.png')}
              style={styles.appLogo}
              resizeMode="contain"
            />
            <Text style={styles.appName}>
              <Text style={styles.appNameProve}>Prove</Text>
              <Text style={styles.appNameBall}>Ball</Text>
            </Text>
          </View>

          {/* Stats strip */}
          <View style={styles.statsRow}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>ELO</Text>
              <Text style={styles.statValue}>{elo}</Text>
            </View>
            <View style={[styles.statCell, styles.statCellBorder]}>
              <Text style={styles.statLabel}>Record</Text>
              <Text style={styles.statValue}>{wins}W–{losses}L</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>Streak</Text>
              <Text style={styles.statValue}>
                {streak > 0 ? `🔥 ${streak}` : '0'}
              </Text>
            </View>
          </View>
        </View>

        {/* ── Join a Room ── */}
        <TouchableOpacity
          style={styles.joinBtn}
          onPress={() => navigation.navigate('JoinRoom')}
          activeOpacity={0.85}
        >
          <Text style={styles.joinBtnText}>Join a Room</Text>
          <Text style={styles.joinBtnSub}>Enter a room code to join a friend</Text>
        </TouchableOpacity>

        {/* ── Topic list ── */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionHeader}>Pick a topic to debate</Text>
          <TouchableOpacity onPress={handleReshuffle} activeOpacity={0.7}>
            <Text style={styles.reshuffleBtn}>Reshuffle ↺</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={GREEN} />
          </View>
        ) : (
          topics.map((topic) => (
            <TouchableOpacity
              key={topic.id}
              style={styles.topicCard}
              onPress={() => handleSelectTopic(topic)}
              activeOpacity={0.82}
            >
              <View style={styles.topicContent}>
                <Text style={styles.topicMotion}>{topic.motion}</Text>
                <Text style={styles.topicCategory}>{topic.category}</Text>
              </View>
              <View style={styles.debateBtn}>
                <Text style={styles.debateBtnText}>Debate</Text>
              </View>
            </TouchableOpacity>
          ))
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
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  header: {
    paddingTop: 20,
    paddingBottom: 20,
  },
  appNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  appLogo: {
    width: 40,
    height: 40,
  },
  appName: {
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -1,
  },
  appNameProve: {
    color: TEXT,
  },
  appNameBall: {
    color: GREEN,
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: GREEN,
    borderRadius: 16,
    overflow: 'hidden',
  },
  statCell: {
    flex: 1,
    padding: 14,
    alignItems: 'center',
  },
  statCellBorder: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: BORDER,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: GREEN,
    letterSpacing: 1,
    marginBottom: 4,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '800',
    color: TEXT,
  },
  joinBtn: {
    backgroundColor: GREEN,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 20,
    marginBottom: 24,
  },
  joinBtnText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#000',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  joinBtnSub: {
    fontSize: 12,
    fontWeight: '500',
    color: '#000000aa',
  },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionHeader: {
    fontSize: 18,
    fontWeight: '800',
    color: TEXT,
    letterSpacing: -0.3,
  },
  reshuffleBtn: {
    fontSize: 14,
    fontWeight: '700',
    color: GREEN,
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  topicCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  topicContent: {
    flex: 1,
    gap: 4,
  },
  topicMotion: {
    fontSize: 14,
    fontWeight: '700',
    color: TEXT,
    lineHeight: 20,
  },
  topicCategory: {
    fontSize: 11,
    fontWeight: '600',
    color: TEXT_MUTED,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  debateBtn: {
    borderWidth: 1.5,
    borderColor: GREEN,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  debateBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: GREEN,
  },
});
