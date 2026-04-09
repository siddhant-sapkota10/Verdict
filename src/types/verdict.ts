export type ScoreBreakdown = {
  argument_clarity: number;
  evidence_quality: number;
  persuasiveness: number;
  rebuttal_effectiveness: number;
  total: number;
};

export type DebateVerdict = {
  user: ScoreBreakdown;
  opponent: ScoreBreakdown;
  winner: 'user' | 'opponent';
  winner_reasoning: string;
};
