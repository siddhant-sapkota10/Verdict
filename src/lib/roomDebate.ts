import { supabase } from './supabase';
import {
  DebateRoom,
  DebateTopic,
  RoomVerdict,
  ScoreBreakdown,
  Side,
  SpeakerSlot,
} from '../types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(val: string | undefined): val is string {
  return !!val && UUID_RE.test(val);
}

function generateRoomCode(): string {
  // Avoids visually confusing chars (0/O, 1/I/L)
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function performCoinToss(): {
  hostSide: Side;
  guestSide: Side;
  speakerOrder: SpeakerSlot[];
} {
  const hostSide: Side = Math.random() < 0.5 ? 'for' : 'against';
  const guestSide: Side = hostSide === 'for' ? 'against' : 'for';
  const speakerOrder: SpeakerSlot[] =
    Math.random() < 0.5 ? ['host', 'guest'] : ['guest', 'host'];
  return { hostSide, guestSide, speakerOrder };
}

// ─── Topics ───────────────────────────────────────────────────────────────────

export async function fetchTopics(count = 8): Promise<DebateTopic[]> {
  const { data, error } = await supabase
    .from('debate_topics')
    .select('id, motion, category, tags')
    .eq('active', true)
    .limit(80);

  if (error || !data || data.length === 0) return [];

  // Shuffle then take `count`
  const shuffled = [...data].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count).map((d) => ({
    id: d.id as string,
    motion: d.motion as string,
    category: d.category as string,
    tags: (d.tags as string[]) ?? [],
  }));
}

// ─── Room CRUD ────────────────────────────────────────────────────────────────

export async function createRoom(
  topicMotion: string,
  topicId: string | undefined,
  hostUserId: string,
): Promise<{ room: DebateRoom | null; error: string | null }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const roomCode = generateRoomCode();
    const { data, error } = await supabase
      .from('debate_rooms')
      .insert({
        room_code: roomCode,
        host_user_id: hostUserId,
        topic_id: isUuid(topicId) ? topicId : null,
        topic_motion: topicMotion,
        topic: topicMotion,        // satisfies old NOT NULL constraint
        status: 'waiting',
      })
      .select('*')
      .single();

    if (!error && data) return { room: data as DebateRoom, error: null };
    // 23505 = unique_violation (duplicate room code) – retry with new code
    if ((error as { code?: string })?.code !== '23505') {
      return { room: null, error: error?.message ?? 'Failed to create room.' };
    }
  }
  return { room: null, error: 'Could not generate a unique room code. Try again.' };
}

export async function joinRoom(
  roomCode: string,
  guestUserId: string,
): Promise<{ room: DebateRoom | null; error: string | null }> {
  // Find an open waiting room with that code
  const { data: found, error: fetchErr } = await supabase
    .from('debate_rooms')
    .select('*')
    .eq('room_code', roomCode.trim().toUpperCase())
    .eq('status', 'waiting')
    .single();

  if (fetchErr || !found) {
    return {
      room: null,
      error: 'Room not found or is no longer accepting players.',
    };
  }

  if ((found as DebateRoom).host_user_id === guestUserId) {
    return { room: null, error: "You can't join your own room." };
  }

  // Perform the coin toss at join time
  const { hostSide, guestSide, speakerOrder } = performCoinToss();

  const { data: updated, error: updateErr } = await supabase
    .from('debate_rooms')
    .update({
      guest_user_id: guestUserId,
      status: 'coin_toss',
      host_side: hostSide,
      guest_side: guestSide,
      speaker_order: speakerOrder,
      current_speaker: speakerOrder[0],
    })
    .eq('id', (found as DebateRoom).id)
    .eq('status', 'waiting') // optimistic lock – prevents double-join
    .select('*')
    .single();

  if (updateErr || !updated) {
    return {
      room: null,
      error: 'Someone else just joined this room. Please try a different code.',
    };
  }

  return { room: updated as DebateRoom, error: null };
}

export async function fetchRoom(roomId: string): Promise<DebateRoom | null> {
  const { data, error } = await supabase
    .from('debate_rooms')
    .select('*')
    .eq('id', roomId)
    .single();
  return error ? null : (data as DebateRoom);
}

// ─── Status transitions ───────────────────────────────────────────────────────

/** HOST device calls this after the 4-second coin-toss display. */
export async function beginSpeaker1(roomId: string): Promise<void> {
  await supabase
    .from('debate_rooms')
    .update({ status: 'speaker1_recording' })
    .eq('id', roomId)
    .eq('status', 'coin_toss');
}

