-- Local QA only. Never apply to an existing or production database.
PRAGMA foreign_keys=ON;
CREATE TABLE qa_store_identity(singleton INTEGER PRIMARY KEY CHECK(singleton=1), identity TEXT NOT NULL);
INSERT INTO qa_store_identity VALUES(1,'lhs-eduverse-qa-v1');
CREATE TABLE students(student_id TEXT PRIMARY KEY CHECK(student_id GLOB 'QA-SYNTH-*'),
 current_grade INTEGER NOT NULL CHECK(current_grade BETWEEN 1 AND 12),display_name TEXT NOT NULL);
CREATE TABLE checkpoints(student_id TEXT NOT NULL REFERENCES students(student_id),
 checkpoint_id TEXT NOT NULL,study_grade INTEGER NOT NULL,subject TEXT NOT NULL,
 progress_json TEXT NOT NULL CHECK(json_valid(progress_json)),saved_at TEXT NOT NULL,
 PRIMARY KEY(student_id,checkpoint_id));
CREATE TABLE eduverse_reference(key TEXT PRIMARY KEY,value_json TEXT NOT NULL CHECK(json_valid(value_json)));
INSERT INTO students VALUES('QA-SYNTH-A',4,'Synthetic learner A'),('QA-SYNTH-B',5,'Synthetic learner B');
INSERT INTO eduverse_reference VALUES('dashboard-v1',
 '{"schema":1,"curriculum":[{"grade":4,"subject":"IPAS","chapters":[{"title":"Synthetic chapter","entries":[]}]}],"audit":{},"mappings":{}}');
INSERT INTO checkpoints VALUES('QA-SYNTH-A','QA-CHECKPOINT-1',4,'IPAS',
 '{"sessionId":"QA-SESSION-1","lessonTitle":"Synthetic chapter","status":"PAUSED","teacher":"Synthetic teacher","summary":"Synthetic practice"}','2026-12-01T00:00:00Z');
