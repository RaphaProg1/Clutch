ALTER TABLE practice ADD COLUMN cloud_origin TEXT;
CREATE UNIQUE INDEX practice_cloud_origin ON practice(cloud_origin) WHERE cloud_origin IS NOT NULL;
ALTER TABLE loadouts ADD COLUMN cloud_origin TEXT;
CREATE UNIQUE INDEX loadouts_cloud_origin ON loadouts(cloud_origin) WHERE cloud_origin IS NOT NULL;
PRAGMA user_version=4;
