import { Question, StudentExamSession } from '../types/cbt';
import { computeWeightedScore } from './questionWeighting';

const BROWSER_DEVICE_ID_KEY = 'SMPN12_CBT_BROWSER_DEVICE_ID';
const STUDENT_SESSION_PREFIX = 'SMPN12_CBT_STUDENT_SESS_';

/**
 * Generates or retrieves a persistent browser-specific device ID
 * and binds a deterministic unique session ID per student NIS.
 * Ensures concurrent multi-user logins from different devices never collide,
 * while allowing the same student to resume cleanly on their own device.
 */
export function getBrowserDeviceId(): string {
  try {
    let deviceId = localStorage.getItem(BROWSER_DEVICE_ID_KEY);
    if (!deviceId) {
      deviceId = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(BROWSER_DEVICE_ID_KEY, deviceId);
    }
    return deviceId;
  } catch {
    return `dev-mem-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getStudentSessionDeviceId(nis: string): string {
  const cleanNis = nis.trim();
  const browserId = getBrowserDeviceId();
  const storageKey = `${STUDENT_SESSION_PREFIX}${cleanNis}`;
  try {
    let tabSessionId = sessionStorage.getItem(storageKey);
    if (!tabSessionId) {
      // Tie the session ID directly to this browser's persistent ID + student NIS
      tabSessionId = `${browserId}__${cleanNis}`;
      sessionStorage.setItem(storageKey, tabSessionId);
      localStorage.setItem(storageKey, tabSessionId);
    }
    return tabSessionId;
  } catch {
    return `${browserId}__${cleanNis}`;
  }
}

export function clearStudentSessionDeviceId(nis: string): void {
  const cleanNis = nis.trim();
  const storageKey = `${STUDENT_SESSION_PREFIX}${cleanNis}`;
  try {
    sessionStorage.removeItem(storageKey);
    localStorage.removeItem(storageKey);
  } catch {
    // ignore storage errors
  }
}

export function detectClientDeviceInfo(): string {
  if (typeof navigator === 'undefined') return 'Browser CBT';
  const ua = navigator.userAgent || '';
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  let browser = 'Browser';
  if (ua.includes('Edg')) browser = 'Edge';
  else if (ua.includes('Chrome')) browser = 'Chrome';
  else if (ua.includes('Firefox')) browser = 'Firefox';
  else if (ua.includes('Safari')) browser = 'Safari';

  return `${browser} / ${isMobile ? 'HP (Mobile)' : 'Laptop/PC'}`;
}

/**
 * Calculates real-time automatic score (PG, PG Kompleks, Benar/Salah, Isian, Mencocokkan)
 * using the normalized 100 (objective-only) or 80 PG + 20 Essay = 100 weighting rule.
 */
export function calculateProvisionalScore(
  questions: Question[],
  answers: StudentExamSession['answers'],
  essayScore = 0
): { scorePg: number; scoreEssay: number; finalScore: number } {
  const { scorePg, scoreEssay, finalScore } = computeWeightedScore(questions, answers, essayScore);
  return {
    scorePg,
    scoreEssay,
    finalScore
  };
}

