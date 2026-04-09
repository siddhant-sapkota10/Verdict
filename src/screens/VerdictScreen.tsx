import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import ViewShot from 'react-native-view-shot';

import VerdictCard from '../components/VerdictCard';
import { useAuth } from '../hooks/useAuth';
import { judgeDebate } from '../lib/claude';
import { calculateEloChange } from '../lib/elo';
import {
  createDebateRecord,
  updateUserRecordAfterDebate,
} from '../lib/supabase';
import {
  getBestCategory,
  getIntensityLabel,
  getMomentumMessage,
  getScoreDifference,
  getStreakLabel,
  getSuggestedDifficulty,
  getSuggestedReplayLabel,
  getVerdictIntensity,
} from '../lib/verdictPresentation';
import { Profile, RootStackParamList } from '../types';
import { DebateVerdict, ScoreBreakdown } from '../types/verdict';

type VerdictRouteProp = RouteProp<RootStackParamList, 'Verdict'>;
type NavProp = NativeStackNavigationProp<RootStackParamList, 'Verdict'>;

const GREEN = '#1DB954';
const RED = '#E63946';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';

const SCORE_LABELS: { key: keyof ScoreBreakdown; label: string }[] = [
  { key: 'argument_clarity', label: 'Clarity' },
  { key: 'evidence_quality', label: 'Evidence' },
  { key: 'persuasiveness', label: 'Persuasion' },
  { key: 'rebuttal_effectiveness', label: 'Rebuttal' },
];

type ScreenState = 'loading' | 'result' | 'error';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type ProgressDelta = {
  oldElo: number;
  newElo: number;
  eloChange: number;
  currentStreak: number;
  bestStreak: number;
};

function makeAnimValues() {
  return Array.from({ length: 8 }, () => new Animated.Value(0));
}

function formatTranscriptSource(source: RootStackParamList['Verdict']['userTranscriptSource']) {
  return source === 'deepgram' ? 'Deepgram transcript' : 'Fallback transcript';
}

