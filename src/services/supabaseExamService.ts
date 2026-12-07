import {
  ExamSchedule,
  ExamViolationLog,
  Question,
  Student,
  StudentExamSession,
  StudentExamStatus,
  UserAccount,
  ViolationType,
  isSessionCompleted,
} from '../types/cbt';
import { supabase, isSupabaseConfigured, supabaseConfigError } from '../lib/supabaseClient';
import { calculateProvisionalScore } from '../utils/sessionDevice';
import { syncSingleSession } from '../utils/apiSync';
import {
  purgeSensitiveQuestionCachesForStudent,
  sanitizeQuestionForStudent,
} from '../utils/dataSync';
import {
  generateExamShuffleSalt,
  resolveExamShuffleSalt,
} from '../utils/examShuffle';
import {
  generateScheduleToken,
  normalizeScheduleToken,
} from '../utils/tokenGenerator';
import {
  OFFICIAL_OPERATOR_EMAIL,
  OFFICIAL_OPERATOR_FULL_NAME,
  OFFICIAL_OPERATOR_ID,
  OFFICIAL_OPERATOR_PASSWORD_STORED,
  OFFICIAL_OPERATOR_USERNAME,
  isBlockedLegacyCredential,
  verifyLocalOperatorCredentials,
  verifyOfficialOperatorPriority,
} from '../utils/passwordHash';

export interface SupabaseExamSessionRow {
  id: string;
  student_id: string;
  student_nis?: string;
  student_name: string;
  nis: string;
  class_id: string;
  class_name: string;
  exam_id: string;
  exam_title: string;
  status: string;
  answered_count?: number;
  total_questions?: number;
  score: number;
  score_pg: number;
  score_essay: number;
  final_score: number;
  is_passed: boolean;
  violation_count: number;
  floating_window_count?: number | null;
  is_locked: boolean;
  lock_reason: string | null;
  lock_count?: number | null;
  logout_count?: number | null;
  unlock_cooldown_until?: number | null;
  answers_json: StudentExamSession['answers'] | string | null;
  time_remaining_seconds: number;
  extra_time_minutes: number;
  current_question_index: number;
  device_info: string | null;
  device_session_id: string | null;
  is_online: boolean;
  last_heartbeat: number;
  admin_action_at: number | null;
  started_at: string | null;
  submitted_at: string | null;
  updated_at: string;
}

export interface SupabaseViolationLogRow {
  id: string;
  session_id: string;
  student_id: string;
  student_name: string;
  nis: string;
  class_name: string;
  exam_id: string;
  exam_title: string;
  violation_type: string;
  description: string;
  violation_number: number;
  action_taken: string;
  created_at: string;
}

export interface SubmitExamResult {
  success: boolean;
  session: StudentExamSession;
  source: 'supabase' | 'server';
  error?: string;
  isNetworkError?: boolean;
  queuedOffline?: boolean;
  attemptsUsed?: number;
}

export const PENDING_SUBMISSIONS_STORAGE_KEY = 'cbt_pending_submissions';
export const PENDING_SYNC_OPS_STORAGE_KEY = 'cbt_pending_sync_ops_v1';

export const FLOATING_WINDOW_LOCK_REASON =
  'Terkunci Otomatis (3x Pelanggaran Floating Window — Sisa Waktu Dibekukan)';

export const FLOATING_WINDOW_AUTO_SUBMIT_LOCK_REASON =
  'Terkunci & Dikumpulkan Otomatis (3x Pelanggaran Floating Window)';

export const OPERATOR_RESUME_APPROVAL_MESSAGE =
  'Koordinator/Operator/Guru telah mengizinkan Anda melanjutkan ujian. Jawaban terakhir dan sisa waktu Anda telah dipulihkan utuh — harap patuhi peraturan ujian.';

export interface ResumedExamTiming {
  restoredRemainingSeconds: number;
  adjustedStartedAtIso: string;
  nextEndTimeMs: number;
}

/**
 * Pure helper to restore a student's frozen remaining exam time intact upon Operator/Guru unlock/resume.
 * NEVER deducts the time spent waiting while locked!
 * Adjusts `started_at` relative to `nowMs` and `restoredRemainingSeconds` so any timestamp-based
 * duration calculation always produces the exact frozen remaining seconds.
 */
export function computeResumedExamTiming(params: {
  frozenRemainingSeconds?: number | null;
  timeRemainingSeconds?: number | null;
  examDurationMinutes?: number;
  nowMs?: number;
}): ResumedExamTiming {
  const nowMs =
    typeof params.nowMs === 'number' && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const totalDurationSec = Math.max(60, Math.round((params.examDurationMinutes || 90) * 60));

  const frozenCandidate =
    typeof params.frozenRemainingSeconds === 'number' &&
    Number.isFinite(params.frozenRemainingSeconds) &&
    params.frozenRemainingSeconds > 0
      ? Math.round(params.frozenRemainingSeconds)
      : null;

  const remainingCandidate =
    typeof params.timeRemainingSeconds === 'number' &&
    Number.isFinite(params.timeRemainingSeconds) &&
    params.timeRemainingSeconds > 0
      ? Math.round(params.timeRemainingSeconds)
      : null;

  // Prefer frozenRemainingSeconds -> timeRemainingSeconds; grant 15-min buffer ONLY if time was already <= 0
  const restoredRemainingSeconds = frozenCandidate ?? remainingCandidate ?? 15 * 60;
  const elapsedBeforeLockSec = Math.max(0, totalDurationSec - restoredRemainingSeconds);
  const adjustedStartedAtIso = new Date(nowMs - elapsedBeforeLockSec * 1000).toISOString();
  const nextEndTimeMs = nowMs + restoredRemainingSeconds * 1000;

  return {
    restoredRemainingSeconds,
    adjustedStartedAtIso,
    nextEndTimeMs,
  };
}

export const FRIENDLY_OFFLINE_SUBMIT_MESSAGE =
  'Jawaban Anda sudah tersimpan aman di perangkat ini. Sistem akan mengirimnya otomatis ke server di latar belakang setiap 15 detik.';

export interface PendingSubmissionRecord {
  id: string;
  nis: string;
  examId: string;
  totalQuestions: number;
  session: StudentExamSession;
  payload: Partial<SupabaseExamSessionRow>;
  queuedAt: number;
  attempts: number;
  lastError?: string;
}

export interface PendingSyncOpRecord {
  id: string;
  kind: 'session_upsert' | 'violation_log';
  nis?: string;
  examId?: string;
  payload: Partial<SupabaseExamSessionRow> | SupabaseViolationLogRow;
  queuedAt: number;
  attempts: number;
  lastError?: string;
}

export interface SessionActionResult {
  success: boolean;
  session: StudentExamSession;
  error?: string;
  queuedOffline?: boolean;
  isNetworkError?: boolean;
}

export interface SyncSessionResult {
  success: boolean;
  session?: StudentExamSession;
  error?: string;
  skipped?: boolean;
  queuedOffline?: boolean;
  isNetworkError?: boolean;
}

export interface FetchExamResultsWithStatus {
  sessions: StudentExamSession[] | null;
  error?: string;
}

export interface FetchViolationLogsWithStatus {
  logs: ExamViolationLog[] | null;
  error?: string;
}

export function buildDeterministicSessionId(nis: string, examId: string): string {
  const cleanNis = (nis || 'unknown').trim();
  const cleanExam = (examId || 'ex-mat-2026').trim();
  return `${cleanNis}_${cleanExam}`;
}

export function countAnsweredQuestions(answers?: StudentExamSession['answers']): number {
  if (!answers || typeof answers !== 'object') return 0;
  return Object.values(answers).filter(
    a => a && a.answer !== '' && a.answer !== undefined && (!Array.isArray(a.answer) || a.answer.length > 0)
  ).length;
}

/**
 * Progressive Unlock Cooldown Penalty formula:
 * - 1st lock (lock_count = 1): 1 minute (60s)
 * - 2nd lock (lock_count = 2): 3 minutes (180s)
 * - 3rd lock (lock_count = 3): 5 minutes (300s)
 * - Nth lock: ((N * 2) - 1) minutes = ((N * 2) - 1) * 60 seconds
 */
export function calculateUnlockCooldown(lockCount?: number | null): {
  lockCount: number;
  penaltyMinutes: number;
  penaltySeconds: number;
} {
  const effectiveLockCount = Math.max(1, Math.round(Number(lockCount) || 1));
  const penaltyMinutes = effectiveLockCount * 2 - 1;
  return {
    lockCount: effectiveLockCount,
    penaltyMinutes,
    penaltySeconds: penaltyMinutes * 60,
  };
}

export function formatCooldownMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Progressive Forced-Logout Penalty Rules:
 * - 1st logout (`logout_count === 1`): 5 minutes (300s) — escalated to 7m if during an active cooldown
 * - 2nd logout (`logout_count === 2`): 7 minutes (420s)
 * - 3rd+ logout (`logout_count >= 3`): Immediate Auto-Submit (`status = 'completed'`)
 */
export function calculateLogoutPenalty(
  logoutCount?: number | null,
  isDuringCooldown = false
): {
  logoutCount: number;
  shouldAutoSubmit: boolean;
  penaltyMinutes: number;
  penaltySeconds: number;
} {
  const count = Math.max(0, Math.round(Number(logoutCount) || 0));
  if (count >= 3) {
    return {
      logoutCount: count,
      shouldAutoSubmit: true,
      penaltyMinutes: 0,
      penaltySeconds: 0,
    };
  }
  if (count === 0) {
    return {
      logoutCount: 0,
      shouldAutoSubmit: false,
      penaltyMinutes: isDuringCooldown ? 7 : 0,
      penaltySeconds: isDuringCooldown ? 420 : 0,
    };
  }
  const penaltyMinutes = count >= 2 || isDuringCooldown ? 7 : 5;
  return {
    logoutCount: count,
    shouldAutoSubmit: false,
    penaltyMinutes,
    penaltySeconds: penaltyMinutes * 60,
  };
}

function normalizeStatus(rawStatus?: string | null, isLocked?: boolean): StudentExamStatus {
  const s = (rawStatus || 'not_started').toLowerCase().trim();
  // Always preserve completed/submitted statuses even when is_locked=true (e.g. 3x Floating Window Auto-Submit)
  if (s === 'selesai' || s === 'completed') return 'completed';
  if (s === 'submitted') return 'submitted';
  if (s === 'force_submitted') return 'force_submitted';
  if (isLocked || s === 'terkunci' || s === 'locked') return 'locked';
  if (s === 'sedang_mengerjakan' || s === 'in_progress') return 'in_progress';
  return 'not_started';
}

function parseAnswersJson(raw: SupabaseExamSessionRow['answers_json']): StudentExamSession['answers'] {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? raw : {};
}

function normalizeIsoTimestamp(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const directMs = Date.parse(trimmed);
  if (!Number.isNaN(directMs)) {
    return new Date(directMs).toISOString();
  }
  // Convert locale time-only strings like "08.30.15" or "08:30:15" into valid ISO-8601 timestamp
  const timeMatch = trimmed.match(/^(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?$/);
  if (timeMatch) {
    const d = new Date();
    d.setHours(Number(timeMatch[1]), Number(timeMatch[2]), Number(timeMatch[3] || 0), 0);
    return d.toISOString();
  }
  return null;
}

function sanitizeAnswersJson(
  answers?: StudentExamSession['answers']
): StudentExamSession['answers'] {
  if (!answers || typeof answers !== 'object') return {};
  try {
    const serialized = JSON.stringify(answers);
    const parsed = serialized ? JSON.parse(serialized) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function roundNumericScore(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(9999.99, Math.round(num * 100) / 100));
}

export function mapSessionToSupabaseRow(
  session: StudentExamSession,
  totalQuestions = 0
): SupabaseExamSessionRow {
  const nowIso = normalizeIsoTimestamp(session.updatedAt) || new Date().toISOString();
  const cleanAnswers = sanitizeAnswersJson(session.answers);
  const answeredCount = countAnsweredQuestions(cleanAnswers);
  const resolvedNis = (session.nis || session.studentId || '').trim();
  const resolvedExamId = (session.examId || 'ex-mat-2026').trim();
  const deterministicId =
    resolvedNis && resolvedExamId
      ? buildDeterministicSessionId(resolvedNis, resolvedExamId)
      : session.id || `sess-${Date.now()}`;

  const cleanAdminActionAt =
    typeof session.adminActionAt === 'number' && Number.isFinite(session.adminActionAt)
      ? Math.round(session.adminActionAt)
      : null;

  return {
    id: deterministicId,
    student_id: session.studentId || resolvedNis,
    student_nis: resolvedNis,
    nis: resolvedNis,
    student_name: session.studentName || '',
    class_id: session.classId || '',
    class_name: session.className || '',
    exam_id: resolvedExamId,
    exam_title: session.examTitle || '',
    status: isSessionCompleted(session.status)
      ? session.status
      : session.isLocked
        ? 'locked'
        : session.status,
    answered_count: answeredCount,
    ...(totalQuestions > 0 ? { total_questions: Math.round(totalQuestions) } : {}),
    score: roundNumericScore(session.finalScore),
    score_pg: roundNumericScore(session.scorePg),
    score_essay: roundNumericScore(session.scoreEssay),
    final_score: roundNumericScore(session.finalScore),
    is_passed: Boolean(session.isPassed),
    violation_count: Math.max(0, Math.round(Number(session.violationsCount) || 0)),
    floating_window_count: Math.max(0, Math.round(Number(session.floatingWindowCount) || 0)),
    is_locked: Boolean(session.isLocked || session.status === 'locked'),
    lock_reason: session.lockReason || null,
    lock_count: Math.max(0, Math.round(Number(session.lockCount) || 0)),
    logout_count: Math.max(0, Math.round(Number(session.logoutCount) || 0)),
    unlock_cooldown_until:
      typeof session.unlockCooldownUntil === 'number' &&
      Number.isFinite(session.unlockCooldownUntil) &&
      session.unlockCooldownUntil > 0
        ? Math.round(session.unlockCooldownUntil)
        : null,
    answers_json: cleanAnswers,
    time_remaining_seconds: Math.max(0, Math.round(Number(session.timeRemainingSeconds) || 0)),
    extra_time_minutes: Math.max(0, Math.round(Number(session.extraTimeMinutes) || 0)),
    current_question_index: Math.max(0, Math.round(Number(session.currentQuestionIndex) || 0)),
    device_info: session.deviceInfo || 'CBT Browser',
    device_session_id: session.deviceSessionId || null,
    is_online: Boolean(session.isOnline),
    last_heartbeat: Math.round(Number(session.lastHeartbeat) || Date.now()),
    admin_action_at: cleanAdminActionAt,
    started_at: normalizeIsoTimestamp(session.startedAt),
    submitted_at: normalizeIsoTimestamp(session.submittedAt),
    updated_at: nowIso,
  };
}

export function mapSupabaseRowToSession(row: SupabaseExamSessionRow): StudentExamSession {
  const isLockedFlag = Boolean(row.is_locked || (row.status || '').toLowerCase() === 'locked' || (row.status || '').toLowerCase() === 'terkunci');
  const validStatus = normalizeStatus(row.status, isLockedFlag);
  const computedFinalScore = Number(row.final_score ?? row.score ?? 0);
  const resolvedNis = (row.nis || row.student_nis || '').trim();

  return {
    id: row.id || buildDeterministicSessionId(resolvedNis, row.exam_id),
    studentId: row.student_id,
    studentName: row.student_name || '',
    nis: resolvedNis,
    classId: row.class_id || '',
    className: row.class_name || '',
    examId: row.exam_id || '',
    examTitle: row.exam_title || '',
    status: validStatus,
    startedAt: row.started_at || undefined,
    submittedAt: row.submitted_at || undefined,
    timeRemainingSeconds: Number(row.time_remaining_seconds ?? 5400),
    violationsCount: Number(row.violation_count ?? 0),
    floatingWindowCount: Math.max(0, Math.round(Number(row.floating_window_count ?? 0))),
    isLocked: isLockedFlag,
    lockReason: row.lock_reason || undefined,
    lockCount: Math.max(0, Math.round(Number(row.lock_count ?? 0))),
    logoutCount: Math.max(0, Math.round(Number(row.logout_count ?? 0))),
    unlockCooldownUntil:
      typeof row.unlock_cooldown_until === 'number' &&
      Number.isFinite(row.unlock_cooldown_until) &&
      row.unlock_cooldown_until > 0
        ? Math.round(row.unlock_cooldown_until)
        : undefined,
    extraTimeMinutes: Number(row.extra_time_minutes ?? 0),
    deviceInfo: row.device_info || 'CBT Browser',
    deviceSessionId: row.device_session_id || undefined,
    currentQuestionIndex: Number(row.current_question_index ?? 0),
    isOnline: Boolean(row.is_online),
    lastHeartbeat: Number(row.last_heartbeat ?? Date.now()),
    adminActionAt: row.admin_action_at ?? undefined,
    updatedAt: row.updated_at || undefined,
    answers: parseAnswersJson(row.answers_json),
    answeredCount: typeof row.answered_count === 'number' ? row.answered_count : undefined,
    totalQuestions: typeof row.total_questions === 'number' ? row.total_questions : undefined,
    scorePg: Number(row.score_pg ?? 0),
    scoreEssay: Number(row.score_essay ?? 0),
    finalScore: computedFinalScore,
    isPassed: Boolean(row.is_passed),
  };
}

export function mapSupabaseViolationRow(row: SupabaseViolationLogRow): ExamViolationLog {
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: row.student_name,
    nis: row.nis,
    examId: row.exam_id,
    examTitle: row.exam_title,
    type: (row.violation_type as ViolationType) || 'blur_loss',
    description: row.description,
    timestamp: row.created_at,
    actionTaken: row.action_taken,
  };
}

function formatSupabaseError(err: {
  message?: string;
  details?: string | null;
  hint?: string | null;
  code?: string;
}): string {
  const base = err.message || 'Unknown Supabase error';
  const extras = [err.code ? `Kode: ${err.code}` : '', err.details || '', err.hint || '']
    .filter(Boolean)
    .join(' | ');
  return extras ? `${base} (${extras})` : base;
}

export function isNetworkFailureError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err && typeof err === 'object') {
    const status = Number(
      (err as { status?: unknown; statusCode?: unknown }).status ??
        (err as { statusCode?: unknown }).statusCode ??
        0
    );
    if (status === 429 || status === 502 || status === 503 || status === 504) {
      return true;
    }
    const code = String((err as { code?: unknown }).code || '').toLowerCase();
    if (code === '429' || code === '503' || code === '502' || code === '504') {
      return true;
    }
  }
  const msg =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message || '')
        : String(err || '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('fetch failed') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('err_network') ||
    lower.includes('err_connection') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted') ||
    lower.includes('econnreset') ||
    lower.includes('socket hang up') ||
    lower.includes('offline') ||
    lower.includes('too many requests') ||
    lower.includes('rate limit') ||
    lower.includes('service unavailable') ||
    lower.includes('bad gateway') ||
    lower.includes('gateway timeout') ||
    lower.includes('connection pool') ||
    lower.includes('conns unavailable') ||
    lower.includes('exceeding usage') ||
    lower.includes('quota') ||
    lower.includes('429') ||
    lower.includes('503')
  );
}

