CREATE TABLE challenges(
 id INTEGER PRIMARY KEY,
 created INTEGER NOT NULL,
 mode TEXT NOT NULL,
 peripheral TEXT NOT NULL,
 category TEXT NOT NULL,
 drill TEXT NOT NULL,
 target INTEGER NOT NULL CHECK(target BETWEEN 1 AND 1000),
 baseline INTEGER,
 completed_practice INTEGER REFERENCES practice(id) ON DELETE SET NULL,
 completed INTEGER
);
CREATE UNIQUE INDEX challenge_active ON challenges(mode,peripheral,category) WHERE completed IS NULL;
PRAGMA user_version=5;
