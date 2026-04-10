-- ProveBall v2 upgrade migration
-- Run this in the Supabase SQL Editor if you previously ran schema.sql.
-- Adds the new columns/tables needed by schema_v2 without wiping existing data.

-- ─────────────────────────────────────────────────────────────────
-- DEBATE TOPICS (new table)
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
-- DEBATE ROOMS – add missing columns to existing table
-- ─────────────────────────────────────────────────────────────────

-- topic_motion replaces the old 'topic' text column
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS topic_id     uuid    REFERENCES debate_topics(id) ON DELETE SET NULL;
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS topic_motion text;

-- Back-fill topic_motion from the old 'topic' column if it exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'debate_rooms' AND column_name = 'topic'
  ) THEN
    UPDATE debate_rooms SET topic_motion = topic WHERE topic_motion IS NULL;
  END IF;
END
$$;

-- Side / order columns
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS host_side       text;
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS guest_side      text;
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS speaker_order   text[];
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS current_speaker text;

-- winner columns
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS winner_user_id uuid;
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS winner_side    text;
-- winner_reasoning already exists in old schema

-- score columns (old schema had verdict_payload jsonb instead)
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS host_score  jsonb;
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS guest_score jsonb;

-- timestamps
ALTER TABLE debate_rooms ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Drop the old status CHECK constraint so new statuses are accepted
ALTER TABLE debate_rooms DROP CONSTRAINT IF EXISTS debate_rooms_status_check;

-- auto-bump updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS debate_rooms_updated_at ON debate_rooms;
CREATE TRIGGER debate_rooms_updated_at
  BEFORE UPDATE ON debate_rooms
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Update RLS policies to match v2 (uses host_user_id / guest_user_id)
DROP POLICY IF EXISTS "rooms_select" ON debate_rooms;
DROP POLICY IF EXISTS "rooms_insert" ON debate_rooms;
DROP POLICY IF EXISTS "rooms_update" ON debate_rooms;
DROP POLICY IF EXISTS "debate_rooms_select_participant_or_waiting" ON debate_rooms;
DROP POLICY IF EXISTS "debate_rooms_insert_host" ON debate_rooms;
DROP POLICY IF EXISTS "debate_rooms_update_host" ON debate_rooms;
DROP POLICY IF EXISTS "debate_rooms_join_waiting_room" ON debate_rooms;
DROP POLICY IF EXISTS "debate_rooms_update_guest" ON debate_rooms;

CREATE POLICY "rooms_select" ON debate_rooms
  FOR SELECT USING (
    status = 'waiting'
    OR auth.uid() = host_user_id
    OR auth.uid() = guest_user_id
  );

CREATE POLICY "rooms_insert" ON debate_rooms
  FOR INSERT WITH CHECK (auth.uid() = host_user_id);

CREATE POLICY "rooms_update" ON debate_rooms
  FOR UPDATE USING (
    auth.uid() = host_user_id
    OR auth.uid() = guest_user_id
    OR (status = 'waiting' AND guest_user_id IS NULL)
  );

-- ─────────────────────────────────────────────────────────────────
-- DEBATE RESPONSES (new table)
-- ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS debate_responses (
  id                     uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  room_id                uuid        NOT NULL REFERENCES debate_rooms(id) ON DELETE CASCADE,
  user_id                uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  side                   text        NOT NULL,
  speaker_order_index    integer     NOT NULL,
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
-- DEBATE RESULTS (new table)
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
-- REALTIME
-- ─────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'debate_responses'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE debate_responses;
  END IF;
END
$$;

-- ─────────────────────────────────────────────────────────────────
-- INDEXES
-- ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS debate_rooms_code_idx     ON debate_rooms(room_code);
CREATE INDEX IF NOT EXISTS debate_rooms_host_idx     ON debate_rooms(host_user_id);
CREATE INDEX IF NOT EXISTS debate_rooms_guest_idx    ON debate_rooms(guest_user_id);
CREATE INDEX IF NOT EXISTS debate_rooms_status_idx   ON debate_rooms(status);
CREATE INDEX IF NOT EXISTS debate_responses_room_idx ON debate_responses(room_id);
CREATE INDEX IF NOT EXISTS debate_results_room_idx   ON debate_results(room_id);
