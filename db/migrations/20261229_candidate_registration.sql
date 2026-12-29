-- Structured DigiNanba candidate registration. Additive; preserves existing candidate profiles.
ALTER TABLE candidate_profiles
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS native_place TEXT,
  ADD COLUMN IF NOT EXISTS brought_up_place TEXT,
  ADD COLUMN IF NOT EXISTS address_line TEXT,
  ADD COLUMN IF NOT EXISTS fresher_status TEXT NOT NULL DEFAULT 'experienced'
    CHECK (fresher_status IN ('fresher','experienced')),
  ADD COLUMN IF NOT EXISTS current_employer TEXT,
  ADD COLUMN IF NOT EXISTS current_designation TEXT,
  ADD COLUMN IF NOT EXISTS current_salary NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS last_three_months_salary JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS education_details JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS job_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_completion_status TEXT NOT NULL DEFAULT 'incomplete'
    CHECK (profile_completion_status IN ('incomplete','submitted','verified'));

CREATE TABLE IF NOT EXISTS candidate_profile_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_profile_id UUID NOT NULL REFERENCES candidate_profiles(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (document_type IN ('resume','salary_slip','education_certificate','experience_certificate','other')),
  original_file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  content_bytes BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS candidate_profile_documents_profile_idx
  ON candidate_profile_documents(candidate_profile_id,document_type,created_at DESC);
