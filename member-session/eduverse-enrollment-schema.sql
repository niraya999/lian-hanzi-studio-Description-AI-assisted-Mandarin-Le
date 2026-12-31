-- Apply only to the Eduverse D1 database after staging verification. No legacy table changes.
CREATE TABLE IF NOT EXISTS eduverse_student_challenges(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS eduverse_student_challenges_exp ON eduverse_student_challenges(expires);
CREATE TABLE IF NOT EXISTS eduverse_student_sessions(digest TEXT PRIMARY KEY,subject TEXT NOT NULL,email TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS eduverse_student_sessions_exp ON eduverse_student_sessions(expires);
CREATE TABLE IF NOT EXISTS eduverse_enrollment(
 request_id TEXT PRIMARY KEY,subject TEXT NOT NULL UNIQUE,email TEXT NOT NULL,display_name TEXT NOT NULL,
 requested_grade INTEGER NOT NULL CHECK(requested_grade BETWEEN 1 AND 12),
 status TEXT NOT NULL CHECK(status IN ('PENDING','APPROVED','REJECTED')),
 student_id TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL,decided_at INTEGER
);
CREATE INDEX IF NOT EXISTS eduverse_enrollment_status ON eduverse_enrollment(status,created_at);
-- Private student-authored drafts; not official checkpoint, exam, or grade data.
CREATE TABLE IF NOT EXISTS eduverse_student_drafts(student_id TEXT NOT NULL REFERENCES eduverse_enrollment(student_id),digest TEXT NOT NULL,study_grade INTEGER NOT NULL CHECK(study_grade BETWEEN 1 AND 12),subject TEXT NOT NULL,draft_json TEXT NOT NULL,saved_at INTEGER NOT NULL,PRIMARY KEY(student_id,digest));
CREATE INDEX IF NOT EXISTS eduverse_student_drafts_lookup ON eduverse_student_drafts(student_id,study_grade,subject,saved_at);