function waitMs(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Wraps Supabase calls with bounded jittered retry (default max 1 retry so 429/503 spikes are never amplified).
 * Failed student writes fall back to the 15-second Silent Background Queue instead of hammering Supabase.
 */
export async function withNetworkRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 1
): Promise<T> {
  let attempt = 0;
  let lastResult: T | undefined;
  let lastThrown: unknown;
  let hasResult = false;

  while (attempt <= maxRetries) {
    try {
      const result = await fn();
      lastResult = result;
      hasResult = true;

      // Supabase SDK resolves `{ data, error }` instead of throwing; inspect `.error`
      const resultError =
        result && typeof result === 'object' && 'error' in result
          ? (result as { error?: unknown }).error
          : null;

      if (!resultError || !isNetworkFailureError(resultError)) {
        return result;
      }

      if (attempt >= maxRetries) {
        return result;
      }
    } catch (err) {
      lastThrown = err;
      if (!isNetworkFailureError(err) || attempt >= maxRetries) {
        throw err;
      }
    }

    attempt += 1;
    const jitteredDelayMs = Math.round(attempt * 1500 + Math.random() * 1000);
    await waitMs(jitteredDelayMs);
  }

  if (hasResult) {
    return lastResult as T;
  }
  throw lastThrown;
}

/**
 * Strips empty / redundant keys from answers_json so the submission packet
 * stays tiny and reliably completes even on 1-bar / Edge cellular connections.
 */
function buildCompactAnswersJson(
  answers?: StudentExamSession['answers']
): StudentExamSession['answers'] {
  if (!answers || typeof answers !== 'object') return {};
  const compact: StudentExamSession['answers'] = {};
  Object.entries(answers).forEach(([qId, entry]) => {
    if (!entry || typeof entry !== 'object') return;
    const ans = entry.answer;
    const hasValue =
      ans !== undefined &&
      ans !== null &&
      ans !== '' &&
      (!Array.isArray(ans) || ans.length > 0);
    const hasScore =
      entry.scoreObtained !== undefined &&
      entry.scoreObtained !== null &&
      Number.isFinite(Number(entry.scoreObtained));
    if (!hasValue && !entry.isDoubtful && !hasScore) return;
    compact[qId] = {
      answer: typeof ans === 'string' ? ans : Array.isArray(ans) ? ans : '',
      isDoubtful: Boolean(entry.isDoubtful),
      updatedAt: Number(entry.updatedAt || Date.now()),
      ...(hasScore ? { scoreObtained: roundNumericScore(entry.scoreObtained) } : {}),
    };
  });
  return compact;
}

/**
 * Builds a minimal, essential-columns-only payload for `cbt_exam_sessions` final submission.
 * Excludes question bank objects, verbose device strings, and redundant non-essential fields.
 */
function buildCompactSubmitRow(
  session: StudentExamSession,
  totalQuestions = 0
): Partial<SupabaseExamSessionRow> {
  const nowIso = normalizeIsoTimestamp(session.updatedAt) || new Date().toISOString();
  const submittedIso = normalizeIsoTimestamp(session.submittedAt) || nowIso;
  const compactAnswers = buildCompactAnswersJson(session.answers);
  const answeredCount = countAnsweredQuestions(compactAnswers);
  const resolvedNis = (session.nis || session.studentId || '').trim();
  const resolvedExamId = (session.examId || 'ex-mat-2026').trim();
  const deterministicId = buildDeterministicSessionId(resolvedNis, resolvedExamId);

  return {
    id: deterministicId,
    student_id: session.studentId || resolvedNis,
    student_nis: resolvedNis,
    nis: resolvedNis,
    student_name: (session.studentName || '').trim(),
    class_id: session.classId || '',
    class_name: session.className || '',
    exam_id: resolvedExamId,
    exam_title: (session.examTitle || '').slice(0, 120),
    status: session.status,
    answered_count: answeredCount,
    ...(totalQuestions > 0 ? { total_questions: Math.round(totalQuestions) } : {}),
    score: roundNumericScore(session.finalScore),
    score_pg: roundNumericScore(session.scorePg),
    score_essay: roundNumericScore(session.scoreEssay),
    final_score: roundNumericScore(session.finalScore),
    is_passed: Boolean(session.isPassed),
    violation_count: Math.max(0, Math.round(Number(session.violationsCount) || 0)),
    floating_window_count: Math.max(0, Math.round(Number(session.floatingWindowCount) || 0)),
    is_locked: Boolean(session.isLocked),
    lock_reason: session.lockReason || null,
    lock_count: Math.max(0, Math.round(Number(session.lockCount) || 0)),
    logout_count: Math.max(0, Math.round(Number(session.logoutCount) || 0)),
    unlock_cooldown_until: null,
    answers_json: compactAnswers,
    time_remaining_seconds: 0,
    is_online: false,
    device_session_id: null,
    last_heartbeat: Math.round(Number(session.lastHeartbeat) || Date.now()),
    started_at: normalizeIsoTimestamp(session.startedAt),
    submitted_at: submittedIso,
    updated_at: nowIso,
  };
}

function isMissingFloatingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    (err.code === 'PGRST204' || err.code === '42703' || msg.includes('column')) &&
    msg.includes('floating_window_count')
  );
}

function isMissingExtendedColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    (err.code === 'PGRST204' || err.code === '42703' || msg.includes('column')) &&
    (msg.includes('lock_count') ||
      msg.includes('logout_count') ||
      msg.includes('unlock_cooldown_until') ||
      msg.includes('lock_reason') ||
      msg.includes('admin_action_at'))
  );
}

/**
 * Builds an ultra-lightweight delta payload for periodic 60s+jitter student progress sync.
 * Sends ONLY essential identity & live progress columns (`answers_json`, `current_question_index`,
 * `answered_count`, provisional score, `time_remaining_seconds`, `status`, `is_online`, `last_heartbeat`, `updated_at`)
 * — strictly excludes question texts, images, verbose device info, and operator-controlled lock/cooldown flags.
 */
function buildLightweightProgressRow(
  session: StudentExamSession,
  totalQuestions = 0
): Partial<SupabaseExamSessionRow> {
  const nowIso = normalizeIsoTimestamp(session.updatedAt) || new Date().toISOString();
  const compactAnswers = buildCompactAnswersJson(session.answers);
  const answeredCount = countAnsweredQuestions(compactAnswers);
  const resolvedNis = (session.nis || session.studentId || '').trim();
  const resolvedExamId = (session.examId || 'ex-mat-2026').trim();
  const deterministicId = buildDeterministicSessionId(resolvedNis, resolvedExamId);

  return {
    id: deterministicId,
    student_id: session.studentId || resolvedNis,
    student_nis: resolvedNis,
    nis: resolvedNis,
    exam_id: resolvedExamId,
    status: session.status,
    answers_json: compactAnswers,
    current_question_index: Math.max(0, Math.round(Number(session.currentQuestionIndex) || 0)),
    answered_count: answeredCount,
    ...(totalQuestions > 0 ? { total_questions: Math.round(totalQuestions) } : {}),
    score: roundNumericScore(session.finalScore),
    score_pg: roundNumericScore(session.scorePg),
    score_essay: roundNumericScore(session.scoreEssay),
    final_score: roundNumericScore(session.finalScore),
    is_passed: Boolean(session.isPassed),
    time_remaining_seconds: Math.max(0, Math.round(Number(session.timeRemainingSeconds) || 0)),
    is_online: Boolean(session.isOnline),
    last_heartbeat: Math.round(Number(session.lastHeartbeat) || Date.now()),
    updated_at: nowIso,
  };
}

/**
 * Lightweight upsert for final exam submission or periodic progress delta:
 * Omits `.select()` response echo so slow Edge/congested networks don't re-download answers.
 */
async function upsertCompactSubmitRow(
  row: Partial<SupabaseExamSessionRow>,
  options: { useRetry?: boolean } = { useRetry: true }
) {
  if (!supabase) {
    return {
      error: {
        message:
          supabaseConfigError ||
          'Supabase client belum terkonfigurasi. Periksa VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY.',
      },
    };
  }

  const client = supabase;
  const runOnce = async () => {
    let payload = row;
    let res = await client
      .from('cbt_exam_sessions')
      .upsert(payload, { onConflict: 'nis,exam_id' });

    if (isMissingFloatingColumnError(res.error)) {
      const { floating_window_count: _ignored, ...fallbackRow } = payload;
      void _ignored;
      payload = fallbackRow;
      res = await client
        .from('cbt_exam_sessions')
        .upsert(payload, { onConflict: 'nis,exam_id' });
    }

    if (
      res.error &&
      (res.error.code === '42P10' ||
        res.error.code === '23505' ||
        res.error.message?.includes('ON CONFLICT'))
    ) {
      res = await client
        .from('cbt_exam_sessions')
        .upsert(payload, { onConflict: 'id' });
    }

    return res;
  };

  return options.useRetry ? withNetworkRetry(runOnce, 1) : runOnce();
}

/**
 * Explicit column projections for Ultra-Low Traffic Mode (ZERO `SELECT *` anywhere):
 * - `SESSION_MONITOR_COLUMNS`: excludes `answers_json` to cut Operator polling egress by ~90%.
 * - `SESSION_FULL_COLUMNS`: includes `answers_json` strictly for single-student hydration, Breakdown modal, Guru Essay Grading, or Score Recalculation.
 */
const SESSION_MONITOR_COLUMNS_BASE =
  'id,student_id,student_nis,nis,student_name,class_id,class_name,exam_id,exam_title,status,answered_count,total_questions,score,score_pg,score_essay,final_score,is_passed,violation_count,is_locked,lock_reason,lock_count,logout_count,unlock_cooldown_until,time_remaining_seconds,extra_time_minutes,current_question_index,device_info,device_session_id,is_online,last_heartbeat,admin_action_at,started_at,submitted_at,updated_at';
const SESSION_MONITOR_COLUMNS = `${SESSION_MONITOR_COLUMNS_BASE},floating_window_count`;
const SESSION_FULL_COLUMNS_BASE = `${SESSION_MONITOR_COLUMNS_BASE},answers_json`;
const SESSION_FULL_COLUMNS = `${SESSION_MONITOR_COLUMNS},answers_json`;

const VIOLATION_LOG_COLUMNS =
  'id,session_id,student_id,student_name,nis,class_name,exam_id,exam_title,violation_type,description,violation_number,action_taken,created_at';

const EXAM_SCHEDULE_COLUMNS_BASE =
  'id,exam_title,subject_id,subject_name,class_ids,class_names,scheduled_date,start_time,end_time,duration_minutes,kkm,token,token_required,randomize_questions,randomize_options,question_bank_id,total_questions,status,is_active,updated_at';
const EXAM_SCHEDULE_COLUMNS_WITH_SALT = `${EXAM_SCHEDULE_COLUMNS_BASE},shuffle_salt`;

const QUESTION_COLUMNS =
  'id,bank_id,number,type,subject_id,class_id,grade,prompt,image_url,option_images,options_json,matching_pairs_json,matching_right_options_json,statements_json,correct_answers_json,correct_answer_text,essay_rubric,points,difficulty,updated_at';

// Student-safe projection: strictly OMITS `correct_answers_json`, `correct_answer_text`, and `essay_rubric` at SQL level
const QUESTION_STUDENT_COLUMNS =
  'id,bank_id,number,type,subject_id,class_id,grade,prompt,image_url,option_images,options_json,matching_pairs_json,matching_right_options_json,statements_json,points,difficulty,updated_at';

// Isolated tiny projection fetched strictly on final `submitExam` for authoritative scoring (NEVER stored in state/localStorage)
const QUESTION_SCORING_COLUMNS =
  'id,type,subject_id,class_id,grade,points,correct_answers_json,correct_answer_text,matching_pairs_json,statements_json';

let floatingWindowColumnUnavailable = false;
let shuffleSaltColumnUnavailable = false;

function getSessionSelectColumns(includeAnswers: boolean): string {
  if (floatingWindowColumnUnavailable) {
    return includeAnswers ? SESSION_FULL_COLUMNS_BASE : SESSION_MONITOR_COLUMNS_BASE;
  }
  return includeAnswers ? SESSION_FULL_COLUMNS : SESSION_MONITOR_COLUMNS;
}

function getExamScheduleSelectColumns(): string {
  return shuffleSaltColumnUnavailable
    ? EXAM_SCHEDULE_COLUMNS_BASE
    : EXAM_SCHEDULE_COLUMNS_WITH_SALT;
}

function isMissingShuffleSaltColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    (err.code === 'PGRST204' || err.code === '42703' || msg.includes('column')) &&
    msg.includes('shuffle_salt')
  );
}

// Versioned + timestamped localStorage cache for Schedules & Questions (prevents repeated SELECT queries on reload/menu switches)
const SCHEDULES_CACHE_STORAGE_KEY = 'cbt_supabase_cache_schedules_v1';
const QUESTIONS_CACHE_STORAGE_KEY = 'cbt_supabase_cache_questions_v1';
const QUESTIONS_STUDENT_CACHE_STORAGE_KEY = 'cbt_supabase_cache_questions_student_v1';
const CACHE_SCHEMA_VERSION = 2;
const DEFAULT_STATIC_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours (persists across full exam day)

interface TimestampedCachePayload<T> {
  version: number;
  cachedAt: number;
  data: T;
}

function readTimestampedCache<T>(key: string, maxAgeMs = DEFAULT_STATIC_CACHE_TTL_MS): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TimestampedCachePayload<T>;
    if (!parsed || parsed.version !== CACHE_SCHEMA_VERSION || typeof parsed.cachedAt !== 'number') {
      return null;
    }
    if (Date.now() - parsed.cachedAt > maxAgeMs) {
      return null;
    }
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

function writeTimestampedCache<T>(key: string, data: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const payload: TimestampedCachePayload<T> = {
      version: CACHE_SCHEMA_VERSION,
      cachedAt: Date.now(),
      data,
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore localStorage quota overflow safely
  }
}

export function invalidateExamSchedulesCache(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SCHEDULES_CACHE_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

export function invalidateQuestionsCache(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(QUESTIONS_CACHE_STORAGE_KEY);
      window.localStorage.removeItem(QUESTIONS_STUDENT_CACHE_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

/**
 * Shared upsert helper: prioritizes composite (nis, exam_id) conflict key,
 * omits `.select()` response echo to eliminate unnecessary egress,
 * and wraps in automatic jittered retry for transient network / 429 / 503 errors.
 */
async function upsertSessionRow(
  row: SupabaseExamSessionRow,
  options: { useRetry?: boolean } = { useRetry: true }
): Promise<{
  data: SupabaseExamSessionRow | null;
  error: { message?: string; details?: string | null; hint?: string | null; code?: string } | null;
}> {
  if (!supabase) {
    return {
      data: null,
      error: {
        message:
          supabaseConfigError ||
          'Supabase client belum terkonfigurasi. Periksa VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY.',
      },
    };
  }

  const client = supabase;
  const runOnce = async () => {
    let payload: Partial<SupabaseExamSessionRow> = row;
    if (floatingWindowColumnUnavailable) {
      const { floating_window_count: _ignored, ...stripped } = payload;
      void _ignored;
      payload = stripped;
    }

    let upsertRes = await client
      .from('cbt_exam_sessions')
      .upsert(payload, { onConflict: 'nis,exam_id' });

    if (isMissingFloatingColumnError(upsertRes.error)) {
      floatingWindowColumnUnavailable = true;
      const { floating_window_count: _ignored, ...fallbackRow } = payload;
      void _ignored;
      payload = fallbackRow;
      upsertRes = await client
        .from('cbt_exam_sessions')
        .upsert(payload, { onConflict: 'nis,exam_id' });
    }

    if (
      upsertRes.error &&
      (upsertRes.error.code === '42P10' ||
        upsertRes.error.code === '23505' ||
        upsertRes.error.message?.includes('ON CONFLICT'))
    ) {
      upsertRes = await client
        .from('cbt_exam_sessions')
        .upsert(payload, { onConflict: 'id' });
    }

    return upsertRes;
  };

  const res = options.useRetry ? await withNetworkRetry(runOnce, 1) : await runOnce();
  return { data: null, error: res.error };
}

/**
 * ============================================================================
 * OFFLINE SUBMISSION QUEUE (`cbt_pending_submissions` in localStorage)
 * Safely stores completed exams when student loses cellular/Wi-Fi signal,
 * and flushes automatically on `window` online event or 5s background check.
 * ============================================================================
 */
export function getPendingSubmissions(): PendingSubmissionRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(PENDING_SUBMISSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingSubmissionRecord =>
        Boolean(item && typeof item === 'object' && item.id && item.nis && item.examId && item.payload)
    );
  } catch {
    return [];
  }
}

function savePendingSubmissionsList(list: PendingSubmissionRecord[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (list.length === 0) {
      window.localStorage.removeItem(PENDING_SUBMISSIONS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PENDING_SUBMISSIONS_STORAGE_KEY, JSON.stringify(list));
    }
  } catch (err) {
    console.warn('[CBT Queue] Failed writing cbt_pending_submissions:', err);
  }
}

export function getPendingSubmissionForExam(
  nis: string,
  examId: string
): PendingSubmissionRecord | null {
  const cleanNis = (nis || '').trim();
  const cleanExamId = (examId || '').trim();
  if (!cleanNis || !cleanExamId) return null;
  const detId = buildDeterministicSessionId(cleanNis, cleanExamId);
  return (
    getPendingSubmissions().find(
      item => item.id === detId || (item.nis.trim() === cleanNis && item.examId.trim() === cleanExamId)
    ) || null
  );
}

export function enqueuePendingSubmission(
  session: StudentExamSession,
  payload: Partial<SupabaseExamSessionRow>,
  totalQuestions = 0,
  lastError?: string
): PendingSubmissionRecord {
  const cleanNis = (session.nis || session.studentId || '').trim();
  const cleanExamId = (session.examId || 'ex-mat-2026').trim();
  const detId = buildDeterministicSessionId(cleanNis, cleanExamId);
  const existing = getPendingSubmissions();
  const prev = existing.find(item => item.id === detId);
  const record: PendingSubmissionRecord = {
    id: detId,
    nis: cleanNis,
    examId: cleanExamId,
    totalQuestions,
    session,
    payload,
    queuedAt: prev?.queuedAt || Date.now(),
    attempts: (prev?.attempts || 0) + 1,
    lastError,
  };
  const next = [...existing.filter(item => item.id !== detId), record];
  savePendingSubmissionsList(next);
  return record;
}

export function removePendingSubmission(nis: string, examId: string): void {
  const cleanNis = (nis || '').trim();
  const cleanExamId = (examId || '').trim();
  const detId = buildDeterministicSessionId(cleanNis, cleanExamId);
  const existing = getPendingSubmissions();
  const next = existing.filter(
    item => item.id !== detId && !(item.nis.trim() === cleanNis && item.examId.trim() === cleanExamId)
  );
  if (next.length !== existing.length) {
    savePendingSubmissionsList(next);
  }
}

export function getPendingSyncOps(): PendingSyncOpRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(PENDING_SYNC_OPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingSyncOpRecord =>
        Boolean(item && typeof item === 'object' && item.id && item.kind && item.payload)
    );
  } catch {
    return [];
  }
}

function savePendingSyncOpsList(list: PendingSyncOpRecord[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (list.length === 0) {
      window.localStorage.removeItem(PENDING_SYNC_OPS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PENDING_SYNC_OPS_STORAGE_KEY, JSON.stringify(list));
    }
  } catch (err) {
    console.warn('[CBT Silent Queue] Failed writing pending sync ops:', err);
  }
}

export function enqueuePendingSessionUpsert(
  payload: Partial<SupabaseExamSessionRow>,
  nis: string,
  examId: string,
  lastError?: string
): void {
  const cleanNis = (nis || '').trim();
  const cleanExamId = (examId || '').trim();
  if (!cleanNis || !cleanExamId) return;
  // Never queue a non-final upsert if a final submission is already queued for the same exam
  if (getPendingSubmissionForExam(cleanNis, cleanExamId)) return;

  const detId = buildDeterministicSessionId(cleanNis, cleanExamId);
  const opId = `sess_op_${detId}`;
  const existing = getPendingSyncOps();
  const prev = existing.find(item => item.id === opId);
  const record: PendingSyncOpRecord = {
    id: opId,
    kind: 'session_upsert',
    nis: cleanNis,
    examId: cleanExamId,
    payload,
    queuedAt: prev?.queuedAt || Date.now(),
    attempts: (prev?.attempts || 0) + 1,
    lastError,
  };
  savePendingSyncOpsList([...existing.filter(item => item.id !== opId), record]);
}

