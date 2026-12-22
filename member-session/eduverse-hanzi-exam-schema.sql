-- Additive Hanzi mock exams, separate from learning checkpoints and school exams.
CREATE TABLE IF NOT EXISTS hanzi_exam_questions (
  question_id TEXT PRIMARY KEY NOT NULL,
  level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 5),
  skill TEXT NOT NULL CHECK(skill IN ('vocabulary','reading','listening')),
  question_json TEXT NOT NULL CHECK(json_valid(question_json)),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE INDEX IF NOT EXISTS hanzi_exam_questions_scope ON hanzi_exam_questions(level,skill,active);
CREATE TABLE IF NOT EXISTS hanzi_exam_attempts (
  attempt_id TEXT PRIMARY KEY NOT NULL,
  student_id TEXT NOT NULL REFERENCES hanzi_students(student_id),
  request_id TEXT NOT NULL CHECK(length(request_id)=32),
  level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 5),
  mode TEXT NOT NULL CHECK(mode IN ('all','vocabulary','reading','listening')),
  status TEXT NOT NULL CHECK(status IN ('IN_PROGRESS','SUBMITTED')),
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  submitted_at TEXT,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  questions_json TEXT NOT NULL CHECK(json_valid(questions_json)),
  answers_json TEXT NOT NULL CHECK(json_valid(answers_json)),
  result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
  CHECK((status='IN_PROGRESS' AND result_json IS NULL AND submitted_at IS NULL) OR (status='SUBMITTED' AND result_json IS NOT NULL AND submitted_at IS NOT NULL)),
  UNIQUE(student_id,request_id)
);
CREATE INDEX IF NOT EXISTS hanzi_exam_attempts_history ON hanzi_exam_attempts(student_id,started_at DESC,attempt_id DESC);
