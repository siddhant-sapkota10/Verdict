import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  SafeAreaView,
  ScrollView as RNScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import AudioLevelBars from '../components/AudioLevelBars';
import { useAuth } from '../hooks/useAuth';
import {
  discardRecording,
  getAudioLevel,
  startRecording,
  stopRecording,
} from '../lib/audio';
import { generateAIArgument, judgeAIDebate } from '../lib/claude';
import { transcribeAudio } from '../lib/deepgram';
import { AIDifficulty, RootStackParamList } from '../types';
import { Audio } from 'expo-av';

type Props = NativeStackScreenProps<RootStackParamList, 'AIDebate'>;

const GREEN = '#1DB954';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';
const RED = '#E63946';
const MAX_RECORD_SECS = 60;

const AI_DIFFICULTIES: {
  value: AIDifficulty;
  label: string;
  blurb: string;
}[] = [
  { value: 'easy', label: 'Easy', blurb: 'More forgiving AI with simpler counters.' },
  { value: 'medium', label: 'Medium', blurb: 'Balanced challenge for most players.' },
  { value: 'hard', label: 'Hard', blurb: 'Sharper rebuttals and stronger examples.' },
  { value: 'legendary', label: 'Legendary', blurb: 'Maximum pressure and top-tier AI arguments.' },
];

type Phase =
  | 'pre_record'
  | 'recording'
  | 'transcribing'
  | 'ai_thinking'
  | 'judging';

function sideLabel(side: 'for' | 'against'): string {
  return side === 'for' ? 'FOR 👍' : 'AGAINST 👎';
}

