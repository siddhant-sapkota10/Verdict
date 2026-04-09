// TODO: Move Claude and Deepgram calls behind a Supabase Edge Function or
// another backend before production. Even EXPO_PUBLIC env vars are readable
// in the client bundle, so they are only acceptable for prototyping.
export const CLAUDE_API_KEY = process.env.EXPO_PUBLIC_CLAUDE_API_KEY ?? '';
export const DEEPGRAM_API_KEY = process.env.EXPO_PUBLIC_DEEPGRAM_API_KEY ?? '';
