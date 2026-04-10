import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { Profile } from '../types';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

const PROFILE_SELECT =
  'id, username, elo, matches_played, wins, losses, draws, current_streak, best_streak, created_at';

export const hasValidSupabaseConfig =
  SUPABASE_URL.trim().length > 0 && SUPABASE_ANON_KEY.trim().length > 0;
export const supabaseProjectUrl = SUPABASE_URL;
export const hasSupabaseAnonKey = SUPABASE_ANON_KEY.trim().length > 0;

if (!hasValidSupabaseConfig) {
  console.warn(
    'Supabase config incomplete. Check EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.',
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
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

// ─── Profile helpers ──────────────────────────────────────────────────────────

function normalizeProfile(raw: Partial<Profile> | null): Profile | null {
  if (!raw?.id || typeof raw.elo !== 'number') return null;
  return {
    id: raw.id,
    username: raw.username ?? null,
    elo: raw.elo,
    matches_played: raw.matches_played ?? (raw.wins ?? 0) + (raw.losses ?? 0),
    wins: raw.wins ?? 0,
    losses: raw.losses ?? 0,
    draws: raw.draws ?? 0,
    current_streak: raw.current_streak ?? 0,
    best_streak: raw.best_streak ?? 0,
    created_at: raw.created_at ?? new Date().toISOString(),
  };
}

export async function getUserProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('id', userId)
    .maybeSingle<Profile>();

  if (error) {
    console.warn('getUserProfile error:', error.message);
    return null;
  }
  return normalizeProfile(data);
}

export async function getOrCreateProfile(userId: string): Promise<Profile> {
  const existing = await getUserProfile(userId);
  if (existing) return existing;

  const { data, error } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      username: null,
      elo: 1200,
      matches_played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      current_streak: 0,
      best_streak: 0,
    })
    .select(PROFILE_SELECT)
    .single<Profile>();

  if (error) throw error;
  const normalized = normalizeProfile(data);
  if (!normalized) throw new Error('Profile insert returned no data.');
  return normalized;
}

export async function updateUserRecordAfterDebate(input: {
  userId: string;
  didWin: boolean;
  eloChange: number;
  currentProfile?: Profile | null;
}): Promise<Profile> {
  const profile = input.currentProfile ?? (await getOrCreateProfile(input.userId));
  const nextStreak = input.didWin ? profile.current_streak + 1 : 0;
  const nextBest = input.didWin
    ? Math.max(profile.best_streak, nextStreak)
    : profile.best_streak;
  const nextElo = Math.max(0, profile.elo + input.eloChange);
  const nextPlayed = profile.matches_played + 1;
  const nextWins = input.didWin ? profile.wins + 1 : profile.wins;
  const nextLosses = input.didWin ? profile.losses : profile.losses + 1;

  const { data, error } = await supabase
    .from('profiles')
    .update({
      elo: nextElo,
      matches_played: nextPlayed,
      wins: nextWins,
      losses: nextLosses,
      current_streak: nextStreak,
      best_streak: nextBest,
    })
    .eq('id', input.userId)
    .select(PROFILE_SELECT)
    .single<Profile>();

  if (error) throw error;
  const normalized = normalizeProfile(data);
  if (!normalized) throw new Error('Profile update returned no data.');
  return normalized;
}
