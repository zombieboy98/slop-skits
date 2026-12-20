CREATE TABLE slopskits.founder_sessions (
  digest text PRIMARY KEY,
  expires bigint NOT NULL
);
CREATE TABLE slopskits.login_window (
  id integer PRIMARY KEY CHECK (id = 1),
  started bigint NOT NULL,
  attempts integer NOT NULL
);
REVOKE ALL ON slopskits.founder_sessions, slopskits.login_window FROM PUBLIC, anon, authenticated;