export default function VerdictScreen() {
  const navigation = useNavigation<NavProp>();
  const route = useRoute<VerdictRouteProp>();
  const {
    topicId,
    topic,
    rawUserTranscript,
    userTranscript,
    userTranscriptSource,
    transcriptQualityWarning,
    opponentTranscript,
    opponentMode,
  } = route.params;
  const { currentUserId, profile, refreshProfile, sessionMode } = useAuth();

  const [screenState, setScreenState] = useState<ScreenState>('loading');
  const [verdict, setVerdict] = useState<DebateVerdict | null>(null);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [sharingInProgress, setSharingInProgress] = useState(false);
  const [updatedProfile, setUpdatedProfile] = useState<Profile | null>(null);
  const [progressDelta, setProgressDelta] = useState<ProgressDelta | null>(null);

  const animValues = useRef(makeAnimValues()).current;
  const hasPersistedRef = useRef(false);
  const viewShotRef = useRef<ViewShot | null>(null);
  const resultCardScale = useRef(new Animated.Value(0.96)).current;
  const resultCardOpacity = useRef(new Animated.Value(0)).current;
  const progressReveal = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    judgeDebate(topic, userTranscript, opponentTranscript)
      .then((result) => {
        setVerdict(result);
        setScreenState('result');
      })
      .catch(() => {
        setScreenState('error');
      });
  }, [opponentTranscript, topic, userTranscript]);

  useEffect(() => {
    if (screenState !== 'result' || !verdict) return;

    const userScores = SCORE_LABELS.map((s) => verdict.user[s.key] as number);
    const oppScores = SCORE_LABELS.map((s) => verdict.opponent[s.key] as number);
    const allTargets = [...userScores, ...oppScores];

    Animated.sequence([
      Animated.delay(300),
      Animated.stagger(
        110,
        animValues.map((val, i) =>
          Animated.timing(val, {
            toValue: allTargets[i],
            duration: 950,
            useNativeDriver: false,
          }),
        ),
      ),
    ]).start();

    Animated.parallel([
      Animated.timing(resultCardOpacity, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }),
      Animated.spring(resultCardScale, {
        toValue: 1,
        friction: 8,
        tension: 90,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(220),
        Animated.timing(progressReveal, {
          toValue: 1,
          duration: 280,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [animValues, progressReveal, screenState, verdict]);

  useEffect(() => {
    if (screenState !== 'result' || !verdict || hasPersistedRef.current) {
      return;
    }

    if (sessionMode !== 'supabase' || !currentUserId) {
      hasPersistedRef.current = true;
      setSaveState('error');
      return;
    }

    const userId = currentUserId;
    const settledVerdict = verdict;
    const didUserWin = settledVerdict.winner === 'user';
    const oldElo = profile?.elo ?? 1200;
    const opponentElo = oldElo;
    const scoreDifference = getScoreDifference(settledVerdict);
    const eloChange = calculateEloChange(
      oldElo,
      opponentElo,
      didUserWin,
      scoreDifference,
    );
    hasPersistedRef.current = true;
    let cancelled = false;

    async function persistVerdict() {
      setSaveState('saving');

      try {
        await createDebateRecord({
          userId,
          topic,
          userTranscript,
          opponentTranscript,
          opponentMode,
          verdict: settledVerdict,
        });

        const nextProfile = await updateUserRecordAfterDebate(userId, didUserWin, eloChange);
        if (!cancelled) {
          setUpdatedProfile(nextProfile);
          setProgressDelta({
            oldElo,
            newElo: nextProfile.elo,
            eloChange,
            currentStreak: nextProfile.current_streak,
            bestStreak: nextProfile.best_streak,
          });
        }
        console.log('ELO old:', oldElo);
        console.log('ELO new:', nextProfile.elo);
        console.log('ELO change:', eloChange);
        console.log('Current streak:', nextProfile.current_streak);
        console.log('Best streak:', nextProfile.best_streak);
        await refreshProfile();

        if (!cancelled) {
          setSaveState('saved');
        }
      } catch (error) {
        console.warn('persistVerdict failed:', error);
        if (!cancelled) {
          setSaveState('error');
        }
      }
    }

    persistVerdict();

    return () => {
      cancelled = true;
    };
  }, [
    currentUserId,
    opponentMode,
    opponentTranscript,
    profile?.elo,
    refreshProfile,
    screenState,
    sessionMode,
    topic,
    userTranscript,
    verdict,
  ]);

  function goHome() {
    navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
  }

  function runItBack() {
    navigation.replace('Debate', {
      topicId,
      topic,
      prototypeDifficulty: 'adaptive',
    });
  }

  function startReplayLane(difficulty: RootStackParamList['Debate']['prototypeDifficulty']) {
    navigation.replace('Debate', {
      topicId,
      topic,
      prototypeDifficulty: difficulty,
    });
  }

  async function handleShare() {
    if (!verdict || sharingInProgress) {
      return;
    }

    try {
      setSharingInProgress(true);

      const isSharingAvailable = await Sharing.isAvailableAsync();
      if (!isSharingAvailable) {
        Alert.alert('Sharing unavailable', 'Sharing is not available on this device.');
        return;
      }

      await new Promise<void>((resolve) => setTimeout(resolve, 250));

      const capturedUri = await viewShotRef.current?.capture?.();
      if (!capturedUri) {
        throw new Error('View capture returned no image.');
      }

      const outputUri = `${FileSystem.cacheDirectory}verdict-share-${Date.now()}.png`;
      await FileSystem.copyAsync({
        from: capturedUri,
        to: outputUri,
      });

      await Sharing.shareAsync(outputUri, {
        mimeType: 'image/png',
        dialogTitle: 'Share your Verdict result',
        UTI: 'public.png',
      });
    } catch (error) {
      console.warn('handleShare failed:', error);
      Alert.alert(
        'Share failed',
        'We could not prepare your result image. Please try again.',
      );
    } finally {
      setSharingInProgress(false);
    }
  }

  function retry() {
    setScreenState('loading');
    setVerdict(null);
    setSaveState('idle');
    setUpdatedProfile(null);
    setProgressDelta(null);
    hasPersistedRef.current = false;
    animValues.forEach((v) => v.setValue(0));
    progressReveal.setValue(0);

    judgeDebate(topic, userTranscript, opponentTranscript)
      .then((result) => {
        setVerdict(result);
        setScreenState('result');
      })
      .catch(() => setScreenState('error'));
  }

  function ProgressBar({
    animVal,
    color,
  }: {
    animVal: Animated.Value;
    color: string;
  }) {
    const widthInterp = animVal.interpolate({
      inputRange: [0, 100],
      outputRange: ['0%', '100%'],
    });

    return (
      <View style={styles.barTrack}>
        <Animated.View
          style={[styles.barFill, { width: widthInterp, backgroundColor: color }]}
        />
      </View>
    );
  }

  function ScoreCard({
    label,
    scores,
    total,
    animOffset,
    isWinner,
    accentColor,
  }: {
    label: string;
    scores: ScoreBreakdown;
    total: number;
    animOffset: number;
    isWinner: boolean;
    accentColor: string;
  }) {
    return (
      <View
        style={[
          styles.scoreCard,
          { borderColor: isWinner ? accentColor : BORDER },
        ]}
      >
        <Text style={[styles.cardLabel, { color: accentColor }]}>{label}</Text>
        <Text style={[styles.totalScore, { color: accentColor }]}>{total}</Text>
        <Text style={styles.totalLabel}>/ 100</Text>

        <View style={styles.criteriaList}>
          {SCORE_LABELS.map(({ key, label: criteriaLabel }, i) => (
            <View key={key} style={styles.criteriaRow}>
              <View style={styles.criteriaHeader}>
                <Text style={styles.criteriaLabel}>{criteriaLabel}</Text>
                <Text style={[styles.criteriaScore, { color: accentColor }]}>
                  {scores[key]}
                </Text>
              </View>
              <ProgressBar
                animVal={animValues[animOffset + i]}
                color={accentColor}
              />
            </View>
          ))}
        </View>
      </View>
    );
  }

  if (screenState === 'loading') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} style={{ marginBottom: 28 }} />
          <Text style={styles.loadingHeading}>AI is deliberating...</Text>
          <Text style={styles.loadingSubtext}>
            Judging your real transcript against the prototype opponent response.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (screenState === 'error') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" />
        <View style={styles.center}>
          <Text style={styles.errorText}>Something went wrong</Text>
          <Text style={styles.loadingSubtext}>
            We couldn't complete the verdict. Try again and we'll reuse the same transcripts.
          </Text>
          <TouchableOpacity style={styles.retryBtn} onPress={retry}>
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const v = verdict!;
  const userWon = v.winner === 'user';
  const intensity = getVerdictIntensity(v);
  const intensityLabel = getIntensityLabel(intensity, userWon);
  const bestCategory = getBestCategory(userWon ? v.user : v.opponent);
  const scoreDifference = getScoreDifference(v);
  const streakCount =
    progressDelta?.currentStreak ??
    (userWon ? updatedProfile?.current_streak ?? (profile?.current_streak ?? 0) + 1 : 0);
  const streakLabel = getStreakLabel(streakCount, userWon);
  const momentumMessage = getMomentumMessage(
    intensity,
    userWon,
    bestCategory.label,
    streakCount,
  );
  const suggestedDifficulty = getSuggestedDifficulty(userWon, intensity);
  const replayLabel = getSuggestedReplayLabel(userWon, suggestedDifficulty);
  const eloDelta = progressDelta?.eloChange ?? null;
  const eloAfter = progressDelta?.newElo ?? updatedProfile?.elo ?? profile?.elo ?? 1200;
  const eloChangeText =
    eloDelta === null ? null : `${eloDelta > 0 ? '+' : ''}${eloDelta} ELO${eloDelta > 0 ? ' 🔥' : ''}`;

  console.log('Verdict score difference:', scoreDifference);
  console.log('Verdict intensity level:', intensity);
  console.log('Verdict final reasoning:', v.winner_reasoning);
  console.log('Verdict streak count:', streakCount);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={[
            styles.winnerBanner,
            { backgroundColor: userWon ? GREEN : RED },
            {
              opacity: resultCardOpacity,
              transform: [{ scale: resultCardScale }],
            },
          ]}
        >
          {userWon && <Text style={styles.trophyEmoji}>🏆</Text>}
          <Text style={styles.winnerTitle}>
            {userWon ? 'You Won!' : 'You lost this one'}
          </Text>
          <Text style={styles.winnerSubtitle}>{intensityLabel}</Text>
          <View
            style={[
              styles.streakBadge,
              { backgroundColor: userWon ? 'rgba(0,0,0,0.14)' : 'rgba(0,0,0,0.12)' },
            ]}
          >
            <Text style={styles.streakBadgeText}>{streakLabel}</Text>
          </View>
          {eloChangeText && (
            <Animated.View
              style={[
                styles.eloDeltaBadge,
                {
                  opacity: progressReveal,
                  transform: [
                    {
                      scale: progressReveal.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.92, 1],
                      }),
                    },
                  ],
                  backgroundColor: userWon ? 'rgba(0,0,0,0.16)' : 'rgba(0,0,0,0.12)',
                },
              ]}
            >
              <Text
                style={[
                  styles.eloDeltaText,
                  { color: (eloDelta ?? 0) > 0 ? '#083b16' : '#4b0b13' },
                ]}
              >
                {eloChangeText}
              </Text>
              <Text style={styles.eloAfterText}>Now {eloAfter} ELO</Text>
            </Animated.View>
          )}
          <Text style={styles.winnerReasoning}>{v.winner_reasoning}</Text>
        </Animated.View>

        <Text style={styles.topicLine} numberOfLines={2}>
          {topic}
        </Text>

        <View style={styles.metaRow}>
          <View style={styles.metaBadge}>
            <Text style={styles.metaBadgeText}>Prototype AI Opponent</Text>
          </View>
          <View style={styles.metaBadgeMuted}>
            <Text style={styles.metaBadgeMutedText}>
              {formatTranscriptSource(userTranscriptSource)}
            </Text>
          </View>
        </View>

        {transcriptQualityWarning && (
          <Text style={styles.warningBanner}>{transcriptQualityWarning}</Text>
        )}

        <TouchableOpacity
          style={styles.transcriptToggle}
          onPress={() => setTranscriptOpen((o) => !o)}
          activeOpacity={0.7}
        >
          <Text style={styles.transcriptToggleLabel}>Your argument used for judging</Text>
          <Text style={styles.transcriptChevron}>
            {transcriptOpen ? '▲' : '▼'}
          </Text>
        </TouchableOpacity>
        {transcriptOpen && (
          <>
            {rawUserTranscript !== userTranscript && (
              <View style={styles.transcriptBody}>
                <Text style={styles.prototypeLabel}>Raw transcript</Text>
                <Text style={styles.transcriptText}>{rawUserTranscript}</Text>
              </View>
            )}
            <View style={styles.transcriptBody}>
              <Text style={styles.prototypeLabel}>Cleaned transcript used for judging</Text>
              <Text style={styles.transcriptText}>{userTranscript}</Text>
            </View>
            <View style={styles.transcriptBody}>
              <Text style={styles.prototypeLabel}>Prototype opponent rebuttal</Text>
              <Text style={styles.transcriptText}>{opponentTranscript}</Text>
            </View>
          </>
        )}

        <View style={styles.cardsRow}>
          <ScoreCard
            label="YOU"
            scores={v.user}
            total={v.user.total}
            animOffset={0}
            isWinner={userWon}
            accentColor={GREEN}
          />
          <ScoreCard
            label="OPPONENT"
            scores={v.opponent}
            total={v.opponent.total}
            animOffset={4}
            isWinner={!userWon}
            accentColor={userWon ? TEXT_MUTED : RED}
          />
        </View>

        <View style={styles.strengthCard}>
          <Text style={styles.strengthLabel}>
            {userWon ? 'Your strongest point' : 'Their strongest point'}
          </Text>
          <Text style={styles.strengthValue}>{bestCategory.label}</Text>
          <Text style={styles.lossSupport}>{momentumMessage}</Text>
          <Text style={styles.strengthMeta}>
            Score gap: {scoreDifference} points
          </Text>
          {progressDelta && (
            <Text style={styles.strengthMeta}>
              Best streak: {progressDelta.bestStreak}
            </Text>
          )}
        </View>

        <View style={styles.replayCard}>
          <Text style={styles.replayTitle}>Run it back</Text>
          <Text style={styles.replayText}>
            {userWon
              ? 'Keep the momentum alive while the topic is still hot.'
              : 'Go again immediately and turn this result into a bounce-back round.'}
          </Text>

          <TouchableOpacity
            style={styles.rematchPrimaryBtn}
            onPress={runItBack}
            activeOpacity={0.85}
          >
            <Text style={styles.rematchPrimaryText}>Run it back</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.rematchSecondaryBtn}
            onPress={() => startReplayLane(suggestedDifficulty)}
            activeOpacity={0.82}
          >
            <Text style={styles.rematchSecondaryText}>{replayLabel}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.shareBtn}
          onPress={handleShare}
          disabled={sharingInProgress}
          activeOpacity={0.85}
        >
          <Text style={styles.shareBtnText}>
            {sharingInProgress ? 'Preparing your result...' : 'Share Result'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.againBtn}
          onPress={goHome}
          activeOpacity={0.8}
        >
          <Text style={styles.againBtnText}>Back Home</Text>
        </TouchableOpacity>

        <Text style={styles.saveStatus}>
          {saveState === 'saving' && 'Saving the exact judged transcripts to your profile...'}
          {saveState === 'saved' && 'Saved the judged debate inputs to your Supabase profile.'}
          {saveState === 'idle' && sessionMode === 'local_guest' &&
            'Running in local guest mode. This verdict is not being saved to Supabase.'}
          {saveState === 'error' &&
            (sessionMode === 'local_guest'
              ? 'Verdict shown in local guest mode. Supabase saving is disabled until guest auth works.'
              : 'Verdict shown, but we could not save this debate right now.')}
        </Text>
      </ScrollView>

      <View style={styles.hiddenCaptureStage} pointerEvents="none">
        <ViewShot
          ref={viewShotRef}
          options={{
            format: 'png',
            quality: 1,
            result: 'tmpfile',
          }}
        >
          <VerdictCard topic={topic} verdict={v} />
        </ViewShot>
      </View>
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
    paddingBottom: 48,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  loadingHeading: {
    fontSize: 22,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    marginBottom: 10,
  },
  loadingSubtext: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorText: {
    fontSize: 22,
    fontWeight: '800',
    color: RED,
    marginBottom: 10,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 28,
    backgroundColor: CARD_BG,
    borderWidth: 1.5,
    borderColor: GREEN,
    borderRadius: 12,
    paddingHorizontal: 32,
    paddingVertical: 14,
  },
  retryBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: GREEN,
  },
  winnerBanner: {
    paddingTop: 40,
    paddingBottom: 32,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  trophyEmoji: {
    fontSize: 48,
    marginBottom: 8,
  },
  winnerTitle: {
    fontSize: 38,
    fontWeight: '900',
    color: '#000',
    letterSpacing: -1,
    marginBottom: 12,
  },
  winnerReasoning: {
    fontSize: 15,
    fontWeight: '500',
    color: 'rgba(0,0,0,0.75)',
    textAlign: 'center',
    fontStyle: 'italic',
    lineHeight: 22,
    paddingHorizontal: 8,
  },
  winnerSubtitle: {
    fontSize: 16,
    fontWeight: '800',
    color: 'rgba(0,0,0,0.76)',
    textAlign: 'center',
    marginBottom: 12,
    letterSpacing: 0.3,
  },
  streakBadge: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 14,
  },
  streakBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: 'rgba(0,0,0,0.84)',
    letterSpacing: 0.4,
  },
  eloDeltaBadge: {
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    marginBottom: 14,
  },
  eloDeltaText: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  eloAfterText: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(0,0,0,0.72)',
    letterSpacing: 0.4,
  },
  topicLine: {
    fontSize: 13,
    fontWeight: '600',
    color: TEXT_MUTED,
    textAlign: 'center',
    paddingHorizontal: 24,
    paddingVertical: 14,
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  metaBadge: {
    backgroundColor: '#13251b',
    borderColor: GREEN,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  metaBadgeText: {
    color: GREEN,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  metaBadgeMuted: {
    backgroundColor: CARD_BG,
    borderColor: BORDER,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  metaBadgeMutedText: {
    color: TEXT_MUTED,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  cardsRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    gap: 8,
    marginBottom: 18,
  },
  scoreCard: {
    flex: 1,
    backgroundColor: CARD_BG,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
  },
  cardLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  totalScore: {
    fontSize: 42,
    fontWeight: '900',
    lineHeight: 48,
    letterSpacing: -1,
  },
  totalLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: TEXT_MUTED,
    marginBottom: 16,
  },
  criteriaList: {
    gap: 10,
  },
  criteriaRow: {
    gap: 4,
  },
  criteriaHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  criteriaLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: TEXT_MUTED,
  },
  criteriaScore: {
    fontSize: 11,
    fontWeight: '700',
  },
  barTrack: {
    height: 5,
    backgroundColor: '#2a2a2a',
    borderRadius: 3,
    overflow: 'hidden',
  },
  barFill: {
    height: 5,
    borderRadius: 3,
  },
  shareBtn: {
    marginHorizontal: 16,
    backgroundColor: GREEN,
    borderRadius: 14,
    paddingVertical: 17,
    alignItems: 'center',
    marginBottom: 12,
  },
  shareBtnText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#000',
    letterSpacing: 0.2,
  },
  againBtn: {
    marginHorizontal: 16,
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
  },
  againBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: TEXT_MUTED,
  },
  saveStatus: {
    marginTop: 14,
    paddingHorizontal: 24,
    fontSize: 13,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 18,
  },
  transcriptToggle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 4,
    paddingVertical: 8,
  },
  transcriptToggleLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: TEXT_MUTED,
    letterSpacing: 0.5,
  },
  transcriptChevron: {
    fontSize: 10,
    color: TEXT_MUTED,
  },
  transcriptBody: {
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    padding: 12,
  },
  prototypeLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: GREEN,
    marginBottom: 8,
    letterSpacing: 0.3,
  },
  transcriptText: {
    fontSize: 12,
    fontStyle: 'italic',
    color: TEXT,
    lineHeight: 18,
  },
  strengthCard: {
    marginHorizontal: 16,
    marginBottom: 22,
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  strengthLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: TEXT_MUTED,
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  strengthValue: {
    fontSize: 22,
    fontWeight: '800',
    color: TEXT,
    marginBottom: 8,
  },
  lossSupport: {
    fontSize: 13,
    fontWeight: '500',
    color: TEXT,
    lineHeight: 18,
    marginBottom: 10,
  },
  strengthMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: TEXT_MUTED,
    lineHeight: 17,
  },
  replayCard: {
    marginHorizontal: 16,
    marginBottom: 18,
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  replayTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: TEXT,
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  replayText: {
    fontSize: 13,
    fontWeight: '500',
    color: TEXT_MUTED,
    lineHeight: 18,
    marginBottom: 14,
  },
  rematchPrimaryBtn: {
    backgroundColor: GREEN,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 10,
  },
  rematchPrimaryText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#000',
  },
  rematchSecondaryBtn: {
    backgroundColor: '#131313',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  rematchSecondaryText: {
    fontSize: 15,
    fontWeight: '700',
    color: TEXT,
  },
  warningBanner: {
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: '#2e2410',
    borderWidth: 1,
    borderColor: '#f5c96b',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#f5c96b',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 17,
  },
  hiddenCaptureStage: {
    position: 'absolute',
    left: -4000,
    top: -4000,
    opacity: 0,
  },
});
