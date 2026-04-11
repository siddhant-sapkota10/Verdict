import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  SafeAreaView,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';

import AudioLevelBars from '../components/AudioLevelBars';
import { useAuth } from '../hooks/useAuth';
import {
  discardRecording,
  startRecording,
  stopRecording,
  getAudioLevel,
} from '../lib/audio';
import { judgeRoomDebate } from '../lib/claude';
import { transcribeAudio } from '../lib/deepgram';
import {
  beginSpeaker1,
  beginSpeaker2,
  createRoom,
  fetchRoom,
  cancelRoom,
  saveRoomVerdict,
  submitSpeakerTranscript,
  subscribeToRoom,
} from '../lib/roomDebate';
import { DebateRoom, RootStackParamList, SpeakerSlot } from '../types';
import { Audio } from 'expo-av';

type Props = NativeStackScreenProps<RootStackParamList, 'DebateRoom'>;

const GREEN = '#1DB954';
const BG = '#0d0d0d';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#888888';
const RED = '#E63946';
const MAX_RECORD_SECS = 60;
const ACTIVE_ROOM_STATUSES = new Set([
  'waiting',
  'coin_toss',
  'speaker1_recording',
  'speaker1_done',
  'speaker2_recording',
  'judging',
]);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sideLabel(side: 'for' | 'against' | null): string {
  if (side === 'for') return 'FOR 👍';
  if (side === 'against') return 'AGAINST 👎';
  return '—';
}

