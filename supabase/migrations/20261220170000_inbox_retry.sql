CREATE TABLE slopskits.inbox_submissions (
  token text PRIMARY KEY,
  request_id integer UNIQUE REFERENCES slopskits.requests(id) ON DELETE CASCADE
);
REVOKE ALL ON slopskits.inbox_submissions FROM PUBLIC, anon, authenticated;