/** Speaker 2 presses "I'm ready – Start Recording". */
export async function beginSpeaker2(roomId: string): Promise<void> {
  await supabase
    .from('debate_rooms')
    .update({ status: 'speaker2_recording' })
    .eq('id', roomId)
    .eq('status', 'speaker1_done');
}

/** Called after a speaker finishes recording and the transcript is ready. */
export async function submitSpeakerTranscript(
  room: DebateRoom,
  speakerSlot: SpeakerSlot,
  transcript: string,
  audioDurationSeconds: number,
): Promise<{ triggeredJudging: boolean }> {
  const isHost = speakerSlot === 'host';
  const transcriptField = isHost ? 'host_transcript' : 'guest_transcript';
  const currentStatus = room.status;
  const isSpeaker1 = currentStatus === 'speaker1_recording';
  const nextStatus = isSpeaker1 ? 'speaker1_done' : 'judging';

  const { data, error } = await supabase
    .from('debate_rooms')
    .update({ [transcriptField]: transcript, status: nextStatus })
    .eq('id', room.id)
    .eq('status', currentStatus) // optimistic lock
    .select('id');

  if (error || !data || data.length === 0) return { triggeredJudging: false };

  // Record in debate_responses
  const userId = isHost ? room.host_user_id : room.guest_user_id;
  const side = isHost ? room.host_side : room.guest_side;
  const speakerOrderIndex = isSpeaker1 ? 1 : 2;

  await supabase.from('debate_responses').insert({
    room_id: room.id,
    user_id: userId,
    side,
    speaker_order_index: speakerOrderIndex,
    transcript,
    audio_duration_seconds: audioDurationSeconds,
    transcribed_at: new Date().toISOString(),
  });

  return { triggeredJudging: !isSpeaker1 };
}

/** Save AI verdict and flip room to completed. */
export async function saveRoomVerdict(
  roomId: string,
  hostUserId: string,
  guestUserId: string | null,
  verdict: RoomVerdict,
): Promise<void> {
  // Determine winner_user_id from winning side
  const winnerUserId =
    verdict.winner_side === 'for'
      ? // whoever is 'for'
        null // resolved below
      : null;

  // We need the room's host_side to map side → user
  const { data: room } = await supabase
    .from('debate_rooms')
    .select('host_side, guest_side')
    .eq('id', roomId)
    .single();

  const resolvedWinnerUserId = (() => {
    if (!room) return null;
    if (room.host_side === verdict.winner_side) return hostUserId;
    if (room.guest_side === verdict.winner_side) return guestUserId ?? null;
    return null;
  })();

  // Save result row (ignore duplicate, could be called twice in edge cases)
  await supabase.from('debate_results').upsert(
    {
      room_id: roomId,
      winner_user_id: resolvedWinnerUserId,
      winner_side: verdict.winner_side,
      winner_reasoning: verdict.winner_reasoning,
      host_scores: verdict.host_scores,
      guest_scores: verdict.guest_scores,
      host_total: verdict.host_total,
      guest_total: verdict.guest_total,
      feedback: verdict.feedback ?? null,
    },
    { onConflict: 'room_id' },
  );

  // Denormalise into room row + flip to completed
  await supabase
    .from('debate_rooms')
    .update({
      status: 'completed',
      winner_user_id: resolvedWinnerUserId,
      winner_side: verdict.winner_side,
      winner_reasoning: verdict.winner_reasoning,
      host_score: verdict.host_scores,
      guest_score: verdict.guest_scores,
    })
    .eq('id', roomId)
    .in('status', ['judging', 'completed']); // idempotent
}

/** Fetch the stored debate_results row for the verdict screen. */
export async function fetchRoomVerdict(roomId: string) {
  const { data, error } = await supabase
    .from('debate_results')
    .select('*')
    .eq('room_id', roomId)
    .single();
  return error ? null : data;
}

/** Cancel a room (e.g. on back-press while still in lobby). */
export async function cancelRoom(roomId: string): Promise<void> {
  await supabase
    .from('debate_rooms')
    .update({ status: 'cancelled' })
    .eq('id', roomId);
}

// ─── Realtime subscription ────────────────────────────────────────────────────

export function subscribeToRoom(
  roomId: string,
  onUpdate: (room: DebateRoom) => void,
): () => void {
  const channel = supabase
    .channel(`room:${roomId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'debate_rooms',
        filter: `id=eq.${roomId}`,
      },
      (payload) => {
        onUpdate(payload.new as DebateRoom);
      },
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
