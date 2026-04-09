const LIVEKIT_URL = process.env.EXPO_PUBLIC_LIVEKIT_URL ?? '';

export interface RoomCredentials {
  roomName: string;
  token: string;
  url: string;
}

export async function getRoomToken(
  roomName: string,
  participantName: string,
): Promise<RoomCredentials> {
  // Token generation should happen server-side via your Supabase Edge Function.
  // This calls your backend which returns a signed LiveKit token.
  const response = await fetch(
    `${process.env.EXPO_PUBLIC_API_URL}/functions/v1/livekit-token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomName, participantName }),
    },
  );

  if (!response.ok) {
    throw new Error(`Failed to get room token: ${response.status}`);
  }

  const { token } = await response.json();
  return { roomName, token, url: LIVEKIT_URL };
}
