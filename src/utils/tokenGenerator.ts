import { ExamSchedule, Student } from '../types/cbt';
import { isExamMatchingStudentClass } from './classGroups';

/**
 * Token utilities for CBT SMPN 12 Banjarbaru:
 * - Clean 6-char uppercase alphanumeric schedule token generator (`generateScheduleToken`)
 * - Strict student login token gate (`validateStudentLoginTokenGate`) matching active class schedules
 * - Legacy 5-minute dynamic token helper (`generateDynamicToken` / `verifyDynamicToken`)
 */

const TOKEN_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOKEN_SALT = 'SMPN12_BANJARBARU_CBT_SECURE_SALT_2026';

export function generateScheduleToken(): string {
  let token = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < bytes.length; i++) {
        token += TOKEN_CHARS[bytes[i] % TOKEN_CHARS.length];
      }
    }
  } catch {
    // Fallback to Math.random below
  }

  while (token.length < 6) {
    token += TOKEN_CHARS[Math.floor(Math.random() * TOKEN_CHARS.length)];
  }
  return token;
}

export function normalizeScheduleToken(rawToken?: string | null): string {
  if (!rawToken || typeof rawToken !== 'string') return '';
  const trimmed = rawToken.trim().toUpperCase();
  if (!trimmed || trimmed.startsWith('SALT:')) return '';
  return /^[A-Z0-9]{6}$/.test(trimmed) ? trimmed : '';
}

export function isValidScheduleToken(rawToken?: string | null): boolean {
  return normalizeScheduleToken(rawToken).length === 6;
}

export function isExamScheduleActiveForToken(
  exam: Pick<ExamSchedule, 'isActive' | 'status'> | null | undefined
): boolean {
  if (!exam) return false;
  const status = String(exam.status || '').toLowerCase().trim();
  if (exam.isActive === false) return false;
  if (status === 'draft' || status === 'finished' || status === 'selesai') return false;
  return true;
}

export interface StudentTokenGateResult {
  ok: boolean;
  reason?: 'missing_fields' | 'student_not_found' | 'invalid_format' | 'wrong_class' | 'schedule_inactive' | 'token_mismatch';
  error?: string;
  student?: Student;
  matchedExam?: ExamSchedule;
}

/**
 * Strict Student Login Token Gate:
 * 1. Both NIS and 6-character Exam Token MUST be non-empty.
 * 2. NIS must belong to a registered student.
 * 3. Token must exactly match the `token` column of an ACTIVE exam schedule for the student's class.
 */
export function validateStudentLoginTokenGate(params: {
  nis: string;
  token: string;
  students: Student[];
  exams: ExamSchedule[];
}): StudentTokenGateResult {
  const cleanNis = (params.nis || '').trim();
  const cleanToken = (params.token || '').trim().toUpperCase();

  if (!cleanNis || !cleanToken) {
    return {
      ok: false,
      reason: 'missing_fields',
      error: 'NIS dan Kode Unik/Token Ujian wajib diisi!',
    };
  }

  const foundStudent = params.students.find(s => s.nis.trim() === cleanNis);
  if (!foundStudent) {
    return {
      ok: false,
      reason: 'student_not_found',
      error: 'NIS tidak terdaftar dalam database peserta ujian.',
    };
  }

  if (cleanToken.length !== 6 || !/^[A-Z0-9]{6}$/.test(cleanToken)) {
    return {
      ok: false,
      reason: 'invalid_format',
      error: 'Kode Unik/Token Ujian harus terdiri dari 6 karakter huruf/angka yang valid.',
    };
  }

  const tokenMatches = params.exams.filter(ex => normalizeScheduleToken(ex.token) === cleanToken);

  const matchedActiveClassExam = tokenMatches.find(
    ex =>
      isExamScheduleActiveForToken(ex) &&
      isExamMatchingStudentClass(ex, foundStudent.classId, foundStudent.className)
  );

  if (matchedActiveClassExam) {
    return {
      ok: true,
      student: foundStudent,
      matchedExam: matchedActiveClassExam,
    };
  }

  if (tokenMatches.some(ex => isExamScheduleActiveForToken(ex))) {
    return {
      ok: false,
      reason: 'wrong_class',
      error: `Kode Unik/Token "${cleanToken}" tidak berlaku untuk Kelas ${foundStudent.className}. Pastikan Anda memasukkan token jadwal ujian kelas Anda.`,
    };
  }

  if (tokenMatches.length > 0) {
    return {
      ok: false,
      reason: 'schedule_inactive',
      error: `Jadwal ujian untuk Kode Unik/Token "${cleanToken}" belum diaktifkan atau sudah selesai. Hubungi Pengawas/Operator.`,
    };
  }

  return {
    ok: false,
    reason: 'token_mismatch',
    error: 'Kode Unik/Token Ujian tidak valid atau tidak cocok dengan jadwal ujian aktif mana pun.',
  };
}

function pseudoHash(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function generateDynamicToken(examOrClassId: string = 'general', customEpoch?: number): {
  token: string;
  expiresInSeconds: number;
  periodIndex: number;
  validUntil: Date;
} {
  const now = customEpoch || Date.now();
  const periodDuration = 5 * 60 * 1000; // 5 minutes in ms
  const periodIndex = Math.floor(now / periodDuration);
  const timeIntoPeriod = now % periodDuration;
  const expiresInSeconds = Math.ceil((periodDuration - timeIntoPeriod) / 1000);
  const validUntil = new Date((periodIndex + 1) * periodDuration);

  // Deterministic seed for this 5-minute slot
  const seedString = `${TOKEN_SALT}_${examOrClassId}_${periodIndex}`;
  let currentHash = pseudoHash(seedString);

  let token = '';
  for (let i = 0; i < 6; i++) {
    const charIndex = currentHash % TOKEN_CHARS.length;
    token += TOKEN_CHARS[charIndex];
    currentHash = pseudoHash(currentHash.toString() + seedString);
  }

  return {
    token,
    expiresInSeconds,
    periodIndex,
    validUntil
  };
}

export function verifyDynamicToken(inputToken: string, examOrClassId: string = 'general'): {
  isValid: boolean;
  message: string;
} {
  if (!inputToken || inputToken.trim().length !== 6) {
    return { isValid: false, message: 'Kode unik harus 6 digit' };
  }

  const cleanInput = inputToken.trim().toUpperCase();
  const current = generateDynamicToken(examOrClassId);

  if (cleanInput === current.token) {
    return { isValid: true, message: 'Kode unik valid dan aktif' };
  }

  // Check previous period for a brief grace window (e.g., if code just changed in last 30s)
  const previousPeriod = generateDynamicToken(examOrClassId, Date.now() - (60 * 1000));
  if (cleanInput === previousPeriod.token) {
    return { isValid: true, message: 'Kode unik baru saja diperbarui (grace period valid)' };
  }

  return { isValid: false, message: 'Kode unik salah atau telah kedaluwarsa (kode diperbarui tiap 5 menit)' };
}

