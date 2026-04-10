-- ProveBall v2 – Room-based voice debate schema
-- Run this in the Supabase SQL Editor.
-- Safe to run multiple times (uses IF NOT EXISTS / DROP POLICY IF EXISTS).

-- ─────────────────────────────────────────────────────────────────
-- DEBATE TOPICS
-- ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS debate_topics (
  id         uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  motion     text        NOT NULL,
  category   text        NOT NULL DEFAULT 'general',
  tags       text[]      DEFAULT '{}',
  active     boolean     DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE debate_topics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "topics_select" ON debate_topics;
CREATE POLICY "topics_select" ON debate_topics
  FOR SELECT USING (active = true);

-- ─────────────────────────────────────────────────────────────────
-- DEBATE ROOMS
-- status machine:
--   waiting → coin_toss → speaker1_recording → speaker1_done
--   → speaker2_recording → judging → completed | cancelled
-- ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS debate_rooms (
  id               uuid    DEFAULT gen_random_uuid() PRIMARY KEY,
  room_code        text    UNIQUE NOT NULL,
  host_user_id     uuid    REFERENCES auth.users(id) ON DELETE SET NULL,
  guest_user_id    uuid    REFERENCES auth.users(id) ON DELETE SET NULL,
  topic_id         uuid    REFERENCES debate_topics(id) ON DELETE SET NULL,
  topic_motion     text    NOT NULL,

  status           text    NOT NULL DEFAULT 'waiting',

  -- coin toss
  host_side        text,          -- 'for' | 'against'
  guest_side       text,          -- 'for' | 'against'
  speaker_order    text[],        -- ['host','guest'] or ['guest','host']
  current_speaker  text,          -- 'host' | 'guest' | null

  -- transcripts (written when each speaker finishes)
  host_transcript  text,
  guest_transcript text,

  -- denormalised verdict for fast reads
  winner_user_id   uuid,
  winner_side      text,
  winner_reasoning text,
  host_score       jsonb,
  guest_score      jsonb,

  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

ALTER TABLE debate_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rooms_select" ON debate_rooms;
CREATE POLICY "rooms_select" ON debate_rooms
  FOR SELECT USING (
    status = 'waiting'
    OR auth.uid() = host_user_id
    OR auth.uid() = guest_user_id
  );

DROP POLICY IF EXISTS "rooms_insert" ON debate_rooms;
CREATE POLICY "rooms_insert" ON debate_rooms
  FOR INSERT WITH CHECK (auth.uid() = host_user_id);

DROP POLICY IF EXISTS "rooms_update" ON debate_rooms;
CREATE POLICY "rooms_update" ON debate_rooms
  FOR UPDATE USING (
    auth.uid() = host_user_id OR auth.uid() = guest_user_id
  );

-- auto-bump updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS debate_rooms_updated_at ON debate_rooms;
CREATE TRIGGER debate_rooms_updated_at
  BEFORE UPDATE ON debate_rooms
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ─────────────────────────────────────────────────────────────────
-- DEBATE RESPONSES  (one row per speaker per room)
-- ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS debate_responses (
  id                     uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  room_id                uuid        NOT NULL REFERENCES debate_rooms(id) ON DELETE CASCADE,
  user_id                uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  side                   text        NOT NULL,   -- 'for' | 'against'
  speaker_order_index    integer     NOT NULL,   -- 1 | 2
  transcript             text,
  audio_duration_seconds real,
  transcribed_at         timestamptz,
  created_at             timestamptz DEFAULT now()
);

ALTER TABLE debate_responses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "responses_select" ON debate_responses;
CREATE POLICY "responses_select" ON debate_responses
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM debate_rooms r
      WHERE r.id = room_id
        AND (auth.uid() = r.host_user_id OR auth.uid() = r.guest_user_id)
    )
  );

DROP POLICY IF EXISTS "responses_insert" ON debate_responses;
CREATE POLICY "responses_insert" ON debate_responses
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────
-- DEBATE RESULTS
-- ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS debate_results (
  id               uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  room_id          uuid        UNIQUE NOT NULL REFERENCES debate_rooms(id) ON DELETE CASCADE,
  winner_user_id   uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  winner_side      text        NOT NULL,
  winner_reasoning text        NOT NULL,
  host_scores      jsonb       NOT NULL,
  guest_scores     jsonb       NOT NULL,
  host_total       integer,
  guest_total      integer,
  judged_at        timestamptz DEFAULT now()
);

ALTER TABLE debate_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "results_select" ON debate_results;
CREATE POLICY "results_select" ON debate_results
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM debate_rooms r
      WHERE r.id = room_id
        AND (auth.uid() = r.host_user_id OR auth.uid() = r.guest_user_id)
    )
  );

DROP POLICY IF EXISTS "results_insert" ON debate_results;
CREATE POLICY "results_insert" ON debate_results
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM debate_rooms r
      WHERE r.id = room_id
        AND (auth.uid() = r.host_user_id OR auth.uid() = r.guest_user_id)
    )
  );

-- ─────────────────────────────────────────────────────────────────
-- REALTIME (both users must receive live updates)
-- ─────────────────────────────────────────────────────────────────
ALTER PUBLICATION supabase_realtime ADD TABLE debate_rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE debate_responses;

-- ─────────────────────────────────────────────────────────────────
-- INDEXES
-- ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS debate_rooms_code_idx     ON debate_rooms(room_code);
CREATE INDEX IF NOT EXISTS debate_rooms_host_idx     ON debate_rooms(host_user_id);
CREATE INDEX IF NOT EXISTS debate_rooms_guest_idx    ON debate_rooms(guest_user_id);
CREATE INDEX IF NOT EXISTS debate_rooms_status_idx   ON debate_rooms(status);
CREATE INDEX IF NOT EXISTS debate_responses_room_idx ON debate_responses(room_id);
CREATE INDEX IF NOT EXISTS debate_results_room_idx   ON debate_results(room_id);
