import { Student, StudentExamSession, ClassRoom, ExamSchedule, QuestionBank, UserAccount } from '../types/cbt';

const STORAGE_KEY_PREFIX = 'SMPN12_CBT_DATA_V1_';

export const STORAGE_KEYS = {
  OPERATOR: `${STORAGE_KEY_PREFIX}OPERATOR`,
  STUDENTS: `${STORAGE_KEY_PREFIX}STUDENTS`,
  TEACHERS: `${STORAGE_KEY_PREFIX}TEACHERS`,
  CLASSES: `${STORAGE_KEY_PREFIX}CLASSES`,
  SUBJECTS: `${STORAGE_KEY_PREFIX}SUBJECTS`,
  QUESTIONS: `${STORAGE_KEY_PREFIX}QUESTIONS`,
  QUESTIONS_STUDENT: `${STORAGE_KEY_PREFIX}QUESTIONS_SAFE`,
  EXAMS: `${STORAGE_KEY_PREFIX}EXAMS`,
  SESSIONS: `${STORAGE_KEY_PREFIX}SESSIONS`,
  SETTING: `${STORAGE_KEY_PREFIX}SETTING`,
  LOGS: `${STORAGE_KEY_PREFIX}LOGS`,
  ACTIVE_STUDENT_AUTH: `${STORAGE_KEY_PREFIX}ACTIVE_STUDENT_AUTH`,
  ACTIVE_USER_AUTH: `${STORAGE_KEY_PREFIX}ACTIVE_USER_AUTH`,
  EXAM_INTEGRITY_AGREEMENTS: `${STORAGE_KEY_PREFIX}EXAM_INTEGRITY_AGREEMENTS`
};

export interface PersistedUserSession {
  role: 'operator' | 'guru';
  id: string;
  usernameOrNip: string;
  name: string;
  saved_at: number;
}

export interface PersistedStudentSession {
  role: 'siswa';
  student_id: string;
  student_nis: string;
  student_name: string;
  class_id: string;
  class_name: string;
  active_exam_id: string;
  active_session_id: string;
  has_started: boolean;
  current_question_index?: number;
  time_remaining_seconds?: number;
  frozen_remaining_seconds?: number | null;
  violations_count?: number;
  floating_window_count?: number;
  is_locked?: boolean;
  lock_count?: number;
  logout_count?: number;
  unlock_cooldown_until?: number | null;
  saved_at: number;
}

/**
 * Safely load from localStorage with fallback
 */
export function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (e) {
    console.warn(`Gagal memuat ${key} dari localStorage:`, e);
    return fallback;
  }
}

/**
 * Safely save to localStorage
 */
export function saveToStorage(key: string, data: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn(`Gagal menyimpan ${key} ke localStorage:`, e);
  }
}

/**
 * Load persisted active student login + exam state (survives browser refresh)
 */
export function loadPersistedStudentSession(): PersistedStudentSession | null {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEYS.ACTIVE_STUDENT_AUTH) ||
      sessionStorage.getItem(STORAGE_KEYS.ACTIVE_STUDENT_AUTH);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedStudentSession>;
    if (
      parsed &&
      parsed.role === 'siswa' &&
      typeof parsed.student_nis === 'string' &&
      parsed.student_nis.trim().length > 0 &&
      typeof parsed.student_id === 'string' &&
      parsed.student_id.trim().length > 0
    ) {
      return {
        role: 'siswa',
        student_id: parsed.student_id,
        student_nis: parsed.student_nis,
        student_name: parsed.student_name || '',
        class_id: parsed.class_id || '',
        class_name: parsed.class_name || '',
        active_exam_id: parsed.active_exam_id || '',
        active_session_id: parsed.active_session_id || '',
        has_started: Boolean(parsed.has_started),
        current_question_index:
          typeof parsed.current_question_index === 'number' ? parsed.current_question_index : undefined,
        time_remaining_seconds:
          typeof parsed.time_remaining_seconds === 'number' ? parsed.time_remaining_seconds : undefined,
        frozen_remaining_seconds:
          typeof parsed.frozen_remaining_seconds === 'number' &&
          Number.isFinite(parsed.frozen_remaining_seconds) &&
          parsed.frozen_remaining_seconds >= 0
            ? Math.round(parsed.frozen_remaining_seconds)
            : null,
        violations_count:
          typeof parsed.violations_count === 'number' ? parsed.violations_count : undefined,
        floating_window_count:
          typeof parsed.floating_window_count === 'number' && Number.isFinite(parsed.floating_window_count)
            ? Math.max(0, Math.round(parsed.floating_window_count))
            : undefined,
        is_locked: typeof parsed.is_locked === 'boolean' ? parsed.is_locked : undefined,
        lock_count:
          typeof parsed.lock_count === 'number' && Number.isFinite(parsed.lock_count)
            ? Math.max(0, Math.round(parsed.lock_count))
            : undefined,
        logout_count:
          typeof parsed.logout_count === 'number' && Number.isFinite(parsed.logout_count)
            ? Math.max(0, Math.round(parsed.logout_count))
            : undefined,
        unlock_cooldown_until:
          typeof parsed.unlock_cooldown_until === 'number' &&
          Number.isFinite(parsed.unlock_cooldown_until) &&
          parsed.unlock_cooldown_until > 0
            ? Math.round(parsed.unlock_cooldown_until)
            : null,
        saved_at: typeof parsed.saved_at === 'number' ? parsed.saved_at : Date.now()
      };
    }
    return null;
  } catch (e) {
    console.warn('Gagal membaca sesi aktif siswa:', e);
    return null;
  }
}