export default function AIDebateScreen({ route, navigation }: Props) {
  const { topicMotion } = route.params;
  const { currentUserId } = useAuth();

  // Randomly assign user side on mount
  const [userSide] = useState<'for' | 'against'>(() =>
    Math.random() < 0.5 ? 'for' : 'against',
  );
  const aiSide: 'for' | 'against' = userSide === 'for' ? 'against' : 'for';

  const [phase, setPhase] = useState<Phase>('pre_record');
  const [timeLeft, setTimeLeft] = useState(MAX_RECORD_SECS);
  const [audioLevel, setAudioLevel] = useState(-60);
  const [aiDifficulty, setAIDifficulty] = useState<AIDifficulty>('medium');

  const recordingRef = useRef<Audio.Recording | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const meterRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);
  const peakAudioLevelRef = useRef(-60);
  const isStartingRecordingRef = useRef(false);
  const isStoppingRecordingRef = useRef(false);

  useEffect(() => () => {
    clearTimer();
    clearMeter();
    const recording = recordingRef.current;
    recordingRef.current = null;
    if (recording) {
      void discardRecording(recording);
    }
  }, []);

  function clearTimer() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function clearMeter() {
    if (meterRef.current) {
      clearInterval(meterRef.current);
      meterRef.current = null;
    }
    setAudioLevel(-60);
  }

  function startTimer() {
    setTimeLeft(MAX_RECORD_SECS);
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timerRef.current!);
          void handleStopRecording();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
  }

  function startMeter() {
    clearMeter();
    peakAudioLevelRef.current = -60;
    meterRef.current = setInterval(() => {
      const recording = recordingRef.current;
      if (!recording) return;
      void getAudioLevel(recording).then((level) => {
        setAudioLevel(level);
        peakAudioLevelRef.current = Math.max(peakAudioLevelRef.current, level);
      });
    }, 120);
  }

  async function handleStartRecording() {
    if (isStartingRecordingRef.current || isStoppingRecordingRef.current || phase === 'recording') {
      return;
    }
    isStartingRecordingRef.current = true;
    const rec = await startRecording();
    isStartingRecordingRef.current = false;
    if (!rec) {
      Alert.alert('Mic error', 'Could not start recording. Check microphone permissions.');
      return;
    }
    recordingRef.current = rec;
    recordStartRef.current = Date.now();
    setPhase('recording');
    startTimer();
    startMeter();
  }

  const handleStopRecording = useCallback(async () => {
    if (!recordingRef.current || isStoppingRecordingRef.current) return;
    isStoppingRecordingRef.current = true;
    const peakAudioLevel = peakAudioLevelRef.current;
    clearTimer();
    clearMeter();

    const uri = await stopRecording(recordingRef.current);
    recordingRef.current = null;

    if (!uri) {
      isStoppingRecordingRef.current = false;
      Alert.alert('Recording error', 'Could not save your recording.');
      setPhase('pre_record');
      return;
    }

    setPhase('transcribing');
    let transcription = await transcribeAudio(uri);

    const hadStrongAudio = peakAudioLevel > -35;
    if (transcription.transcript.trim().length < 8 && hadStrongAudio) {
      transcription = await transcribeAudio(uri);
    }

    const userTranscript = transcription.transcript.trim();

    if (userTranscript.length < 8) {
      isStoppingRecordingRef.current = false;
      Alert.alert(
        hadStrongAudio ? 'Transcription failed' : 'We did not catch enough speech',
        hadStrongAudio
          ? 'Your recording had clear audio, but the transcript service did not capture it properly. This was not a bad take from you. Please try again.'
          : 'The recording did not contain enough clear speech to judge reliably. Please try again and make sure the mic bars move while you speak.',
      );
      setPhase('pre_record');
      return;
    }

    setPhase('ai_thinking');
    const aiTranscript = await generateAIArgument(
      topicMotion,
      aiSide,
      userTranscript,
      aiDifficulty,
    );

    setPhase('judging');
    const result = await judgeAIDebate(
      topicMotion,
      userSide,
      userTranscript,
      aiTranscript,
      aiDifficulty,
    );

    navigation.replace('AIVerdict', {
      topicMotion,
      aiDifficulty,
      userSide,
      userTranscript,
      aiTranscript,
      winnerSide: result.winnerSide,
      winnerReasoning: result.winnerReasoning,
      userScores: result.userScores,
      aiScores: result.aiScores,
      userTotal: result.userTotal,
      aiTotal: result.aiTotal,
      userBest: result.userBest,
      userWorst: result.userWorst,
      aiBest: result.aiBest,
      aiWorst: result.aiWorst,
    });
    isStoppingRecordingRef.current = false;
  }, [topicMotion, userSide, aiSide, aiDifficulty, navigation]);

  function renderContent() {
    if (phase === 'pre_record') {
      const isFor = userSide === 'for';
      const sideColor = isFor ? GREEN : '#E6B800';
      return (
        <RNScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.briefingContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Mode + speaker badge */}
          <Text style={styles.speakerBadge}>VS AI  —  YOUR TURN</Text>

          {/* Motion card */}
          <View style={styles.motionCard}>
            <Text style={styles.motionEyebrow}>THE MOTION</Text>
            <Text style={styles.motionText}>"{topicMotion}"</Text>
          </View>

          {/* Your position */}
          <View style={[styles.positionCard, { borderColor: sideColor }]}>
            <View style={[styles.positionBadge, { backgroundColor: sideColor + '22', borderColor: sideColor }]}>
              <Text style={[styles.positionBadgeText, { color: sideColor }]}>
                {isFor ? 'FOR 👍  —  YOU AGREE' : 'AGAINST 👎  —  YOU DISAGREE'}
              </Text>
            </View>
            <Text style={styles.positionInstruction}>
              {isFor
                ? 'Argue that this statement IS TRUE.\nSupport it. Defend it. Prove it.'
                : 'Argue that this statement IS FALSE.\nChallenge it. Disprove it. Tear it apart.'}
            </Text>
            <View style={styles.positionExample}>
              <Text style={styles.positionExampleLabel}>START WITH SOMETHING LIKE:</Text>
              <Text style={[styles.positionExampleText, { color: sideColor }]}>
                {isFor
                  ? `"This is absolutely true, and here's why..."`
                  : `"This is completely wrong, and here's the proof..."`}
              </Text>
            </View>
          </View>

          {/* AI opponent info */}
          <View style={styles.aiOpponentCard}>
            <Text style={styles.aiOpponentLabel}>AI OPPONENT WILL ARGUE</Text>
            <Text style={styles.aiOpponentSide}>{sideLabel(aiSide)}</Text>
            <Text style={styles.aiOpponentNote}>The AI responds after you finish recording.</Text>
          </View>

          <View style={styles.difficultyCard}>
            <Text style={styles.difficultyLabel}>AI DIFFICULTY</Text>
            {AI_DIFFICULTIES.map((option) => {
              const selected = option.value === aiDifficulty;
              return (
                <TouchableOpacity
                  key={option.value}
                  style={[
                    styles.difficultyOption,
                    selected && styles.difficultyOptionSelected,
                  ]}
                  onPress={() => setAIDifficulty(option.value)}
                  activeOpacity={0.85}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.difficultyOptionTitle,
                        selected && styles.difficultyOptionTitleSelected,
                      ]}
                    >
                      {option.label}
                    </Text>
                    <Text style={styles.difficultyOptionBlurb}>{option.blurb}</Text>
                  </View>
                  {selected ? <Text style={styles.difficultyCheck}>Selected</Text> : null}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Tips */}
          <View style={styles.tipsCard}>
            <Text style={styles.tipsTitle}>HOW TO WIN</Text>
            <Text style={styles.tipRow}>🎯  Name specific players, stats, or moments</Text>
            <Text style={styles.tipRow}>⚡  Make your main point in the first 10 seconds</Text>
            <Text style={styles.tipRow}>🛡️  Predict what the AI will argue and pre-empt it</Text>
            <Text style={styles.tipRow}>⏱️  You have 60 seconds — use every one of them</Text>
          </View>

          <TouchableOpacity
            style={styles.recordBtn}
            onPress={handleStartRecording}
            disabled={isStartingRecordingRef.current || isStoppingRecordingRef.current}
            activeOpacity={0.85}
          >
            <Text style={styles.recordBtnText}>🎙  Start Recording</Text>
          </TouchableOpacity>
        </RNScrollView>
      );
    }

    if (phase === 'recording') {
      const isFor = userSide === 'for';
      const sideColor = isFor ? GREEN : '#E6B800';
      return (
        <View style={styles.center}>
          <View style={styles.recordingContextCard}>
            <Text style={styles.recordingContextLabel}>THE MOTION</Text>
            <Text style={styles.recordingContextTopic}>{topicMotion}</Text>
            <View
              style={[
                styles.recordingSidePill,
                { borderColor: sideColor, backgroundColor: `${sideColor}22` },
              ]}
            >
              <Text style={[styles.recordingSidePillText, { color: sideColor }]}>
                YOU ARE ARGUING {isFor ? 'FOR' : 'AGAINST'}
              </Text>
            </View>
          </View>
          <AudioLevelBars level={audioLevel} color={RED} inactiveColor="#432227" />
          <Text style={styles.phaseLabel}>RECORDING...</Text>
          <Text style={styles.timerText}>{timeLeft}s</Text>
          <Text style={styles.hint}>
            Speak clearly into your mic. The bars should move when your voice is being heard.
          </Text>
          <TouchableOpacity
            style={styles.stopBtn}
            onPress={handleStopRecording}
            disabled={isStoppingRecordingRef.current}
            activeOpacity={0.85}
          >
            <Text style={styles.stopBtnText}>⏹ Stop & Submit</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (phase === 'transcribing') {
      return (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} />
          <Text style={styles.loadingText}>Transcribing your argument...</Text>
        </View>
      );
    }

    if (phase === 'ai_thinking') {
      return (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} />
          <Text style={styles.phaseLabel}>AI IS PREPARING ITS ARGUMENT</Text>
          <Text style={styles.loadingText}>Your opponent is building a case...</Text>
        </View>
      );
    }

    if (phase === 'judging') {
      return (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} />
          <Text style={styles.phaseLabel}>THE JUDGE IS DELIBERATING</Text>
          <Text style={styles.loadingText}>
            Reviewing both arguments and deciding the winner...
          </Text>
        </View>
      );
    }

    return null;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      {phase === 'pre_record' && (
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Text style={styles.backBtnText}>← Back</Text>
        </TouchableOpacity>
      )}
      {renderContent()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  backBtn: {
    position: 'absolute',
    top: 52,
    left: 20,
    zIndex: 10,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: GREEN,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingTop: 60,
  },
  modeTag: {
    fontSize: 11,
    fontWeight: '800',
    color: GREEN,
    letterSpacing: 2,
    marginBottom: 12,
  },
  topicText: {
    fontSize: 22,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    lineHeight: 30,
    marginBottom: 28,
    letterSpacing: -0.4,
  },
  sideCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 18,
    width: '100%',
    marginBottom: 12,
    alignItems: 'center',
  },
  sideCardLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: TEXT_MUTED,
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  sideCardValue: {
    fontSize: 22,
    fontWeight: '900',
    color: TEXT,
  },
  // ── Pre-record briefing ───────────────────────
  briefingContent: {
    paddingHorizontal: 20,
    paddingTop: 70,
    paddingBottom: 40,
  },
  speakerBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: GREEN,
    letterSpacing: 2,
    marginBottom: 18,
    textAlign: 'center',
  },
  motionCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
  },
  motionEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: TEXT_MUTED,
    letterSpacing: 2,
    marginBottom: 8,
  },
  motionText: {
    fontSize: 20,
    fontWeight: '800',
    color: TEXT,
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  positionCard: {
    borderWidth: 2,
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
    backgroundColor: '#111',
  },
  positionBadge: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignSelf: 'flex-start',
    marginBottom: 14,
  },
  positionBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  positionInstruction: {
    fontSize: 16,
    fontWeight: '600',
    color: TEXT,
    lineHeight: 24,
    marginBottom: 16,
  },
  positionExample: {
    backgroundColor: '#1a1a1a',
    borderRadius: 10,
    padding: 14,
  },
  positionExampleLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: TEXT_MUTED,
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  positionExampleText: {
    fontSize: 14,
    fontWeight: '700',
    fontStyle: 'italic',
    lineHeight: 20,
  },
  aiOpponentCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    alignItems: 'center',
  },
  aiOpponentLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: TEXT_MUTED,
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  aiOpponentSide: {
    fontSize: 18,
    fontWeight: '900',
    color: TEXT,
    marginBottom: 6,
  },
  aiOpponentNote: {
    fontSize: 12,
    fontWeight: '500',
    color: TEXT_MUTED,
  },
  difficultyCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    gap: 10,
  },
  difficultyLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: TEXT_MUTED,
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  difficultyOption: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  difficultyOptionSelected: {
    borderColor: GREEN,
    backgroundColor: '#132117',
  },
  difficultyOptionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: TEXT,
    marginBottom: 2,
  },
  difficultyOptionTitleSelected: {
    color: GREEN,
  },
  difficultyOptionBlurb: {
    fontSize: 12,
    fontWeight: '500',
    color: TEXT_MUTED,
    lineHeight: 18,
  },
  difficultyCheck: {
    fontSize: 11,
    fontWeight: '800',
    color: GREEN,
    letterSpacing: 0.8,
  },
  tipsCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 16,
    marginBottom: 24,
    gap: 10,
  },
  tipsTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: TEXT_MUTED,
    letterSpacing: 2,
    marginBottom: 4,
  },
  tipRow: {
    fontSize: 13,
    fontWeight: '500',
    color: '#ccc',
    lineHeight: 18,
  },
  recordBtn: {
    backgroundColor: RED,
    borderRadius: 50,
    paddingVertical: 20,
    paddingHorizontal: 40,
  },
  recordBtnText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#fff',
  },
  recordingContextCard: {
    width: '100%',
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 16,
    marginBottom: 18,
    alignItems: 'center',
  },
  recordingContextLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: TEXT_MUTED,
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  recordingContextTopic: {
    fontSize: 17,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 12,
  },
  recordingSidePill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  recordingSidePillText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  phaseLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: GREEN,
    letterSpacing: 2,
    marginBottom: 16,
    textAlign: 'center',
  },
  timerText: {
    fontSize: 72,
    fontWeight: '900',
    color: RED,
    letterSpacing: -2,
    marginBottom: 8,
  },
  stopBtn: {
    borderWidth: 2,
    borderColor: TEXT_MUTED,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 32,
    marginTop: 24,
  },
  stopBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: TEXT,
  },
  loadingText: {
    fontSize: 15,
    fontWeight: '600',
    color: TEXT_MUTED,
    marginTop: 16,
    textAlign: 'center',
  },
  hint: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 8,
  },
});
