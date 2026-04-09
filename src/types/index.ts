export type OpponentMode = 'mock_opponent' | 'future_real_opponent';
export type PrototypeDifficulty = 'adaptive' | 'harder' | 'easier';
export type TranscriptSource =
  | 'deepgram'
  | 'fallback_no_audio'
  | 'fallback_missing_api_key'
  | 'fallback_api_error';

export interface Profile {
  id: string;
  username: string | null;
  elo: number;
  wins: number;
  losses: number;
  current_streak: number;
  best_streak: number;
  created_at: string;
}

export interface DebateRecord {
  id: string;
  user_id: string;
  topic: string;
  user_transcript: string;
  opponent_transcript: string;
  opponent_mode?: OpponentMode;
  user_total: number;
  opponent_total: number;
  winner: 'user' | 'opponent';
  winner_reasoning: string;
  created_at: string;
}

export interface DebateTopic {
  id: string;
  title: string;
  category: 'football' | 'general';
  tags: string[];
}

export type RootStackParamList = {
  MainTabs: undefined;
  Debate: {
    topicId: string;
    topic: string;
    prototypeDifficulty?: PrototypeDifficulty;
  };
  Verdict: {
    topicId: string;
    topic: string;
    rawUserTranscript: string;
    userTranscript: string;
    userTranscriptSource: TranscriptSource;
    transcriptQualityWarning?: string;
    opponentTranscript: string;
    opponentMode: OpponentMode;
  };
};

export type BottomTabParamList = {
  Home: undefined;
  Profile: undefined;
};