/**
 * Save active student login + exam state to localStorage & sessionStorage
 */
export function savePersistedStudentSession(session: PersistedStudentSession): void {
  try {
    const serialized = JSON.stringify(session);
    localStorage.setItem(STORAGE_KEYS.ACTIVE_STUDENT_AUTH, serialized);
    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_STUDENT_AUTH, serialized);
  } catch (e) {
    console.warn('Gagal menyimpan sesi aktif siswa:', e);
  }
}

/**
 * Clear ONLY the active exam pointer from the persisted student session while keeping
 * the student's login identity (`student_id`, `student_nis`, `student_name`, `class_name`)
 * intact so the student returns cleanly to the Exam Schedule List for session 2 without re-logging in.
 */
export function clearActiveExamFromPersistedStudentSession(): void {
  try {
    const existing = loadPersistedStudentSession();
    if (!existing) return;
    savePersistedStudentSession({
      ...existing,
      active_exam_id: '',
      active_session_id: '',
      has_started: false,
      current_question_index: 0,
      time_remaining_seconds: undefined,
      frozen_remaining_seconds: null,
      violations_count: 0,
      floating_window_count: 0,
      is_locked: false,
      lock_count: 0,
      logout_count: 0,
      unlock_cooldown_until: null,
      saved_at: Date.now(),
    });
  } catch (e) {
    console.warn('Gagal menghapus active_exam_id dari sesi siswa:', e);
  }
}

/**
 * Clear full student login + exam state (called ONLY on explicit Logout / Reset Pabrik)
 */
export function clearPersistedStudentSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_STUDENT_AUTH);
    sessionStorage.removeItem(STORAGE_KEYS.ACTIVE_STUDENT_AUTH);
  } catch (e) {
    console.warn('Gagal menghapus sesi aktif siswa:', e);
  }
}

/**
 * Load persisted Operator / Guru authenticated session from sessionStorage
 * (automatically clears when browser tab closes; strictly validates role & identity).
 */
export function loadPersistedUserSession(): PersistedUserSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEYS.ACTIVE_USER_AUTH);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedUserSession>;
    if (
      parsed &&
      (parsed.role === 'operator' || parsed.role === 'guru') &&
      typeof parsed.id === 'string' &&
      parsed.id.trim().length > 0 &&
      typeof parsed.usernameOrNip === 'string' &&
      parsed.usernameOrNip.trim().length > 0
    ) {
      return {
        role: parsed.role,
        id: parsed.id,
        usernameOrNip: parsed.usernameOrNip,
        name: typeof parsed.name === 'string' ? parsed.name : '',
        saved_at: typeof parsed.saved_at === 'number' ? parsed.saved_at : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function savePersistedUserSession(account: UserAccount): void {
  try {
    const payload: PersistedUserSession = {
      role: account.role,
      id: account.id,
      usernameOrNip: account.usernameOrNip,
      name: account.name,
      saved_at: Date.now(),
    };
    sessionStorage.setItem(STORAGE_KEYS.ACTIVE_USER_AUTH, JSON.stringify(payload));
  } catch (e) {
    console.warn('Gagal menyimpan sesi pengguna:', e);
  }
}

export function clearPersistedUserSession(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEYS.ACTIVE_USER_AUTH);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_USER_AUTH);
  } catch (e) {
    console.warn('Gagal menghapus sesi pengguna:', e);
  }
}

/**
 * Strictly strips ALL answer-key and explanation fields (`correctAnswer`, `correctAnswers`,
 * `correctAnswerText`, `essayRubric`, `kunci`, `pembahasan`, `options[].isCorrect`,
 * `matchingPairs[].rightText`, `matchingPairs[].rightImageUrl`, `statements[].correctAnswer`)
 * using an explicit allowlist so students cannot view keys via React DevTools or localStorage.
 */
