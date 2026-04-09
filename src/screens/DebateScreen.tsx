import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  Animated,
  StatusBar,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Audio } from 'expo-av';

import {
  OpponentMode,
  PrototypeDifficulty,
  RootStackParamList,
} from '../types';
import { startRecording, stopRecording, getAudioLevel } from '../lib/audio';
import {
  buildFallbackTranscriptResult,
  transcribeAudio,
} from '../lib/deepgram';
import {
  generateOpponentResponse,
  PROTOTYPE_OPPONENT_MODE,
} from '../lib/mockOpponent';
import {
  cleanTranscript,
  shouldWarnAboutTranscriptQuality,
  validateTranscript,
} from '../lib/transcriptQuality';

type Phase =
  | 'waiting'
  | 'countdown'
  | 'my_turn'
  | 'their_turn'
  | 'judging'
  | 'transcript_error';
type DebateRouteProp = RouteProp<RootStackParamList, 'Debate'>;
type NavProp = NativeStackNavigationProp<RootStackParamList, 'Debate'>;

const GREEN = '#1DB954';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';
const SPEAKING_TIME = 60;
const NUM_BARS = 5;

function getPrototypeHeading(
  difficulty: PrototypeDifficulty,
  prototypeOpponentReady: boolean,
) {
  if (difficulty === 'harder') {
    return prototypeOpponentReady
      ? 'Tougher prototype opponent ready'
      : 'Loading a tougher prototype opponent...';
  }

  if (difficulty === 'easier') {
    return prototypeOpponentReady
      ? 'Steadier prototype opponent ready'
      : 'Loading a steadier prototype opponent...';
  }

  return prototypeOpponentReady
    ? 'Prototype opponent ready'
    : 'Loading prototype opponent...';
}

function getPrototypeBody(difficulty: PrototypeDifficulty) {
  if (difficulty === 'harder') {
    return 'This rematch is tuned a little sharper so the next round pushes back harder.';
  }

  if (difficulty === 'easier') {
    return 'This rematch is tuned to give you a cleaner, more beatable prototype opponent to bounce back against.';
  }

  return 'No live matchmaking yet. This round uses a simulated opponent so the transcript-to-verdict loop stays realistic.';
}

