-- Additive, never alter school Eduverse tables. Apply before activating hanzi route.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS hanzi_students (
  student_id TEXT PRIMARY KEY NOT NULL CHECK(length(student_id) BETWEEN 1 AND 128),
  display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 1 AND 80),
  current_level INTEGER NOT NULL CHECK(current_level BETWEEN 1 AND 5),
  active INTEGER NOT NULL CHECK(active IN (0,1)),
  legacy_record_json TEXT CHECK(legacy_record_json IS NULL OR json_valid(legacy_record_json))
);
CREATE TABLE IF NOT EXISTS hanzi_checkpoints (
  checkpoint_id TEXT PRIMARY KEY NOT NULL CHECK(length(checkpoint_id)=68),
  student_id TEXT NOT NULL REFERENCES hanzi_students(student_id),
  study_level INTEGER NOT NULL CHECK(study_level BETWEEN 1 AND 5),
  lesson_date TEXT NOT NULL CHECK(length(lesson_date)=10),
  progress_json TEXT NOT NULL CHECK(json_valid(progress_json)),
  saved_at TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK(source_kind IN ('LEGACY','NATIVE')),
  source_key TEXT NOT NULL CHECK(length(source_key) BETWEEN 1 AND 180),
  legacy_record_json TEXT CHECK((source_kind='LEGACY' AND legacy_record_json IS NOT NULL AND json_valid(legacy_record_json)) OR (source_kind='NATIVE' AND legacy_record_json IS NULL)),
  UNIQUE(student_id,source_kind,source_key),
  UNIQUE(student_id,checkpoint_id)
);
CREATE INDEX IF NOT EXISTS hanzi_checkpoints_scope ON hanzi_checkpoints(student_id,study_level,lesson_date DESC,saved_at DESC,checkpoint_id DESC);
-- Archive of legacy staged rows, explicitly not additional checkpoint rows.
CREATE TABLE IF NOT EXISTS hanzi_pending_archive (
  archive_id TEXT PRIMARY KEY NOT NULL CHECK(length(archive_id)=64),
  student_id TEXT NOT NULL REFERENCES hanzi_students(student_id),
  record_json TEXT NOT NULL CHECK(json_valid(record_json)),
  disposition TEXT NOT NULL CHECK(disposition IN ('ALREADY_SAVED','PENDING_REVIEW')),
  reconciled_checkpoint_id TEXT,
  archived_at TEXT NOT NULL,
  CHECK((disposition='ALREADY_SAVED' AND reconciled_checkpoint_id IS NOT NULL) OR (disposition='PENDING_REVIEW' AND reconciled_checkpoint_id IS NULL)),
  FOREIGN KEY(student_id,reconciled_checkpoint_id) REFERENCES hanzi_checkpoints(student_id,checkpoint_id)
);