export function sanitizeQuestionForStudent(q: QuestionBank['questions'][number]): QuestionBank['questions'][number] {
  const safeOptions = (q.options || []).map(opt => ({
    id: opt.id,
    text: opt.text,
    ...(opt.imageUrl ? { imageUrl: opt.imageUrl } : {}),
  }));

  let safeMatchingPairs: QuestionBank['questions'][number]['matchingPairs'] = undefined;
  let safeMatchingRightOptions: string[] | undefined =
    Array.isArray(q.matchingRightOptions) && q.matchingRightOptions.length > 0
      ? [...q.matchingRightOptions]
      : undefined;

  if (Array.isArray(q.matchingPairs) && q.matchingPairs.length > 0) {
    if (!safeMatchingRightOptions || safeMatchingRightOptions.length === 0) {
      // Canonical alphabetical sort before per-student Fisher-Yates shuffle so pair order NEVER leaks
      safeMatchingRightOptions = Array.from(
        new Set(q.matchingPairs.map(m => m.rightText).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, 'id-ID'));
    }
    safeMatchingPairs = q.matchingPairs.map(pair => ({
      id: pair.id,
      leftText: pair.leftText,
      rightText: '',
      ...(pair.leftImageUrl ? { leftImageUrl: pair.leftImageUrl } : {}),
    }));
  }

  const safeStatements = Array.isArray(q.statements) && q.statements.length > 0
    ? q.statements.map(st => ({
        id: st.id,
        text: st.text,
      })) as unknown as QuestionBank['questions'][number]['statements']
    : undefined;

  return {
    id: q.id,
    bankId: q.bankId,
    ...(q.subjectId ? { subjectId: q.subjectId } : {}),
    ...(q.classId ? { classId: q.classId } : {}),
    ...(q.grade ? { grade: q.grade } : {}),
    number: q.number,
    type: q.type,
    prompt: q.prompt,
    ...(q.imageUrl ? { imageUrl: q.imageUrl } : {}),
    options: safeOptions,
    ...(safeMatchingPairs ? { matchingPairs: safeMatchingPairs } : {}),
    ...(safeMatchingRightOptions ? { matchingRightOptions: safeMatchingRightOptions } : {}),
    ...(safeStatements ? { statements: safeStatements } : {}),
    points: q.points,
    ...(q.difficulty ? { difficulty: q.difficulty } : {}),
  };
}

/**
 * Strips all answer keys from a QuestionBank before storing in student React state or localStorage.
 */
export function sanitizeQuestionBankForStudent(bank: QuestionBank): QuestionBank {
  return {
    id: bank.id,
    subjectId: bank.subjectId,
    subjectName: bank.subjectName,
    grade: bank.grade,
    title: bank.title,
    teacherId: bank.teacherId,
    teacherName: bank.teacherName,
    totalQuestions: bank.totalQuestions,
    ...(bank.packageScoringModes ? { packageScoringModes: bank.packageScoringModes } : {}),
    ...(bank.weightSchemaVersion ? { weightSchemaVersion: bank.weightSchemaVersion } : {}),
    questions: (bank.questions || []).map(sanitizeQuestionForStudent),
  };
}

/**
 * Removes any privileged teacher/operator question-bank caches (containing answer keys)
 * from localStorage on student devices so Inspect Element / Application Storage shows zero keys.
 */
export function purgeSensitiveQuestionCachesForStudent(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.QUESTIONS);
    localStorage.removeItem('cbt_cache_questions_v1');
    localStorage.removeItem('cbt_supabase_cache_questions_v1');
  } catch {
    // ignore storage errors
  }
}

const buildIntegrityKey = (studentNis: string, examId: string): string =>
  `${studentNis.trim()}__${examId.trim()}`;

/**
 * Checks whether a student has already accepted the Pakta Integritas / Exam Rules modal
 * for a specific exam_id in localStorage (prevents repetitive popups on accidental refresh).
 */
export function hasAcceptedExamIntegrity(studentNis: string, examId: string): boolean {
  if (!studentNis || !examId) return false;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EXAM_INTEGRITY_AGREEMENTS);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, number>;
    return Boolean(map && typeof map[buildIntegrityKey(studentNis, examId)] === 'number');
  } catch {
    return false;
  }
}

/**
 * Persists Pakta Integritas / Exam Rules consent per (student_nis, exam_id) in localStorage.
 */
export function saveExamIntegrityAgreement(studentNis: string, examId: string): void {
  if (!studentNis || !examId) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EXAM_INTEGRITY_AGREEMENTS);
    const map: Record<string, number> = raw ? JSON.parse(raw) : {};
    map[buildIntegrityKey(studentNis, examId)] = Date.now();
    localStorage.setItem(STORAGE_KEYS.EXAM_INTEGRITY_AGREEMENTS, JSON.stringify(map));
  } catch (e) {
    console.warn('Gagal menyimpan persetujuan pakta integritas:', e);
  }
}

/**
 * Clears Pakta Integritas consent (for a specific student+exam on Operator reset, or all on batch reset).
 */
