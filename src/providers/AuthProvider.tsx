import React, { createContext, useCallback, useEffect, useState } from 'react';
import { AuthError, Session, User } from '@supabase/supabase-js';

import { getOrCreateLocalGuestId } from '../lib/localGuest';
import { trackEvent } from '../lib/analytics';
import {
  getOrCreateProfile,
  getUserProfile,
  hasSupabaseAnonKey,
  hasValidSupabaseConfig,
  supabase,
  supabaseProjectUrl,
} from '../lib/supabase';
import { Profile } from '../types';

export type SessionMode = 'supabase' | 'local_guest';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  currentUserId: string | null;
  sessionMode: SessionMode;
  initializing: boolean;
  authError: string | null;
  refreshProfile: () => Promise<void>;
  retryInitialization: () => Promise<void>;
};

type SessionInitializationResult = {
  session: Session | null;
  sessionMode: SessionMode;
  localGuestId: string | null;
  authError: string | null;
};

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function formatAuthError(error: unknown) {
  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message);
  }

  return 'Unknown auth error';
}

function formatLogMessage(label: string, error: unknown) {
  return `${label} ${formatAuthError(error)}`;
}

function isAnonymousDisabledError(error: unknown) {
  return (
    !!error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.includes('Anonymous sign-ins are disabled')
  );
}

function buildLocalGuestMessage(baseMessage?: string) {
  const prefix = baseMessage
    ? `${baseMessage} `
    : 'Supabase guest auth is unavailable. ';

  return (
    `${prefix}Continuing in local guest mode. ` +
    'Likely fix: enable anonymous auth in the correct Supabase project or correct the URL/key mismatch.'
  );
}

async function startLocalGuestMode(baseMessage?: string): Promise<SessionInitializationResult> {
  const localGuestId = await getOrCreateLocalGuestId();
  console.log(
    buildLocalGuestMessage(baseMessage),
    `Local guest id: ${localGuestId}`,
  );

  return {
    session: null,
    sessionMode: 'local_guest',
    localGuestId,
    authError: buildLocalGuestMessage(baseMessage),
  };
}

export async function initializeUserSession(): Promise<SessionInitializationResult> {
  console.log('Supabase URL being used:', supabaseProjectUrl);
  console.log('Supabase anon key exists:', hasSupabaseAnonKey);

  if (!hasValidSupabaseConfig) {
    return startLocalGuestMode(
      'Supabase configuration missing. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }

  const {
    data: { session: existingSession },
    error: sessionError,
  } = await supabase.auth.getSession();

  console.log('Existing session exists:', !!existingSession);

  if (sessionError) {
    console.log(formatLogMessage('getSession failed:', sessionError));
    return startLocalGuestMode(
      `Supabase session lookup failed: ${formatAuthError(sessionError)}.`,
    );
  }

  if (existingSession) {
    console.log('Session found');
    return {
      session: existingSession,
      sessionMode: 'supabase',
      localGuestId: null,
      authError: null,
    };
  }

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      console.log('Signing in anonymously');
      const { data, error } = await supabase.auth.signInAnonymously();

      if (error) {
        throw error;
      }

      if (!data.session) {
        throw new Error('Anonymous sign-in returned no session.');
      }

      console.log('Anonymous sign-in success');
      return {
        session: data.session,
        sessionMode: 'supabase',
        localGuestId: null,
        authError: null,
      };
    } catch (error) {
      lastError = error;
      console.log(formatLogMessage('Anonymous sign-in failed:', error));
      console.log('Exact auth error returned:', formatAuthError(error));

      if (attempt < 2) {
        await wait(1000);
      }
    }
  }

  const authError = lastError as AuthError | Error | null;
  const authMessage = formatAuthError(authError);

  if (isAnonymousDisabledError(authError)) {
    return startLocalGuestMode(
      'Supabase anonymous auth is disabled for the connected project.',
    );
  }

  return startLocalGuestMode(`Supabase anonymous sign-in failed: ${authMessage}.`);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [localGuestId, setLocalGuestId] = useState<string | null>(null);
  const [sessionMode, setSessionMode] = useState<SessionMode>('local_guest');
  const [initializing, setInitializing] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshProfile = useCallback(async () => {
    const currentUserId = session?.user?.id;
    if (!currentUserId || sessionMode !== 'supabase') {
      setProfile(null);
      return;
    }

    try {
      const nextProfile =
        (await getUserProfile(currentUserId)) ??
        (await getOrCreateProfile(currentUserId));
      setProfile(nextProfile);
    } catch (error) {
      console.warn('refreshProfile failed:', error);
    }
  }, [session?.user?.id, sessionMode]);

  const applySessionInitialization = useCallback(
    (result: SessionInitializationResult) => {
      setSession(result.session);
      setSessionMode(result.sessionMode);
      setLocalGuestId(result.localGuestId);
      setAuthError(result.authError);

      if (result.sessionMode !== 'supabase') {
        setProfile(null);
      }
    },
    [],
  );

  const retryInitialization = useCallback(async () => {
    setInitializing(true);
    setAuthError(null);

    try {
      const result = await initializeUserSession();
      applySessionInitialization(result);
    } catch (error) {
      console.log('initializeUserSession failed unexpectedly:', formatAuthError(error));
      const fallbackResult = await startLocalGuestMode(
        `Unexpected auth bootstrap failure: ${formatAuthError(error)}.`,
      );
      applySessionInitialization(fallbackResult);
    } finally {
      setInitializing(false);
    }
  }, [applySessionInitialization]);

  useEffect(() => {
    let mounted = true;

    async function bootstrapAuth() {
      try {
        const result = await initializeUserSession();
        if (mounted) {
          applySessionInitialization(result);
        }
      } catch (error) {
        console.log('initializeUserSession failed unexpectedly:', formatAuthError(error));
        const fallbackResult = await startLocalGuestMode(
          `Unexpected auth bootstrap failure: ${formatAuthError(error)}.`,
        );
        if (mounted) {
          applySessionInitialization(fallbackResult);
        }
      } finally {
        if (mounted) {
          setInitializing(false);
        }
      }
    }

    bootstrapAuth();
    void trackEvent('app_open');

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) {
        return;
      }

      setSession(nextSession);
      if (nextSession) {
        setSessionMode('supabase');
        setLocalGuestId(null);
        setAuthError(null);
      }

      if (!nextSession) {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [applySessionInitialization]);

  useEffect(() => {
    let cancelled = false;

    async function syncProfile() {
      if (!session?.user?.id || sessionMode !== 'supabase') {
        setProfile(null);
        return;
      }

      try {
        const nextProfile = await getOrCreateProfile(session.user.id);
        if (!cancelled) {
          setProfile(nextProfile);
        }
      } catch (error) {
        console.log('syncProfile failed:', formatAuthError(error));
        if (!cancelled) {
          setAuthError('Supabase session active, but profile data could not be loaded.');
        }
      }
    }

    syncProfile();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, sessionMode]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        currentUserId: session?.user?.id ?? localGuestId,
        sessionMode,
        initializing,
        authError,
        refreshProfile,
        retryInitialization,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
