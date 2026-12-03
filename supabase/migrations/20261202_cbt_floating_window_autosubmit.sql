-- ============================================================================
-- SMPN 12 BANJARBARU - CBT FLOATING WINDOW / SPLIT SCREEN AUTO-SUBMIT MIGRATION
-- Idempotent migration: safely adds `floating_window_count` and ensures
-- `lock_reason` exists on `public.cbt_exam_sessions`.
-- ============================================================================

ALTER TABLE public.cbt_exam_sessions
  ADD COLUMN IF NOT EXISTS floating_window_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.cbt_exam_sessions
  ADD COLUMN IF NOT EXISTS lock_reason TEXT;

COMMENT ON COLUMN public.cbt_exam_sessions.floating_window_count IS
  'Dedicated counter of Floating Window / Split Screen violations detected during this exam session (1st & 2nd = strict warning, 3rd = immediate lock + auto-submit).';

COMMENT ON COLUMN public.cbt_exam_sessions.lock_reason IS
  'Human-readable lock or auto-submit reason (e.g. "Terkunci & Dikumpulkan Otomatis (3x Pelanggaran Floating Window)").';

-- Ensure no NULL values exist in floating_window_count for existing rows
UPDATE public.cbt_exam_sessions
SET floating_window_count = 0
WHERE floating_window_count IS NULL;

-- Partial index for fast Operator real-time monitoring of Floating Window offenders
CREATE INDEX IF NOT EXISTS idx_cbt_exam_sessions_floating_window_count
  ON public.cbt_exam_sessions (floating_window_count)
  WHERE floating_window_count > 0;

-- Preserve full access for client anon/authenticated roles used by CBT app
GRANT ALL ON TABLE public.cbt_exam_sessions TO anon, authenticated;

-- Prompt PostgREST schema cache reload so new columns are available immediately
NOTIFY pgrst, 'reload schema';