export default function DebateScreen() {
  const navigation = useNavigation<NavProp>();
  const route = useRoute<DebateRouteProp>();
  const { topic, topicId, prototypeDifficulty = 'adaptive' } = route.params;

  const opponentMode: OpponentMode = PROTOTYPE_OPPONENT_MODE;

  const [phase, setPhase] = useState<Phase>('waiting');
  const [countdown, setCountdown] = useState(3);
  const [timeLeft, setTimeLeft] = useState(SPEAKING_TIME);
  const [prototypeOpponentReady, setPrototypeOpponentReady] = useState(false);
  const [judgingStatus, setJudgingStatus] = useState('Transcribing your argument...');
  const [transcriptErrorMessage, setTranscriptErrorMessage] = useState('');
  const [transcriptWarning, setTranscriptWarning] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const audioUriRef = useRef<string | null>(null);

  const pulseScale = useRef(new Animated.Value(1)).current;
  const pulseOpacity = useRef(new Animated.Value(0.5)).current;
  const countdownScale = useRef(new Animated.Value(1)).current;
  const recordPulse = useRef(new Animated.Value(1)).current;
  const waveAnims = useRef(
    Array.from({ length: NUM_BARS }, () => new Animated.Value(0.2)),
  ).current;

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      if (recordingRef.current) {
        const rec = recordingRef.current;
        recordingRef.current = null;
        rec.stopAndUnloadAsync().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (phase !== 'waiting') return;

    const pulse = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(pulseScale, { toValue: 1.5, duration: 900, useNativeDriver: true }),
          Animated.timing(pulseScale, { toValue: 1, duration: 900, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(pulseOpacity, { toValue: 0.1, duration: 900, useNativeDriver: true }),
          Animated.timing(pulseOpacity, { toValue: 0.5, duration: 900, useNativeDriver: true }),
        ]),
      ]),
    );
    pulse.start();

    const t1 = setTimeout(() => setPrototypeOpponentReady(true), 2500);
    const t2 = setTimeout(() => {
      setPhase('countdown');
      setCountdown(3);
    }, 4200);

    return () => {
      pulse.stop();
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [phase, pulseOpacity, pulseScale]);

  useEffect(() => {
    if (phase !== 'countdown') return;

    countdownScale.setValue(1.6);
    Animated.timing(countdownScale, {
      toValue: 1,
      duration: 350,
      useNativeDriver: true,
    }).start();

    const delay = countdown === 1 ? 800 : 900;
    const t = setTimeout(() => {
      if (countdown > 1) {
        setCountdown((c) => c - 1);
      } else {
        setPhase('my_turn');
        setTimeLeft(SPEAKING_TIME);
      }
    }, delay);

    return () => clearTimeout(t);
  }, [countdown, countdownScale, phase]);

  useEffect(() => {
    if (phase !== 'my_turn' && phase !== 'their_turn') return;

    setTimeLeft(SPEAKING_TIME);
    let remaining = SPEAKING_TIME;

    timerRef.current = setInterval(() => {
      remaining -= 1;
      setTimeLeft(remaining);
      if (remaining <= 0) {
        clearInterval(timerRef.current!);
        setPhase(phase === 'my_turn' ? 'their_turn' : 'judging');
      }
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'my_turn') return;

    let levelInterval: ReturnType<typeof setInterval> | null = null;

    startRecording().then((rec) => {
      if (!rec) {
        navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
        return;
      }

      recordingRef.current = rec;

      levelInterval = setInterval(async () => {
        if (!recordingRef.current) return;
        const db = await getAudioLevel(recordingRef.current);
        const normalised = Math.max(0, (db + 60) / 60);
        waveAnims.forEach((anim) => {
          const jitter = (Math.random() - 0.5) * 0.35;
          anim.setValue(Math.max(0.08, Math.min(1, normalised + jitter)));
        });
      }, 100);
    });

    return () => {
      if (levelInterval) clearInterval(levelInterval);
      waveAnims.forEach((a) => a.setValue(0.2));

      const rec = recordingRef.current;
      if (rec) {
        recordingRef.current = null;
        stopRecording(rec)
          .then((uri) => {
            audioUriRef.current = uri;
          })
          .catch(console.warn);
      }
    };
  }, [navigation, phase, waveAnims]);

  useEffect(() => {
    if (phase !== 'their_turn') return;

    const anims = waveAnims.map((anim, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(anim, {
            toValue: 1,
            duration: 240 + i * 75,
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0.15,
            duration: 240 + i * 75,
            useNativeDriver: true,
          }),
        ]),
      ),
    );

    const timeouts = anims.map((a, i) => setTimeout(() => a.start(), i * 65));

    return () => {
      anims.forEach((a) => a.stop());
      timeouts.forEach((t) => clearTimeout(t));
      waveAnims.forEach((a) => a.setValue(0.2));
    };
  }, [phase, waveAnims]);

  useEffect(() => {
    if (phase !== 'my_turn') {
      recordPulse.setValue(1);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(recordPulse, { toValue: 1.12, duration: 650, useNativeDriver: true }),
        Animated.timing(recordPulse, { toValue: 1, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, recordPulse]);

  useEffect(() => {
    if (phase !== 'judging') return;

    if (recordingRef.current) {
      const rec = recordingRef.current;
      recordingRef.current = null;
      stopRecording(rec).catch(() => {});
    }

    let cancelled = false;

    async function runJudging() {
      setJudgingStatus('Transcribing your argument...');

      const uri = audioUriRef.current;
      const transcriptResult = uri
        ? await transcribeAudio(uri)
        : buildFallbackTranscriptResult('fallback_no_audio');
      const rawTranscript = transcriptResult.transcript;
      const cleanedTranscript = cleanTranscript(rawTranscript);
      const validation = validateTranscript(cleanedTranscript);
      const qualityWarning = shouldWarnAboutTranscriptQuality(
        rawTranscript,
        cleanedTranscript,
      )
        ? 'Your argument may be unclear — results may be affected.'
        : undefined;

      console.log('Raw transcript:', rawTranscript);
      console.log('Cleaned transcript:', cleanedTranscript);
      console.log('Validation result:', validation);

      if (cancelled) return;

      if (!validation.isValid) {
        setTranscriptWarning(null);
        setTranscriptErrorMessage(
          validation.reason ??
            'We couldn’t understand your argument clearly. Try speaking more clearly or slower.',
        );
        setPhase('transcript_error');
        return;
      }

      setTranscriptWarning(qualityWarning ?? null);
      setJudgingStatus('Generating opponent response...');
      const opponentTranscript = await generateOpponentResponse(
        topic,
        cleanedTranscript,
        prototypeDifficulty,
      );

      if (cancelled) return;

      setJudgingStatus('Preparing verdict...');
      await new Promise<void>((res) => setTimeout(res, 700));

      if (cancelled) return;
      navigation.replace('Verdict', {
        topicId,
        topic,
        rawUserTranscript: rawTranscript,
        userTranscript: cleanedTranscript,
        userTranscriptSource: transcriptResult.source,
        transcriptQualityWarning: qualityWarning,
        opponentTranscript,
        opponentMode,
      });
    }

    runJudging();
    return () => {
      cancelled = true;
    };
  }, [navigation, opponentMode, phase, prototypeDifficulty, topic, topicId]);

  const formatTime = (s: number) =>
    `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  function Waveform({ active }: { active: boolean }) {
    return (
      <View style={styles.waveform}>
        {waveAnims.map((anim, i) => (
          <Animated.View
            key={i}
            style={[
              styles.waveBar,
              { backgroundColor: active ? GREEN : '#3a3a3a' },
              { transform: [{ scaleY: anim }] },
            ]}
          />
        ))}
      </View>
    );
  }

  if (phase === 'waiting') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" />
        <View style={styles.center}>
          <View style={styles.topicPill}>
            <Text style={styles.topicPillText} numberOfLines={3}>
              {topic}
            </Text>
          </View>

          <View style={styles.pulseWrapper}>
            <Animated.View
              style={[
                styles.pulseRing,
                { transform: [{ scale: pulseScale }], opacity: pulseOpacity },
              ]}
            />
            <View style={styles.pulseCore} />
          </View>

          <Text style={[styles.heading, prototypeOpponentReady && { color: GREEN }]}>
            {getPrototypeHeading(prototypeDifficulty, prototypeOpponentReady)}
          </Text>
          <Text style={styles.muted}>
            {getPrototypeBody(prototypeDifficulty)}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (phase === 'countdown') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" />
        <View style={styles.center}>
          <Text style={styles.goesFirst}>You go first</Text>
          <Animated.Text
            style={[styles.countdownNum, { transform: [{ scale: countdownScale }] }]}
          >
            {countdown}
          </Animated.Text>
        </View>
      </SafeAreaView>
    );
  }

  if (phase === 'transcript_error') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" />
        <View style={styles.center}>
          <Text style={styles.errorHeading}>We couldn’t understand your argument clearly</Text>
          <Text style={styles.muted}>
            {transcriptErrorMessage || 'Try speaking more clearly or slower.'}
          </Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setTranscriptErrorMessage('');
              setPhase('countdown');
              setCountdown(3);
            }}
            activeOpacity={0.85}
          >
            <Text style={styles.retryButtonText}>Try Recording Again</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (phase === 'my_turn' || phase === 'their_turn') {
    const isMyTurn = phase === 'my_turn';

    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" />
        <View style={styles.screen}>
          <View style={styles.topicCard}>
            <Text style={styles.topicCardLabel}>TOPIC</Text>
            <Text style={styles.topicCardText} numberOfLines={3}>
              {topic}
            </Text>
          </View>

          {!isMyTurn && (
            <View style={styles.prototypeBadge}>
              <Text style={styles.prototypeBadgeText}>Prototype Opponent</Text>
            </View>
          )}

          <Text style={[styles.turnLabel, { color: isMyTurn ? GREEN : TEXT_MUTED }]}>
            {isMyTurn
              ? 'Your turn — make your case'
              : 'Prototype opponent is constructing a rebuttal...'}
          </Text>

          <Text style={styles.timer}>{formatTime(timeLeft)}</Text>

          <Waveform active={isMyTurn} />

          <Animated.View
            style={isMyTurn ? { transform: [{ scale: recordPulse }] } : undefined}
          >
            <View style={[styles.recordBtn, !isMyTurn && styles.recordBtnDisabled]}>
              <View
                style={[styles.recordDot, !isMyTurn && styles.recordDotDisabled]}
              />
            </View>
          </Animated.View>

          <Text style={styles.recordHint}>
            {isMyTurn ? 'Recording and monitoring your mic live...' : 'Prototype rebuttal in progress'}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.center}>
        <ActivityIndicator size="large" color={GREEN} style={{ marginBottom: 28 }} />
        <Text style={styles.heading}>{judgingStatus}</Text>
        <Text style={styles.muted}>
          We are judging the real user transcript against a generated prototype rebuttal.
        </Text>
        {transcriptWarning && (
          <Text style={styles.warningText}>{transcriptWarning}</Text>
        )}
      </View>
    </SafeAreaView>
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
    paddingHorizontal: 24,
  },
  screen: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  topicPill: {
    width: '100%',
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 18,
    marginBottom: 52,
  },
  topicPillText: {
    fontSize: 17,
    fontWeight: '700',
    color: TEXT,
    textAlign: 'center',
    lineHeight: 24,
  },
  pulseWrapper: {
    width: 130,
    height: 130,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 40,
  },
  pulseRing: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: GREEN,
  },
  pulseCore: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: GREEN,
  },
  heading: {
    fontSize: 22,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    marginBottom: 10,
  },
  muted: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 20,
  },
  warningText: {
    marginTop: 14,
    fontSize: 13,
    fontWeight: '600',
    color: '#f5c96b',
    textAlign: 'center',
    lineHeight: 18,
  },
  goesFirst: {
    fontSize: 18,
    fontWeight: '600',
    color: TEXT_MUTED,
    marginBottom: 8,
    letterSpacing: 0.3,
  },
  countdownNum: {
    fontSize: 128,
    fontWeight: '900',
    color: GREEN,
    lineHeight: 140,
  },
  topicCard: {
    width: '100%',
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
    marginBottom: 18,
  },
  topicCardLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: TEXT_MUTED,
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  topicCardText: {
    fontSize: 16,
    fontWeight: '700',
    color: TEXT,
    lineHeight: 22,
  },
  prototypeBadge: {
    backgroundColor: '#13251b',
    borderWidth: 1,
    borderColor: GREEN,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginBottom: 14,
  },
  prototypeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: GREEN,
    letterSpacing: 0.4,
  },
  turnLabel: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 14,
  },
  timer: {
    fontSize: 52,
    fontWeight: '900',
    color: TEXT,
    letterSpacing: -1.5,
    marginBottom: 26,
  },
  waveform: {
    width: '78%',
    height: 110,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 40,
  },
  waveBar: {
    width: 16,
    height: 82,
    borderRadius: 12,
  },
  recordBtn: {
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: '#161616',
    borderWidth: 2,
    borderColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  recordBtnDisabled: {
    borderColor: BORDER,
  },
  recordDot: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: GREEN,
  },
  recordDotDisabled: {
    backgroundColor: '#3a3a3a',
  },
  recordHint: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
  },
  errorHeading: {
    fontSize: 24,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    marginBottom: 12,
  },
  retryButton: {
    marginTop: 24,
    backgroundColor: GREEN,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#000000',
  },
});