export function clearExamIntegrityAgreement(studentNis?: string, examId?: string): void {
  try {
    if (!studentNis) {
      localStorage.removeItem(STORAGE_KEYS.EXAM_INTEGRITY_AGREEMENTS);
      return;
    }
    const raw = localStorage.getItem(STORAGE_KEYS.EXAM_INTEGRITY_AGREEMENTS);
    if (!raw) return;
    const map: Record<string, number> = JSON.parse(raw);
    if (examId) {
      delete map[buildIntegrityKey(studentNis, examId)];
    } else {
      const prefix = `${studentNis.trim()}__`;
      Object.keys(map).forEach(k => {
        if (k.startsWith(prefix)) delete map[k];
      });
    }
    localStorage.setItem(STORAGE_KEYS.EXAM_INTEGRITY_AGREEMENTS, JSON.stringify(map));
  } catch (e) {
    console.warn('Gagal menghapus persetujuan pakta integritas:', e);
  }
}

/**
 * Synchronously flush a single student's latest exam session into STORAGE_KEYS.SESSIONS
 * keyed strictly by `(student_nis / studentId, examId)` so multiple exams never collide.
 */
export function flushSingleSessionToLocalStorage(session: StudentExamSession): void {
  try {
    const existing = loadFromStorage<StudentExamSession[]>(STORAGE_KEYS.SESSIONS, []);
    const cleanNis = (session.nis || '').trim();
    const idx = existing.findIndex(
      s =>
        ((cleanNis && (s.nis || '').trim() === cleanNis) || s.studentId === session.studentId) &&
        s.examId === session.examId
    );
    const updated =
      idx >= 0
        ? existing.map((s, i) => (i === idx ? session : s))
        : [...existing, session];
    localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(updated));
  } catch (e) {
    console.warn('Gagal menyimpan backup sesi ujian ke localStorage:', e);
  }
}

/**
 * Clear all persisted CBT storage keys
 */
export function clearCbtStorage(): void {
  try {
    Object.values(STORAGE_KEYS).forEach(k => localStorage.removeItem(k));
    sessionStorage.removeItem(STORAGE_KEYS.ACTIVE_STUDENT_AUTH);
    sessionStorage.removeItem(STORAGE_KEYS.ACTIVE_USER_AUTH);
  } catch (e) {
    console.warn('Gagal membersihkan localStorage:', e);
  }
}

/**
 * Synchronize student sessions: ensures each active student has a corresponding session record
 * while preserving every distinct `(student_nis, exam_id)` session across multi-exam schedules.
 */
export function syncStudentSessions(
  students: Student[],
  currentSessions: StudentExamSession[],
  primaryExam: ExamSchedule
): StudentExamSession[] {
  const sessionsByStudent = new Map<string, StudentExamSession[]>();
  currentSessions.forEach(s => {
    const list = sessionsByStudent.get(s.studentId) || [];
    list.push(s);
    sessionsByStudent.set(s.studentId, list);
  });

  const updatedSessions: StudentExamSession[] = [];
  students.forEach(std => {
    const existingList = sessionsByStudent.get(std.id);
    if (existingList && existingList.length > 0) {
      // Deduplicate strictly by examId so multiple exams per student are preserved cleanly
      const seenExamIds = new Set<string>();
      existingList.forEach(existing => {
        if (seenExamIds.has(existing.examId)) return;
        seenExamIds.add(existing.examId);
        updatedSessions.push({
          ...existing,
          studentName: std.name,
          nis: std.nis,
          classId: std.classId,
          className: std.className
        });
      });
      return;
    }

    // New student session auto-created with composite `${nis}_${examId}` ID
    updatedSessions.push({
      id: `${std.nis.trim()}_${primaryExam.id.trim()}`,
      studentId: std.id,
      studentName: std.name,
      nis: std.nis,
      classId: std.classId,
      className: std.className,
      examId: primaryExam.id,
      examTitle: primaryExam.title,
      status: 'not_started',
      timeRemainingSeconds: primaryExam.durationMinutes * 60,
      violationsCount: 0,
      isLocked: false,
      extraTimeMinutes: 0,
      deviceInfo: 'CBT Client Baru',
      isOnline: false,
      lastHeartbeat: Date.now(),
      answers: {},
      scorePg: 0,
      scoreEssay: 0,
      finalScore: 0,
      isPassed: false
    });
  });

  return updatedSessions;
}

/**
 * Synchronize classes with active student count
 */
export function syncClassRoomCounts(classes: ClassRoom[], students: Student[]): ClassRoom[] {
  return classes.map(cls => {
    const count = students.filter(s => s.classId === cls.id || s.className.toLowerCase() === cls.name.toLowerCase()).length;
    return {
      ...cls,
      totalStudents: count
    };
  });
}
