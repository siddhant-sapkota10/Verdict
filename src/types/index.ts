// ProveBall v2 – Simplified room-based types

// ─── Debate domain ────────────────────────────────────────────────────────────

export type Side = 'for' | 'against';
export type SpeakerSlot = 'host' | 'guest';
export type AIDifficulty = 'easy' | 'medium' | 'hard' | 'legendary';

export type RoomStatus =
  | 'waiting'
  | 'coin_toss'
  | 'speaker1_recording'
  | 'speaker1_done'
  | 'speaker2_recording'
  | 'judging'
  | 'completed'
  | 'cancelled';

export interface DebateTopic {
  id: string;
  motion: string;
  category: string;
  tags: string[];
}

export interface ScoreBreakdown {
  argument_clarity: number;
  evidence_quality: number;
  persuasiveness: number;
  rebuttal_effectiveness: number;
  total: number;
}

export interface DebateRoom {
  id: string;
  room_code: string;
  host_user_id: string;
  guest_user_id: string | null;
  topic_id: string | null;
  topic_motion: string;
  status: RoomStatus;
  host_side: Side | null;
  guest_side: Side | null;
  speaker_order: SpeakerSlot[] | null;
  current_speaker: SpeakerSlot | null;
  host_transcript: string | null;
  guest_transcript: string | null;
  winner_user_id: string | null;
  winner_side: Side | null;
  winner_reasoning: string | null;
  host_score: ScoreBreakdown | null;
  guest_score: ScoreBreakdown | null;
  created_at: string;
  updated_at: string;
}

export interface DebateFeedback {
  host_best: string;
  host_worst: string;
  guest_best: string;
  guest_worst: string;
}

export interface RoomVerdict {
  winner_user_id: string | null;
  winner_side: Side;
  winner_reasoning: string;
  host_scores: ScoreBreakdown;
  guest_scores: ScoreBreakdown;
  host_total: number;
  guest_total: number;
  feedback?: DebateFeedback;
}

// ─── User / profile ───────────────────────────────────────────────────────────

export interface Profile {
  id: string;
  username: string | null;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  matches_played: number;
  current_streak: number;
  best_streak: number;
  created_at: string;
}

// ─── Transcription ────────────────────────────────────────────────────────────

export type TranscriptSource =
  | 'deepgram'
  | 'fallback_no_audio'
  | 'fallback_missing_api_key'
  | 'fallback_api_error';

// ─── Navigation ───────────────────────────────────────────────────────────────

export type RootStackParamList = {
  Onboarding: undefined;
  MainTabs: undefined;
  JoinRoom: undefined;
  DebateRoom: {
    topicMotion: string;
    topicId?: string;
    roomId?: string; // provided when joining an existing room
  };
  RoomVerdict: { roomId: string };
  AIDebate: {
    topicMotion: string;
    topicId?: string;
  };
  AIVerdict: {
    topicMotion: string;
    aiDifficulty: AIDifficulty;
    userSide: 'for' | 'against';
    userTranscript: string;
    aiTranscript: string;
    winnerSide: 'for' | 'against';
    winnerReasoning: string;
    userScores: ScoreBreakdown;
    aiScores: ScoreBreakdown;
    userTotal: number;
    aiTotal: number;
    userBest?: string;
    userWorst?: string;
    aiBest?: string;
    aiWorst?: string;
  };
};

export type BottomTabParamList = {
  Home: undefined;
  Profile: undefined;
};
