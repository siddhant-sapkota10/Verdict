import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  getIntensityLabel,
  getVerdictIntensity,
} from '../lib/verdictPresentation';
import { DebateVerdict } from '../types/verdict';

const GREEN = '#1DB954';
const RED = '#E63946';
const CARD_BG = '#1a1a1a';
const BORDER = '#2a2a2a';
const TEXT = '#ffffff';
const TEXT_MUTED = '#9a9a9a';

type VerdictCardProps = {
  topic: string;
  verdict: DebateVerdict;
};

const SCORE_LABELS: {
  key: keyof DebateVerdict['user'];
  label: string;
  color: string;
}[] = [
  { key: 'argument_clarity', label: 'Clarity', color: '#53d88a' },
  { key: 'evidence_quality', label: 'Evidence', color: '#46c17a' },
  { key: 'persuasiveness', label: 'Persuasion', color: '#39aa69' },
  { key: 'rebuttal_effectiveness', label: 'Rebuttal', color: '#2f8d58' },
];

function truncateTopic(topic: string) {
  return topic.length > 90 ? `${topic.slice(0, 87).trim()}...` : topic;
}

export default function VerdictCard({ topic, verdict }: VerdictCardProps) {
  const userWon = verdict.winner === 'user';
  const accent = userWon ? GREEN : RED;
  const intensity = getVerdictIntensity(verdict);
  const intensityLabel = getIntensityLabel(intensity, userWon);

  return (
    <View style={styles.card}>
      <Text style={styles.brand}>Verdict</Text>
      <Text style={styles.topic}>{truncateTopic(topic)}</Text>

      <View style={[styles.winnerBanner, { borderColor: accent }]}>
        <Text style={[styles.winnerTitle, { color: accent }]}>
          {userWon ? 'You Won 🏆' : 'Opponent Won'}
        </Text>
        <Text style={styles.intensity}>{intensityLabel}</Text>
        <Text style={styles.reasoning} numberOfLines={2}>
          {verdict.winner_reasoning}
        </Text>
      </View>

      <View style={styles.scoreRow}>
        <View style={styles.scoreBlock}>
          <Text style={styles.scoreLabel}>You</Text>
          <Text style={[styles.scoreValue, { color: GREEN }]}>
            {verdict.user.total}
          </Text>
        </View>
        <Text style={styles.scoreDivider}>vs</Text>
        <View style={styles.scoreBlock}>
          <Text style={styles.scoreLabel}>Opponent</Text>
          <Text style={[styles.scoreValue, { color: RED }]}>
            {verdict.opponent.total}
          </Text>
        </View>
      </View>

      <View style={styles.breakdownList}>
        {SCORE_LABELS.map(({ key, label, color }) => (
          <View key={key} style={styles.breakdownRow}>
            <View style={styles.breakdownHeader}>
              <Text style={styles.breakdownLabel}>{label}</Text>
              <Text style={styles.breakdownValues}>
                {verdict.user[key]} - {verdict.opponent[key]}
              </Text>
            </View>
            <View style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${Math.max(verdict.user[key], verdict.opponent[key])}%`,
                    backgroundColor: color,
                  },
                ]}
              />
            </View>
          </View>
        ))}
      </View>

      <Text style={styles.footer}>Debated on Verdict</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 1080,
    minHeight: 1350,
    backgroundColor: CARD_BG,
    borderRadius: 46,
    borderWidth: 2,
    borderColor: BORDER,
    paddingHorizontal: 72,
    paddingVertical: 80,
    justifyContent: 'space-between',
  },
  brand: {
    fontSize: 50,
    fontWeight: '900',
    color: TEXT,
    textAlign: 'center',
    letterSpacing: -1.3,
    marginBottom: 34,
  },
  topic: {
    fontSize: 56,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    lineHeight: 68,
    marginBottom: 44,
  },
  winnerBanner: {
    borderWidth: 2,
    borderRadius: 32,
    paddingHorizontal: 34,
    paddingVertical: 34,
    marginBottom: 44,
    backgroundColor: '#151515',
  },
  winnerTitle: {
    fontSize: 62,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -1.2,
    marginBottom: 16,
  },
  reasoning: {
    fontSize: 30,
    fontWeight: '500',
    color: TEXT_MUTED,
    textAlign: 'center',
    lineHeight: 42,
  },
  intensity: {
    fontSize: 24,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    marginBottom: 14,
    letterSpacing: 0.3,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
    marginBottom: 44,
  },
  scoreBlock: {
    flex: 1,
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 28,
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  scoreLabel: {
    fontSize: 28,
    fontWeight: '700',
    color: TEXT_MUTED,
    marginBottom: 10,
  },
  scoreValue: {
    fontSize: 92,
    fontWeight: '900',
    lineHeight: 96,
    letterSpacing: -2,
  },
  scoreDivider: {
    fontSize: 28,
    fontWeight: '700',
    color: TEXT_MUTED,
  },
  breakdownList: {
    gap: 22,
    marginBottom: 38,
  },
  breakdownRow: {
    gap: 10,
  },
  breakdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownLabel: {
    fontSize: 24,
    fontWeight: '700',
    color: TEXT,
  },
  breakdownValues: {
    fontSize: 22,
    fontWeight: '600',
    color: TEXT_MUTED,
  },
  barTrack: {
    height: 18,
    borderRadius: 999,
    backgroundColor: '#2b2b2b',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
  },
  footer: {
    fontSize: 24,
    fontWeight: '600',
    color: TEXT_MUTED,
    textAlign: 'center',
    marginTop: 'auto',
  },
});