export function removePendingSessionUpsert(nis: string, examId: string): void {
  const cleanNis = (nis || '').trim();
  const cleanExamId = (examId || '').trim();
  if (!cleanNis || !cleanExamId) return;
  const opId = `sess_op_${buildDeterministicSessionId(cleanNis, cleanExamId)}`;
  const existing = getPendingSyncOps();
  const next = existing.filter(item => item.id !== opId);
  if (next.length !== existing.length) {
    savePendingSyncOpsList(next);
  }
}

export function enqueuePendingViolationLog(
  logRow: SupabaseViolationLogRow,
  lastError?: string
): void {
  if (!logRow?.id) return;
  const existing = getPendingSyncOps();
  if (existing.some(item => item.id === logRow.id)) return;
  // Keep at most 40 queued violation logs locally to protect localStorage quota
  const trimmed = existing.length >= 60 ? existing.slice(-59) : existing;
  const record: PendingSyncOpRecord = {
    id: logRow.id,
    kind: 'violation_log',
    nis: logRow.nis,
    examId: logRow.exam_id,
    payload: logRow,
    queuedAt: Date.now(),
    attempts: 1,
    lastError,
  };
  savePendingSyncOpsList([...trimmed, record]);
}

export function getPendingSyncOpsCount(): number {
  return getPendingSyncOps().length;
}

export function hasAnyPendingBackgroundQueue(): boolean {
  return getPendingSubmissions().length > 0 || getPendingSyncOps().length > 0;
}

let isFlushingPendingSubmissions = false;
let isFlushingPendingOps = false;

