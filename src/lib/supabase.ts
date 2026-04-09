import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { DebateRecord, OpponentMode, Profile } from '../types';
import { DebateVerdict } from '../types/verdict';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const memoryStorage = new Map<string, string>();
const PROFILE_SELECT =
  'id, username, elo, wins, losses, current_streak, best_streak, created_at';
const PROFILE_SELECT_FALLBACK = 'id, username, elo, wins, losses, current_streak, created_at';
const PROFILE_SELECT_LEGACY = 'id, username, elo, wins, losses, created_at';
export const hasValidSupabaseConfig =
  SUPABASE_URL.trim().length > 0 && SUPABASE_ANON_KEY.trim().length > 0;
export const supabaseProjectUrl = SUPABASE_URL;
export const hasSupabaseAnonKey = SUPABASE_ANON_KEY.trim().length > 0;

if (!hasValidSupabaseConfig) {
  console.warn(
    'Supabase client configuration is incomplete. Check EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.',
  );
} else {
  console.log('Supabase URL being used:', SUPABASE_URL);
  console.log('Supabase anon key exists:', hasSupabaseAnonKey);
}

async function readStorage(key: string): Promise<string | null> {
  return memoryStorage.get(key) ?? null;
}

async function writeStorage(key: string, value: string): Promise<void> {
  memoryStorage.set(key, value);
}

async function removeStorage(key: string): Promise<void> {
  memoryStorage.delete(key);
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: {
      getItem: readStorage,
      setItem: writeStorage,
      removeItem: removeStorage,
    },
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});

export type CreateDebateRecordInput = {
  userId: string;
  topic: string;
  userTranscript: string;
  opponentTranscript: string;
  opponentMode: OpponentMode;
  verdict: DebateVerdict;
};

function isMissingProfileProgressColumn(error: unknown) {
  return (
    !!error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    (error.message.includes('current_streak') ||
      error.message.includes('best_streak'))
  );
}

function normalizeProfile(profile: Partial<Profile> | null): Profile | null {
  if (!profile || !profile.id || typeof profile.elo !== 'number') {
    return null;
  }

  return {
    id: profile.id,
    username: profile.username ?? null,
    elo: profile.elo,
    wins: profile.wins ?? 0,
    losses: profile.losses ?? 0,
    current_streak: profile.current_streak ?? 0,
    best_streak: profile.best_streak ?? 0,
    created_at: profile.created_at ?? new Date().toISOString(),
  };
}

export async function getUserProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('id', userId)
    .maybeSingle<Profile>();

  if (error && isMissingProfileProgressColumn(error)) {
    console.warn(
      'Supabase profiles table is missing current_streak or best_streak. Apply the latest SQL migration to persist progression fields.',
    );

    const fallback = await supabase
      .from('profiles')
      .select(PROFILE_SELECT_FALLBACK)
      .eq('id', userId)
      .maybeSingle<Omit<Profile, 'best_streak'>>();

    if (fallback.error) {
      const legacy = await supabase
        .from('profiles')
        .select(PROFILE_SELECT_LEGACY)
        .eq('id', userId)
        .maybeSingle<Omit<Profile, 'current_streak' | 'best_streak'>>();

      if (legacy.error) {
        throw legacy.error;
      }

      return normalizeProfile(legacy.data as Partial<Profile> | null);
    }

    return normalizeProfile(fallback.data as Partial<Profile> | null);
  }

  if (error) {
    throw error;
  }

  return normalizeProfile(data);
}

export async function getOrCreateProfile(userId: string): Promise<Profile> {
  const existingProfile = await getUserProfile(userId);
  if (existingProfile) {
    return existingProfile;
  }

  const { data, error } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      username: null,
      elo: 1200,
      wins: 0,
      losses: 0,
      current_streak: 0,
      best_streak: 0,
    })
    .select(PROFILE_SELECT)
    .single<Profile>();

  if (error && isMissingProfileProgressColumn(error)) {
    console.warn(
      'Supabase profiles table is missing current_streak or best_streak. Apply the latest SQL migration to persist progression fields.',
    );

    const fallback = await supabase
      .from('profiles')
      .upsert({
        id: userId,
        username: null,
        elo: 1200,
        wins: 0,
        losses: 0,
        current_streak: 0,
        best_streak: 0,
      })
      .select(PROFILE_SELECT_FALLBACK)
      .single<Omit<Profile, 'best_streak'>>();

    if (fallback.error) {
      const legacy = await supabase
        .from('profiles')
        .upsert({
          id: userId,
          username: null,
          elo: 1200,
          wins: 0,
          losses: 0,
        })
        .select(PROFILE_SELECT_LEGACY)
        .single<Omit<Profile, 'current_streak' | 'best_streak'>>();

      if (legacy.error) {
        throw legacy.error;
      }

      const legacyNormalized = normalizeProfile(legacy.data as Partial<Profile> | null);
      if (!legacyNormalized) {
        throw new Error('Profile insert returned no data.');
      }

      return legacyNormalized;
    }

    const normalized = normalizeProfile(fallback.data as Partial<Profile> | null);
    if (!normalized) {
      throw new Error('Profile insert returned no data.');
    }

    return normalized;
  }

  if (error) {
    throw error;
  }

  const normalized = normalizeProfile(data);
  if (!normalized) {
    throw new Error('Profile insert returned no data.');
  }

  return normalized;
}

