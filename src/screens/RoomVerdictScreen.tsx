import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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

import { useAuth } from '../hooks/useAuth';
import { fetchRoom, fetchRoomVerdict } from '../lib/roomDebate';
import { DebateRoom, RootStackParamList, ScoreBreakdown } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'RoomVerdict'>;

const GREEN = '#1DB954';
const RED = '#E63946';
const GOLD = '#FFD700';
const BG = '#0d0d0d';
const CARD_BG = '#141414';
const CARD_BG2 = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#666666';
const TEXT_DIM = '#999999';

interface VerdictResult {
  winner_side: 'for' | 'against';
  winner_user_id: string | null;
  winner_reasoning: string;
  host_scores: ScoreBreakdown;
  guest_scores: ScoreBreakdown;
  host_total: number;
  guest_total: number;
  feedback?: {
    host_best: string;
    host_worst: string;
    guest_best: string;
    guest_worst: string;
  };
}

function FeedbackCard({
  slot,
  side,
  best,
  worst,
  isMe,
}: {
  slot: string;
  side: 'for' | 'against';
  best: string;
  worst: string;
  isMe: boolean;
}) {
  return (
    <View style={fbStyles.card}>
      <View style={fbStyles.header}>
        <Text style={fbStyles.slot}>{isMe ? `${slot} (YOU)` : slot}</Text>
        <Text style={fbStyles.sideTag}>
          {side === 'for' ? 'FOR 👍' : 'AGAINST 👎'}
        </Text>
      </View>
      <View style={fbStyles.row}>
        <Text style={fbStyles.bestIcon}>✅</Text>
        <View style={{ flex: 1 }}>
          <Text style={fbStyles.rowLabel}>BEST MOMENT</Text>
          <Text style={fbStyles.rowText}>{best}</Text>
        </View>
      </View>
      <View style={[fbStyles.row, { marginBottom: 0 }]}>
        <Text style={fbStyles.worstIcon}>⚠️</Text>
        <View style={{ flex: 1 }}>
          <Text style={fbStyles.rowLabel}>BIGGEST WEAKNESS</Text>
          <Text style={fbStyles.rowText}>{worst}</Text>
        </View>
      </View>
    </View>
  );
}

const fbStyles = StyleSheet.create({
  card: {
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    borderRadius: 16,
    padding: 18,
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  slot: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1DB954',
    letterSpacing: 1.5,
  },
  sideTag: {
    fontSize: 11,
    fontWeight: '700',
    color: '#666',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  bestIcon: { fontSize: 18, marginTop: 2 },
  worstIcon: { fontSize: 18, marginTop: 2 },
  rowLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#555',
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  rowText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#ddd',
    lineHeight: 21,
  },
});

// ─── Score bar row ────────────────────────────────────────────────────────────

function CategoryRow({
  label,
  leftVal,
  rightVal,
  leftLabel,
  rightLabel,
}: {
  label: string;
  leftVal: number;
  rightVal: number;
  leftLabel: string;
  rightLabel: string;
}) {
  const leftWins = leftVal >= rightVal;
  const total = leftVal + rightVal || 1;

  return (
    <View style={catStyles.row}>
      <View style={catStyles.side}>
        <Text style={[catStyles.score, leftWins ? catStyles.scoreWin : catStyles.scoreLose]}>
          {leftVal}
        </Text>
        <View style={catStyles.barTrack}>
          <View
            style={[
              catStyles.bar,
              catStyles.barLeft,
              {
                flex: leftVal / total,
                backgroundColor: leftWins ? GREEN : '#333',
              },
            ]}
          />
        </View>
      </View>

      <Text style={catStyles.label}>{label}</Text>

      <View style={catStyles.side}>
        <View style={catStyles.barTrack}>
          <View
            style={[
              catStyles.bar,
              catStyles.barRight,
              {
                flex: rightVal / total,
                backgroundColor: !leftWins ? GREEN : '#333',
              },
            ]}
          />
        </View>
        <Text style={[catStyles.score, !leftWins ? catStyles.scoreWin : catStyles.scoreLose]}>
          {rightVal}
        </Text>
      </View>
    </View>
  );
}

const catStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 10,
  },
  side: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  score: {
    fontSize: 17,
    fontWeight: '800',
    width: 30,
    textAlign: 'center',
  },
  scoreWin: { color: GREEN },
  scoreLose: { color: TEXT_MUTED },
  barTrack: {
    flex: 1,
    height: 6,
    backgroundColor: '#222',
    borderRadius: 3,
    overflow: 'hidden',
  },
  bar: {
    height: 6,
    borderRadius: 3,
  },
  barLeft: { alignSelf: 'flex-end' },
  barRight: { alignSelf: 'flex-start' },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: TEXT_DIM,
    letterSpacing: 0.8,
    width: 76,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
});

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function RoomVerdictScreen({ route, navigation }: Props) {
  const { roomId } = route.params;
  const { currentUserId } = useAuth();

  const [room, setRoom] = useState<DebateRoom | null>(null);
  const [result, setResult] = useState<VerdictResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [fetchedRoom, fetchedResult] = await Promise.all([
        fetchRoom(roomId),
        fetchRoomVerdict(roomId),
      ]);
      setRoom(fetchedRoom);
      setResult(fetchedResult as VerdictResult | null);
      setLoading(false);
    }
    void load();
  }, [roomId]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} />
          <Text style={styles.loadingText}>Loading verdict...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!room || !result) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor={BG} />
        <View style={styles.center}>
          <Text style={styles.errorText}>Could not load the verdict.</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('MainTabs')}>
            <Text style={styles.primaryBtnText}>Go Home</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const isHost = room.host_user_id === currentUserId;
  const noContest = result.host_total === 0 && result.guest_total === 0;
  const effectiveWinnerSide =
    result.host_total > result.guest_total
      ? room.host_side
      : result.guest_total > result.host_total
        ? room.guest_side
        : result.winner_side;
  const effectiveWinnerUserId =
    result.host_total > result.guest_total
      ? room.host_user_id
      : result.guest_total > result.host_total
        ? room.guest_user_id
        : result.winner_user_id;
  const didWin = !!currentUserId && effectiveWinnerUserId === currentUserId;

  const hostSpeakerNum = room.speaker_order?.indexOf('host') === 0 ? 1 : 2;
  const guestSpeakerNum = hostSpeakerNum === 1 ? 2 : 1;
  const hostIdentityLabel = isHost ? 'YOU' : 'OTHER PLAYER';
  const guestIdentityLabel = isHost ? 'OTHER PLAYER' : 'YOU';
  const hostDisplayLabel = `${hostIdentityLabel} · PLAYER ${hostSpeakerNum}`;
  const guestDisplayLabel = `${guestIdentityLabel} · PLAYER ${guestSpeakerNum}`;

  const winnerAccent = noContest ? TEXT_MUTED : didWin ? GREEN : RED;
  const resultEmoji = noContest ? '🤷' : didWin ? '🏆' : '💀';
  const resultLabel = noContest ? 'NO CONTEST' : didWin ? 'YOU WON' : 'YOU LOST';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Topic ── */}
        <Text style={styles.topicEyebrow}>DEBATE TOPIC</Text>
        <Text style={styles.topicText}>{room.topic_motion}</Text>

        {/* ── Result banner ── */}
        <View style={[styles.resultBanner, { borderColor: winnerAccent }]}>
          <Text style={styles.resultEmoji}>{resultEmoji}</Text>
          <Text style={[styles.resultLabel, { color: winnerAccent }]}>{resultLabel}</Text>
          <View style={[styles.sidePill, { borderColor: winnerAccent }]}>
            <Text style={[styles.sidePillText, { color: winnerAccent }]}>
              {effectiveWinnerSide === 'for' ? 'FOR 👍' : 'AGAINST 👎'} SIDE WINS
            </Text>
          </View>
        </View>

        {/* ── Judge's reasoning ── */}
        <View style={styles.reasoningCard}>
          <Text style={styles.reasoningEyebrow}>JUDGE'S VERDICT</Text>
          <Text style={styles.reasoningText}>"{result.winner_reasoning}"</Text>
        </View>

        {/* ── Total scores ── */}
        <View style={styles.totalsRow}>
          <View style={styles.totalCard}>
            <Text style={styles.totalSlot}>{hostDisplayLabel}</Text>
            <Text style={styles.totalSide}>
              {room.host_side === 'for' ? 'FOR 👍' : 'AGAINST 👎'}
            </Text>
            <Text
              style={[
                styles.totalPts,
                room.host_side === effectiveWinnerSide ? styles.totalWin : styles.totalLose,
              ]}
            >
              {result.host_total}
            </Text>
            <Text style={styles.totalPtsLabel}>pts</Text>
          </View>

          <View style={styles.vsBox}>
            <Text style={styles.vsText}>VS</Text>
          </View>

          <View style={styles.totalCard}>
            <Text style={styles.totalSlot}>{guestDisplayLabel}</Text>
            <Text style={styles.totalSide}>
              {room.guest_side === 'for' ? 'FOR 👍' : 'AGAINST 👎'}
            </Text>
            <Text
              style={[
                styles.totalPts,
                room.guest_side === effectiveWinnerSide ? styles.totalWin : styles.totalLose,
              ]}
            >
              {result.guest_total}
            </Text>
            <Text style={styles.totalPtsLabel}>pts</Text>
          </View>
        </View>

        {/* ── Category breakdown ── */}
        <View style={styles.card}>
          <View style={styles.breakdownHeader}>
            <Text style={styles.breakdownSlot}>P{hostSpeakerNum}</Text>
            <Text style={styles.breakdownCenter}>SCORECARD</Text>
            <Text style={[styles.breakdownSlot, styles.breakdownSlotRight]}>P{guestSpeakerNum}</Text>
          </View>
          <CategoryRow
            label="Clarity"
            leftVal={result.host_scores.argument_clarity}
            rightVal={result.guest_scores.argument_clarity}
            leftLabel="HOST"
            rightLabel="GUEST"
          />
          <CategoryRow
            label="Evidence"
            leftVal={result.host_scores.evidence_quality}
            rightVal={result.guest_scores.evidence_quality}
            leftLabel="HOST"
            rightLabel="GUEST"
          />
          <CategoryRow
            label="Persuasion"
            leftVal={result.host_scores.persuasiveness}
            rightVal={result.guest_scores.persuasiveness}
            leftLabel="HOST"
            rightLabel="GUEST"
          />
          <CategoryRow
            label="Rebuttal"
            leftVal={result.host_scores.rebuttal_effectiveness}
            rightVal={result.guest_scores.rebuttal_effectiveness}
            leftLabel="HOST"
            rightLabel="GUEST"
          />
        </View>

        {/* ── Debate feedback ── */}
        {result.feedback ? (
          <>
            <FeedbackCard
              slot={`PLAYER ${hostSpeakerNum}`}
              side={room.host_side ?? 'for'}
              best={result.feedback.host_best}
              worst={result.feedback.host_worst}
              isMe={isHost}
            />
            <FeedbackCard
              slot={`PLAYER ${guestSpeakerNum}`}
              side={room.guest_side ?? 'against'}
              best={result.feedback.guest_best}
              worst={result.feedback.guest_worst}
              isMe={!isHost}
            />
          </>
        ) : null}

        {/* ── Transcripts ── */}
        <View style={styles.transcriptCard}>
          <View style={styles.transcriptHeader}>
            <Text style={styles.transcriptSlot}>{hostDisplayLabel}</Text>
            <Text style={styles.transcriptSide}>
              {room.host_side?.toUpperCase()} · Speaker {hostSpeakerNum}
            </Text>
          </View>
          {room.host_transcript ? (
            <Text style={styles.transcriptText}>{room.host_transcript}</Text>
          ) : (
            <Text style={styles.transcriptEmpty}>No argument recorded.</Text>
          )}
        </View>

        <View style={styles.transcriptCard}>
          <View style={styles.transcriptHeader}>
            <Text style={styles.transcriptSlot}>{guestDisplayLabel}</Text>
            <Text style={styles.transcriptSide}>
              {room.guest_side?.toUpperCase()} · Speaker {guestSpeakerNum}
            </Text>
          </View>
          {room.guest_transcript ? (
            <Text style={styles.transcriptText}>{room.guest_transcript}</Text>
          ) : (
            <Text style={styles.transcriptEmpty}>No argument recorded.</Text>
          )}
        </View>

        {/* ── Actions ── */}
        <TouchableOpacity
          style={styles.shareBtn}
          onPress={() => {
            const label = noContest ? 'No contest' : didWin ? 'I won' : 'I lost';
            void Share.share({
              message:
                `ProveBall result: ${label} debating "${room.topic_motion}".\n\n` +
                `"${result.winner_reasoning}"`,
            });
          }}
          activeOpacity={0.85}
        >
          <Text style={styles.shareBtnText}>Share Result</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => navigation.navigate('MainTabs')}
          activeOpacity={0.85}
        >
          <Text style={styles.primaryBtnText}>Back to Home</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  scroll: { flex: 1 },
  content: { padding: 20, paddingBottom: 52 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },

  loadingText: {
    fontSize: 15, fontWeight: '600', color: TEXT_MUTED, marginTop: 16,
  },
  errorText: {
    fontSize: 15, fontWeight: '600', color: TEXT_MUTED, textAlign: 'center', marginBottom: 20,
  },

  // Topic
  topicEyebrow: {
    fontSize: 10, fontWeight: '800', color: GREEN, letterSpacing: 2.5,
    marginBottom: 8, marginTop: 4,
  },
  topicText: {
    fontSize: 24, fontWeight: '900', color: TEXT, lineHeight: 32,
    marginBottom: 24, letterSpacing: -0.5,
  },

  // Result banner
  resultBanner: {
    borderWidth: 2, borderRadius: 20, padding: 24,
    alignItems: 'center', marginBottom: 16, backgroundColor: CARD_BG,
  },
  resultEmoji: { fontSize: 48, marginBottom: 8 },
  resultLabel: { fontSize: 36, fontWeight: '900', letterSpacing: -1, marginBottom: 12 },
  sidePill: {
    borderWidth: 1.5, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 6,
  },
  sidePillText: { fontSize: 12, fontWeight: '800', letterSpacing: 1 },

  // Reasoning
  reasoningCard: {
    backgroundColor: CARD_BG2, borderWidth: 1, borderColor: BORDER,
    borderRadius: 16, padding: 20, marginBottom: 16,
  },
  reasoningEyebrow: {
    fontSize: 10, fontWeight: '800', color: TEXT_DIM, letterSpacing: 2,
    marginBottom: 10, textTransform: 'uppercase',
  },
  reasoningText: {
    fontSize: 16, fontWeight: '500', color: TEXT, lineHeight: 26,
    fontStyle: 'italic',
  },

  // Totals
  totalsRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 10 },
  totalCard: {
    flex: 1, backgroundColor: CARD_BG, borderWidth: 1, borderColor: BORDER,
    borderRadius: 16, padding: 16, alignItems: 'center',
  },
  totalSlot: {
    fontSize: 10, fontWeight: '800', color: TEXT_MUTED,
    letterSpacing: 1.5, marginBottom: 4,
  },
  totalSide: { fontSize: 13, fontWeight: '700', color: TEXT_DIM, marginBottom: 8 },
  totalPts: { fontSize: 48, fontWeight: '900', letterSpacing: -2 },
  totalWin: { color: GREEN },
  totalLose: { color: TEXT_MUTED },
  totalPtsLabel: { fontSize: 11, fontWeight: '600', color: TEXT_MUTED, marginTop: 2 },
  vsBox: { width: 28, alignItems: 'center' },
  vsText: { fontSize: 11, fontWeight: '800', color: TEXT_MUTED, letterSpacing: 1 },

  // Scorecard
  card: {
    backgroundColor: CARD_BG, borderWidth: 1, borderColor: BORDER,
    borderRadius: 16, padding: 18, marginBottom: 16,
  },
  breakdownHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 18,
  },
  breakdownSlot: {
    fontSize: 10, fontWeight: '800', color: TEXT_MUTED, letterSpacing: 1.5, width: 48,
  },
  breakdownSlotRight: {
    textAlign: 'right',
  },
  breakdownCenter: {
    fontSize: 11, fontWeight: '700', color: TEXT_DIM, letterSpacing: 1.5,
    flex: 1, textAlign: 'center',
  },

  // Transcripts
  transcriptCard: {
    backgroundColor: CARD_BG, borderWidth: 1, borderColor: BORDER,
    borderRadius: 16, padding: 18, marginBottom: 12,
  },
  transcriptHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 12,
  },
  transcriptSlot: {
    fontSize: 11, fontWeight: '800', color: GREEN, letterSpacing: 1.5,
  },
  transcriptSide: {
    fontSize: 11, fontWeight: '600', color: TEXT_MUTED, letterSpacing: 0.5,
  },
  transcriptText: {
    fontSize: 15, fontWeight: '400', color: TEXT, lineHeight: 24,
  },
  transcriptEmpty: {
    fontSize: 14, fontWeight: '500', color: TEXT_MUTED, fontStyle: 'italic',
  },

  // Actions
  shareBtn: {
    borderWidth: 1.5, borderColor: GREEN, borderRadius: 14,
    paddingVertical: 16, alignItems: 'center', marginBottom: 10, marginTop: 8,
  },
  shareBtnText: { fontSize: 15, fontWeight: '700', color: GREEN },
  primaryBtn: {
    backgroundColor: GREEN, borderRadius: 14,
    paddingVertical: 16, alignItems: 'center',
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700', color: '#000' },
});