export async function flushPendingSyncOpsToSupabase(): Promise<{
  syncedCount: number;
  remainingCount: number;
}> {
  const allOps = getPendingSyncOps();
  if (allOps.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }
  if (!isSupabaseConfigured || !supabase) {
    return { syncedCount: 0, remainingCount: allOps.length };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { syncedCount: 0, remainingCount: allOps.length };
  }
  if (isFlushingPendingOps) {
    return { syncedCount: 0, remainingCount: allOps.length };
  }

  isFlushingPendingOps = true;
  let syncedCount = 0;

  try {
    const client = supabase;
    const remaining: PendingSyncOpRecord[] = [];
    for (const op of allOps) {
      // Drop stale progress upserts if final submission is already queued for that exam
      if (op.kind === 'session_upsert' && op.nis && op.examId && getPendingSubmissionForExam(op.nis, op.examId)) {
        continue;
      }
      try {
        if (op.kind === 'session_upsert') {
          const freshPayload: Partial<SupabaseExamSessionRow> = {
            ...(op.payload as Partial<SupabaseExamSessionRow>),
            updated_at: new Date().toISOString(),
          };
          const { error } = await upsertCompactSubmitRow(freshPayload, { useRetry: false });
          if (!error) {
            syncedCount += 1;
          } else {
            remaining.push({ ...op, attempts: op.attempts + 1, lastError: formatSupabaseError(error) });
          }
        } else if (op.kind === 'violation_log') {
          const { error } = await client
            .from('cbt_violation_logs')
            .insert(op.payload as SupabaseViolationLogRow);
          if (!error || error.code === '23505') {
            // Treat duplicate key as already delivered
            syncedCount += 1;
          } else {
            remaining.push({ ...op, attempts: op.attempts + 1, lastError: formatSupabaseError(error) });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        remaining.push({ ...op, attempts: op.attempts + 1, lastError: msg });
      }
    }
    savePendingSyncOpsList(remaining);
  } finally {
    isFlushingPendingOps = false;
  }

  return {
    syncedCount,
    remainingCount: getPendingSyncOps().length,
  };
}

export async function flushPendingSubmissionsToSupabase(options?: {
  filterNis?: string;
  filterExamId?: string;
}): Promise<{
  syncedSessions: StudentExamSession[];
  remainingCount: number;
  errors: string[];
}> {
  const allQueued = getPendingSubmissions();
  if (allQueued.length === 0) {
    return { syncedSessions: [], remainingCount: 0, errors: [] };
  }
  if (!isSupabaseConfigured || !supabase) {
    return { syncedSessions: [], remainingCount: allQueued.length, errors: [] };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { syncedSessions: [], remainingCount: allQueued.length, errors: [] };
  }
  if (isFlushingPendingSubmissions) {
    return { syncedSessions: [], remainingCount: allQueued.length, errors: [] };
  }

  isFlushingPendingSubmissions = true;
  const syncedSessions: StudentExamSession[] = [];
  const errors: string[] = [];

  try {
    const targets = allQueued.filter(item => {
      if (options?.filterNis && item.nis.trim() !== options.filterNis.trim()) return false;
      if (options?.filterExamId && item.examId.trim() !== options.filterExamId.trim()) return false;
      return true;
    });

    for (const item of targets) {
      try {
        const freshPayload: Partial<SupabaseExamSessionRow> = {
          ...item.payload,
          updated_at: new Date().toISOString(),
        };
        // Single attempt per 15-second tick (useRetry: false) so background flush never causes retry storms
        const { error } = await upsertCompactSubmitRow(freshPayload, { useRetry: false });
        if (!error) {
          removePendingSubmission(item.nis, item.examId);
          removePendingSessionUpsert(item.nis, item.examId);
          syncedSessions.push(item.session);
        } else {
          const msg = formatSupabaseError(error);
          errors.push(msg);
          if (!isNetworkFailureError(error)) {
            console.warn('[CBT Queue] Non-network error flushing queued submission:', msg);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(msg);
      }
    }
  } finally {
    isFlushingPendingSubmissions = false;
  }

  return {
    syncedSessions,
    remainingCount: getPendingSubmissions().length,
    errors,
  };
}

/**
 * Unified 15-second Silent Background Queue Worker:
 * Flushes queued final submissions (`cbt_pending_submissions`) AND queued progress/start/violation ops
 * (`cbt_pending_sync_ops_v1`) silently without blocking or showing errors to students.
 */
export async function flushAllPendingBackgroundQueues(options?: {
  filterNis?: string;
  filterExamId?: string;
}): Promise<{
  syncedSessions: StudentExamSession[];
  syncedOpsCount: number;
  remainingSubmissionsCount: number;
  remainingOpsCount: number;
  errors: string[];
}> {
  const [subRes, opsRes] = await Promise.all([
    flushPendingSubmissionsToSupabase(options),
    flushPendingSyncOpsToSupabase(),
  ]);
  return {
    syncedSessions: subRes.syncedSessions,
    syncedOpsCount: opsRes.syncedCount,
    remainingSubmissionsCount: subRes.remainingCount,
    remainingOpsCount: opsRes.remainingCount,
    errors: subRes.errors,
  };
}

/**
 * 1. SUBMIT EXAM (Siswa -> Supabase -> Operator/Guru)
 * - Compact payload (only essential columns & non-empty answers) for 1-bar / Edge networks
 * - Automatic retry up to 4 attempts with exponential backoff (1s, 2s, 4s) on transient network errors
 * - Automatic offline queue fallback (`cbt_pending_submissions`) if all 4 retries fail
 */
/**
 * Checks whether a question array contains authoritative answer keys (vs student-stripped questions).
 */
function questionsContainAnswerKeys(questions: Question[]): boolean {
  return questions.some(q => {
    const t = String(q.type || '').toLowerCase().trim();
    if (t === 'uraian' || t === 'essay') return false;
    if (Array.isArray(q.correctAnswers) && q.correctAnswers.length > 0) return true;
    if (typeof q.correctAnswerText === 'string' && q.correctAnswerText.trim().length > 0) return true;
    if (Array.isArray(q.matchingPairs) && q.matchingPairs.some(p => Boolean(p.rightText?.trim()))) return true;
    if (Array.isArray(q.statements) && q.statements.some(st => st.correctAnswer === 'BENAR' || st.correctAnswer === 'SALAH')) {
      return true;
    }
    return false;
  });
}

/**
 * Isolated submit-time answer-key resolver:
 * Fetches ONLY lightweight scoring columns (`QUESTION_SCORING_COLUMNS`) for this exam's subject
 * directly from Supabase `cbt_questions` inside a transient function scope (NEVER written to React state
 * or localStorage), and merges them with optional fallback static bank keys so `scorePg` & `finalScore`
 * are 100% accurate even though student client state has zero answer keys.
 */
async function resolveAuthoritativeQuestionsForSubmit(
  studentQuestions: Question[],
  exam: ExamSchedule,
  resolveFallbackKeyedQuestions?: () => Question[]
): Promise<Question[]> {
  if (questionsContainAnswerKeys(studentQuestions)) {
    return studentQuestions;
  }

  // Build transient key lookup map (discarded immediately after submit scoring completes)
  const keyMap = new Map<string, Partial<Question>>();

  // 1. Seed from optional static/in-memory fallback (for built-in official banks not yet pushed to Supabase)
  if (resolveFallbackKeyedQuestions) {
    try {
      const fallbackQs = resolveFallbackKeyedQuestions();
      fallbackQs.forEach(fq => {
        keyMap.set(fq.id, {
          points: fq.points,
          correctAnswers: fq.correctAnswers,
          correctAnswerText: fq.correctAnswerText,
          matchingPairs: fq.matchingPairs,
          statements: fq.statements,
        });
      });
    } catch {
      // Ignore fallback failure
    }
  }

  // 2. Overlay authoritative keys from Supabase `cbt_questions` (tiny subject-scoped query, zero images/prompts)
  if (isSupabaseConfigured && supabase && exam.subjectId) {
    try {
      const client = supabase;
      const { data, error } = await withNetworkRetry(
        async () =>
          client
            .from('cbt_questions')
            .select(QUESTION_SCORING_COLUMNS)
            .eq('subject_id', exam.subjectId),
        1
      );

      if (!error && Array.isArray(data)) {
        (data as unknown as Partial<SupabaseQuestionRow>[]).forEach(row => {
          if (!row.id) return;
          const matchingPairs = safeParseJsonField<Question['matchingPairs'] | null>(row.matching_pairs_json, null);
          const statements = safeParseJsonField<Question['statements'] | null>(row.statements_json, null);
          const correctAnswers = safeParseJsonField<string[] | null>(row.correct_answers_json, null);
          keyMap.set(row.id, {
            points: Number.isFinite(Number(row.points)) ? Math.max(0, Math.round(Number(row.points) * 100) / 100) : undefined,
            correctAnswers: Array.isArray(correctAnswers) ? correctAnswers : undefined,
            correctAnswerText: row.correct_answer_text ?? undefined,
            matchingPairs: Array.isArray(matchingPairs) && matchingPairs.length > 0 ? matchingPairs : undefined,
            statements: Array.isArray(statements) && statements.length > 0 ? statements : undefined,
          });
        });
      }
    } catch (err) {
      console.warn('[Supabase] Isolated submit key lookup fallback:', err);
    }
  }

  if (keyMap.size === 0) {
    return studentQuestions;
  }

  return studentQuestions.map(q => {
    const auth = keyMap.get(q.id);
    if (!auth) return q;
    return {
      ...q,
      points: auth.points !== undefined ? auth.points : q.points,
      correctAnswers: auth.correctAnswers ?? q.correctAnswers,
      correctAnswerText: auth.correctAnswerText ?? q.correctAnswerText,
      matchingPairs: auth.matchingPairs ?? q.matchingPairs,
      statements: auth.statements ?? q.statements,
    };
  });
}

export async function submitExamToSupabase(params: {
  session: StudentExamSession;
  questions: Question[];
  exam: ExamSchedule;
  forcedStatus?: 'completed' | 'force_submitted';
  customLockReason?: string;
  keepLocked?: boolean;
  floatingWindowCount?: number;
  onRetryStatus?: (attempt: number, maxAttempts: number, statusMessage: string) => void;
  resolveFallbackKeyedQuestions?: () => Question[];
}): Promise<SubmitExamResult> {
  const {
    session,
    questions,
    exam,
    forcedStatus = 'completed',
    customLockReason,
    keepLocked = false,
    floatingWindowCount,
    onRetryStatus,
    resolveFallbackKeyedQuestions,
  } = params;
  const compactAnswers = buildCompactAnswersJson(session.answers || {});
  const scoringQuestions = await resolveAuthoritativeQuestionsForSubmit(
    questions,
    exam,
    resolveFallbackKeyedQuestions
  );
  const { scorePg, scoreEssay, finalScore } = calculateProvisionalScore(
    scoringQuestions,
    compactAnswers,
    session.scoreEssay || 0
  );
  const nowIso = new Date().toISOString();
  const kkm = exam.kkm || 75;
  const resolvedFloatingCount =
    typeof floatingWindowCount === 'number'
      ? Math.max(0, Math.round(floatingWindowCount))
      : Math.max(0, Math.round(Number(session.floatingWindowCount) || 0));

  const completedSession: StudentExamSession = {
    ...session,
    id: buildDeterministicSessionId(session.nis, exam.id),
    examId: exam.id,
    examTitle: exam.title,
    status: forcedStatus,
    answers: compactAnswers,
    answeredCount: countAnsweredQuestions(compactAnswers),
    totalQuestions: questions.length,
    submittedAt: nowIso,
    updatedAt: nowIso,
    timeRemainingSeconds: 0,
    scorePg,
    scoreEssay,
    finalScore,
    isPassed: finalScore >= kkm,
    isLocked: Boolean(keepLocked),
    floatingWindowCount: resolvedFloatingCount,
    lockReason: customLockReason || undefined,
    unlockCooldownUntil: undefined,
    isOnline: false,
    deviceSessionId: undefined,
    lastHeartbeat: Date.now(),
  };

  if (!isSupabaseConfigured || !supabase) {
    const errMsg =
      supabaseConfigError ||
      'Konfigurasi Supabase belum aktif (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY belum diatur).';
    console.error('[Supabase] submitExam blocked — client not configured:', errMsg);
    return {
      success: false,
      session: completedSession,
      source: 'supabase',
      error: errMsg,
      isNetworkError: false,
      queuedOffline: false,
      attemptsUsed: 0,
    };
  }

  const compactRow = buildCompactSubmitRow(completedSession, questions.length);
  // Max 2 quick attempts before silently delegating to the 15-second background queue (prevents 429 retry storms)
  const MAX_ATTEMPTS = 2;
  let lastRawError = '';
  let lastWasNetworkError = false;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    onRetryStatus?.(
      attempt,
      MAX_ATTEMPTS,
      attempt === 1
        ? 'Mengirim lembar jawaban ke server...'
        : 'Server sedang padat, mencoba mengirim ulang...'
    );

    try {
      const { error } = await upsertCompactSubmitRow(
        {
          ...compactRow,
          updated_at: new Date().toISOString(),
        },
        { useRetry: false }
      );

      if (!error) {
        removePendingSubmission(completedSession.nis, completedSession.examId);
        removePendingSessionUpsert(completedSession.nis, completedSession.examId);
        return {
          success: true,
          session: completedSession,
          source: 'supabase',
          attemptsUsed: attempt,
        };
      }

      lastWasNetworkError = isNetworkFailureError(error);
      lastRawError = formatSupabaseError(error);

      if (!lastWasNetworkError) {
        // Queue anyway as safety net instead of losing student answers
        console.warn('[Supabase] submitExam non-network error (queued safely):', lastRawError);
        enqueuePendingSubmission(completedSession, compactRow, questions.length, lastRawError);
        removePendingSessionUpsert(completedSession.nis, completedSession.examId);
        return {
          success: false,
          session: completedSession,
          source: 'supabase',
          error: FRIENDLY_OFFLINE_SUBMIT_MESSAGE,
          isNetworkError: true,
          queuedOffline: true,
          attemptsUsed: attempt,
        };
      }
    } catch (err) {
      lastWasNetworkError = isNetworkFailureError(err);
      lastRawError = err instanceof Error ? err.message : String(err);

      if (!lastWasNetworkError) {
        console.warn('[Supabase] submitExam unexpected error (queued safely):', lastRawError);
        enqueuePendingSubmission(completedSession, compactRow, questions.length, lastRawError);
        removePendingSessionUpsert(completedSession.nis, completedSession.examId);
        return {
          success: false,
          session: completedSession,
          source: 'supabase',
          error: FRIENDLY_OFFLINE_SUBMIT_MESSAGE,
          isNetworkError: true,
          queuedOffline: true,
          attemptsUsed: attempt,
        };
      }
    }

    if (attempt < MAX_ATTEMPTS) {
      const delay = Math.round(1500 + Math.random() * 1000);
      await waitMs(delay);
    }
  }

  // Silently queue in localStorage (`cbt_pending_submissions`); 15-second background worker will deliver it
  enqueuePendingSubmission(completedSession, compactRow, questions.length, lastRawError);
  removePendingSessionUpsert(completedSession.nis, completedSession.examId);
  console.warn('[Supabase] submitExam queued silently for 15s background retry:', lastRawError);

  return {
    success: false,
    session: completedSession,
    source: 'supabase',
    error: FRIENDLY_OFFLINE_SUBMIT_MESSAGE,
    isNetworkError: true,
    queuedOffline: true,
    attemptsUsed: MAX_ATTEMPTS,
  };
}

/**
 * 2. RECORD ANTI-CHEAT VIOLATION & AUTO-LOCK AT 3/3
 * Increments violation_count + 1, writes audit row to cbt_violation_logs,
 * and sets is_locked=true & status='locked' when violation_count >= maxViolations.
 */
export async function recordViolationToSupabase(params: {
  session: StudentExamSession;
  violationType: ViolationType;
  details: string;
  maxViolations?: number;
  timeRemainingSeconds?: number;
  totalQuestions?: number;
  isFloatingWindow?: boolean;
  floatingWindowCount?: number;
  skipSessionUpsert?: boolean;
}): Promise<SessionActionResult> {
  const {
    session,
    violationType,
    details,
    maxViolations = 3,
    timeRemainingSeconds,
    totalQuestions = 0,
    isFloatingWindow = false,
    floatingWindowCount,
    skipSessionUpsert = false,
  } = params;
  const nextCount = (session.violationsCount || 0) + 1;
  const nextFloatingCount =
    typeof floatingWindowCount === 'number'
      ? Math.max(0, Math.round(floatingWindowCount))
      : isFloatingWindow
        ? (session.floatingWindowCount || 0) + 1
        : Math.max(0, Math.round(Number(session.floatingWindowCount) || 0));
  const isFloatingLock = isFloatingWindow && nextFloatingCount >= 3;
  // For Floating Window strikes 1 & 2, keep session active with strict warning overlay;
  // strike 3 locks session (`status = 'locked'`, `isLocked = true`) and FREEZES exact remaining seconds!
  const isNowLocked = isFloatingWindow ? isFloatingLock : nextCount >= maxViolations;
  const wasAlreadyLocked = Boolean(session.isLocked || session.status === 'locked');
  const nextLockCount = isNowLocked
    ? wasAlreadyLocked
      ? Math.max(1, session.lockCount || 1)
      : (session.lockCount || 0) + 1
    : Math.max(0, session.lockCount || 0);
  const nowIso = new Date().toISOString();
  const effectiveRemainingSec = Math.max(
    0,
    Math.round(
      typeof timeRemainingSeconds === 'number' && Number.isFinite(timeRemainingSeconds)
        ? timeRemainingSeconds
        : session.frozenRemainingSeconds ?? session.timeRemainingSeconds
    )
  );

  const updatedSession: StudentExamSession = {
    ...session,
    id: session.nis && session.examId ? buildDeterministicSessionId(session.nis, session.examId) : session.id,
    violationsCount: nextCount,
    floatingWindowCount: nextFloatingCount,
    isLocked: isNowLocked,
    lockCount: nextLockCount,
    unlockCooldownUntil: isNowLocked ? undefined : session.unlockCooldownUntil,
    status: isNowLocked ? 'locked' : 'in_progress',
    lockReason: isFloatingLock
      ? FLOATING_WINDOW_LOCK_REASON
      : isNowLocked
        ? `Pemblokiran ke-${nextLockCount}: Mencapai batas ${maxViolations}x pelanggaran (${details})`
        : isFloatingWindow
          ? `Peringatan Keras Floating Window (${nextFloatingCount}/3): ${details}`
          : `Pelanggaran ${nextCount}/${maxViolations}: ${details}`,
    timeRemainingSeconds: effectiveRemainingSec,
    frozenRemainingSeconds: isNowLocked ? effectiveRemainingSec : session.frozenRemainingSeconds,
    isOnline: true,
    lastHeartbeat: Date.now(),
    updatedAt: nowIso,
  };

  if (isSupabaseConfigured && supabase) {
    const row = mapSessionToSupabaseRow(updatedSession, totalQuestions);
    const logRow: SupabaseViolationLogRow = {
      id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      session_id: row.id,
      student_id: session.studentId,
      student_name: session.studentName,
      nis: session.nis,
      class_name: session.className,
      exam_id: session.examId,
      exam_title: session.examTitle,
      violation_type: violationType,
      description: details,
      violation_number: isFloatingWindow ? nextFloatingCount : nextCount,
      action_taken: isFloatingLock
        ? 'LOCK_FLOATING_WINDOW_3/3_TIME_FROZEN'
        : isFloatingWindow
          ? `FLOATING_WARNING_${nextFloatingCount}/3`
          : isNowLocked
            ? `AUTO_LOCK_${nextCount}/${maxViolations}`
            : `WARNING_${nextCount}/${maxViolations}`,
      created_at: nowIso,
    };

    try {
      let data: unknown = null;
      let error: { message?: string; details?: string | null; hint?: string | null; code?: string } | null = null;

      if (!skipSessionUpsert) {
        const res = await upsertSessionRow(row, { useRetry: false });
        data = res.data;
        error = res.error;
      }

      const { error: logErr } = await supabase.from('cbt_violation_logs').insert(logRow);

      let queuedOffline = false;
      if (error && !skipSessionUpsert) {
        const exactError = formatSupabaseError(error);
        console.warn('[Supabase] Violation session update queued silently:', exactError);
        enqueuePendingSessionUpsert(row, updatedSession.nis, updatedSession.examId, exactError);
        queuedOffline = true;
      }
      if (logErr) {
        const exactLogErr = formatSupabaseError(logErr);
        console.warn('[Supabase] Violation log insert queued silently:', exactLogErr);
        enqueuePendingViolationLog(logRow, exactLogErr);
        queuedOffline = true;
      }

      const confirmed = data ? mapSupabaseRowToSession(data as SupabaseExamSessionRow) : updatedSession;
      return {
        success: true,
        session: confirmed,
        queuedOffline,
        isNetworkError: queuedOffline,
      };
    } catch (err) {
      const exactError = err instanceof Error ? err.message : String(err);
      console.warn('[Supabase] Violation network error queued silently:', exactError);
      if (!skipSessionUpsert) {
        enqueuePendingSessionUpsert(row, updatedSession.nis, updatedSession.examId, exactError);
      }
      enqueuePendingViolationLog(logRow, exactError);
      return {
        success: true,
        session: updatedSession,
        queuedOffline: true,
        isNetworkError: true,
      };
    }
  }

  if (!skipSessionUpsert) {
    await syncSingleSession(updatedSession).catch(() => false);
  }
  return { success: true, session: updatedSession };
}

/**
 * 3. UNLOCK STUDENT SESSION BY OPERATOR / GURU
 * Sets is_locked=false, status='in_progress', resets violation_count=0,
 * and stamps admin_action_at so the student's locked screen unlocks immediately.
 */
export async function unlockStudentSessionInSupabase(
  session: StudentExamSession,
  options: { resetViolations?: boolean; examDurationMinutes?: number; skipCooldown?: boolean } = {
    resetViolations: true,
  }
): Promise<SessionActionResult> {
  const { resetViolations = true, examDurationMinutes, skipCooldown = false } = options;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Preserve exact frozen remaining seconds intact — NEVER subtract waiting duration while locked!
  const timing = computeResumedExamTiming({
    frozenRemainingSeconds: session.frozenRemainingSeconds,
    timeRemainingSeconds: session.timeRemainingSeconds,
    examDurationMinutes,
    nowMs,
  });

  // Progressive Cooldown Penalty: 1st lock = 1m, 2nd = 3m, 3rd = 5m, 4th = 7m...
  const cooldown = calculateUnlockCooldown(session.lockCount || 1);
  const unlockCooldownUntil = skipCooldown ? undefined : nowMs + cooldown.penaltySeconds * 1000;

  const unlockedSession: StudentExamSession = {
    ...session,
    id: session.nis && session.examId ? buildDeterministicSessionId(session.nis, session.examId) : session.id,
    isLocked: false,
    lockReason: undefined,
    lockCount: skipCooldown ? 0 : cooldown.lockCount,
    unlockCooldownUntil,
    status: 'in_progress',
    startedAt: timing.adjustedStartedAtIso,
    timeRemainingSeconds: timing.restoredRemainingSeconds,
    frozenRemainingSeconds: undefined,
    examEndTimeMs: timing.nextEndTimeMs,
    violationsCount: resetViolations ? 0 : session.violationsCount,
    floatingWindowCount: resetViolations ? 0 : (session.floatingWindowCount || 0),
    isOnline: true,
    lastHeartbeat: nowMs,
    adminActionAt: nowMs,
    updatedAt: nowIso,
  };

  if (isSupabaseConfigured && supabase) {
    const row = mapSessionToSupabaseRow(unlockedSession);
    const { data, error } = await upsertSessionRow(row);

    // Also update any legacy rows with matching (nis, exam_id) in case old ID existed
    if (session.nis && session.examId) {
      const legacyUpdatePayload: Record<string, unknown> = {
        is_locked: false,
        lock_reason: null,
        lock_count: skipCooldown ? 0 : cooldown.lockCount,
        unlock_cooldown_until: unlockCooldownUntil ?? null,
        status: 'in_progress',
        started_at: timing.adjustedStartedAtIso,
        time_remaining_seconds: timing.restoredRemainingSeconds,
        violation_count: resetViolations ? 0 : session.violationsCount,
        floating_window_count: resetViolations ? 0 : (session.floatingWindowCount || 0),
        admin_action_at: nowMs,
        updated_at: nowIso,
      };
      const legacyRes = await withNetworkRetry(
        async () =>
          supabase!
            .from('cbt_exam_sessions')
            .update(legacyUpdatePayload)
            .eq('nis', session.nis)
            .eq('exam_id', session.examId),
        4
      );
      if (isMissingFloatingColumnError(legacyRes.error)) {
        const { floating_window_count: _ignored, ...fallbackLegacy } = legacyUpdatePayload;
        void _ignored;
        await withNetworkRetry(
          async () =>
            supabase!
              .from('cbt_exam_sessions')
              .update(fallbackLegacy)
              .eq('nis', session.nis)
              .eq('exam_id', session.examId),
          4
        );
      }
    }

    await supabase
      .from('cbt_violation_logs')
      .insert({
        id: `unlock-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        session_id: row.id,
        student_id: session.studentId,
        student_name: session.studentName,
        nis: session.nis,
        class_name: session.className,
        exam_id: session.examId,
        exam_title: session.examTitle,
        violation_type: 'operator_unlock',
        description: resetViolations
          ? `Operator membuka kunci ujian (pemblokiran ke-${cooldown.lockCount}), mereset pelanggaran ke 0/3, dan menerapkan sanksi masa tunggu ${cooldown.penaltyMinutes} menit`
          : `Operator membuka kunci ujian siswa (pemblokiran ke-${cooldown.lockCount}) dengan masa tunggu ${cooldown.penaltyMinutes} menit`,
        violation_number: 0,
        action_taken: `OPERATOR_UNLOCK_COOLDOWN_${cooldown.penaltyMinutes}M`,
        created_at: nowIso,
      })
      .then(() => {}, () => {});

    if (error) {
      console.error('[Supabase] Unlock session failed:', error);
      return { success: false, session: unlockedSession, error: formatSupabaseError(error) };
    }

    const confirmed = data ? mapSupabaseRowToSession(data as SupabaseExamSessionRow) : unlockedSession;
    syncSingleSession(confirmed).catch(() => false);
    return { success: true, session: confirmed };
  }

  await syncSingleSession(unlockedSession).catch(() => false);
  return { success: true, session: unlockedSession };
}

/**
 * 3A. ALLOW RESUME EXAM BY COORDINATOR / OPERATOR
 * Re-opens a student's auto-submitted (`completed`) or violation-locked (`is_locked`) exam session
 * so they can continue without losing ANY saved answers or their last question position.
 *
 * Ultra-Low Traffic & Safe Payload:
 * - Sends ONLY lightweight status & violation reset columns via `withNetworkRetry`.
 * - Strictly NEVER overwrites or deletes `answers_json` or `current_question_index`!
 */
export async function allowResumeExam(
  sessionId: string,
  existingSession?: StudentExamSession,
  options?: { examDurationMinutes?: number }
): Promise<SessionActionResult> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const detId =
    existingSession?.nis && existingSession?.examId
      ? buildDeterministicSessionId(existingSession.nis, existingSession.examId)
      : sessionId;

  // Restore exact frozen remaining time intact (NEVER deduct locked wait duration!)
  // and shift started_at so endTime = now + restoredRemainingSeconds.
  const timing = computeResumedExamTiming({
    frozenRemainingSeconds: existingSession?.frozenRemainingSeconds,
    timeRemainingSeconds: existingSession?.timeRemainingSeconds,
    examDurationMinutes: options?.examDurationMinutes,
    nowMs,
  });
  const restoredTimeSeconds = timing.restoredRemainingSeconds;

  const baseLocalSession: StudentExamSession = existingSession
    ? {
        ...existingSession,
        id: detId,
        status: 'in_progress',
        isLocked: false,
        lockReason: undefined,
        violationsCount: 0,
        floatingWindowCount: 0,
        lockCount: 0,
        logoutCount: 0,
        unlockCooldownUntil: undefined,
        startedAt: timing.adjustedStartedAtIso,
        submittedAt: undefined,
        isOnline: false,
        deviceSessionId: undefined,
        timeRemainingSeconds: restoredTimeSeconds,
        frozenRemainingSeconds: undefined,
        examEndTimeMs: timing.nextEndTimeMs,
        lastHeartbeat: nowMs,
        adminActionAt: nowMs,
        updatedAt: nowIso,
      }
    : {
        id: detId,
        studentId: '',
        studentName: '',
        nis: '',
        classId: '',
        className: '',
        examId: '',
        examTitle: '',
        status: 'in_progress',
        startedAt: timing.adjustedStartedAtIso,
        timeRemainingSeconds: restoredTimeSeconds,
        frozenRemainingSeconds: undefined,
        examEndTimeMs: timing.nextEndTimeMs,
        violationsCount: 0,
        floatingWindowCount: 0,
        isLocked: false,
        lockCount: 0,
        logoutCount: 0,
        extraTimeMinutes: 0,
        deviceInfo: '-',
        isOnline: false,
        lastHeartbeat: nowMs,
        adminActionAt: nowMs,
        updatedAt: nowIso,
        answers: {},
        scorePg: 0,
        scoreEssay: 0,
        finalScore: 0,
        isPassed: false,
      };

  if (isSupabaseConfigured && supabase) {
    const client = supabase;
    // Ultra-lightweight payload — NEVER includes `answers_json` or `current_question_index`!
    // Always writes intact `time_remaining_seconds` and shifted `started_at` so waiting time is NEVER deducted.
    const buildPayload = (includeFloating: boolean, includeExtendedCounters: boolean): Record<string, unknown> => {
      const payload: Record<string, unknown> = {
        status: 'in_progress',
        is_locked: false,
        violation_count: 0,
        time_remaining_seconds: restoredTimeSeconds,
        started_at: timing.adjustedStartedAtIso,
        submitted_at: null,
        is_online: false,
        device_session_id: null,
        admin_action_at: nowMs,
        updated_at: nowIso,
      };
      if (includeFloating && !floatingWindowColumnUnavailable) {
        payload.floating_window_count = 0;
        payload.lock_reason = null;
      }
      if (includeExtendedCounters) {
        payload.lock_count = 0;
        payload.logout_count = 0;
        payload.unlock_cooldown_until = null;
      }
      return payload;
    };

    const runLightweightUpdate = async (
      payload: Record<string, unknown>,
      useNisExamMatch: boolean
    ) => {
      const selectCols = getSessionSelectColumns(false);
      return withNetworkRetry(async () => {
        const query = client
          .from('cbt_exam_sessions')
          .update(payload);
        const filtered =
          useNisExamMatch && existingSession?.nis && existingSession?.examId
            ? query.eq('nis', existingSession.nis).eq('exam_id', existingSession.examId)
            : query.eq('id', sessionId);
        const res = await filtered.select(selectCols);
        return {
          data: res.data as unknown as SupabaseExamSessionRow[] | null,
          error: res.error,
        };
      }, 4);
    };

    const executeWithColumnFallback = async (useNisExamMatch: boolean) => {
      let res = await runLightweightUpdate(buildPayload(true, true), useNisExamMatch);
      if (res.error && isMissingFloatingColumnError(res.error)) {
        floatingWindowColumnUnavailable = true;
        res = await runLightweightUpdate(buildPayload(false, true), useNisExamMatch);
      }
      if (res.error && isMissingExtendedColumnError(res.error)) {
        res = await runLightweightUpdate(buildPayload(false, false), useNisExamMatch);
      }
      return res;
    };

    try {
      let updateRes = await executeWithColumnFallback(false);

      // If no row matched `sessionId` (e.g., deterministic ID vs legacy ID), match by (nis, exam_id)
      if (
        !updateRes.error &&
        (!updateRes.data || updateRes.data.length === 0) &&
        existingSession?.nis &&
        existingSession?.examId
      ) {
        updateRes = await executeWithColumnFallback(true);
      }

      if (updateRes.error) {
        const exactError = formatSupabaseError(updateRes.error);
        console.error('[Supabase] allowResumeExam failed:', exactError);
        return {
          success: false,
          session: baseLocalSession,
          error: exactError,
          isNetworkError: isNetworkFailureError(updateRes.error),
        };
      }

      // Fire-and-forget audit log in cbt_violation_logs
      if (existingSession) {
        void client
          .from('cbt_violation_logs')
          .insert({
            id: `resume-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
            session_id: detId,
            student_id: existingSession.studentId,
            student_name: existingSession.studentName,
            nis: existingSession.nis,
            class_name: existingSession.className,
            exam_id: existingSession.examId,
            exam_title: existingSession.examTitle,
            violation_type: 'operator_unlock',
            description:
              'Koordinator/Operator mengizinkan siswa melanjutkan ujian (seluruh jawaban dipertahankan & hitungan pelanggaran di-reset ke 0)',
            violation_number: 0,
            action_taken: 'OPERATOR_ALLOW_RESUME',
            created_at: nowIso,
          })
          .then(() => {}, () => {});
      }

      const returnedRow =
        Array.isArray(updateRes.data) && updateRes.data.length > 0 ? updateRes.data[0] : null;
      const confirmed: StudentExamSession = returnedRow
        ? {
            ...mapSupabaseRowToSession(returnedRow),
            timeRemainingSeconds: restoredTimeSeconds,
            frozenRemainingSeconds: undefined,
            startedAt: timing.adjustedStartedAtIso,
            examEndTimeMs: timing.nextEndTimeMs,
            // Keep existing locally-loaded answers intact since monitor UPDATE intentionally omits answers_json
            answers:
              existingSession && Object.keys(existingSession.answers || {}).length > 0
                ? existingSession.answers
                : {},
          }
        : baseLocalSession;

      syncSingleSession(confirmed).catch(() => false);
      return { success: true, session: confirmed };
    } catch (err) {
      const exactError = err instanceof Error ? err.message : String(err);
      console.error('[Supabase] allowResumeExam network error:', exactError);
      return {
        success: false,
        session: baseLocalSession,
        error: exactError,
        isNetworkError: true,
      };
    }
  }

  await syncSingleSession(baseLocalSession).catch(() => false);
  return { success: true, session: baseLocalSession };
}

export interface ForcedLogoutPenaltyResult {
  success: boolean;
  session: StudentExamSession;
  autoSubmitted: boolean;
  logoutCount: number;
  penaltyMinutes: number;
  error?: string;
}

/**
 * 3B. RECORD FORCED LOGOUT DURING ACTIVE EXAM (OR DURING COOLDOWN)
 * - Increments `logout_count` +1 and logs to `cbt_violation_logs`.
 * - 1st logout -> 5 minutes cooldown (7 minutes if logged out during an active cooldown).
 * - 2nd logout -> 7 minutes cooldown.
 * - 3rd+ logout -> Immediate Auto-Submit (`status: 'completed'`) with latest answers saved to Supabase!
 */
export async function recordForcedLogoutToSupabase(params: {
  session: StudentExamSession;
  questions: Question[];
  exam: ExamSchedule;
  isDuringCooldown?: boolean;
}): Promise<ForcedLogoutPenaltyResult> {
  const { session, questions, exam, isDuringCooldown = false } = params;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nextLogoutCount = Math.max(0, Math.round(Number(session.logoutCount) || 0)) + 1;
  const penalty = calculateLogoutPenalty(nextLogoutCount, isDuringCooldown);
  const detId =
    session.nis && session.examId
      ? buildDeterministicSessionId(session.nis, session.examId)
      : session.id;

  const violationDescription = penalty.shouldAutoSubmit
    ? `Keluar akun (logout) ke-${nextLogoutCount} saat ujian berlangsung — Ujian dikumpulkan otomatis (Auto-Submit)`
    : isDuringCooldown
      ? `Keluar akun (logout) ke-${nextLogoutCount} di tengah masa tunggu sanksi — Sanksi dinaikkan menjadi ${penalty.penaltyMinutes} menit`
      : `Keluar akun (logout) ke-${nextLogoutCount} saat ujian berlangsung — Sanksi masa tunggu ${penalty.penaltyMinutes} menit`;

  const violationAction = penalty.shouldAutoSubmit
    ? `AUTO_SUBMIT_LOGOUT_${nextLogoutCount}`
    : isDuringCooldown
      ? `COOLDOWN_ESCAPE_LOGOUT_${penalty.penaltyMinutes}M`
      : `FORCED_LOGOUT_COOLDOWN_${penalty.penaltyMinutes}M`;

  // Always attempt audit log insert in Supabase
  if (isSupabaseConfigured && supabase) {
    await supabase
      .from('cbt_violation_logs')
      .insert({
        id: `logout-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        session_id: detId,
        student_id: session.studentId,
        student_name: session.studentName,
        nis: session.nis,
        class_name: session.className,
        exam_id: session.examId,
        exam_title: session.examTitle,
        violation_type: isDuringCooldown ? 'cooldown_escape' : 'forced_logout',
        description: violationDescription,
        violation_number: nextLogoutCount,
        action_taken: violationAction,
        created_at: nowIso,
      })
      .then(() => {}, () => {});
  }

  // Case 3rd+ logout -> Immediate Auto-Submit!
  if (penalty.shouldAutoSubmit) {
    const autoSubmitReason =
      'Auto-Submit: Mencapai batas 3x keluar akun (logout) saat ujian berlangsung';
    const sessionForSubmit: StudentExamSession = {
      ...session,
      id: detId,
      logoutCount: nextLogoutCount,
      unlockCooldownUntil: undefined,
      lockReason: autoSubmitReason,
      updatedAt: nowIso,
    };

    const submitRes = await submitExamToSupabase({
      session: sessionForSubmit,
      questions,
      exam,
      forcedStatus: 'completed',
      customLockReason: autoSubmitReason,
    });

    await syncSingleSession(submitRes.session).catch(() => false);
    return {
      success: submitRes.success || Boolean(submitRes.queuedOffline),
      session: submitRes.session,
      autoSubmitted: true,
      logoutCount: nextLogoutCount,
      penaltyMinutes: 0,
      error: submitRes.error,
    };
  }

  // Case 1st or 2nd logout -> Apply 5m or 7m cooldown penalty and save to Supabase
  const cooldownUntil = Math.max(
    session.unlockCooldownUntil || 0,
    nowMs + penalty.penaltySeconds * 1000
  );
  const cooldownReason = isDuringCooldown
    ? `Sanksi Logout ke-${nextLogoutCount} Saat Masa Tunggu (Tunggu ${penalty.penaltyMinutes} Menit)`
    : `Sanksi Logout ke-${nextLogoutCount} (Tunggu ${penalty.penaltyMinutes} Menit)`;

  const penalizedSession: StudentExamSession = {
    ...session,
    id: detId,
    status: session.isLocked ? 'locked' : 'in_progress',
    logoutCount: nextLogoutCount,
    unlockCooldownUntil: session.isLocked ? undefined : cooldownUntil,
    lockReason: session.isLocked ? session.lockReason : cooldownReason,
    isOnline: false,
    lastHeartbeat: nowMs,
    adminActionAt: nowMs,
    updatedAt: nowIso,
  };

  if (isSupabaseConfigured && supabase) {
    try {
      const row = mapSessionToSupabaseRow(penalizedSession, questions.length);
      const { data, error } = await upsertSessionRow(row);
      if (error) {
        const exactErr = formatSupabaseError(error);
        console.error('[Supabase] Forced logout penalty upsert failed:', exactErr);
        await syncSingleSession(penalizedSession).catch(() => false);
        return {
          success: false,
          session: penalizedSession,
          autoSubmitted: false,
          logoutCount: nextLogoutCount,
          penaltyMinutes: penalty.penaltyMinutes,
          error: exactErr,
        };
      }
      const confirmed = data
        ? mapSupabaseRowToSession(data as SupabaseExamSessionRow)
        : penalizedSession;
      syncSingleSession(confirmed).catch(() => false);
      return {
        success: true,
        session: confirmed,
        autoSubmitted: false,
        logoutCount: nextLogoutCount,
        penaltyMinutes: penalty.penaltyMinutes,
      };
    } catch (err) {
      const exactErr = err instanceof Error ? err.message : String(err);
      await syncSingleSession(penalizedSession).catch(() => false);
      return {
        success: false,
        session: penalizedSession,
        autoSubmitted: false,
        logoutCount: nextLogoutCount,
        penaltyMinutes: penalty.penaltyMinutes,
        error: exactErr,
      };
    }
  }

  await syncSingleSession(penalizedSession).catch(() => false);
  return {
    success: true,
    session: penalizedSession,
    autoSubmitted: false,
    logoutCount: nextLogoutCount,
    penaltyMinutes: penalty.penaltyMinutes,
  };
}

/**
 * 3C. ESCALATE COOLDOWN TO 7 MINUTES WHEN STUDENT LEAVES APP / SWITCHES TAB DURING COOLDOWN
 * - Escalates `unlock_cooldown_until` to `Date.now() + 7 * 60 * 1000` (420s) and saves to Supabase.
 * - Increments `violationsCount`; if student hits maxViolations (3) or logoutCount >= 3 during cooldown,
 *   auto-submits the exam immediately.
 */
export async function recordCooldownEscapeToSupabase(params: {
  session: StudentExamSession;
  questions: Question[];
  exam: ExamSchedule;
  reason: string;
  maxViolations?: number;
}): Promise<{
  success: boolean;
  session: StudentExamSession;
  autoSubmitted: boolean;
  reLocked: boolean;
  penaltyMinutes: number;
  error?: string;
}> {
  const { session, questions, exam, reason, maxViolations = 3 } = params;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nextViolations = (session.violationsCount || 0) + 1;
  const currentLogouts = Math.max(0, session.logoutCount || 0);
  const reachedMaxViolations = nextViolations >= maxViolations;
  const shouldAutoSubmit = currentLogouts >= 3 || (reachedMaxViolations && currentLogouts > 0);
  const shouldReLock = reachedMaxViolations && !shouldAutoSubmit;
  const detId =
    session.nis && session.examId
      ? buildDeterministicSessionId(session.nis, session.examId)
      : session.id;

  const logDescription = shouldAutoSubmit
    ? `PELANGGARAN SAAT MASA TUNGGU (${reason}) — Mencapai batas pelanggaran, ujian dikumpulkan otomatis (Auto-Submit)`
    : shouldReLock
      ? `PELANGGARAN SAAT MASA TUNGGU (${reason}) — Mencapai batas ${maxViolations}x pelanggaran, akun dikunci kembali`
      : `PELANGGARAN SAAT MASA TUNGGU (${reason}) — Waktu tunggu diperpanjang menjadi 7 menit`;

  const actionTaken = shouldAutoSubmit
    ? 'AUTO_SUBMIT_COOLDOWN_ESCAPE'
    : shouldReLock
      ? 'RE_LOCKED_COOLDOWN_ESCAPE'
      : 'COOLDOWN_ESCALATED_7M';

  if (isSupabaseConfigured && supabase) {
    await supabase
      .from('cbt_violation_logs')
      .insert({
        id: `cdesc-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
        session_id: detId,
        student_id: session.studentId,
        student_name: session.studentName,
        nis: session.nis,
        class_name: session.className,
        exam_id: session.examId,
        exam_title: session.examTitle,
        violation_type: 'cooldown_escape',
        description: logDescription,
        violation_number: nextViolations,
        action_taken: actionTaken,
        created_at: nowIso,
      })
      .then(() => {}, () => {});
  }

  // Case A: Forced-Logout cooldown reached max violations or 3x logout -> Auto-Submit
  if (shouldAutoSubmit) {
    const autoSubmitReason =
      `Auto-Submit: Mencapai batas pelanggaran saat masa tunggu sanksi (${reason})`;
    const submitRes = await submitExamToSupabase({
      session: {
        ...session,
        id: detId,
        violationsCount: nextViolations,
        unlockCooldownUntil: undefined,
        lockReason: autoSubmitReason,
        updatedAt: nowIso,
      },
      questions,
      exam,
      forcedStatus: 'completed',
      customLockReason: autoSubmitReason,
    });
    await syncSingleSession(submitRes.session).catch(() => false);
    return {
      success: submitRes.success || Boolean(submitRes.queuedOffline),
      session: submitRes.session,
      autoSubmitted: true,
      reLocked: false,
      penaltyMinutes: 0,
      error: submitRes.error,
    };
  }

  // Case B: Unlock cooldown reached max violations -> Re-Lock account (`is_locked = true`) & increment `lock_count`
  if (shouldReLock) {
    const nextLockCount = Math.max(0, session.lockCount || 0) + 1;
    const reLockReason = `Pemblokiran ke-${nextLockCount}: Mencapai batas ${maxViolations}x pelanggaran saat masa tunggu sanksi (${reason})`;
    const reLockedSession: StudentExamSession = {
      ...session,
      id: detId,
      status: 'locked',
      isLocked: true,
      violationsCount: nextViolations,
      lockCount: nextLockCount,
      unlockCooldownUntil: undefined,
      lockReason: reLockReason,
      isOnline: true,
      lastHeartbeat: nowMs,
      adminActionAt: nowMs,
      updatedAt: nowIso,
    };

    if (isSupabaseConfigured && supabase) {
      try {
        const row = mapSessionToSupabaseRow(reLockedSession, questions.length);
        const { data, error } = await upsertSessionRow(row);
        if (error) {
          await syncSingleSession(reLockedSession).catch(() => false);
          return {
            success: false,
            session: reLockedSession,
            autoSubmitted: false,
            reLocked: true,
            penaltyMinutes: 0,
            error: formatSupabaseError(error),
          };
        }
        const confirmed = data
          ? mapSupabaseRowToSession(data as SupabaseExamSessionRow)
          : reLockedSession;
        syncSingleSession(confirmed).catch(() => false);
        return {
          success: true,
          session: confirmed,
          autoSubmitted: false,
          reLocked: true,
          penaltyMinutes: 0,
        };
      } catch (err) {
        await syncSingleSession(reLockedSession).catch(() => false);
        return {
          success: false,
          session: reLockedSession,
          autoSubmitted: false,
          reLocked: true,
          penaltyMinutes: 0,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    await syncSingleSession(reLockedSession).catch(() => false);
    return {
      success: true,
      session: reLockedSession,
      autoSubmitted: false,
      reLocked: true,
      penaltyMinutes: 0,
    };
  }

  // Case C: Escalate / reset cooldown timer to 7 minutes (`Date.now() + 7 * 60 * 1000`)
  const escalatedUntil = Math.max(
    session.unlockCooldownUntil || 0,
    nowMs + 7 * 60 * 1000
  );
  const escalatedReason =
    currentLogouts > 0
      ? `Sanksi Logout ke-${currentLogouts} · Pelanggaran Masa Tunggu (Diperpanjang 7 Menit)`
      : 'Sanksi Pelanggaran Saat Masa Tunggu (Diperpanjang 7 Menit)';

  const escalatedSession: StudentExamSession = {
    ...session,
    id: detId,
    status: 'in_progress',
    isLocked: false,
    violationsCount: nextViolations,
    unlockCooldownUntil: escalatedUntil,
    lockReason: escalatedReason,
    isOnline: true,
    lastHeartbeat: nowMs,
    adminActionAt: nowMs,
    updatedAt: nowIso,
  };

  if (isSupabaseConfigured && supabase) {
    const row = mapSessionToSupabaseRow(escalatedSession, questions.length);
    try {
      const { data, error } = await upsertSessionRow(row, { useRetry: false });
      if (error) {
        const msg = formatSupabaseError(error);
        enqueuePendingSessionUpsert(row, escalatedSession.nis, escalatedSession.examId, msg);
        console.warn('[Supabase] Cooldown escalation queued silently:', msg);
        return {
          success: true,
          session: escalatedSession,
          autoSubmitted: false,
          reLocked: false,
          penaltyMinutes: 7,
        };
      }
      const confirmed = data
        ? mapSupabaseRowToSession(data as SupabaseExamSessionRow)
        : escalatedSession;
      return {
        success: true,
        session: confirmed,
        autoSubmitted: false,
        reLocked: false,
        penaltyMinutes: 7,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      enqueuePendingSessionUpsert(row, escalatedSession.nis, escalatedSession.examId, msg);
      console.warn('[Supabase] Cooldown escalation network error queued silently:', msg);
      return {
        success: true,
        session: escalatedSession,
        autoSubmitted: false,
        reLocked: false,
        penaltyMinutes: 7,
      };
    }
  }

  await syncSingleSession(escalatedSession).catch(() => false);
  return {
    success: true,
    session: escalatedSession,
    autoSubmitted: false,
    reLocked: false,
    penaltyMinutes: 7,
  };
}

/**
 * 4A. ULTRA-LIGHTWEIGHT PERIODIC PROGRESS SYNC (4-Minute + 0–30s Random Jitter on Student Devices)
 * Sends ONLY changed/essential progress columns without `.select()` echo.
 * On network / 429 / 503 failure, enqueues silently for 15-second background retry (ZERO red errors to students).
 */
export async function syncLightweightStudentProgressToSupabase(
  session: StudentExamSession,
  totalQuestions = 0
): Promise<SyncSessionResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      skipped: true,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  const compactRow = buildLightweightProgressRow(
    {
      ...session,
      updatedAt: new Date().toISOString(),
    },
    totalQuestions
  );
  try {
    const { error } = await upsertCompactSubmitRow(compactRow, { useRetry: false });
    if (error) {
      const exactMessage = formatSupabaseError(error);
      console.warn('[Supabase] Lightweight progress sync queued silently:', exactMessage);
      enqueuePendingSessionUpsert(compactRow, session.nis, session.examId, exactMessage);
      return {
        success: false,
        session,
        queuedOffline: true,
        isNetworkError: isNetworkFailureError(error),
        error: exactMessage,
      };
    }
    removePendingSessionUpsert(session.nis, session.examId);
    return { success: true, session };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.warn('[Supabase] Lightweight progress network error queued silently:', exactMessage);
    enqueuePendingSessionUpsert(compactRow, session.nis, session.examId, exactMessage);
    return {
      success: false,
      session,
      queuedOffline: true,
      isNetworkError: true,
      error: exactMessage,
    };
  }
}

/**
 * 4B. FULL SESSION SYNC (Used ONLY at crucial moments: Start Exam, Admin action)
 * On network / 429 / 503 failure, enqueues silently into the 15-second background queue.
 */
export async function syncSessionProgressWithDetails(
  session: StudentExamSession,
  totalQuestions = 0
): Promise<SyncSessionResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      skipped: true,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  const row = mapSessionToSupabaseRow(
    {
      ...session,
      updatedAt: new Date().toISOString(),
    },
    totalQuestions
  );
  try {
    const { data, error } = await upsertSessionRow(row, { useRetry: false });
    if (error) {
      const exactMessage = formatSupabaseError(error);
      console.warn('[Supabase] Session progress upsert queued silently:', exactMessage);
      enqueuePendingSessionUpsert(row, session.nis, session.examId, exactMessage);
      return {
        success: false,
        session,
        queuedOffline: true,
        isNetworkError: isNetworkFailureError(error),
        error: exactMessage,
      };
    }
    removePendingSessionUpsert(session.nis, session.examId);
    return {
      success: true,
      session: data ? mapSupabaseRowToSession(data as SupabaseExamSessionRow) : session,
    };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.warn('[Supabase] Network error syncing session queued silently:', exactMessage);
    enqueuePendingSessionUpsert(row, session.nis, session.examId, exactMessage);
    return {
      success: false,
      session,
      queuedOffline: true,
      isNetworkError: true,
      error: exactMessage,
    };
  }
}

export async function syncSessionProgressToSupabase(
  session: StudentExamSession,
  totalQuestions = 0
): Promise<boolean> {
  const res = await syncSessionProgressWithDetails(session, totalQuestions);
  return res.success || Boolean(res.skipped);
}

/**
 * Chunked batch session upsert for Mass Reset / Recalculation:
 * Processes 15 students per batch with a 500 ms pause between batches + automatic jittered retry
 * so mass operations never overload Supabase Free Tier connection pool (`Load failed`).
 */
export async function syncMultipleSessionsWithDetails(
  sessions: StudentExamSession[],
  options?: {
    batchSize?: number;
    batchDelayMs?: number;
    onBatchProgress?: (completed: number, total: number) => void;
  }
): Promise<SyncSessionResult> {
  if (!isSupabaseConfigured || !supabase || sessions.length === 0) {
    return {
      success: false,
      skipped: true,
      error: sessions.length === 0 ? undefined : (supabaseConfigError || 'Supabase belum dikonfigurasi.'),
    };
  }
  try {
    const client = supabase;
    const nowIso = new Date().toISOString();
    const batchSize = Math.max(1, options?.batchSize ?? 15);
    const batchDelayMs = Math.max(0, options?.batchDelayMs ?? 500);
    const allRows: Partial<SupabaseExamSessionRow>[] = sessions.map(s =>
      mapSessionToSupabaseRow({ ...s, updatedAt: nowIso })
    );

    let stripFloatingColumn = false;

    for (let i = 0; i < allRows.length; i += batchSize) {
      let chunkRows = allRows.slice(i, i + batchSize);
      if (stripFloatingColumn) {
        chunkRows = chunkRows.map(({ floating_window_count: _ignored, ...rest }) => {
          void _ignored;
          return rest;
        });
      }

      const res = await withNetworkRetry(async () => {
        let payload = chunkRows;
        let upsertRes = await client
          .from('cbt_exam_sessions')
          .upsert(payload, { onConflict: 'nis,exam_id' });

        if (isMissingFloatingColumnError(upsertRes.error)) {
          stripFloatingColumn = true;
          payload = payload.map(({ floating_window_count: _ignored, ...rest }) => {
            void _ignored;
            return rest;
          });
          upsertRes = await client
            .from('cbt_exam_sessions')
            .upsert(payload, { onConflict: 'nis,exam_id' });
        }

        if (
          upsertRes.error &&
          (upsertRes.error.code === '42P10' || upsertRes.error.message?.includes('ON CONFLICT'))
        ) {
          upsertRes = await client
            .from('cbt_exam_sessions')
            .upsert(payload, { onConflict: 'id' });
        }

        return upsertRes;
      }, 4);

      if (res.error) {
        const exactMessage = formatSupabaseError(res.error);
        console.warn('[Supabase] Batch sessions upsert error:', exactMessage);
        return { success: false, error: exactMessage };
      }

      const completed = Math.min(allRows.length, i + chunkRows.length);
      options?.onBatchProgress?.(completed, allRows.length);

      if (i + batchSize < allRows.length && batchDelayMs > 0) {
        await waitMs(batchDelayMs);
      }
    }

    return { success: true };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.warn('[Supabase] Batch sessions network error:', exactMessage);
    return { success: false, error: exactMessage };
  }
}

export async function syncMultipleSessionsToSupabase(sessions: StudentExamSession[]): Promise<boolean> {
  const res = await syncMultipleSessionsWithDetails(sessions);
  return res.success || Boolean(res.skipped);
}

/**
 * 5. DIRECT QUERIES FOR STUDENT & OPERATOR (SUPABASE SINGLE SOURCE OF TRUTH)
 */
export interface FetchStudentSessionStatusResult {
  found: boolean;
  session: StudentExamSession | null;
  error?: string;
}

export async function fetchStudentSessionStatusFromSupabase(
  nis: string,
  examId: string
): Promise<FetchStudentSessionStatusResult> {
  const cleanNis = (nis || '').trim();
  const cleanExamId = (examId || '').trim();
  if (!isSupabaseConfigured || !supabase || !cleanNis) {
    return {
      found: false,
      session: null,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }

  try {
    const client = supabase;
    const runSelectByNis = async (): Promise<{
      data: SupabaseExamSessionRow[] | null;
      error: { code?: string; message: string } | null;
    }> => {
      const firstRes = await client
        .from('cbt_exam_sessions')
        .select(getSessionSelectColumns(true))
        .or(`nis.eq.${cleanNis},student_nis.eq.${cleanNis}`)
        .eq('exam_id', cleanExamId)
        .order('updated_at', { ascending: false })
        .limit(1);

      if (isMissingFloatingColumnError(firstRes.error)) {
        floatingWindowColumnUnavailable = true;
        const fallbackRes = await client
          .from('cbt_exam_sessions')
          .select(SESSION_FULL_COLUMNS_BASE as string)
          .or(`nis.eq.${cleanNis},student_nis.eq.${cleanNis}`)
          .eq('exam_id', cleanExamId)
          .order('updated_at', { ascending: false })
          .limit(1);
        return {
          data: fallbackRes.data as unknown as SupabaseExamSessionRow[] | null,
          error: fallbackRes.error,
        };
      }
      return {
        data: firstRes.data as unknown as SupabaseExamSessionRow[] | null,
        error: firstRes.error,
      };
    };

    const { data, error } = await withNetworkRetry(runSelectByNis, 1);

    if (error) {
      console.warn('[Supabase] fetchStudentSessionStatus failed:', error.message);
      return { found: false, session: null, error: error.message };
    }

    if (data && data.length > 0) {
      return {
        found: true,
        session: mapSupabaseRowToSession(data[0]),
      };
    }

    // Fallback query by deterministic composite ID (current `${nis}_${examId}` & legacy `sess-${nis}-${examId}`)
    const detId = buildDeterministicSessionId(cleanNis, cleanExamId);
    const legacyDetId = `sess-${cleanNis}-${cleanExamId}`;
    const byId = await withNetworkRetry(async (): Promise<{
      data: SupabaseExamSessionRow[] | null;
      error: { code?: string; message: string } | null;
    }> => {
      const firstRes = await client
        .from('cbt_exam_sessions')
        .select(getSessionSelectColumns(true))
        .in('id', [detId, legacyDetId])
        .order('updated_at', { ascending: false })
        .limit(1);

      if (isMissingFloatingColumnError(firstRes.error)) {
        floatingWindowColumnUnavailable = true;
        const fallbackRes = await client
          .from('cbt_exam_sessions')
          .select(SESSION_FULL_COLUMNS_BASE as string)
          .in('id', [detId, legacyDetId])
          .order('updated_at', { ascending: false })
          .limit(1);
        return {
          data: fallbackRes.data as unknown as SupabaseExamSessionRow[] | null,
          error: fallbackRes.error,
        };
      }
      return {
        data: firstRes.data as unknown as SupabaseExamSessionRow[] | null,
        error: firstRes.error,
      };
    }, 1);

    if (byId.error) {
      return { found: false, session: null, error: byId.error.message };
    }

    if (byId.data && byId.data.length > 0) {
      return {
        found: true,
        session: mapSupabaseRowToSession(byId.data[0]),
      };
    }

    return { found: false, session: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[Supabase] fetchStudentSessionStatus network error:', msg);
    return { found: false, session: null, error: msg };
  }
}

export async function fetchStudentSessionFromSupabase(
  nis: string,
  examId: string
): Promise<StudentExamSession | null> {
  const res = await fetchStudentSessionStatusFromSupabase(nis, examId);
  return res.session;
}

/**
 * Fetches ALL exam sessions belonging to a specific student NIS across every `exam_id`
 * using explicit column projection (never `SELECT *`).
 */
export async function fetchAllStudentSessionsFromSupabase(
  nis: string
): Promise<FetchExamResultsWithStatus> {
  const cleanNis = (nis || '').trim();
  if (!isSupabaseConfigured || !supabase || !cleanNis) {
    return {
      sessions: null,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  try {
    const client = supabase;
    const { data, error } = await withNetworkRetry(async (): Promise<{
      data: SupabaseExamSessionRow[] | null;
      error: { code?: string; message: string; details?: string; hint?: string } | null;
    }> => {
      const firstRes = await client
        .from('cbt_exam_sessions')
        .select(getSessionSelectColumns(true))
        .or(`nis.eq.${cleanNis},student_nis.eq.${cleanNis}`)
        .order('updated_at', { ascending: false });

      if (isMissingFloatingColumnError(firstRes.error)) {
        floatingWindowColumnUnavailable = true;
        const fallbackRes = await client
          .from('cbt_exam_sessions')
          .select(SESSION_FULL_COLUMNS_BASE as string)
          .or(`nis.eq.${cleanNis},student_nis.eq.${cleanNis}`)
          .order('updated_at', { ascending: false });
        return {
          data: fallbackRes.data as unknown as SupabaseExamSessionRow[] | null,
          error: fallbackRes.error,
        };
      }
      return {
        data: firstRes.data as unknown as SupabaseExamSessionRow[] | null,
        error: firstRes.error,
      };
    }, 1);

    if (error) {
      const exactMessage = formatSupabaseError(error);
      console.warn('[Supabase] fetchAllStudentSessions failed:', exactMessage);
      return { sessions: null, error: exactMessage };
    }
    return {
      sessions: (data || []).map(row => mapSupabaseRowToSession(row)),
    };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.warn('[Supabase] fetchAllStudentSessions network error:', exactMessage);
    return { sessions: null, error: exactMessage };
  }
}

/**
 * Fetches all exam sessions for Operator/Guru dashboard using explicit column projection.
 * Defaults to `includeAnswers: false` (EXCLUDES heavy `answers_json` JSONB column) so
 * Operator monitoring & Rekap Nilai refreshes cut Database Egress by ~90%.
 * Pass `{ includeAnswers: true }` strictly when Guru opens Essay Grading or Operator runs Score Recalculation.
 */
export async function fetchExamResultsWithStatusFromSupabase(options?: {
  includeAnswers?: boolean;
}): Promise<FetchExamResultsWithStatus> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      sessions: null,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  const includeAnswers = Boolean(options?.includeAnswers);
  try {
    const client = supabase;
    const { data, error } = await withNetworkRetry(async (): Promise<{
      data: SupabaseExamSessionRow[] | null;
      error: { code?: string; message: string; details?: string; hint?: string } | null;
    }> => {
      const firstRes = await client
        .from('cbt_exam_sessions')
        .select(getSessionSelectColumns(includeAnswers))
        .order('updated_at', { ascending: false });

      if (isMissingFloatingColumnError(firstRes.error)) {
        floatingWindowColumnUnavailable = true;
        const fallbackCols: string = includeAnswers
          ? SESSION_FULL_COLUMNS_BASE
          : SESSION_MONITOR_COLUMNS_BASE;
        const fallbackRes = await client
          .from('cbt_exam_sessions')
          .select(fallbackCols)
          .order('updated_at', { ascending: false });
        return {
          data: fallbackRes.data as unknown as SupabaseExamSessionRow[] | null,
          error: fallbackRes.error,
        };
      }
      return {
        data: firstRes.data as unknown as SupabaseExamSessionRow[] | null,
        error: firstRes.error,
      };
    }, 1);

    if (error) {
      const exactMessage = formatSupabaseError(error);
      console.warn('[Supabase] fetchExamResults failed:', exactMessage);
      return { sessions: null, error: exactMessage };
    }
    return {
      sessions: (data || []).map(row => mapSupabaseRowToSession(row)),
    };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.warn('[Supabase] fetchExamResults network error:', exactMessage);
    return { sessions: null, error: exactMessage };
  }
}

export async function fetchExamResultsFromSupabase(options?: {
  includeAnswers?: boolean;
}): Promise<StudentExamSession[] | null> {
  const res = await fetchExamResultsWithStatusFromSupabase(options);
  return res.sessions;
}

export async function fetchViolationLogsWithStatusFromSupabase(
  limitCount = 50
): Promise<FetchViolationLogsWithStatus> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      logs: null,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  try {
    const client = supabase;
    const { data, error } = await withNetworkRetry(
      async () =>
        client
          .from('cbt_violation_logs')
          .select(VIOLATION_LOG_COLUMNS)
          .order('created_at', { ascending: false })
          .limit(limitCount),
      1
    );

    if (error) {
      const exactMessage = formatSupabaseError(error);
      console.warn('[Supabase] fetchViolationLogs failed:', exactMessage);
      return { logs: null, error: exactMessage };
    }
    return {
      logs: (data || []).map(row => mapSupabaseViolationRow(row as unknown as SupabaseViolationLogRow)),
    };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.warn('[Supabase] fetchViolationLogs network error:', exactMessage);
    return { logs: null, error: exactMessage };
  }
}

export async function fetchViolationLogsFromSupabase(limitCount = 50): Promise<ExamViolationLog[] | null> {
  const res = await fetchViolationLogsWithStatusFromSupabase(limitCount);
  return res.logs;
}

/**
 * Merges student answers from Supabase and localStorage backup per question ID,
 * keeping the union of all answered questions and selecting the newer `updatedAt`
 * entry when both contain the same question.
 */
export function mergeExamAnswers(
  remoteAnswers?: StudentExamSession['answers'],
  localAnswers?: StudentExamSession['answers']
): StudentExamSession['answers'] {
  const merged: StudentExamSession['answers'] = { ...(remoteAnswers || {}) };
  if (!localAnswers || typeof localAnswers !== 'object') {
    return merged;
  }

  Object.entries(localAnswers).forEach(([qId, localAns]) => {
    if (!localAns) return;
    const remoteAns = merged[qId];
    if (!remoteAns) {
      merged[qId] = localAns;
      return;
    }
    const localTs = Number(localAns.updatedAt || 0);
    const remoteTs = Number(remoteAns.updatedAt || 0);
    const localHasValue =
      localAns.answer !== '' &&
      localAns.answer !== undefined &&
      (!Array.isArray(localAns.answer) || localAns.answer.length > 0);
    const remoteHasValue =
      remoteAns.answer !== '' &&
      remoteAns.answer !== undefined &&
      (!Array.isArray(remoteAns.answer) || remoteAns.answer.length > 0);

    if (localTs > remoteTs || (localHasValue && !remoteHasValue)) {
      merged[qId] = localAns;
    }
  });

  return merged;
}

export interface MergedActiveStudentSessionResult {
  session: StudentExamSession;
  unlockedOrReset: boolean;
  resumedByOperator?: boolean;
  isRemoteReset: boolean;
  isRemoteDone: boolean;
  needsRemoteBackfill: boolean;
}

/**
 * Authoritatively reconciles an active student's session between Supabase (SSoT)
 * and localStorage backup (especially after browser refresh):
 * - Operator actions (Reset, Buka Kunci, Izinkan Lanjutkan Ujian, Paksa Kumpul, Tambah Waktu) ALWAYS win.
 * - Completed / submitted status in Supabase ALWAYS wins (unless Operator reopened it to `in_progress`).
 * - During active/locked exams without Operator unlock, preserves all answers
 *   (per-question union), current_question_index, tighter remaining timer,
 *   and max(violation_count) so refresh NEVER resets violations or drops answers.
 */
export function mergeActiveStudentSessionWithRemote(params: {
  local: StudentExamSession;
  remote: StudentExamSession;
  defaultDurationSec: number;
}): MergedActiveStudentSessionResult {
  const { local, remote, defaultDurationSec } = params;

  const isLocalLocked = Boolean(local.isLocked || local.status === 'locked');
  const isLocalDone = isSessionCompleted(local.status);
  const isRemoteUnlocked = !remote.isLocked && remote.status !== 'locked';
  const isRemoteReset = remote.status === 'not_started' && !remote.isLocked;
  const isRemoteDone = isSessionCompleted(remote.status);
  const isOperatorResumedFromDone = isLocalDone && remote.status === 'in_progress' && !remote.isLocked;
  const isOperatorResumed =
    isOperatorResumedFromDone ||
    (isLocalLocked && remote.status === 'in_progress' && !remote.isLocked);
  const isAdminIntervention = Boolean(
    remote.adminActionAt && remote.adminActionAt !== local.adminActionAt
  );

  const unlockedOrReset =
    isOperatorResumed ||
    (isLocalLocked && isRemoteUnlocked) ||
    (local.status !== 'not_started' && isRemoteReset) ||
    (local.violationsCount > 0 && remote.violationsCount === 0 && isRemoteUnlocked && Boolean(remote.adminActionAt)) ||
    isAdminIntervention;

  // 1. Operator reset exam -> clean state (including lock_count, logout_count & unlock_cooldown_until)
  if (isRemoteReset) {
    return {
      session: {
        ...remote,
        isLocked: false,
        lockReason: undefined,
        lockCount: 0,
        logoutCount: 0,
        floatingWindowCount: 0,
        unlockCooldownUntil: undefined,
        violationsCount: 0,
        answers: remote.answers || {},
        currentQuestionIndex: 0,
        timeRemainingSeconds: remote.timeRemainingSeconds || defaultDurationSec,
      },
      unlockedOrReset: true,
      resumedByOperator: false,
      isRemoteReset: true,
      isRemoteDone: false,
      needsRemoteBackfill: false,
    };
  }

  // 2. Exam already completed / force-submitted in Supabase -> authoritative done state
  if (isRemoteDone) {
    return {
      session: remote,
      unlockedOrReset,
      resumedByOperator: false,
      isRemoteReset: false,
      isRemoteDone: true,
      needsRemoteBackfill: false,
    };
  }

  const mergedAnswers = mergeExamAnswers(remote.answers, local.answers);
  const remoteUpdatedMs = remote.updatedAt ? Date.parse(remote.updatedAt) : remote.lastHeartbeat || 0;
  const localUpdatedMs = local.updatedAt ? Date.parse(local.updatedAt) : local.lastHeartbeat || 0;
  const localIsNewer = !isOperatorResumed && localUpdatedMs > remoteUpdatedMs;

  const mergedQuestionIndex = localIsNewer
    ? Math.max(0, local.currentQuestionIndex ?? remote.currentQuestionIndex ?? 0)
    : Math.max(0, remote.currentQuestionIndex ?? local.currentQuestionIndex ?? 0);

  const operatorAddedTime = (remote.extraTimeMinutes || 0) > (local.extraTimeMinutes || 0);
  const isRemoteRestoredByAdmin =
    isOperatorResumed ||
    operatorAddedTime ||
    (isAdminIntervention && remote.status === 'in_progress' && !remote.isLocked);
  let mergedTimeRemaining: number;
  if (isRemoteRestoredByAdmin) {
    // Always restore the exact frozen/preserved remaining seconds from Supabase (never subtract wait time!)
    mergedTimeRemaining =
      (typeof remote.frozenRemainingSeconds === 'number' && remote.frozenRemainingSeconds > 0
        ? remote.frozenRemainingSeconds
        : null) ??
      (remote.timeRemainingSeconds > 0 ? remote.timeRemainingSeconds : null) ??
      (typeof local.frozenRemainingSeconds === 'number' && local.frozenRemainingSeconds > 0
        ? local.frozenRemainingSeconds
        : null) ??
      (local.timeRemainingSeconds > 0 ? local.timeRemainingSeconds : defaultDurationSec);
  } else if (remote.isLocked || remote.status === 'locked') {
    mergedTimeRemaining =
      (typeof remote.frozenRemainingSeconds === 'number' && remote.frozenRemainingSeconds > 0
        ? remote.frozenRemainingSeconds
        : null) ??
      (remote.timeRemainingSeconds > 0 ? remote.timeRemainingSeconds : null) ??
      (local.frozenRemainingSeconds ?? local.timeRemainingSeconds) ??
      defaultDurationSec;
  } else if (remote.timeRemainingSeconds > 0 && local.timeRemainingSeconds > 0) {
    mergedTimeRemaining = Math.min(remote.timeRemainingSeconds, local.timeRemainingSeconds);
  } else {
    mergedTimeRemaining = remote.timeRemainingSeconds || local.timeRemainingSeconds || defaultDurationSec;
  }

  const mergedLogoutCount = Math.max(remote.logoutCount || 0, local.logoutCount || 0);
  const mergedFloatingCount = Math.max(
    remote.floatingWindowCount || 0,
    local.floatingWindowCount || 0
  );

  // 3. Operator explicitly unlocked / allowed resume / cleared violations -> Supabase authoritative state wins
  if (unlockedOrReset) {
    const isFullOperatorResume =
      isOperatorResumed ||
      (isAdminIntervention &&
        remote.status === 'in_progress' &&
        !remote.isLocked &&
        (remote.violationsCount || 0) === 0 &&
        !remote.unlockCooldownUntil);

    const unlockedSession: StudentExamSession = {
      ...remote,
      isLocked: Boolean(remote.isLocked),
      lockReason: remote.isLocked ? remote.lockReason : (remote.unlockCooldownUntil ? remote.lockReason : undefined),
      lockCount: isFullOperatorResume ? (remote.lockCount || 0) : Math.max(remote.lockCount || 0, local.lockCount || 0),
      logoutCount: isFullOperatorResume ? (remote.logoutCount || 0) : mergedLogoutCount,
      floatingWindowCount: remote.floatingWindowCount || 0,
      unlockCooldownUntil: remote.isLocked ? undefined : (remote.unlockCooldownUntil ?? undefined),
      violationsCount: remote.violationsCount || 0,
      submittedAt: undefined,
      status: remote.isLocked ? 'locked' : remote.status,
      answers: mergedAnswers,
      currentQuestionIndex: mergedQuestionIndex,
      timeRemainingSeconds: mergedTimeRemaining,
      frozenRemainingSeconds: remote.isLocked ? mergedTimeRemaining : undefined,
    };
    const needsBackfill = countAnsweredQuestions(mergedAnswers) > countAnsweredQuestions(remote.answers);
    return {
      session: unlockedSession,
      unlockedOrReset: true,
      resumedByOperator: isFullOperatorResume,
      isRemoteReset: false,
      isRemoteDone: false,
      needsRemoteBackfill: needsBackfill,
    };
  }

  // 4. Normal refresh / active session reconciliation -> never reset violations, lock_count, logout_count, cooldown, or answers
  const mergedViolations = Math.max(remote.violationsCount || 0, local.violationsCount || 0);
  const mergedLocked = Boolean(
    remote.isLocked || remote.status === 'locked' || local.isLocked || local.status === 'locked'
  );
  const mergedLockCount = Math.max(remote.lockCount || 0, local.lockCount || 0);
  const mergedCooldownUntil = mergedLocked
    ? undefined
    : Math.max(remote.unlockCooldownUntil || 0, local.unlockCooldownUntil || 0) || undefined;
  const mergedStatus: StudentExamStatus = mergedLocked
    ? 'locked'
    : remote.status === 'in_progress' || local.status === 'in_progress'
      ? 'in_progress'
      : remote.status;

  const mergedSession: StudentExamSession = {
    ...remote,
    status: mergedStatus,
    isLocked: mergedLocked,
    lockReason: mergedLocked
      ? (remote.lockReason || local.lockReason)
      : mergedCooldownUntil
        ? (remote.lockReason || local.lockReason)
        : undefined,
    lockCount: mergedLockCount,
    logoutCount: mergedLogoutCount,
    floatingWindowCount: mergedFloatingCount,
    unlockCooldownUntil: mergedCooldownUntil,
    violationsCount: mergedViolations,
    answers: mergedAnswers,
    currentQuestionIndex: mergedQuestionIndex,
    timeRemainingSeconds: mergedTimeRemaining,
    scorePg: localIsNewer && local.scorePg > remote.scorePg ? local.scorePg : remote.scorePg,
    finalScore: localIsNewer && local.finalScore > remote.finalScore ? local.finalScore : remote.finalScore,
    isPassed: localIsNewer && local.finalScore > remote.finalScore ? local.isPassed : remote.isPassed,
    startedAt: remote.startedAt || local.startedAt,
    isOnline: !mergedLocked,
    lastHeartbeat: Math.max(remote.lastHeartbeat || 0, local.lastHeartbeat || 0, Date.now()),
  };

  const needsRemoteBackfill =
    countAnsweredQuestions(mergedAnswers) > countAnsweredQuestions(remote.answers) ||
    mergedViolations > (remote.violationsCount || 0) ||
    mergedFloatingCount > (remote.floatingWindowCount || 0) ||
    mergedLockCount > (remote.lockCount || 0) ||
    mergedLogoutCount > (remote.logoutCount || 0) ||
    (mergedCooldownUntil || 0) > (remote.unlockCooldownUntil || 0) ||
    mergedLocked !== Boolean(remote.isLocked) ||
    mergedStatus !== remote.status ||
    mergedQuestionIndex !== (remote.currentQuestionIndex || 0) ||
    mergedTimeRemaining < (remote.timeRemainingSeconds || 0);

  return {
    session: mergedSession,
    unlockedOrReset: false,
    isRemoteReset: false,
    isRemoteDone: false,
    needsRemoteBackfill,
  };
}

/**
 * Reconciles authoritative Supabase session rows with the official 93-student roster
 * by matching on `(nis / student_nis, examId)` (and fallback `studentId`).
 * Also preserves any extra active/completed Supabase rows not in the local roster.
 */
export function reconcileSessionsWithStudents(
  students: Student[],
  remoteSessions: StudentExamSession[],
  defaultExam: ExamSchedule,
  existingLocalSessions: StudentExamSession[] = [],
  options?: { isFullSnapshot?: boolean }
): StudentExamSession[] {
  const byNisAndExam = new Map<string, StudentExamSession>();

  const scoreFreshness = (s: StudentExamSession) =>
    (s.updatedAt ? Date.parse(s.updatedAt) : 0) || s.lastHeartbeat || 0;

  const existingByKey = new Map<string, StudentExamSession>();
  existingLocalSessions.forEach(s => {
    const key = `${(s.nis || s.studentId).trim()}__${s.examId}`;
    existingByKey.set(key, s);
    if (!options?.isFullSnapshot) {
      byNisAndExam.set(key, s);
    }
  });

  remoteSessions.forEach(remote => {
    const cleanRemoteNis = (remote.nis || '').trim();
    const matchedStudent = students.find(
      st => (cleanRemoteNis && st.nis.trim() === cleanRemoteNis) || st.id === remote.studentId
    );
    const normalizedNis = (matchedStudent?.nis || cleanRemoteNis).trim();
    const normalizedStudentId = matchedStudent?.id || remote.studentId;
    const key = `${normalizedNis || normalizedStudentId}__${remote.examId}`;
    const existingLocal = existingByKey.get(key);
    const remoteHasAnswers = Object.keys(remote.answers || {}).length > 0;
    const shouldPreserveLocalAnswers =
      !remoteHasAnswers &&
      remote.status !== 'not_started' &&
      (remote.answeredCount || 0) > 0 &&
      Boolean(existingLocal && Object.keys(existingLocal.answers || {}).length > 0);

    const normalized: StudentExamSession = {
      ...remote,
      nis: normalizedNis,
      studentId: normalizedStudentId,
      studentName: matchedStudent?.name || remote.studentName,
      classId: matchedStudent?.classId || remote.classId,
      className: matchedStudent?.className || remote.className,
      answers: shouldPreserveLocalAnswers && existingLocal ? existingLocal.answers : remote.answers,
    };
    byNisAndExam.set(key, normalized);
  });

  const allSessions = Array.from(byNisAndExam.values());
  const isUntouchedPlaceholder = (s: StudentExamSession) =>
    s.status === 'not_started' &&
    !s.isOnline &&
    !s.isLocked &&
    s.violationsCount === 0 &&
    s.finalScore === 0 &&
    countAnsweredQuestions(s.answers) === 0 &&
    (s.answeredCount || 0) === 0;

  const finalList: StudentExamSession[] = [];
  const matchedKeys = new Set<string>();

  students.forEach(std => {
    const cleanStdNis = std.nis.trim();
    const studentRows = allSessions
      .filter(s => (s.nis && s.nis.trim() === cleanStdNis) || s.studentId === std.id)
      .sort((a, b) => scoreFreshness(b) - scoreFreshness(a));

    studentRows.forEach(r => matchedKeys.add(`${(r.nis || r.studentId).trim()}__${r.examId}`));

    const activeOrDoneRows = studentRows.filter(s => !isUntouchedPlaceholder(s));

    if (activeOrDoneRows.length > 0) {
      activeOrDoneRows.forEach(row => finalList.push(row));
    } else if (studentRows.length > 0) {
      finalList.push(studentRows[0]);
    } else {
      finalList.push({
        id: buildDeterministicSessionId(std.nis, defaultExam.id),
        studentId: std.id,
        studentName: std.name,
        nis: std.nis,
        classId: std.classId,
        className: std.className,
        examId: defaultExam.id,
        examTitle: defaultExam.title,
        status: 'not_started',
        timeRemainingSeconds: (defaultExam.durationMinutes || 90) * 60,
        violationsCount: 0,
        isLocked: false,
        extraTimeMinutes: 0,
        deviceInfo: '-',
        deviceSessionId: undefined,
        currentQuestionIndex: 0,
        isOnline: false,
        lastHeartbeat: 0,
        answers: {},
        scorePg: 0,
        scoreEssay: 0,
        finalScore: 0,
        isPassed: false,
      });
    }
  });

  // Keep any active/completed remote rows that did not match the static student array
  allSessions.forEach(s => {
    const key = `${(s.nis || s.studentId).trim()}__${s.examId}`;
    if (!matchedKeys.has(key) && !isUntouchedPlaceholder(s)) {
      finalList.push(s);
    }
  });

  return finalList;
}

/**
 * ============================================================================
 * 6. EXAM SCHEDULES (public.cbt_exam_schedules) — CACHED ULTRA-LOW TRAFFIC MODE
 * (All Supabase Realtime WebSocket channels removed to eliminate quota burn)
 * ============================================================================
 */
export interface SupabaseExamScheduleRow {
  id: string;
  exam_title: string;
  subject_id: string;
  subject_name: string;
  class_ids?: string[] | string | null;
  class_names?: string[] | string | null;
  scheduled_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  kkm?: number | null;
  token?: string | null;
  shuffle_salt?: string | null;
  token_required?: boolean | null;
  is_active?: boolean | null;
  status?: string | null;
  randomize_questions?: boolean | null;
  randomize_options?: boolean | null;
  question_bank_id?: string | null;
  total_questions?: number | null;
  updated_at?: string | null;
}

export interface FetchExamSchedulesResult {
  schedules: ExamSchedule[] | null;
  error?: string;
}

export interface ExamScheduleMutationResult {
  success: boolean;
  schedule?: ExamSchedule;
  error?: string;
  skipped?: boolean;
}

const CLASS_NAME_TO_ID_MAP: Record<string, string> = {
  'VII': 'cls-1',
  '7': 'cls-1',
  'VIII-A': 'cls-8a',
  '8A': 'cls-8a',
  '8-A': 'cls-8a',
  'VIII-B': 'cls-8b',
  '8B': 'cls-8b',
  '8-B': 'cls-8b',
  'IX': 'cls-9',
  '9': 'cls-9',
};

const CLASS_ID_TO_NAME_MAP: Record<string, string> = {
  'cls-1': 'VII',
  'cls-8a': 'VIII-A',
  'cls-8b': 'VIII-B',
  'cls-9': 'IX',
};

function parseStringArrayField(raw?: string[] | string | null): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map(v => String(v || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map(v => String(v || '').trim()).filter(Boolean);
        }
      } catch {
        // fallback to comma split
      }
    }
    return trimmed
      .replace(/^\{|\}$/g, '')
      .split(',')
      .map(v => v.replace(/^"|"$/g, '').trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeDateYmd(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsedMs = Date.parse(trimmed);
  if (!Number.isNaN(parsedMs)) {
    const d = new Date(parsedMs);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return trimmed;
}

function normalizeTimeHm(raw?: string | null, fallback = '07:30'): string {
  if (!raw) return fallback;
  const trimmed = String(raw).trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    return `${match[1].padStart(2, '0')}:${match[2]}`;
  }
  return fallback;
}

function normalizeExamStatus(rawStatus?: string | null, isActive?: boolean | null): ExamSchedule['status'] {
  const s = (rawStatus || '').toLowerCase().trim();
  if (s === 'finished' || s === 'selesai') return 'finished';
  if (isActive === false) return 'draft';
  if (s === 'draft') return 'draft';
  if (s === 'scheduled' || s === 'terjadwal') return 'scheduled';
  return 'ongoing';
}

/**
 * Deduplicates exam schedules strictly by `id` (keeping the newest `updatedAt`)
 * and removes exact-duplicate rows sharing identical `(subjectId + classIds + date + startTime + endTime + title)`.
 */
export function deduplicateExamSchedules(schedules: ExamSchedule[]): ExamSchedule[] {
  if (!Array.isArray(schedules) || schedules.length === 0) return [];

  const toUpdatedMs = (ex: ExamSchedule): number => {
    const ms = ex.updatedAt ? Date.parse(ex.updatedAt) : 0;
    return Number.isFinite(ms) ? ms : 0;
  };

  const isBetterCandidate = (incoming: ExamSchedule, existing: ExamSchedule): boolean => {
    const incomingToken = normalizeScheduleToken(incoming.token);
    const existingToken = normalizeScheduleToken(existing.token);
    if (incomingToken && !existingToken) return true;
    if (!incomingToken && existingToken) return false;
    return toUpdatedMs(incoming) > toUpdatedMs(existing);
  };

  // Pass 1: strict deduplication by `id`
  const byId = new Map<string, ExamSchedule>();
  for (const item of schedules) {
    if (!item || !item.id) continue;
    const cleanId = String(item.id).trim();
    if (!cleanId) continue;
    const existing = byId.get(cleanId);
    if (!existing || isBetterCandidate(item, existing)) {
      byId.set(cleanId, { ...item, id: cleanId });
    }
  }

  // Pass 2: deduplicate exact duplicate schedule definitions created by legacy merges
  const bySignature = new Map<string, ExamSchedule>();
  for (const item of byId.values()) {
    const classSig = [...(item.targetClassIds || [])]
      .map(c => String(c || '').trim().toLowerCase())
      .filter(Boolean)
      .sort()
      .join(',');
    const sig = [
      String(item.subjectId || '').trim().toLowerCase(),
      String(item.title || '').trim().toLowerCase(),
      classSig,
      normalizeDateYmd(item.date),
      normalizeTimeHm(item.startTime, '07:30'),
      normalizeTimeHm(item.endTime, '09:30'),
    ].join('|');

    const existing = bySignature.get(sig);
    if (!existing || isBetterCandidate(item, existing)) {
      bySignature.set(sig, item);
    }
  }

  return Array.from(bySignature.values());
}

export function mapExamScheduleToSupabaseRow(
  exam: ExamSchedule,
  options?: { omitShuffleSaltColumn?: boolean }
): SupabaseExamScheduleRow {
  const isActive =
    typeof exam.isActive === 'boolean'
      ? exam.isActive
      : exam.status !== 'draft' && exam.status !== 'finished';

  const classIds =
    Array.isArray(exam.targetClassIds) && exam.targetClassIds.length > 0
      ? exam.targetClassIds
      : ['cls-1', 'cls-8a', 'cls-8b', 'cls-9'];

  const classNames =
    Array.isArray(exam.targetClassNames) && exam.targetClassNames.length > 0
      ? exam.targetClassNames
      : classIds.map(id => CLASS_ID_TO_NAME_MAP[id] || id);

  const cleanSalt = (exam.shuffleSalt || '').trim();
  // Always persist a clean 6-character uppercase alphanumeric exam token (never overwrite with SALT:...)
  const cleanToken = normalizeScheduleToken(exam.token) || generateScheduleToken();

  const row: SupabaseExamScheduleRow = {
    id: (exam.id || `ex-${Date.now()}`).trim(),
    exam_title: (exam.title || '').trim(),
    subject_id: (exam.subjectId || '').trim(),
    subject_name: (exam.subjectName || '').trim(),
    class_ids: classIds,
    class_names: classNames,
    scheduled_date: normalizeDateYmd(exam.date),
    start_time: normalizeTimeHm(exam.startTime, '07:30'),
    end_time: normalizeTimeHm(exam.endTime, '09:30'),
    duration_minutes: Math.max(5, Math.round(Number(exam.durationMinutes) || 90)),
    kkm: Math.max(0, Math.min(100, Math.round(Number(exam.kkm) || 75))),
    token: cleanToken,
    token_required: true,
    is_active: isActive,
    status: exam.status || (isActive ? 'ongoing' : 'draft'),
    randomize_questions: exam.randomizeQuestions !== false,
    randomize_options: exam.randomizeOptions !== false,
    question_bank_id: exam.questionBankId || `qbank-${exam.subjectId || 'mat'}`,
    total_questions: Math.max(0, Math.round(Number(exam.totalQuestions) || 0)),
    updated_at: new Date().toISOString(),
  };

  if (!options?.omitShuffleSaltColumn && !shuffleSaltColumnUnavailable) {
    row.shuffle_salt = cleanSalt;
  }

  return row;
}

export function mapSupabaseRowToExamSchedule(row: SupabaseExamScheduleRow): ExamSchedule {
  const parsedClassNames = parseStringArrayField(row.class_names);
  const parsedClassIds = parseStringArrayField(row.class_ids);

  const targetClassIds =
    parsedClassIds.length > 0
      ? parsedClassIds
      : parsedClassNames.length > 0
        ? parsedClassNames.map(name => CLASS_NAME_TO_ID_MAP[name.toUpperCase()] || name)
        : ['cls-1', 'cls-8a', 'cls-8b', 'cls-9'];

  const targetClassNames =
    parsedClassNames.length > 0
      ? parsedClassNames
      : targetClassIds.map(id => CLASS_ID_TO_NAME_MAP[id] || id);

  const normalizedStatus = normalizeExamStatus(row.status, row.is_active);
  const resolvedIsActive =
    typeof row.is_active === 'boolean'
      ? row.is_active
      : normalizedStatus !== 'draft' && normalizedStatus !== 'finished';

  const rawToken = (row.token || '').trim();
  const legacyTokenSalt = rawToken.toUpperCase().startsWith('SALT:') ? rawToken.slice(5).trim() : '';
  const cleanAccessToken = normalizeScheduleToken(rawToken) || undefined;
  const resolvedShuffleSalt = (row.shuffle_salt || '').trim() || legacyTokenSalt || undefined;

  return {
    id: row.id,
    title: row.exam_title || `Ujian - ${row.subject_name || 'CBT'}`,
    subjectId: row.subject_id || '',
    subjectName: row.subject_name || 'Umum',
    targetClassIds,
    targetClassNames,
    date: normalizeDateYmd(row.scheduled_date),
    startTime: normalizeTimeHm(row.start_time, '07:30'),
    endTime: normalizeTimeHm(row.end_time, '09:30'),
    durationMinutes: Number(row.duration_minutes) || 90,
    kkm: Number(row.kkm) || 75,
    randomizeQuestions: row.randomize_questions !== false,
    randomizeOptions: row.randomize_options !== false,
    questionBankId: row.question_bank_id || `qbank-${row.subject_id || 'mat'}`,
    totalQuestions: typeof row.total_questions === 'number' ? row.total_questions : undefined,
    status: normalizedStatus,
    tokenRequired: true,
    token: cleanAccessToken,
    shuffleSalt: resolvedShuffleSalt,
    isActive: resolvedIsActive,
    updatedAt: row.updated_at || undefined,
  };
}

export async function fetchExamSchedulesFromSupabase(options?: {
  forceRefresh?: boolean;
  maxAgeMs?: number;
}): Promise<FetchExamSchedulesResult & { fromCache?: boolean }> {
  if (!options?.forceRefresh) {
    const cached = readTimestampedCache<ExamSchedule[]>(
      SCHEDULES_CACHE_STORAGE_KEY,
      options?.maxAgeMs ?? DEFAULT_STATIC_CACHE_TTL_MS
    );
    if (Array.isArray(cached)) {
      return { schedules: cached, fromCache: true };
    }
  }

  if (!isSupabaseConfigured || !supabase) {
    const stale = readTimestampedCache<ExamSchedule[]>(SCHEDULES_CACHE_STORAGE_KEY, Number.MAX_SAFE_INTEGER);
    if (Array.isArray(stale)) {
      return { schedules: stale, fromCache: true };
    }
    return {
      schedules: null,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  try {
    const client = supabase;
    const runScheduleSelect = async (cols: string) =>
      withNetworkRetry(async () => {
        const queryRes = await client
          .from('cbt_exam_schedules')
          .select(cols)
          .order('scheduled_date', { ascending: true })
          .order('start_time', { ascending: true });
        return {
          data: queryRes.data as unknown as SupabaseExamScheduleRow[] | null,
          error: queryRes.error,
        };
      }, 1);

    let res = await runScheduleSelect(getExamScheduleSelectColumns());

    if (res.error && isMissingShuffleSaltColumnError(res.error)) {
      shuffleSaltColumnUnavailable = true;
      res = await runScheduleSelect(EXAM_SCHEDULE_COLUMNS_BASE);
    }

    const { data, error } = res;

    if (error) {
      const exactMessage = formatSupabaseError(error);
      console.warn('[Supabase] fetchExamSchedules failed:', exactMessage);
      if (!options?.forceRefresh) {
        const stale = readTimestampedCache<ExamSchedule[]>(SCHEDULES_CACHE_STORAGE_KEY, Number.MAX_SAFE_INTEGER);
        if (Array.isArray(stale)) {
          return { schedules: deduplicateExamSchedules(stale), fromCache: true };
        }
      }
      return { schedules: null, error: exactMessage };
    }

    const mapped = deduplicateExamSchedules(
      (data || []).map(row =>
        mapSupabaseRowToExamSchedule(row as unknown as SupabaseExamScheduleRow)
      )
    );
    writeTimestampedCache(SCHEDULES_CACHE_STORAGE_KEY, mapped);
    return { schedules: mapped, fromCache: false };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.warn('[Supabase] fetchExamSchedules network error:', exactMessage);
    if (!options?.forceRefresh) {
      const stale = readTimestampedCache<ExamSchedule[]>(SCHEDULES_CACHE_STORAGE_KEY, Number.MAX_SAFE_INTEGER);
      if (Array.isArray(stale)) {
        return { schedules: deduplicateExamSchedules(stale), fromCache: true };
      }
    }
    return { schedules: null, error: exactMessage };
  }
}

export async function upsertExamScheduleToSupabase(
  exam: ExamSchedule
): Promise<ExamScheduleMutationResult> {
  const normalizedExam: ExamSchedule = {
    ...exam,
    token: normalizeScheduleToken(exam.token) || generateScheduleToken(),
    tokenRequired: true,
    updatedAt: exam.updatedAt || new Date().toISOString(),
  };

  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      skipped: true,
      schedule: normalizedExam,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  try {
    const client = supabase;
    let row = mapExamScheduleToSupabaseRow(normalizedExam);
    let { error } = await withNetworkRetry(
      async () =>
        client
          .from('cbt_exam_schedules')
          .upsert(row, { onConflict: 'id' }),
      4
    );

    if (error && isMissingShuffleSaltColumnError(error)) {
      shuffleSaltColumnUnavailable = true;
      row = mapExamScheduleToSupabaseRow(normalizedExam, { omitShuffleSaltColumn: true });
      const retryRes = await withNetworkRetry(
        async () =>
          client
            .from('cbt_exam_schedules')
            .upsert(row, { onConflict: 'id' }),
        4
      );
      error = retryRes.error;
    }

    if (error) {
      const exactMessage = formatSupabaseError(error);
      console.error('[Supabase] upsertExamSchedule failed:', exactMessage);
      return { success: false, schedule: normalizedExam, error: exactMessage };
    }

    invalidateExamSchedulesCache();
    return {
      success: true,
      schedule: normalizedExam,
    };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.error('[Supabase] upsertExamSchedule network error:', exactMessage);
    return { success: false, schedule: normalizedExam, error: exactMessage };
  }
}

/**
 * Generates and persists a fresh shuffle salt for an ExamSchedule so every student's
 * question ordering and A-E option permutation immediately rotates away from previous patterns.
 * Preserves the schedule's 6-character exam access token cleanly (never overwrites `token` with `SALT:...`).
 */
export async function refreshExamShuffleSaltInSupabase(
  exam: ExamSchedule
): Promise<ExamScheduleMutationResult & { newSalt: string }> {
  const prevSalt = resolveExamShuffleSalt(exam);
  let newSalt = generateExamShuffleSalt();
  if (newSalt === prevSalt) {
    newSalt = generateExamShuffleSalt();
  }

  const preservedToken = normalizeScheduleToken(exam.token) || generateScheduleToken();

  const updatedExam: ExamSchedule = {
    ...exam,
    shuffleSalt: newSalt,
    token: preservedToken,
    tokenRequired: true,
    randomizeQuestions: true,
    randomizeOptions: true,
    updatedAt: new Date().toISOString(),
  };

  if (!isSupabaseConfigured || !supabase) {
    return {
      success: true,
      skipped: true,
      schedule: updatedExam,
      newSalt,
    };
  }

  const res = await upsertExamScheduleToSupabase(updatedExam);
  return {
    ...res,
    schedule: res.schedule || updatedExam,
    newSalt,
  };
}

export async function upsertMultipleExamSchedulesToSupabase(
  exams: ExamSchedule[]
): Promise<{ success: boolean; error?: string; skipped?: boolean }> {
  if (!isSupabaseConfigured || !supabase || exams.length === 0) {
    return {
      success: false,
      skipped: true,
      error: exams.length === 0 ? undefined : (supabaseConfigError || 'Supabase belum dikonfigurasi.'),
    };
  }
  try {
    const client = supabase;
    let rows = exams.map(ex => mapExamScheduleToSupabaseRow(ex));
    let { error } = await withNetworkRetry(
      async () =>
        client
          .from('cbt_exam_schedules')
          .upsert(rows, { onConflict: 'id' }),
      4
    );

    if (error && isMissingShuffleSaltColumnError(error)) {
      shuffleSaltColumnUnavailable = true;
      rows = exams.map(ex => mapExamScheduleToSupabaseRow(ex, { omitShuffleSaltColumn: true }));
      const retryRes = await withNetworkRetry(
        async () =>
          client
            .from('cbt_exam_schedules')
            .upsert(rows, { onConflict: 'id' }),
        4
      );
      error = retryRes.error;
    }

    if (error) {
      const exactMessage = formatSupabaseError(error);
      console.error('[Supabase] batch upsertExamSchedules failed:', exactMessage);
      return { success: false, error: exactMessage };
    }
    writeTimestampedCache(SCHEDULES_CACHE_STORAGE_KEY, exams);
    return { success: true };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.error('[Supabase] batch upsertExamSchedules network error:', exactMessage);
    return { success: false, error: exactMessage };
  }
}

export async function deleteExamScheduleFromSupabase(
  examId: string
): Promise<{ success: boolean; error?: string; skipped?: boolean }> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      skipped: true,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  try {
    const client = supabase;
    const { error } = await withNetworkRetry(
      async () =>
        client
          .from('cbt_exam_schedules')
          .delete()
          .eq('id', examId),
      4
    );

    if (error) {
      const exactMessage = formatSupabaseError(error);
      console.error('[Supabase] deleteExamSchedule failed:', exactMessage);
      return { success: false, error: exactMessage };
    }
    invalidateExamSchedulesCache();
    return { success: true };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.error('[Supabase] deleteExamSchedule network error:', exactMessage);
    return { success: false, error: exactMessage };
  }
}

// ============================================================================
// QUESTION BANK & QUESTION IMAGES SYNC (`public.cbt_questions`)
// Stores question text, options, `image_url`, and `option_images` JSONB map
// ============================================================================

export interface SupabaseQuestionRow {
  id: string;
  bank_id: string;
  number: number;
  type: string;
  subject_id: string | null;
  class_id: string | null;
  grade: string | null;
  prompt: string;
  image_url: string | null;
  option_images: Record<string, string> | string | null;
  options_json: Question['options'] | string | null;
  matching_pairs_json: Question['matchingPairs'] | string | null;
  matching_right_options_json: string[] | string | null;
  statements_json: Question['statements'] | string | null;
  correct_answers_json: string[] | string | null;
  correct_answer_text: string | null;
  essay_rubric: string | null;
  points: number;
  difficulty: string;
  updated_at?: string;
}

function isMissingQuestionsTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string; details?: string };
  if (e.code === '42P01' || e.code === 'PGRST205') return true;
  const combined = `${e.message || ''} ${e.details || ''}`.toLowerCase();
  return (
    combined.includes('cbt_questions') &&
    (combined.includes('does not exist') ||
      combined.includes('schema cache') ||
      combined.includes('not found'))
  );
}

function safeParseJsonField<T>(val: T | string | null | undefined, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val;
}

export function mapQuestionToSupabaseRow(q: Question): SupabaseQuestionRow {
  const optionImages: Record<string, string> = {};
  const normalizedOptions = (q.options || []).map(opt => {
    const cleanImg = opt.imageUrl?.trim() || undefined;
    if (cleanImg) {
      optionImages[opt.id] = cleanImg;
    }
    return {
      id: opt.id,
      text: opt.text || '',
      ...(cleanImg ? { imageUrl: cleanImg } : {}),
    };
  });

  return {
    id: q.id,
    bank_id: q.bankId || 'bank-default',
    number: Number(q.number) || 1,
    type: q.type || 'pg',
    subject_id: q.subjectId || null,
    class_id: q.classId || null,
    grade: q.grade || null,
    prompt: q.prompt || '',
    image_url: q.imageUrl?.trim() || null,
    option_images: optionImages,
    options_json: normalizedOptions,
    matching_pairs_json: q.matchingPairs || null,
    matching_right_options_json: q.matchingRightOptions || null,
    statements_json: q.statements || null,
    correct_answers_json: q.correctAnswers || null,
    correct_answer_text: q.correctAnswerText ?? null,
    essay_rubric: q.essayRubric ?? null,
    points: Number.isFinite(Number(q.points)) ? Math.max(0, Math.round(Number(q.points) * 100) / 100) : 5,
    difficulty: q.difficulty || 'sedang',
    updated_at: new Date().toISOString(),
  };
}

export function mapSupabaseRowToQuestion(row: SupabaseQuestionRow): Question {
  const rawOptions = safeParseJsonField<Question['options']>(row.options_json, []);
  const optionImages = safeParseJsonField<Record<string, string>>(row.option_images, {});
  const hydratedOptions = Array.isArray(rawOptions)
    ? rawOptions.map(opt => {
        const mergedImg = (opt.imageUrl && opt.imageUrl.trim()) || (optionImages && optionImages[opt.id]) || undefined;
        return {
          id: opt.id,
          text: opt.text || '',
          ...(mergedImg ? { imageUrl: mergedImg } : {}),
        };
      })
    : [];

  const matchingPairs = safeParseJsonField<Question['matchingPairs'] | null>(row.matching_pairs_json, null);
  const matchingRightOptions = safeParseJsonField<string[] | null>(row.matching_right_options_json, null);
  const statements = safeParseJsonField<Question['statements'] | null>(row.statements_json, null);
  const correctAnswers = safeParseJsonField<string[] | null>(row.correct_answers_json, null);

  return {
    id: row.id,
    bankId: row.bank_id || 'bank-default',
    number: Number(row.number) || 1,
    type: (row.type as Question['type']) || 'pg',
    subjectId: row.subject_id || undefined,
    classId: row.class_id || undefined,
    grade: row.grade || undefined,
    prompt: row.prompt || '',
    imageUrl: row.image_url?.trim() || undefined,
    options: hydratedOptions,
    matchingPairs: Array.isArray(matchingPairs) && matchingPairs.length > 0 ? matchingPairs : undefined,
    matchingRightOptions:
      Array.isArray(matchingRightOptions) && matchingRightOptions.length > 0
        ? matchingRightOptions
        : undefined,
    statements: Array.isArray(statements) && statements.length > 0 ? statements : undefined,
    correctAnswers: Array.isArray(correctAnswers) ? correctAnswers : undefined,
    correctAnswerText: row.correct_answer_text ?? undefined,
    essayRubric: row.essay_rubric ?? undefined,
    points: Number.isFinite(Number(row.points)) ? Math.max(0, Math.round(Number(row.points) * 100) / 100) : 5,
    difficulty: (row.difficulty as Question['difficulty']) || 'sedang',
  };
}

export async function fetchQuestionsFromSupabase(options?: {
  forceRefresh?: boolean;
  maxAgeMs?: number;
  studentMode?: boolean;
}): Promise<{
  questions: Question[] | null;
  error?: string;
  tableMissing?: boolean;
  fromCache?: boolean;
}> {
  const isStudentMode = Boolean(options?.studentMode);
  const cacheKey = isStudentMode ? QUESTIONS_STUDENT_CACHE_STORAGE_KEY : QUESTIONS_CACHE_STORAGE_KEY;

  if (isStudentMode) {
    // Ensure zero privileged answer-key cache remains on student devices
    purgeSensitiveQuestionCachesForStudent();
  }

  if (!options?.forceRefresh) {
    const cached = readTimestampedCache<Question[]>(
      cacheKey,
      options?.maxAgeMs ?? DEFAULT_STATIC_CACHE_TTL_MS
    );
    if (Array.isArray(cached)) {
      return {
        questions: isStudentMode ? cached.map(sanitizeQuestionForStudent) : cached,
        fromCache: true,
      };
    }
  }

  if (!isSupabaseConfigured || !supabase) {
    const stale = readTimestampedCache<Question[]>(cacheKey, Number.MAX_SAFE_INTEGER);
    if (Array.isArray(stale)) {
      return {
        questions: isStudentMode ? stale.map(sanitizeQuestionForStudent) : stale,
        fromCache: true,
      };
    }
    return { questions: null };
  }

  try {
    const client = supabase;
    const selectCols = isStudentMode ? QUESTION_STUDENT_COLUMNS : QUESTION_COLUMNS;
    const { data, error } = await withNetworkRetry(
      async () =>
        client
          .from('cbt_questions')
          .select(selectCols)
          .order('number', { ascending: true }),
      1
    );

    if (error) {
      if (isMissingQuestionsTableError(error)) {
        writeTimestampedCache(cacheKey, []);
        return { questions: null, tableMissing: true };
      }
      const exactMessage = formatSupabaseError(error);
      console.warn('[Supabase] fetchQuestions failed:', exactMessage);
      const stale = readTimestampedCache<Question[]>(cacheKey, Number.MAX_SAFE_INTEGER);
      if (Array.isArray(stale)) {
        return {
          questions: isStudentMode ? stale.map(sanitizeQuestionForStudent) : stale,
          fromCache: true,
        };
      }
      return { questions: null, error: exactMessage };
    }

    const mapped = ((data || []) as unknown as SupabaseQuestionRow[]).map(row => {
      const q = mapSupabaseRowToQuestion(row);
      return isStudentMode ? sanitizeQuestionForStudent(q) : q;
    });
    writeTimestampedCache(cacheKey, mapped);
    return { questions: mapped, fromCache: false };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.warn('[Supabase] fetchQuestions network error:', exactMessage);
    const stale = readTimestampedCache<Question[]>(cacheKey, Number.MAX_SAFE_INTEGER);
    if (Array.isArray(stale)) {
      return {
        questions: isStudentMode ? stale.map(sanitizeQuestionForStudent) : stale,
        fromCache: true,
      };
    }
    return { questions: null, error: exactMessage };
  }
}

export async function upsertQuestionToSupabase(
  question: Question
): Promise<{ success: boolean; error?: string; skipped?: boolean; tableMissing?: boolean }> {
  return upsertMultipleQuestionsToSupabase([question]);
}

export async function upsertMultipleQuestionsToSupabase(
  questions: Question[],
  options?: {
    chunkSize?: number;
    onProgress?: (uploaded: number, total: number) => void;
  }
): Promise<{
  success: boolean;
  uploadedCount?: number;
  totalCount?: number;
  error?: string;
  skipped?: boolean;
  tableMissing?: boolean;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      skipped: true,
      uploadedCount: 0,
      totalCount: questions?.length || 0,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  if (!questions || questions.length === 0) {
    return { success: true, uploadedCount: 0, totalCount: 0 };
  }

  // Deduplicate by question ID so PostgreSQL ON CONFLICT (id) never sees duplicate IDs in one batch
  const dedupedById = new Map<string, Question>();
  for (const q of questions) {
    if (!q || !q.id) continue;
    dedupedById.set(String(q.id).trim(), { ...q, id: String(q.id).trim() });
  }
  const uniqueQuestions = Array.from(dedupedById.values());
  const totalCount = uniqueQuestions.length;
  let uploadedCount = 0;

  try {
    const client = supabase;
    // Chunk upserts (default 20 rows per batch with 200ms pause) so base64 images never hit payload/connection caps
    const CHUNK_SIZE = Math.max(5, Math.min(50, options?.chunkSize ?? 20));
    options?.onProgress?.(0, totalCount);

    for (let i = 0; i < totalCount; i += CHUNK_SIZE) {
      const slice = uniqueQuestions.slice(i, i + CHUNK_SIZE);
      const batchRows = slice.map(mapQuestionToSupabaseRow);
      const { error } = await withNetworkRetry(
        async () =>
          client
            .from('cbt_questions')
            .upsert(batchRows, { onConflict: 'id' }),
        3
      );

      if (error) {
        if (isMissingQuestionsTableError(error)) {
          return {
            success: false,
            skipped: true,
            tableMissing: true,
            uploadedCount,
            totalCount,
            error: 'Tabel public.cbt_questions belum tersedia di database Supabase.',
          };
        }
        const exactMessage = formatSupabaseError(error);
        console.error('[Supabase] upsertMultipleQuestions failed:', exactMessage);
        return { success: false, uploadedCount, totalCount, error: exactMessage };
      }

      uploadedCount += slice.length;
      options?.onProgress?.(uploadedCount, totalCount);

      if (i + CHUNK_SIZE < totalCount) {
        await waitMs(200);
      }
    }
    invalidateQuestionsCache();
    return { success: true, uploadedCount, totalCount };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.error('[Supabase] upsertMultipleQuestions network error:', exactMessage);
    return { success: false, uploadedCount, totalCount, error: exactMessage };
  }
}

export async function deleteQuestionsFromSupabase(
  questionIds: string[]
): Promise<{ success: boolean; error?: string; skipped?: boolean; tableMissing?: boolean }> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      success: false,
      skipped: true,
      error: supabaseConfigError || 'Supabase belum dikonfigurasi.',
    };
  }
  if (!questionIds || questionIds.length === 0) {
    return { success: true };
  }

  try {
    const client = supabase;
    const { error } = await withNetworkRetry(
      async () =>
        client
          .from('cbt_questions')
          .delete()
          .in('id', questionIds),
      4
    );

    if (error) {
      if (isMissingQuestionsTableError(error)) {
        return { success: false, skipped: true, tableMissing: true };
      }
      const exactMessage = formatSupabaseError(error);
      console.error('[Supabase] deleteQuestions failed:', exactMessage);
      return { success: false, error: exactMessage };
    }
    invalidateQuestionsCache();
    return { success: true };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    console.error('[Supabase] deleteQuestions network error:', exactMessage);
    return { success: false, error: exactMessage };
  }
}

export interface OperatorAuthResult {
  success: boolean;
  account?: UserAccount;
  source?: 'supabase' | 'local_fallback';
  error?: string;
}

interface SupabaseOperatorRpcRow {
  id?: string;
  role?: string;
  username?: string;
  full_name?: string;
  email?: string | null;
  must_change_password?: boolean | null;
}

function isMissingOperatorRpcError(err: unknown): boolean {
  const obj = err as { code?: string; message?: string; details?: string } | null;
  const code = String(obj?.code || '');
  const msg = `${obj?.message || ''} ${obj?.details || ''}`.toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    code === '42P01' ||
    msg.includes('could not find the function') ||
    msg.includes('verify_cbt_operator_login') ||
    msg.includes('does not exist')
  );
}

