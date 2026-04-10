import React from 'react';
import {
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

import { RootStackParamList, ScoreBreakdown } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'AIVerdict'>;

// ─── Feedback card ────────────────────────────────────────────────────────────

function FeedbackCard({
  slot,
  side,
  best,
  worst,
}: {
  slot: string;
  side: 'for' | 'against';
  best: string;
  worst: string;
}) {
  return (
    <View style={fbStyles.card}>
      <View style={fbStyles.header}>
        <Text style={fbStyles.slot}>{slot}</Text>
        <Text style={fbStyles.sideTag}>{side === 'for' ? 'FOR 👍' : 'AGAINST 👎'}</Text>
      </View>
      <View style={fbStyles.row}>
        <Text style={fbStyles.icon}>✅</Text>
        <View style={{ flex: 1 }}>
          <Text style={fbStyles.rowLabel}>BEST MOMENT</Text>
          <Text style={fbStyles.rowText}>{best}</Text>
        </View>
      </View>
      <View style={[fbStyles.row, { marginBottom: 0 }]}>
        <Text style={fbStyles.icon}>⚠️</Text>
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
  slot: { fontSize: 11, fontWeight: '800', color: '#1DB954', letterSpacing: 1.5 },
  sideTag: { fontSize: 11, fontWeight: '700', color: '#666' },
  row: { flexDirection: 'row', gap: 12, marginBottom: 14 },
  icon: { fontSize: 18, marginTop: 2 },
  rowLabel: { fontSize: 9, fontWeight: '800', color: '#555', letterSpacing: 1.5, marginBottom: 4 },
  rowText: { fontSize: 14, fontWeight: '500', color: '#ddd', lineHeight: 21 },
});

const GREEN = '#1DB954';
const RED = '#E63946';
const BG = '#0d0d0d';
const CARD_BG = '#141414';
const CARD_BG2 = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#666666';
const TEXT_DIM = '#999999';

// ─── Score bar row ────────────────────────────────────────────────────────────

function CategoryRow({
  label,
  leftVal,
  rightVal,
}: {
  label: string;
  leftVal: number;
  rightVal: number;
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
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 10 },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  score: { fontSize: 17, fontWeight: '800', width: 30, textAlign: 'center' },
  scoreWin: { color: GREEN },
  scoreLose: { color: TEXT_MUTED },
  barTrack: { flex: 1, height: 6, backgroundColor: '#222', borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  label: {
    fontSize: 11, fontWeight: '700', color: TEXT_DIM, letterSpacing: 0.8,
    width: 76, textAlign: 'center', textTransform: 'uppercase',
  },
});

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function AIVerdictScreen({ route, navigation }: Props) {
  const {
    topicMotion,
    aiDifficulty,
    userSide,
    userTranscript,
    aiTranscript,
    winnerSide,
    winnerReasoning,
    userScores,
    aiScores,
    userTotal,
    aiTotal,
    userBest,
    userWorst,
    aiBest,
    aiWorst,
  } = route.params;

  const aiSide: 'for' | 'against' = userSide === 'for' ? 'against' : 'for';
  const noContest = userTotal === 0 && aiTotal === 0;
  const effectiveWinnerSide =
    userTotal > aiTotal ? userSide : aiTotal > userTotal ? aiSide : winnerSide;
  const didWin = effectiveWinnerSide === userSide;

  const winnerAccent = noContest ? TEXT_MUTED : didWin ? GREEN : RED;
  const resultEmoji = noContest ? '🤷' : didWin ? '🏆' : '💀';
  const resultLabel = noContest ? 'NO CONTEST' : didWin ? 'YOU WON' : 'AI WON';

  function sideLabel(side: 'for' | 'against') {
    return side === 'for' ? 'FOR 👍' : 'AGAINST 👎';
  }

  const difficultyLabel = aiDifficulty.charAt(0).toUpperCase() + aiDifficulty.slice(1);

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
        <Text style={styles.topicText}>{topicMotion}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.metaPill}>AI DIFFICULTY: {difficultyLabel}</Text>
          <Text style={styles.metaPill}>JUDGING: ADAPTIVE PVAI</Text>
        </View>

        {/* ── Result banner ── */}
        <View style={[styles.resultBanner, { borderColor: winnerAccent }]}>
          <Text style={styles.resultEmoji}>{resultEmoji}</Text>
          <Text style={[styles.resultLabel, { color: winnerAccent }]}>{resultLabel}</Text>
          <View style={[styles.sidePill, { borderColor: winnerAccent }]}>
            <Text style={[styles.sidePillText, { color: winnerAccent }]}>
              {sideLabel(effectiveWinnerSide)} SIDE WINS
            </Text>
          </View>
        </View>

        {/* ── Judge's reasoning ── */}
        <View style={styles.reasoningCard}>
          <Text style={styles.reasoningEyebrow}>JUDGE'S VERDICT</Text>
          <Text style={styles.reasoningText}>"{winnerReasoning}"</Text>
        </View>

        {/* ── Total scores ── */}
        <View style={styles.totalsRow}>
          <View style={styles.totalCard}>
            <Text style={styles.totalSlot}>YOU</Text>
            <Text style={styles.totalSide}>{sideLabel(userSide)}</Text>
            <Text style={[styles.totalPts, userSide === effectiveWinnerSide ? styles.totalWin : styles.totalLose]}>
              {userTotal}
            </Text>
            <Text style={styles.totalPtsLabel}>pts</Text>
          </View>

          <View style={styles.vsBox}>
            <Text style={styles.vsText}>VS</Text>
          </View>

          <View style={styles.totalCard}>
            <Text style={styles.totalSlot}>AI</Text>
            <Text style={styles.totalSide}>{sideLabel(aiSide)}</Text>
            <Text style={[styles.totalPts, aiSide === effectiveWinnerSide ? styles.totalWin : styles.totalLose]}>
              {aiTotal}
            </Text>
            <Text style={styles.totalPtsLabel}>pts</Text>
          </View>
        </View>

        {/* ── Category breakdown ── */}
        <View style={styles.card}>
          <View style={styles.breakdownHeader}>
            <Text style={styles.breakdownSlot}>YOU</Text>
            <Text style={styles.breakdownCenter}>SCORECARD</Text>
            <Text style={styles.breakdownSlot}>AI</Text>
          </View>
          <CategoryRow label="Clarity"    leftVal={userScores.argument_clarity}      rightVal={aiScores.argument_clarity} />
          <CategoryRow label="Evidence"   leftVal={userScores.evidence_quality}       rightVal={aiScores.evidence_quality} />
          <CategoryRow label="Persuasion" leftVal={userScores.persuasiveness}         rightVal={aiScores.persuasiveness} />
          <CategoryRow label="Rebuttal"   leftVal={userScores.rebuttal_effectiveness} rightVal={aiScores.rebuttal_effectiveness} />
        </View>

        {/* ── Debate feedback ── */}
        {userBest && userWorst ? (
          <FeedbackCard slot="YOU" side={userSide} best={userBest} worst={userWorst} />
        ) : null}
        {aiBest && aiWorst ? (
          <FeedbackCard slot="AI" side={aiSide} best={aiBest} worst={aiWorst} />
        ) : null}

        {/* ── Transcripts ── */}
        <View style={styles.transcriptCard}>
          <View style={styles.transcriptHeader}>
            <Text style={styles.transcriptSlot}>YOUR ARGUMENT</Text>
            <Text style={styles.transcriptSide}>{userSide.toUpperCase()}</Text>
          </View>
          <Text style={styles.transcriptText}>
            {userTranscript || '(no argument submitted)'}
          </Text>
        </View>

        <View style={styles.transcriptCard}>
          <View style={styles.transcriptHeader}>
            <Text style={styles.transcriptSlot}>AI ARGUMENT</Text>
            <Text style={styles.transcriptSide}>{aiSide.toUpperCase()}</Text>
          </View>
          <Text style={styles.transcriptText}>
            {aiTranscript || '(no argument submitted)'}
          </Text>
        </View>

        {/* ── Actions ── */}
        <TouchableOpacity
          style={styles.shareBtn}
          onPress={() => {
            const label = noContest ? 'No contest' : didWin ? 'I beat the AI' : 'The AI beat me';
            void Share.share({
              message:
                `ProveBall vs AI: ${label} debating "${topicMotion}".\n\n` +
                `"${winnerReasoning}"`,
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

  topicEyebrow: {
    fontSize: 10, fontWeight: '800', color: GREEN, letterSpacing: 2.5,
    marginBottom: 8, marginTop: 4,
  },
  topicText: {
    fontSize: 24, fontWeight: '900', color: TEXT, lineHeight: 32,
    marginBottom: 24, letterSpacing: -0.5,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  metaPill: {
    fontSize: 10,
    fontWeight: '800',
    color: TEXT_DIM,
    letterSpacing: 1,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: CARD_BG,
  },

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

  reasoningCard: {
    backgroundColor: CARD_BG2, borderWidth: 1, borderColor: BORDER,
    borderRadius: 16, padding: 20, marginBottom: 16,
  },
  reasoningEyebrow: {
    fontSize: 10, fontWeight: '800', color: TEXT_DIM, letterSpacing: 2,
    marginBottom: 10,
  },
  reasoningText: {
    fontSize: 16, fontWeight: '500', color: TEXT, lineHeight: 26, fontStyle: 'italic',
  },

  totalsRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 10 },
  totalCard: {
    flex: 1, backgroundColor: CARD_BG, borderWidth: 1, borderColor: BORDER,
    borderRadius: 16, padding: 16, alignItems: 'center',
  },
  totalSlot: { fontSize: 10, fontWeight: '800', color: TEXT_MUTED, letterSpacing: 1.5, marginBottom: 4 },
  totalSide: { fontSize: 13, fontWeight: '700', color: TEXT_DIM, marginBottom: 8 },
  totalPts: { fontSize: 48, fontWeight: '900', letterSpacing: -2 },
  totalWin: { color: GREEN },
  totalLose: { color: TEXT_MUTED },
  totalPtsLabel: { fontSize: 11, fontWeight: '600', color: TEXT_MUTED, marginTop: 2 },
  vsBox: { width: 28, alignItems: 'center' },
  vsText: { fontSize: 11, fontWeight: '800', color: TEXT_MUTED, letterSpacing: 1 },

  card: {
    backgroundColor: CARD_BG, borderWidth: 1, borderColor: BORDER,
    borderRadius: 16, padding: 18, marginBottom: 16,
  },
  breakdownHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 18,
  },
  breakdownSlot: { fontSize: 10, fontWeight: '800', color: TEXT_MUTED, letterSpacing: 1.5, width: 48 },
  breakdownCenter: {
    fontSize: 11, fontWeight: '700', color: TEXT_DIM, letterSpacing: 1.5,
    flex: 1, textAlign: 'center',
  },

  transcriptCard: {
    backgroundColor: CARD_BG, borderWidth: 1, borderColor: BORDER,
    borderRadius: 16, padding: 18, marginBottom: 12,
  },
  transcriptHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 12,
  },
  transcriptSlot: { fontSize: 11, fontWeight: '800', color: GREEN, letterSpacing: 1.5 },
  transcriptSide: { fontSize: 11, fontWeight: '600', color: TEXT_MUTED, letterSpacing: 0.5 },
  transcriptText: { fontSize: 15, fontWeight: '400', color: TEXT, lineHeight: 24 },

  shareBtn: {
    borderWidth: 1.5, borderColor: GREEN, borderRadius: 14,
    paddingVertical: 16, alignItems: 'center', marginBottom: 10, marginTop: 8,
  },
  shareBtnText: { fontSize: 15, fontWeight: '700', color: GREEN },
  primaryBtn: {
    backgroundColor: GREEN, borderRadius: 14, paddingVertical: 16, alignItems: 'center',
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700', color: '#000' },
});
