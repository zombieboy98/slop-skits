-- One window shared by every viewer and both formats.
CREATE TABLE slopskits.comic_window (
  started bigint PRIMARY KEY DEFAULT floor(extract(epoch FROM now())*1000)
);
INSERT INTO slopskits.comic_window DEFAULT VALUES;
CREATE TABLE slopskits.comic_pilot (
  exposure text PRIMARY KEY,
  clip text NOT NULL,
  guest text NOT NULL,
  tab text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('dwell','share','copy','reaction')),
  milliseconds integer,
  reason text,
  created bigint NOT NULL
);
REVOKE ALL ON slopskits.comic_window, slopskits.comic_pilot FROM PUBLIC, anon, authenticated;
CREATE INDEX comic_pilot_time ON slopskits.comic_pilot(created,clip);

CREATE VIEW slopskits.comic_pilot_results AS
WITH viewers AS (
  SELECT clip, guest, started,
    count(*) FILTER (WHERE kind='dwell') AS views,
    count(*) FILTER (WHERE kind='dwell' AND reason='skip' AND milliseconds<2000) AS early,
    sum(milliseconds) AS dwell,
    count(*) FILTER (WHERE kind='share') AS shares,
    count(*) FILTER (WHERE kind='copy') AS copies,
    (array_agg(reason ORDER BY created DESC) FILTER (WHERE kind='reaction'))[1] AS reaction
  FROM slopskits.comic_pilot CROSS JOIN slopskits.comic_window
  WHERE created >= started AND created < started + 172800000
  GROUP BY clip,guest,started
)
SELECT clip, CASE WHEN clip='comic-baon' THEN 'comic' ELSE 'video' END AS format,
  to_timestamp((started+172800000)/1000.0) AS review_at,
  count(*) AS viewers, sum(views) AS views,
  sum(early) AS early_skips, sum(early)/nullif(sum(views),0) AS early_rate,
  sum(dwell)/nullif(sum(views),0) AS average_dwell_ms,
  count(*) FILTER (WHERE reaction='laugh') AS laughs,
  sum(shares) AS shares, sum(copies) AS link_copies
FROM viewers WHERE views>0 GROUP BY clip,started;
REVOKE ALL ON slopskits.comic_pilot_results FROM PUBLIC, anon, authenticated;
