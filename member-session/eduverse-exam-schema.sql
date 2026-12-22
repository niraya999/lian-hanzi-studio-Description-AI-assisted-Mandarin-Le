-- Additive only. Existing students/checkpoints/eduverse_reference are untouched.
CREATE TABLE IF NOT EXISTS exam_chapters (
  chapter_id TEXT PRIMARY KEY NOT NULL,
  grade INTEGER NOT NULL CHECK(grade BETWEEN 1 AND 12),
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  pool_json TEXT NOT NULL CHECK(json_valid(pool_json) AND json_type(pool_json)='array'),
  source_digest TEXT NOT NULL CHECK(length(source_digest)=64),
  UNIQUE(grade,subject,title)
) STRICT;
CREATE TABLE IF NOT EXISTS exams (
  exam_id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
  title TEXT NOT NULL,
  grade INTEGER NOT NULL CHECK(grade BETWEEN 1 AND 12),
  subject TEXT NOT NULL,
  chapters_json TEXT NOT NULL CHECK(json_valid(chapters_json) AND json_type(chapters_json)='array'),
  questions_json TEXT NOT NULL CHECK(json_valid(questions_json) AND json_type(questions_json)='array'),
  created_at INTEGER NOT NULL,
  opens_at INTEGER NOT NULL,
  closes_at INTEGER NOT NULL CHECK(closes_at>opens_at),
  closed_at INTEGER,
  parent_id TEXT REFERENCES exams(exam_id),
  followup_mode TEXT CHECK(followup_mode IN ('remedial','makeup')),
  parent_participant_id TEXT,
  UNIQUE(parent_id,parent_participant_id)
) STRICT;
CREATE TABLE IF NOT EXISTS exam_participants (
  exam_id TEXT NOT NULL REFERENCES exams(exam_id),
  participant_id TEXT NOT NULL,
  display_label TEXT NOT NULL,
  student_id TEXT REFERENCES students(student_id),
  code_hash TEXT NOT NULL CHECK(length(code_hash)=64),
  result_json TEXT CHECK(result_json IS NULL OR (json_valid(result_json) AND json_type(result_json)='object')),
  submitted_at INTEGER,
  UNIQUE(exam_id,code_hash),
  PRIMARY KEY(exam_id,participant_id)
) STRICT;
CREATE INDEX IF NOT EXISTS exam_participant_student ON exam_participants(student_id,exam_id);
CREATE TABLE IF NOT EXISTS exam_pdfs (
  report_id TEXT PRIMARY KEY NOT NULL,
  exam_id TEXT NOT NULL,
  participant_id TEXT NOT NULL,
  show_score INTEGER NOT NULL CHECK(show_score IN(0,1)),
  created_at INTEGER NOT NULL,
  sha256 TEXT NOT NULL CHECK(length(sha256)=64),
  pdf_b64 TEXT NOT NULL,
  FOREIGN KEY(exam_id,participant_id) REFERENCES exam_participants(exam_id,participant_id),
  UNIQUE(exam_id,participant_id,show_score)
) STRICT;
