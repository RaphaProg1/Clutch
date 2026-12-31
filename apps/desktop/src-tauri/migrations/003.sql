CREATE TABLE coach_messages(
 id INTEGER PRIMARY KEY,
 created INTEGER NOT NULL,
 mode TEXT NOT NULL,
 peripheral TEXT NOT NULL CHECK(peripheral IN ('mouse','controller')),
 question TEXT NOT NULL CHECK(length(question) BETWEEN 1 AND 500),
 answer TEXT NOT NULL CHECK(length(answer) BETWEEN 1 AND 4000)
);
CREATE INDEX coach_messages_profile ON coach_messages(mode,peripheral,id DESC);
PRAGMA user_version=3;
