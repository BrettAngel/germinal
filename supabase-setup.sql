-- Run this in your Supabase SQL editor at supabase.com
-- Project > SQL Editor > New Query > paste this > Run

CREATE TABLE IF NOT EXISTS canvas_states (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  short_id      TEXT UNIQUE NOT NULL,
  theme         TEXT NOT NULL DEFAULT 'love',
  generation    INTEGER NOT NULL DEFAULT 1,
  parent_id     TEXT,
  depth         INTEGER NOT NULL DEFAULT 0,
  cell_data     TEXT NOT NULL,
  stab_map      TEXT,
  contributor_id TEXT,
  affinity_score FLOAT DEFAULT 0,
  view_count    INTEGER DEFAULT 0,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mother_display (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  theme             TEXT UNIQUE NOT NULL,
  generation        INTEGER NOT NULL DEFAULT 1,
  cell_data         TEXT NOT NULL,
  contributor_count INTEGER DEFAULT 0,
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

-- Security (Dec 2026): RLS on, NO policies, and no grants for anon/authenticated.
-- Only the Cloudflare Pages Functions (service key, server-side) read and write.
-- The live wall lives in mother_display rows named 'wall:<theme>'; daily funnel
-- counts in rows named 'funnel:YYYY-MM-DD'. No other tables are needed.
ALTER TABLE canvas_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE mother_display ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE canvas_states, mother_display FROM anon, authenticated;
