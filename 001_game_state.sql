-- Phase 1 state container. Later event rules need normalized, append-only ledgers.
CREATE TABLE IF NOT EXISTS game_state (
  id integer PRIMARY KEY CHECK (id = 1),
  state jsonb NOT NULL
);