function ordinal(n: number) {
  return n === 1 ? '1st' : '2nd';
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function DebateRoomScreen({ route, navigation }: Props) {
  const { topicMotion, topicId, roomId: initialRoomId } = route.params;
  const { currentUserId, sessionMode } = useAuth();

  const [room, setRoom] = useState<DebateRoom | null>(null);
  const [loadingRoom, setLoadingRoom] = useState(true);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Recording state
  const recordingRef = useRef<Audio.Recording | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [timeLeft, setTimeLeft] = useState(MAX_RECORD_SECS);
  const [audioLevel, setAudioLevel] = useState(-60);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const meterRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);
  const peakAudioLevelRef = useRef(-60);
  const isStartingRecordingRef = useRef(false);
  const isStoppingRecordingRef = useRef(false);

  // Track one-time transitions to avoid double-fires
  const coinTossTransitionFiredRef = useRef(false);
  const judgingFiredRef = useRef(false);

  // ── Derived values ──────────────────────────────────────────────────────────
  const userId = currentUserId ?? '';
  const mySlot: SpeakerSlot | null = room
    ? room.host_user_id === userId
      ? 'host'
      : room.guest_user_id === userId
        ? 'guest'
        : null
    : null;

  const myIndex = room?.speaker_order && mySlot
    ? room.speaker_order.indexOf(mySlot)
    : -1;
  const isSpeaker1 = myIndex === 0;
  const isSpeaker2 = myIndex === 1;

  const mySide = mySlot === 'host' ? room?.host_side : room?.guest_side;

  // ── Room bootstrap ──────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      if (!currentUserId || sessionMode !== 'supabase') {
        setRoomError('A Supabase session is required to use live rooms.');
        setLoadingRoom(false);
        return;
      }

      setLoadingRoom(true);

      if (initialRoomId) {
        // Joining path: room was already created by joinRoom in JoinRoomScreen
        const fetched = await fetchRoom(initialRoomId);
        if (!cancelled) {
          if (fetched) {
            setRoom(fetched);
          } else {
            setRoomError('Could not load room. It may have been cancelled.');
          }
          setLoadingRoom(false);
        }
      } else {
        // Creation path: create a new room now
        const { room: created, error } = await createRoom(
          topicMotion,
          topicId,
          currentUserId,
        );
        if (!cancelled) {
          if (created) {
            setRoom(created);
          } else {
            setRoomError(error ?? 'Failed to create room.');
          }
          setLoadingRoom(false);
        }
      }
    }

    void bootstrap();
    return () => { cancelled = true; };
  }, [currentUserId, sessionMode, initialRoomId, topicMotion, topicId]);

  // ── Realtime subscription ───────────────────────────────────────────────────
  useEffect(() => {
    if (!room?.id) return;
    const unsubscribe = subscribeToRoom(room.id, (updated) => {
      setRoom(updated);
    });
    return unsubscribe;
  }, [room?.id]);

  // ── Auto-transition: coin_toss → speaker1_recording (either client can trigger) ───────
  useEffect(() => {
    if (
      room?.status === 'coin_toss' &&
      !coinTossTransitionFiredRef.current
    ) {
      coinTossTransitionFiredRef.current = true;
      const timer = setTimeout(async () => {
        await beginSpeaker1(room.id);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [room?.status, room?.id]);

  // ── Navigate to verdict when completed ─────────────────────────────────────
  useEffect(() => {
    if (room?.status === 'completed' && room.id) {
      navigation.replace('RoomVerdict', { roomId: room.id });
    }
  }, [room?.status, room?.id, navigation]);

  // ── Polling fallback: keep both clients converged if realtime misses updates ──
  useEffect(() => {
    if (!room?.id || !ACTIVE_ROOM_STATUSES.has(room.status)) return;
    const roomId = room.id;
    const poll = setInterval(async () => {
      const updated = await fetchRoom(roomId);
      if (updated && JSON.stringify(updated) !== JSON.stringify(room)) {
        setRoom(updated);
      }
    }, 1500);
    return () => clearInterval(poll);
  }, [room]);

  // ── Polling fallback: if coin toss gets stuck, keep trying to start speaker 1 ──
  useEffect(() => {
    if (room?.status !== 'coin_toss' || !room?.id) return;
    const roomId = room.id;
    const poll = setInterval(async () => {
      const updated = await fetchRoom(roomId);
      if (!updated) return;
      if (updated.status === 'coin_toss') {
        await beginSpeaker1(roomId);
        return;
      }
      setRoom(updated);
    }, 2500);
    return () => clearInterval(poll);
  }, [room?.status, room?.id]);

  // ── Countdown timer ─────────────────────────────────────────────────────────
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

  useEffect(() => () => {
    clearTimer();
    clearMeter();
    const recording = recordingRef.current;
    recordingRef.current = null;
    if (recording) {
      void discardRecording(recording);
    }
  }, []);

  // ── Recording ───────────────────────────────────────────────────────────────
  async function handleStartRecording() {
    if (isStartingRecordingRef.current || isStoppingRecordingRef.current || isRecording) {
      return;
    }
    isStartingRecordingRef.current = true;
    const rec = await startRecording();
    isStartingRecordingRef.current = false;
    if (!rec) return;
    recordingRef.current = rec;
    recordStartRef.current = Date.now();
    setIsRecording(true);
    startTimer();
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

  const handleStopRecording = useCallback(async () => {
    if (!recordingRef.current || !room || isStoppingRecordingRef.current) return;
    isStoppingRecordingRef.current = true;
    const roomSnapshot = room;
    const peakAudioLevel = peakAudioLevelRef.current;
    clearTimer();
    clearMeter();
    setIsRecording(false);

    const duration = (Date.now() - recordStartRef.current) / 1000;
    const uri = await stopRecording(recordingRef.current);
    recordingRef.current = null;

    if (!uri || !mySlot) {
      isStoppingRecordingRef.current = false;
      Alert.alert('Recording error', 'Could not save your recording.');
      return;
    }

    setIsTranscribing(true);
    let result = await transcribeAudio(uri);
    const hadStrongAudio = peakAudioLevel > -35;
    if (result.transcript.trim().length < 8 && hadStrongAudio) {
      result = await transcribeAudio(uri);
    }
    setIsTranscribing(false);

    if (result.transcript.trim().length < 8) {
      isStoppingRecordingRef.current = false;
      Alert.alert(
        hadStrongAudio ? 'Transcription failed' : 'We did not catch enough speech',
        hadStrongAudio
          ? 'Your recording had clear audio, but the transcript service did not capture it properly. This was not a bad take from you. Please record again.'
          : 'The recording did not contain enough clear speech to submit fairly. Please record again and make sure the mic bars move while you speak.',
      );
      return;
    }

    const { triggeredJudging } = await submitSpeakerTranscript(
      roomSnapshot,
      mySlot,
      result.transcript,
      duration,
    );

    setRoom((current) => {
      if (!current || current.id !== roomSnapshot.id) return current;
      const transcriptField = mySlot === 'host' ? 'host_transcript' : 'guest_transcript';
      return {
        ...current,
        [transcriptField]: result.transcript,
        status: triggeredJudging ? 'judging' : 'speaker1_done',
      };
    });

    if (triggeredJudging && !judgingFiredRef.current) {
      judgingFiredRef.current = true;
      void runJudging(roomSnapshot, result.transcript);
    }
    isStoppingRecordingRef.current = false;
  }, [room, mySlot]);

  async function runJudging(currentRoom: DebateRoom, myTranscript: string) {
    // Build the room object with the latest transcripts so Claude has both
    const freshRoom = await fetchRoom(currentRoom.id);
    if (!freshRoom) return;

    const verdict = await judgeRoomDebate(freshRoom);
    await saveRoomVerdict(
      freshRoom.id,
      freshRoom.host_user_id,
      freshRoom.guest_user_id,
      verdict,
    );
    // Navigate directly — don't rely solely on realtime delivering back to this device
    navigation.replace('RoomVerdict', { roomId: freshRoom.id });
  }

  // ── Cancel / back ───────────────────────────────────────────────────────────
  function handleBack() {
    if (room && room.status === 'waiting') {
      Alert.alert('Cancel room?', 'This will cancel the room for both players.', [
        { text: 'Stay', style: 'cancel' },
        {
          text: 'Cancel room',
          style: 'destructive',
          onPress: async () => {
            await cancelRoom(room.id);
            navigation.goBack();
          },
        },
      ]);
    } else {
      navigation.goBack();
    }
  }

  // ─── Render helpers ──────────────────────────────────────────────────────────

  function renderLoading() {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={GREEN} />
        <Text style={styles.loadingText}>Setting up your room...</Text>
      </View>
    );
  }

  function renderError() {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Something went wrong</Text>
        <Text style={styles.errorText}>{roomError}</Text>
        <TouchableOpacity style={styles.goHomeBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.goHomeBtnText}>Go Home</Text>
        </TouchableOpacity>
      </View>
    );
  }

  function renderWaiting() {
    if (!room) return null;
    return (
      <View style={styles.center}>
        <Text style={styles.phaseLabel}>WAITING FOR OPPONENT</Text>
        <Text style={styles.topicText}>{room.topic_motion}</Text>

        <View style={styles.codeCard}>
          <Text style={styles.codeLabel}>ROOM CODE</Text>
          <Text style={styles.codeText}>{room.room_code}</Text>
          <View style={styles.codeActions}>
            <TouchableOpacity
              style={styles.codeActionBtn}
              onPress={() => {
                void Clipboard.setStringAsync(room.room_code).then(() => {
                  Alert.alert('Copied!', 'Room code copied to clipboard.');
                });
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.codeActionText}>Copy</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.codeActionBtn}
              onPress={() => {
                void Share.share({
                  message: `Join my ProveBall room! Code: ${room.room_code}`,
                });
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.codeActionText}>Share</Text>
            </TouchableOpacity>
          </View>
        </View>

        <ActivityIndicator size="small" color={GREEN} style={{ marginTop: 24 }} />
        <Text style={styles.waitingSubText}>Waiting for someone to join...</Text>
      </View>
    );
  }

  function renderCoinToss() {
    if (!room || !mySlot) return null;
    const speaker1Slot = room.speaker_order?.[0];
    const speaker1Index = speaker1Slot === mySlot ? 1 : 2;
    return (
      <View style={styles.center}>
        <Text style={styles.phaseLabel}>COIN TOSS 🪙</Text>
        <Text style={styles.topicText}>{room.topic_motion}</Text>

        <View style={styles.tossCard}>
          <Text style={styles.tossRow}>Your side</Text>
          <Text style={styles.tossValue}>{sideLabel(mySide ?? null)}</Text>
        </View>

        <View style={styles.tossCard}>
          <Text style={styles.tossRow}>You speak</Text>
          <Text style={styles.tossValue}>{ordinal(myIndex + 1)}</Text>
        </View>

        <Text style={styles.waitingSubText}>
          {mySlot === 'host' ? 'Starting debate in a moment...' : 'Get ready!'}
        </Text>
      </View>
    );
  }

  function renderPreRecord(myTurn: boolean, speakerNum: 1 | 2) {
    if (!room) return null;

    // ── Opponent's turn: watch screen ──────────────────────────────
    if (!myTurn) {
      const otherSlot = mySlot === 'host' ? 'guest' : 'host';
      const otherSide = otherSlot === 'host' ? room.host_side : room.guest_side;
      const otherSideLabel = otherSide === 'for' ? 'FOR 👍' : 'AGAINST 👎';
      return (
        <View style={styles.center}>
          <View style={styles.livePulse} />
          <Text style={styles.phaseLabel}>SPEAKER {speakerNum} IS LIVE</Text>
          <View style={styles.watchTopicCard}>
            <Text style={styles.watchTopicLabel}>MOTION</Text>
            <Text style={styles.watchTopicText}>{room.topic_motion}</Text>
          </View>
          <View style={styles.watchSideBadge}>
            <Text style={styles.watchSideLabel}>Opponent arguing</Text>
            <Text style={styles.watchSideValue}>{otherSideLabel}</Text>
          </View>
          <ActivityIndicator size="small" color={RED} style={{ marginTop: 28 }} />
          <Text style={styles.waitingSubText}>Recording in progress — get ready...</Text>
        </View>
      );
    }

    // ── My turn: pre-record briefing ────────────────────────────────
    const isFor = mySide === 'for';
    const sideColor = isFor ? GREEN : '#E6B800';
    const shortMotion = room.topic_motion.endsWith('?')
      ? room.topic_motion
      : room.topic_motion;

    return (
      <ScrollViewInline>
        {/* Speaker badge */}
        <Text style={styles.speakerBadge}>SPEAKER {speakerNum} OF 2 — YOUR TURN</Text>

        {/* Motion card */}
        <View style={styles.motionCard}>
          <Text style={styles.motionEyebrow}>THE MOTION</Text>
          <Text style={styles.motionText}>"{shortMotion}"</Text>
        </View>

        {/* Your position — the crucial card */}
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

        {/* Tips */}
        <View style={styles.tipsCard}>
          <Text style={styles.tipsTitle}>HOW TO WIN</Text>
          <Text style={styles.tipRow}>🎯  Name specific players, stats, or moments</Text>
          <Text style={styles.tipRow}>⚡  Make your main point in the first 10 seconds</Text>
          <Text style={styles.tipRow}>🛡️  Predict what the other side will say and counter it</Text>
          <Text style={styles.tipRow}>⏱️  You have 60 seconds — use every one of them</Text>
        </View>

        <TouchableOpacity
          style={styles.recordBtn}
          onPress={async () => {
            if (isStartingRecordingRef.current || isStoppingRecordingRef.current || isRecording) {
              return;
            }
            if (speakerNum === 2) {
              await beginSpeaker2(room.id);
              await handleStartRecording();
            } else {
              await handleStartRecording();
            }
          }}
          disabled={isStartingRecordingRef.current || isStoppingRecordingRef.current || isRecording}
          activeOpacity={0.85}
        >
          <Text style={styles.recordBtnText}>🎙  Start Recording</Text>
        </TouchableOpacity>
      </ScrollViewInline>
    );
  }

  function ScrollViewInline({ children }: { children: React.ReactNode }) {
    return (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.briefingContent}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    );
  }

  function renderRecording() {
    const isFor = mySide === 'for';
    const sideColor = isFor ? GREEN : '#E6B800';
    return (
      <View style={styles.center}>
        <View style={styles.recordingContextCard}>
          <Text style={styles.recordingContextLabel}>THE MOTION</Text>
          <Text style={styles.recordingContextTopic}>{room?.topic_motion ?? topicMotion}</Text>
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
        <Text style={styles.recordHint}>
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

  function renderTranscribing() {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={GREEN} />
        <Text style={styles.loadingText}>Transcribing your speech...</Text>
      </View>
    );
  }

  function renderJudging() {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={GREEN} />
        <Text style={styles.phaseLabel}>THE JUDGE IS DELIBERATING</Text>
        <Text style={styles.waitingSubText}>
          Reviewing both arguments and deciding the winner...
        </Text>
      </View>
    );
  }

  function renderCancelled() {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Room cancelled</Text>
        <Text style={styles.errorText}>
          The room was cancelled or your opponent disconnected.
        </Text>
        <TouchableOpacity style={styles.goHomeBtn} onPress={() => navigation.navigate('MainTabs')}>
          <Text style={styles.goHomeBtnText}>Go Home</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ─── Main render ─────────────────────────────────────────────────────────────

  function renderContent() {
    if (loadingRoom) return renderLoading();
    if (roomError) return renderError();
    if (!room) return renderError();

    const status = room.status;

    if (status === 'cancelled') return renderCancelled();
    if (status === 'judging') return renderJudging();
    if (status === 'completed') return renderJudging(); // briefly shown before nav

    if (isTranscribing) return renderTranscribing();
    if (isRecording) return renderRecording();

    if (status === 'waiting') return renderWaiting();
    if (status === 'coin_toss') return renderCoinToss();

    if (status === 'speaker1_recording') {
      return renderPreRecord(isSpeaker1, 1);
    }
    if (status === 'speaker1_done') {
      if (isSpeaker2) return renderPreRecord(true, 2);
      return (
        <View style={styles.center}>
          <Text style={styles.phaseLabel}>SPEAKER 1 DONE</Text>
          <Text style={styles.waitingSubText}>
            Waiting for Speaker 2 to start recording...
          </Text>
          <ActivityIndicator size="small" color={GREEN} style={{ marginTop: 20 }} />
        </View>
      );
    }
    if (status === 'speaker2_recording') {
      return renderPreRecord(isSpeaker2, 2);
    }

    return renderLoading();
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      <TouchableOpacity style={styles.backBtn} onPress={handleBack} activeOpacity={0.7}>
        <Text style={styles.backBtnText}>← Back</Text>
      </TouchableOpacity>
      {renderContent()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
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
  phaseLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: GREEN,
    letterSpacing: 2,
    marginBottom: 16,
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
  // ── Waiting / lobby ──────────────────────────
  codeCard: {
    backgroundColor: CARD_BG,
    borderWidth: 2,
    borderColor: GREEN,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    width: '100%',
  },
  codeLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: GREEN,
    letterSpacing: 2,
    marginBottom: 8,
  },
  codeText: {
    fontSize: 48,
    fontWeight: '900',
    color: TEXT,
    letterSpacing: 8,
    marginBottom: 16,
  },
  codeActions: {
    flexDirection: 'row',
    gap: 12,
  },
  codeActionBtn: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  codeActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: TEXT,
  },
  waitingSubText: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 20,
  },
  // ── Coin toss ────────────────────────────────
  tossCard: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 20,
    width: '100%',
    marginBottom: 12,
    alignItems: 'center',
  },
  tossRow: {
    fontSize: 11,
    fontWeight: '700',
    color: TEXT_MUTED,
    letterSpacing: 1.2,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  tossValue: {
    fontSize: 26,
    fontWeight: '900',
    color: TEXT,
  },
  // ── Live indicator ───────────────────────────
  livePulse: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: RED,
    marginBottom: 12,
  },
  // ── Watch screen (opponent recording) ────────
  watchTopicCard: {
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    borderRadius: 14,
    padding: 18,
    width: '100%',
    marginBottom: 16,
  },
  watchTopicLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#666',
    letterSpacing: 2,
    marginBottom: 8,
  },
  watchTopicText: {
    fontSize: 18,
    fontWeight: '700',
    color: TEXT,
    lineHeight: 26,
  },
  watchSideBadge: {
    borderWidth: 1,
    borderColor: RED,
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: 'center',
  },
  watchSideLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#888',
    letterSpacing: 1,
    marginBottom: 4,
  },
  watchSideValue: {
    fontSize: 16,
    fontWeight: '800',
    color: RED,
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
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
  },
  motionEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: '#666',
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
    color: '#666',
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  positionExampleText: {
    fontSize: 14,
    fontWeight: '700',
    fontStyle: 'italic',
    lineHeight: 20,
  },
  tipsCard: {
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    borderRadius: 14,
    padding: 16,
    marginBottom: 24,
    gap: 10,
  },
  tipsTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#666',
    letterSpacing: 2,
    marginBottom: 4,
  },
  tipRow: {
    fontSize: 13,
    fontWeight: '500',
    color: '#ccc',
    lineHeight: 18,
  },
  // ── Side badge (legacy, keep for coin toss) ───
  sideBadge: {
    backgroundColor: '#1a2a1a',
    borderWidth: 1,
    borderColor: GREEN,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 20,
  },
  sideBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: GREEN,
  },
  // ── Recording ────────────────────────────────
  recordHint: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 32,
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
  // ── Loading / errors ─────────────────────────
  loadingText: {
    fontSize: 15,
    fontWeight: '600',
    color: TEXT_MUTED,
    marginTop: 16,
    textAlign: 'center',
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: TEXT,
    marginBottom: 10,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 14,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  goHomeBtn: {
    backgroundColor: GREEN,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  goHomeBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#000',
  },
});
