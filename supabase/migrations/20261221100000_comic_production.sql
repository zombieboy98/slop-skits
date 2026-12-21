CREATE TABLE slopskits.comics (
 id text PRIMARY KEY, title text NOT NULL, niche text NOT NULL,
 category text NOT NULL DEFAULT 'Komiks', panels text NOT NULL,
 art text UNIQUE, published bigint NOT NULL, tags text NOT NULL DEFAULT '',
 note text NOT NULL DEFAULT '', rating text,
 CHECK (jsonb_array_length(panels::jsonb)=4),
 CHECK ((id='comic-baon' AND art IS NULL) OR
        (id ~ '^comic-[a-f0-9-]{36}$' AND art IS NOT NULL AND art='comics/'||id||'.webp'))
);
CREATE TABLE slopskits.comic_schedule(id integer PRIMARY KEY CHECK (id=1), data text NOT NULL);
CREATE TABLE slopskits.comic_events(
 exposure text PRIMARY KEY, clip text REFERENCES slopskits.comics(id) NOT NULL,
 guest text NOT NULL, tab text NOT NULL, kind text NOT NULL CHECK (kind IN ('share','copy','dwell')),
 milliseconds integer, reason text, created bigint NOT NULL
);
CREATE INDEX comic_events_readers ON slopskits.comic_events(clip,kind,created,guest);
REVOKE ALL ON slopskits.comics, slopskits.comic_events, slopskits.comic_schedule FROM PUBLIC, anon, authenticated;
INSERT INTO slopskits.comics(id,title,niche,panels,published)
SELECT 'comic-baon','Baon reveal','Lunch break',
'[{"line":"Ma, anong baon ko?","description":"A schoolboy calls out in the kitchen."},{"line":"Nasa freezer, anak!","description":"His mother points to the freezer."},{"line":"Wow, ice cream!","description":"He hugs a purple ice cream tub."},{"line":"Tilapia flavor?!","description":"He lifts the lid and finds a whole fish staring back."}]',started
FROM slopskits.comic_window;
INSERT INTO slopskits.comic_events
SELECT * FROM slopskits.comic_pilot WHERE clip='comic-baon' AND kind IN ('share','copy','dwell');
