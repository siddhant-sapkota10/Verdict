import { PrototypeDifficulty } from '../types';
import { DebateVerdict, ScoreBreakdown } from '../types/verdict';

type ScoreKey = keyof ScoreBreakdown;

export type VerdictIntensity = 'narrow_win' | 'clear_win' | 'dominant_win';

const LABELS: Record<Exclude<ScoreKey, 'total'>, string> = {
  argument_clarity: 'Clarity',
  evidence_quality: 'Evidence',
  persuasiveness: 'Persuasion',
  rebuttal_effectiveness: 'Rebuttal',
};

export function getScoreDifference(verdict: DebateVerdict) {
  return Math.abs(verdict.user.total - verdict.opponent.total);
}

export function getVerdictIntensity(verdict: DebateVerdict): VerdictIntensity {
  const difference = getScoreDifference(verdict);

  if (difference < 5) {
    return 'narrow_win';
  }

  if (difference <= 15) {
    return 'clear_win';
  }

  return 'dominant_win';
}

export function getIntensityLabel(
  intensity: VerdictIntensity,
  userWon: boolean,
) {
  if (userWon) {
    if (intensity === 'narrow_win') return 'Edge of a win';
    if (intensity === 'clear_win') return 'Clear win';
    return 'Dominated';
  }

  if (intensity === 'narrow_win') return 'Right on the edge';
  if (intensity === 'clear_win') return 'They pulled away';
  return 'They dominated';
}

export function getBestCategory(scores: ScoreBreakdown) {
  const entries = (Object.keys(LABELS) as Array<Exclude<ScoreKey, 'total'>>).map((key) => ({
    key,
    label: LABELS[key],
    value: scores[key],
  }));

  return entries.sort((a, b) => b.value - a.value)[0];
}

export function getStreakLabel(currentStreak: number, userWon: boolean) {
  if (userWon) {
    if (currentStreak >= 2) {
      return `🔥 ${currentStreak} win streak`;
    }

    return 'Streak started';
  }

  return 'Streak reset';
}

export function getMomentumMessage(
  intensity: VerdictIntensity,
  userWon: boolean,
  bestCategoryLabel: string,
  currentStreak: number,
) {
  if (userWon && currentStreak >= 3) {
    return `You're improving. Your ${bestCategoryLabel.toLowerCase()} is starting to feel automatic.`;
  }

  if (userWon && intensity === 'dominant_win') {
    return `You handled pressure well and made ${bestCategoryLabel.toLowerCase()} the difference.`;
  }

  if (userWon && intensity === 'clear_win') {
    return `That was cleaner than your average round. ${bestCategoryLabel} carried real weight.`;
  }

  if (userWon) {
    return `You kept your nerve and stole the edge through ${bestCategoryLabel.toLowerCase()}.`;
  }

  if (intensity === 'narrow_win') {
    return 'You were closer than it felt. One cleaner point could flip the rematch.';
  }

  if (intensity === 'clear_win') {
    return 'There is something to build on here. Tighten the structure and go again.';
  }

  return 'Reset, sharpen the opening, and the next one looks very different.';
}

export function getSuggestedDifficulty(
  userWon: boolean,
  intensity: VerdictIntensity,
): PrototypeDifficulty {
  if (userWon && intensity !== 'narrow_win') {
    return 'harder';
  }

  if (!userWon) {
    return 'easier';
  }

  return 'adaptive';
}

export function getSuggestedReplayLabel(
  userWon: boolean,
  difficulty: PrototypeDifficulty,
) {
  if (difficulty === 'harder') {
    return 'Try a harder opponent';
  }

  if (!userWon || difficulty === 'easier') {
    return 'Bounce back with a steadier opponent';
  }

  return 'Sharpen the rematch';
}