export async function createDebateRecord(
  input: CreateDebateRecordInput,
): Promise<DebateRecord> {
  const insertPayload = {
    user_id: input.userId,
    topic: input.topic,
    user_transcript: input.userTranscript,
    opponent_transcript: input.opponentTranscript,
    opponent_mode: input.opponentMode,
    user_total: input.verdict.user.total,
    opponent_total: input.verdict.opponent.total,
    winner: input.verdict.winner,
    winner_reasoning: input.verdict.winner_reasoning,
  };

  let { data, error } = await supabase
    .from('debates')
    .insert(insertPayload)
    .select(
      'id, user_id, topic, user_transcript, opponent_transcript, opponent_mode, user_total, opponent_total, winner, winner_reasoning, created_at',
    )
    .single<DebateRecord>();

  if (
    error &&
    typeof error.message === 'string' &&
    error.message.includes('opponent_mode')
  ) {
    console.warn(
      'Supabase debates table is missing opponent_mode. Retry succeeded without it. Apply the latest SQL migration to persist explicit prototype modes.',
    );

    const retryResult = await supabase
      .from('debates')
      .insert({
        user_id: input.userId,
        topic: input.topic,
        user_transcript: input.userTranscript,
        opponent_transcript: input.opponentTranscript,
        user_total: input.verdict.user.total,
        opponent_total: input.verdict.opponent.total,
        winner: input.verdict.winner,
        winner_reasoning: input.verdict.winner_reasoning,
      })
      .select(
        'id, user_id, topic, user_transcript, opponent_transcript, user_total, opponent_total, winner, winner_reasoning, created_at',
      )
      .single<DebateRecord>();

    data = retryResult.data;
    error = retryResult.error;
  }

  if (error) {
    throw error;
  }

  if (!data) {
    throw new Error('Debate record insert returned no data.');
  }

  return data;
}

export async function getUserDebateHistory(
  userId: string,
): Promise<DebateRecord[]> {
  const { data, error } = await supabase
    .from('debates')
    .select(
      'id, user_id, topic, user_transcript, opponent_transcript, user_total, opponent_total, winner, winner_reasoning, created_at',
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(10)
    .returns<DebateRecord[]>();

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function updateUserRecordAfterDebate(
  userId: string,
  didWin: boolean,
  eloChange: number,
): Promise<Profile> {
  const profile = await getOrCreateProfile(userId);
  const nextCurrentStreak = didWin ? profile.current_streak + 1 : 0;
  const nextBestStreak = didWin
    ? Math.max(profile.best_streak, nextCurrentStreak)
    : profile.best_streak;
  const nextElo = Math.max(0, profile.elo + eloChange);

  const { data, error } = await supabase
    .from('profiles')
    .update({
      wins: didWin ? profile.wins + 1 : profile.wins,
      losses: didWin ? profile.losses : profile.losses + 1,
      elo: nextElo,
      current_streak: nextCurrentStreak,
      best_streak: nextBestStreak,
    })
    .eq('id', userId)
    .select(PROFILE_SELECT)
    .single<Profile>();

  if (error && isMissingProfileProgressColumn(error)) {
    console.warn(
      'Supabase profiles table is missing current_streak or best_streak. Apply the latest SQL migration to persist progression fields.',
    );

    const fallback = await supabase
      .from('profiles')
      .update({
        wins: didWin ? profile.wins + 1 : profile.wins,
        losses: didWin ? profile.losses : profile.losses + 1,
        elo: nextElo,
      })
      .eq('id', userId)
      .select(PROFILE_SELECT_FALLBACK)
      .single<Omit<Profile, 'best_streak'>>();

    if (fallback.error) {
      const legacy = await supabase
        .from('profiles')
        .update({
          wins: didWin ? profile.wins + 1 : profile.wins,
          losses: didWin ? profile.losses : profile.losses + 1,
          elo: nextElo,
        })
        .eq('id', userId)
        .select(PROFILE_SELECT_LEGACY)
        .single<Omit<Profile, 'current_streak' | 'best_streak'>>();

      if (legacy.error) {
        throw legacy.error;
      }

      const legacyNormalized = normalizeProfile(
        legacy.data
          ? {
              ...legacy.data,
              current_streak: nextCurrentStreak,
              best_streak: nextBestStreak,
            }
          : null,
      );

      if (!legacyNormalized) {
        throw new Error('Profile update returned no data.');
      }

      return legacyNormalized;
    }

    const normalized = normalizeProfile(
      fallback.data
        ? {
            ...fallback.data,
            current_streak: nextCurrentStreak,
            best_streak: nextBestStreak,
          }
        : null,
    );

    if (!normalized) {
      throw new Error('Profile update returned no data.');
    }

    return normalized;
  }

  if (error) {
    throw error;
  }

  const normalized = normalizeProfile(data);
  if (!normalized) {
    throw new Error('Profile update returned no data.');
  }

  return normalized;
}