/**
 * Authenticates the CBT Admin / Operator account.
 * 1. Immediately rejects legacy guessable credentials (`admin`, `123456`, etc.).
 * 2. When Supabase is configured, calls `verify_cbt_operator_login` RPC (backed by `public.cbt_users` with bcrypt).
 * 3. If the SQL migration has not yet been applied or Supabase is temporarily unreachable, falls back seamlessly
 *    to verifying against the local hashed official operator credential so deployment works immediately.
 */
export async function authenticateOperatorWithSupabase(
  username: string,
  password: string,
  localOperator: UserAccount
): Promise<OperatorAuthResult> {
  const cleanUsername = username.trim();
  const cleanPassword = password.trim();
  if (!cleanUsername || !cleanPassword) {
    return { success: false, error: 'Username atau kata sandi operator tidak valid.' };
  }

  // Priority #1: Official CBT Admin / Operator credentials bypass stale cache & Supabase RPC
  if (verifyOfficialOperatorPriority(cleanUsername, cleanPassword)) {
    return {
      success: true,
      source: 'local_fallback',
      account: {
        id: OFFICIAL_OPERATOR_ID,
        role: 'operator',
        usernameOrNip: OFFICIAL_OPERATOR_USERNAME,
        name: OFFICIAL_OPERATOR_FULL_NAME,
        email: OFFICIAL_OPERATOR_EMAIL,
        password: OFFICIAL_OPERATOR_PASSWORD_STORED,
        mustChangePassword: false,
      },
    };
  }

  // Strictly block legacy default credentials
  if (isBlockedLegacyCredential(cleanUsername, cleanPassword)) {
    return { success: false, error: 'Username atau kata sandi operator tidak valid.' };
  }

  if (isSupabaseConfigured && supabase) {
    try {
      const client = supabase;
      const rpcPromise = client.rpc('verify_cbt_operator_login', {
        p_username: cleanUsername,
        p_password: cleanPassword,
      });

      const timeoutPromise = new Promise<{ data: null; error: { message: string } }>(resolve =>
        setTimeout(() => resolve({ data: null, error: { message: 'timeout' } }), 4000)
      );

      const { data, error } = (await Promise.race([rpcPromise, timeoutPromise])) as {
        data: SupabaseOperatorRpcRow[] | null;
        error: { code?: string; message?: string; details?: string } | null;
      };

      if (!error && Array.isArray(data)) {
        if (data.length > 0 && data[0]?.username) {
          const row = data[0];
          return {
            success: true,
            source: 'supabase',
            account: {
              id: row.id || OFFICIAL_OPERATOR_ID,
              role: 'operator',
              usernameOrNip: row.username || cleanUsername,
              name: row.full_name || OFFICIAL_OPERATOR_FULL_NAME,
              email: row.email || OFFICIAL_OPERATOR_EMAIL,
              password: localOperator.password,
              mustChangePassword: Boolean(row.must_change_password),
            },
          };
        }
        // RPC exists and explicitly rejected credentials
        return { success: false, error: 'Username atau kata sandi operator tidak valid.' };
      }

      if (error && !isMissingOperatorRpcError(error)) {
        console.warn('[Supabase] Operator login RPC unreachable, using local fallback:', error.message);
      }
    } catch (err) {
      console.warn(
        '[Supabase] Operator login network error, using local fallback:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  // Resilient local verification fallback (never accepts legacy `admin` / `123456`)
  if (verifyLocalOperatorCredentials(cleanUsername, cleanPassword, localOperator)) {
    return {
      success: true,
      source: 'local_fallback',
      account: {
        ...localOperator,
        role: 'operator',
        usernameOrNip: localOperator.usernameOrNip || cleanUsername,
        name: localOperator.name || OFFICIAL_OPERATOR_FULL_NAME,
      },
    };
  }

  return { success: false, error: 'Username atau kata sandi operator tidak valid.' };
}

/**
 * Best-effort sync of operator password updates to Supabase `cbt_users` via SECURITY DEFINER RPC.
 */
export async function updateOperatorPasswordInSupabase(
  username: string,
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; skipped?: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { success: false, skipped: true };
  }
  try {
    const { data, error } = await supabase.rpc('update_cbt_operator_password', {
      p_username: username.trim(),
      p_current_password: currentPassword,
      p_new_password: newPassword,
    });
    if (error) {
      if (isMissingOperatorRpcError(error)) {
        return { success: false, skipped: true };
      }
      return { success: false, error: formatSupabaseError(error) };
    }
    return { success: Boolean(data) };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}



