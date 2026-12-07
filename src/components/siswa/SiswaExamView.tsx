import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  Clock, 
  Maximize, 
  Minimize, 
  ShieldAlert, 
  CheckCircle, 
  AlertTriangle, 
  ChevronLeft, 
  ChevronRight, 
  Send, 
  Bookmark, 
  RefreshCw, 
  LogOut, 
  Sparkles,
  Layers,
  Calendar,
  Lock,
  Unlock,
  Smartphone,
  Laptop,
  CheckCircle2,
  AlertCircle,
  Download,
  WifiOff,
  X,
  PauseCircle,
  Info,
  ZoomIn
} from 'lucide-react';
import { 
  Student, 
  ExamSchedule, 
  QuestionBank, 
  Question, 
  StudentExamSession, 
  ViolationType,
  SchoolSetting,
  isSessionCompleted
} from '../../types/cbt';
import { MathTextRenderer, containsMathSyntax } from '../common/MathTextRenderer';
import { ImageZoomModal } from '../common/ImageZoomModal';
import { ExamRulesModal } from './ExamRulesModal';
import { isQuestionMatchingClass, isExamMatchingStudentClass } from '../../utils/classGroups';
import { formatPointsDisplay, isEssayQuestion, roundScore2 } from '../../utils/questionWeighting';
import { buildShuffledExamQuestions, getDisplayOptionLetter } from '../../utils/examShuffle';
import { fetchServerData } from '../../utils/apiSync';
import { isSupabaseConfigured, supabaseConfigError } from '../../lib/supabaseClient';
import {
  submitExamToSupabase,
  SubmitExamResult,
  recordViolationToSupabase,
  fetchStudentSessionStatusFromSupabase,
  FetchStudentSessionStatusResult,
  syncSessionProgressWithDetails,
  syncLightweightStudentProgressToSupabase,
  mergeActiveStudentSessionWithRemote,
  mergeExamAnswers,
  FRIENDLY_OFFLINE_SUBMIT_MESSAGE,
  FLOATING_WINDOW_LOCK_REASON,
  FLOATING_WINDOW_AUTO_SUBMIT_LOCK_REASON,
  OPERATOR_RESUME_APPROVAL_MESSAGE,
  getPendingSubmissionForExam,
  removePendingSubmission,
  flushPendingSubmissionsToSupabase,
  calculateUnlockCooldown,
  formatCooldownMMSS,
  calculateLogoutPenalty,
  recordCooldownEscapeToSupabase
} from '../../services/supabaseExamService';
import {
  loadPersistedStudentSession,
  savePersistedStudentSession,
  clearActiveExamFromPersistedStudentSession,
  flushSingleSessionToLocalStorage,
  hasAcceptedExamIntegrity,
  saveExamIntegrityAgreement
} from '../../utils/dataSync';
import { validateExamSchedule, formatDateIndo } from '../../utils/scheduleValidator';
import { downloadExamCardsAsHtml } from '../../utils/cardDownloader';
import { 
  getStudentSessionDeviceId, 
  detectClientDeviceInfo 
} from '../../utils/sessionDevice';
import {
  enterFullscreen as requestBrowserFullscreen,
  exitFullscreenSafely,
  isCurrentlyFullscreen,
  isFullscreenSupported,
  addFullscreenChangeListener
} from '../../utils/fullscreen';

// Screen-off tolerance: phone screen turning off / sleeping <= 3 minutes (180,000 ms) is NOT counted as a violation.
// Exceeding 3 minutes triggers a violation immediately.
const SCREEN_OFF_GRACE_MS = 3 * 60 * 1000;
// Focus verification grace delay (1.5 seconds) on window.blur / !document.hasFocus():
// Prevents false-positive Floating Window penalties caused by hard/long touch presses on mobile navigation buttons
// or brief OS touch-callout glitches, while still reliably catching real Floating Windows / overlay apps.
const BLUR_VERIFY_DELAY_MS = 1500;
// Internal UI interaction guard window (500 ms) when student taps/presses buttons, options, modals, or inputs.
const INTERNAL_INTERACTION_GRACE_MS = 500;
// Suppress false-positive 'context_menu' penalties caused by mobile touch long-press (still blocks menu via preventDefault).
const TOUCH_CONTEXTMENU_SUPPRESS_MS = 1500;

interface ViewportBaseline {
  width: number;
  height: number;
  outerWidth: number;
  outerHeight: number;
}

function isEditableElementCurrentlyFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const activeEl = document.activeElement;
  if (!activeEl) return false;
  const tag = activeEl.tagName.toLowerCase();
  return tag === 'textarea' || tag === 'input' || tag === 'select' || (activeEl as HTMLElement).isContentEditable;
}

function detectSplitScreenViewport(baseline: ViewportBaseline): boolean {
  if (typeof window === 'undefined') return false;
  const curW = window.innerWidth;
  const curH = window.innerHeight;
  const screenAvailW = window.screen?.availWidth || baseline.width;
  const screenAvailH = window.screen?.availHeight || baseline.height;

  // Natural phone orientation rotation (portrait <-> landscape): update baseline, NOT a violation
  const looksLikeRotation =
    Math.abs(curW - baseline.height) < 140 && Math.abs(curH - baseline.width) < 140;
  if (looksLikeRotation) {
    baseline.width = curW;
    baseline.height = curH;
    baseline.outerWidth = window.outerWidth || curW;
    baseline.outerHeight = window.outerHeight || curH;
    return false;
  }

  // Update baseline upward if user maximizes or enters fullscreen
  if (curW > baseline.width) baseline.width = curW;
  if (curH > baseline.height) baseline.height = curH;

  // 1. Horizontal shrink (>20% narrower than baseline/screen) — side-by-side Split Screen or resized floating browser
  const refW = Math.min(baseline.width, screenAvailW);
  if (refW > 0 && curW < refW * 0.8) {
    return true;
  }

  // 2. Vertical OS window shrink (>20% shorter than available screen — top/bottom Android Split Screen)
  const outerH = window.outerHeight || curH;
  const outerHRatio = screenAvailH > 0 ? outerH / screenAvailH : 1;
  if (screenAvailH >= 500 && outerHRatio < 0.8) {
    return true;
  }

  // 3. Sudden viewport height collapse (>20%) when NO editable input/textarea/select is focused
  // (excludes Android virtual keyboard sliding up when typing essays/short answers)
  if (!isEditableElementCurrentlyFocused() && baseline.height >= 450 && curH < baseline.height * 0.8) {
    return true;
  }

  return false;
}

interface SiswaExamViewProps {
  student: Student;
  exam: ExamSchedule;
  availableExams?: ExamSchedule[];
  studentSessions?: StudentExamSession[];
  onSelectExam?: (exam: ExamSchedule) => void;
  onReturnToScheduleList?: (preferredNextExamId?: string) => Promise<void> | void;
  questionBank: QuestionBank;
  session: StudentExamSession;
  onUpdateSession: (updatedSession: StudentExamSession, options?: { skipSupabaseMirror?: boolean }) => void;
  onSubmitStudentExam?: (params: {
    session: StudentExamSession;
    exam: ExamSchedule;
    forcedStatus?: 'completed' | 'force_submitted';
    customLockReason?: string;
    keepLocked?: boolean;
    floatingWindowCount?: number;
    onRetryStatus?: (attempt: number, maxAttempts: number, statusMessage: string) => void;
  }) => Promise<SubmitExamResult>;
  onRecordViolation: (type: ViolationType, details: string) => void;
  schoolSetting: SchoolSetting;
  onExitExam: () => void;
  onSupabaseError?: (message: string) => void;
  onSupabaseSuccess?: () => void;
  onRefreshSchedules?: () => Promise<void>;
  operatorResumeNotice?: string | null;
  onDismissOperatorResumeNotice?: () => void;
}

export const SiswaExamView: React.FC<SiswaExamViewProps> = ({
  student,
  exam,
  availableExams = [],
  studentSessions = [],
  onSelectExam,
  onReturnToScheduleList,
  questionBank,
  session,
  onUpdateSession,
  onSubmitStudentExam,
  onRecordViolation,
  schoolSetting,
  onExitExam,
  onSupabaseError,
  onSupabaseSuccess,
  onRefreshSchedules,
  operatorResumeNotice = null,
  onDismissOperatorResumeNotice
}) => {
  const persistedForExam = (() => {
    const p = loadPersistedStudentSession();
    if (!p) return null;
    if (p.student_nis.trim() !== student.nis.trim()) return null;
    // Match strictly to the exact active_exam_id so Session 1 never bleeds into Session 2
    if (!p.active_exam_id || p.active_exam_id !== exam.id) return null;
    return p;
  })();

  const [justCompletedExamId, setJustCompletedExamId] = useState<string | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(() =>
    Math.max(0, session.currentQuestionIndex ?? persistedForExam?.current_question_index ?? 0)
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => isCurrentlyFullscreen());
  const [isFallbackFullscreen, setIsFallbackFullscreen] = useState<boolean>(
    () => !isFullscreenSupported()
  );
  const [hasStarted, setHasStarted] = useState<boolean>(() =>
    !isSessionCompleted(session.status) &&
    (session.status === 'in_progress' ||
      session.isLocked ||
      session.status === 'locked' ||
      Boolean(persistedForExam?.has_started))
  );
  const [timeRemaining, setTimeRemaining] = useState<number>(() => {
    const defaultSec = (exam.durationMinutes || 90) * 60;
    const isInitiallyLocked = Boolean(session.isLocked || session.status === 'locked');
    const frozenSess =
      typeof session.frozenRemainingSeconds === 'number' && session.frozenRemainingSeconds > 0
        ? session.frozenRemainingSeconds
        : null;
    const frozenPersisted =
      typeof persistedForExam?.frozen_remaining_seconds === 'number' &&
      persistedForExam.frozen_remaining_seconds > 0
        ? persistedForExam.frozen_remaining_seconds
        : null;
    if (isInitiallyLocked && (frozenSess !== null || frozenPersisted !== null)) {
      return frozenSess ?? frozenPersisted ?? defaultSec;
    }
    const sessTime = session.timeRemainingSeconds;
    const persistedTime = persistedForExam?.time_remaining_seconds;
    if (typeof sessTime === 'number' && sessTime > 0 && typeof persistedTime === 'number' && persistedTime > 0) {
      return Math.min(sessTime, persistedTime);
    }
    return (typeof sessTime === 'number' && sessTime > 0 ? sessTime : null) ??
      (typeof persistedTime === 'number' && persistedTime > 0 ? persistedTime : null) ??
      defaultSec;
  });
  const [frozenRemainingSeconds, setFrozenRemainingSeconds] = useState<number | null>(() => {
    if (session.isLocked || session.status === 'locked') {
      const candidate =
        session.frozenRemainingSeconds ??
        persistedForExam?.frozen_remaining_seconds ??
        session.timeRemainingSeconds;
      return typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0
        ? Math.round(candidate)
        : null;
    }
    return null;
  });
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [rulesModalExam, setRulesModalExam] = useState<ExamSchedule | null>(null);
  const [isStartingFromModal, setIsStartingFromModal] = useState(false);
  const [startGuardError, setStartGuardError] = useState<string | null>(null);
  const [zoomedImage, setZoomedImage] = useState<{ src: string; caption: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitRetryStatus, setSubmitRetryStatus] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isQueuedOffline, setIsQueuedOffline] = useState<boolean>(() =>
    Boolean(getPendingSubmissionForExam(student.nis, exam.id))
  );
  const [isAutoSyncingQueue, setIsAutoSyncingQueue] = useState<boolean>(false);
  const [syncErrorBanner, setSyncErrorBanner] = useState<string | null>(null);
  const [isCheckingUnlock, setIsCheckingUnlock] = useState(false);
  const [isRefreshingSchedule, setIsRefreshingSchedule] = useState(false);
  const [unlockCheckNotice, setUnlockCheckNotice] = useState<{
    type: 'info' | 'warning' | 'error';
    message: string;
  } | null>(null);
  // Pure local state as the single source of truth for student answers during active exam
  // (immune to polling/realtime echoes overwriting essay text while the student is typing)
  const [localAnswers, setLocalAnswers] = useState<StudentExamSession['answers']>(() => ({
    ...(session.answers || {})
  }));
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [violationAlert, setViolationAlert] = useState<{
    show: boolean;
    title: string;
    msg: string;
    count: number;
    max: number;
  } | null>(null);
  const [focusLostWarning, setFocusLostWarning] = useState<{
    active: boolean;
    reason: string;
    isSplitScreen: boolean;
    isFullscreenExit?: boolean;
    isFloatingWindow?: boolean;
    floatingWindowCount?: number;
    focusReturned: boolean;
  } | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(() => {
    if (
      isSessionCompleted(session.status) ||
      session.isLocked ||
      session.status === 'locked' ||
      session.status === 'not_started'
    ) {
      return null;
    }
    const fromSession =
      typeof session.unlockCooldownUntil === 'number' && session.unlockCooldownUntil > 0
        ? session.unlockCooldownUntil
        : 0;
    const fromStorage =
      typeof persistedForExam?.unlock_cooldown_until === 'number' &&
      persistedForExam.unlock_cooldown_until > 0
        ? persistedForExam.unlock_cooldown_until
        : 0;
    const best = Math.max(fromSession, fromStorage);
    return best > Date.now() ? best : null;
  });
  const [cooldownEscapeAlert, setCooldownEscapeAlert] = useState<string | null>(null);
  const [cooldownFocusShield, setCooldownFocusShield] = useState<{
    active: boolean;
    reason: string;
    isSplitScreen: boolean;
    isFullscreenExit?: boolean;
    focusReturned: boolean;
  } | null>(null);
  const [screenOffNotice, setScreenOffNotice] = useState<string | null>(null);
  const [localResumeNotice, setLocalResumeNotice] = useState<string | null>(null);
  const [showMobileQuestionList, setShowMobileQuestionList] = useState(false);

  const reportSyncError = (message: string) => {
    // Silent Background Queue Mode: never alarm students with red database/network error banners;
    // failed writes are queued automatically in localStorage and retried every 15 seconds.
    console.warn('[CBT Student Silent Sync]', message);
  };

  const clearSyncError = () => {
    setSyncErrorBanner(null);
    onSupabaseSuccess?.();
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<StudentExamSession>(session);
  const localAnswersRef = useRef<StudentExamSession['answers']>(localAnswers);
  const timeRemainingRef = useRef<number>(timeRemaining);
  const frozenRemainingSecondsRef = useRef<number | null>(frozenRemainingSeconds);
  const currentQuestionIndexRef = useRef<number>(currentQuestionIndex);
  const hasStartedRef = useRef<boolean>(hasStarted);
  const isSubmittingRef = useRef<boolean>(false);
  const isIntentionalFullscreenExitRef = useRef<boolean>(false);
  const wasInFullscreenRef = useRef<boolean>(isCurrentlyFullscreen());
  const isPageUnloadingRef = useRef<boolean>(false);
  const lastViolationAtRef = useRef<number>(0);
  const lastCooldownEscapeAtRef = useRef<number>(0);
  const autoSubmitLogoutTriggeredRef = useRef<string | null>(null);
  const autoSubmitFloatingTriggeredRef = useRef<string | null>(null);
  const focusLostStartedAtRef = useRef<number | null>(null);
  const lastSustainedPenaltyAtRef = useRef<number>(0);
  const isSplitScreenActiveRef = useRef<boolean>(false);
  // Internal UI interaction guard (500ms) + 1.5s focus-loss grace tracking to eliminate mobile hard-press false positives
  const isInternalInteractionRef = useRef<boolean>(false);
  const internalInteractionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTouchInteractionAtRef = useRef<number>(0);
  const pendingBlurStartedAtRef = useRef<number | null>(null);
  const cooldownPendingBlurStartedAtRef = useRef<number | null>(null);

  const markInternalInteraction = useCallback(() => {
    isInternalInteractionRef.current = true;
    if (internalInteractionTimerRef.current) {
      clearTimeout(internalInteractionTimerRef.current);
    }
    internalInteractionTimerRef.current = setTimeout(() => {
      isInternalInteractionRef.current = false;
      internalInteractionTimerRef.current = null;
    }, INTERNAL_INTERACTION_GRACE_MS);
  }, []);

  const markTouchInternalInteraction = useCallback(() => {
    lastTouchInteractionAtRef.current = Date.now();
    markInternalInteraction();
  }, [markInternalInteraction]);

  const markPointerInternalInteraction = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        lastTouchInteractionAtRef.current = Date.now();
      }
      markInternalInteraction();
    },
    [markInternalInteraction]
  );

  useEffect(() => {
    return () => {
      if (internalInteractionTimerRef.current) {
        clearTimeout(internalInteractionTimerRef.current);
        internalInteractionTimerRef.current = null;
      }
    };
  }, []);
  const cooldownFocusLostStartedAtRef = useRef<number | null>(null);
  const cooldownLastSustainedPenaltyAtRef = useRef<number>(0);
  const cooldownIsSplitScreenRef = useRef<boolean>(false);
  const cooldownUntilRef = useRef<number | null>(cooldownUntil);
  const screenHiddenAtRef = useRef<number | null>(null);
  const screenOffNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void>; released?: boolean } | null>(null);
  const lastExamIdRef = useRef<string>(exam.id);
  const textDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasPendingTextSyncRef = useRef<boolean>(false);
  const initialMountHydratedExamRef = useRef<string | null>(null);

  const screenHiddenStorageKey = `cbt_screen_off_at_${student.nis}_${exam.id}`;

  const [hiddenAtState, setHiddenAtState] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(screenHiddenStorageKey);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });

  const getPersistedScreenHiddenAt = (): number | null => {
    if (screenHiddenAtRef.current !== null) return screenHiddenAtRef.current;
    if (hiddenAtState !== null) {
      screenHiddenAtRef.current = hiddenAtState;
      return hiddenAtState;
    }
    try {
      const raw = localStorage.getItem(screenHiddenStorageKey);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > 0) {
          screenHiddenAtRef.current = parsed;
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return null;
  };

  const markScreenHiddenNow = (): number => {
    const existing = getPersistedScreenHiddenAt();
    if (existing !== null) return existing;
    const now = Date.now();
    screenHiddenAtRef.current = now;
    setHiddenAtState(now);
    try {
      localStorage.setItem(screenHiddenStorageKey, String(now));
    } catch {
      // ignore
    }
    return now;
  };

  const clearScreenHiddenMarker = () => {
    screenHiddenAtRef.current = null;
    setHiddenAtState(null);
    try {
      localStorage.removeItem(screenHiddenStorageKey);
    } catch {
      // ignore
    }
  };

  const showBriefScreenOffNotice = (elapsedSec: number) => {
    if (elapsedSec < 3) return;
    if (screenOffNoticeTimerRef.current) {
      clearTimeout(screenOffNoticeTimerRef.current);
    }
    setScreenOffNotice(
      `Layar HP sempat mati/redup selama ${formatCooldownMMSS(elapsedSec)} (≤ 3 menit) — tidak dihitung sebagai pelanggaran. Mohon jaga layar tetap menyala selama ujian.`
    );
    screenOffNoticeTimerRef.current = setTimeout(() => {
      setScreenOffNotice(null);
      screenOffNoticeTimerRef.current = null;
    }, 9000);
  };

  useEffect(() => {
    cooldownUntilRef.current = cooldownUntil;
  }, [cooldownUntil]);

  useEffect(() => {
    isSubmittingRef.current = isSubmitting;
  }, [isSubmitting]);

  // Keep native fullscreen state synchronized across standard + vendor-prefixed events
  useEffect(() => {
    const syncNativeFullscreen = () => {
      const active = isCurrentlyFullscreen();
      setIsFullscreen(active);
      if (active) {
        wasInFullscreenRef.current = true;
        setIsFallbackFullscreen(false);
      }
    };
    syncNativeFullscreen();
    return addFullscreenChangeListener(syncNativeFullscreen);
  }, []);

  useEffect(() => {
    return () => {
      if (screenOffNoticeTimerRef.current) {
        clearTimeout(screenOffNoticeTimerRef.current);
      }
    };
  }, []);

  // Screen Wake Lock API: proactively keep student's phone screen awake during active exam & cooldown
  useEffect(() => {
    const shouldKeepAwake =
      hasStarted &&
      !isSessionCompleted(session.status) &&
      session.status !== 'not_started';

    if (!shouldKeepAwake) {
      if (wakeLockSentinelRef.current) {
        void wakeLockSentinelRef.current.release().catch(() => {});
        wakeLockSentinelRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const requestWakeLock = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void>; released?: boolean }> };
        };
        if (nav.wakeLock && typeof nav.wakeLock.request === 'function') {
          if (wakeLockSentinelRef.current && !wakeLockSentinelRef.current.released) return;
          const sentinel = await nav.wakeLock.request('screen');
          if (cancelled) {
            void sentinel.release().catch(() => {});
            return;
          }
          wakeLockSentinelRef.current = sentinel;
        }
      } catch {
        // Wake Lock not supported or blocked by battery saver — gracefully ignore
      }
    };

    void requestWakeLock();

    const onVisibilityWake = () => {
      if (document.visibilityState === 'visible') {
        void requestWakeLock();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityWake);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityWake);
      if (wakeLockSentinelRef.current) {
        void wakeLockSentinelRef.current.release().catch(() => {});
        wakeLockSentinelRef.current = null;
      }
    };
  }, [hasStarted, session.status]);

  // Dirty flag: tracks whether student made new answer changes since the last cloud sync
  // so 3-minute emergency sync ONLY sends a request if answers actually changed (0 requests if idle).
  const hasUnsavedCloudDeltaRef = useRef<boolean>(false);

  const clearTextDebounceTimer = () => {
    if (textDebounceTimerRef.current) {
      clearTimeout(textDebounceTimerRef.current);
      textDebounceTimerRef.current = null;
    }
  };

  // Sync prop updates onto sessionRef WITHOUT letting parent re-renders overwrite active localAnswers,
  // while ALWAYS restoring answers from Supabase if parent hydrated recovered answers (e.g., Operator allowed resume)
  useEffect(() => {
    const switchedExam = lastExamIdRef.current !== exam.id;
    const prevSess = sessionRef.current;
    const isExplicitReset =
      session.status === 'not_started' &&
      !session.isLocked &&
      Object.keys(session.answers || {}).length === 0 &&
      (prevSess.status !== 'not_started' || Object.keys(localAnswersRef.current || {}).length > 0);

    const transitionedFromStoppedToResume =
      (isSessionCompleted(prevSess.status) || prevSess.isLocked || prevSess.status === 'locked') &&
      session.status === 'in_progress' &&
      !session.isLocked;

    const incomingAnswerCount = Object.keys(session.answers || {}).length;
    const currentLocalAnswerCount = Object.keys(localAnswersRef.current || {}).length;
    const hasRecoveredAnswers =
      !isExplicitReset &&
      incomingAnswerCount > 0 &&
      (incomingAnswerCount > currentLocalAnswerCount || transitionedFromStoppedToResume);

    if (switchedExam || isExplicitReset) {
      clearTextDebounceTimer();
      hasPendingTextSyncRef.current = false;
      hasUnsavedCloudDeltaRef.current = false;
      if (switchedExam) {
        lastExamIdRef.current = exam.id;
        initialMountHydratedExamRef.current = null;
      }
      const freshAnswers = { ...(session.answers || {}) };
      localAnswersRef.current = freshAnswers;
      setLocalAnswers(freshAnswers);
      sessionRef.current = { ...session, answers: freshAnswers };
    } else if (hasRecoveredAnswers) {
      const mergedRecovered = mergeExamAnswers(session.answers, localAnswersRef.current);
      localAnswersRef.current = mergedRecovered;
      setLocalAnswers(mergedRecovered);
      sessionRef.current = { ...session, answers: mergedRecovered };
      if (transitionedFromStoppedToResume) {
        removePendingSubmission(student.nis, exam.id);
        setJustCompletedExamId(null);
        setHasStarted(true);
        setLocalResumeNotice(OPERATOR_RESUME_APPROVAL_MESSAGE);
        void requestBrowserFullscreen();
      }
    } else {
      sessionRef.current = {
        ...session,
        answers: localAnswersRef.current
      };
      if (transitionedFromStoppedToResume) {
        removePendingSubmission(student.nis, exam.id);
        setJustCompletedExamId(null);
        setHasStarted(true);
        setLocalResumeNotice(OPERATOR_RESUME_APPROVAL_MESSAGE);
        void requestBrowserFullscreen();
      }
    }
  }, [session, exam.id, student.nis]);

  // Clear pending debounce timer on unmount or exam switch
  useEffect(() => {
    return () => {
      clearTextDebounceTimer();
    };
  }, [exam.id]);

  useEffect(() => {
    timeRemainingRef.current = timeRemaining;
  }, [timeRemaining]);

  useEffect(() => {
    currentQuestionIndexRef.current = currentQuestionIndex;
  }, [currentQuestionIndex]);

  useEffect(() => {
    hasStartedRef.current = hasStarted;
  }, [hasStarted]);

  // Synchronously persist active student exam snapshot to localStorage (survives page refresh)
  const persistExamSnapshotLocally = (
    targetSession: StudentExamSession,
    startedOverride?: boolean
  ) => {
    flushSingleSessionToLocalStorage(targetSession);
    if (isSessionCompleted(targetSession.status)) {
      // Keep student login identity intact; clear ONLY the completed active_exam_id
      clearActiveExamFromPersistedStudentSession();
      return;
    }
    const isStartedNow =
      typeof startedOverride === 'boolean'
        ? startedOverride
        : Boolean(
            hasStartedRef.current ||
              targetSession.status === 'in_progress' ||
              targetSession.isLocked ||
              targetSession.status === 'locked'
          );
    const isTargetLocked = Boolean(targetSession.isLocked || targetSession.status === 'locked');
    const persistedFrozenSec = isTargetLocked
      ? Math.max(
          0,
          Math.round(
            targetSession.frozenRemainingSeconds ??
              frozenRemainingSecondsRef.current ??
              targetSession.timeRemainingSeconds ??
              timeRemainingRef.current
          )
        )
      : null;
    const effectiveRemainingSec =
      persistedFrozenSec !== null
        ? persistedFrozenSec
        : targetSession.timeRemainingSeconds ?? timeRemainingRef.current;

    savePersistedStudentSession({
      role: 'siswa',
      student_id: student.id,
      student_nis: student.nis,
      student_name: student.name,
      class_id: student.classId,
      class_name: student.className,
      active_exam_id: exam.id,
      active_session_id: targetSession.id,
      has_started: isStartedNow,
      current_question_index: targetSession.currentQuestionIndex ?? currentQuestionIndexRef.current,
      time_remaining_seconds: effectiveRemainingSec,
      frozen_remaining_seconds: persistedFrozenSec,
      violations_count: targetSession.violationsCount ?? 0,
      floating_window_count: Math.max(0, targetSession.floatingWindowCount ?? 0),
      is_locked: isTargetLocked,
      lock_count: Math.max(0, targetSession.lockCount ?? 0),
      logout_count: Math.max(0, targetSession.logoutCount ?? 0),
      unlock_cooldown_until:
        !isTargetLocked &&
        typeof targetSession.unlockCooldownUntil === 'number' &&
        targetSession.unlockCooldownUntil > 0
          ? targetSession.unlockCooldownUntil
          : null,
      saved_at: Date.now()
    });
  };

  // Flush exact timer, current question index, answers, and violation state before browser reload
  useEffect(() => {
    const flushBeforeUnload = () => {
      isPageUnloadingRef.current = true;
      const latest = sessionRef.current;
      if (isSessionCompleted(latest.status)) {
        clearActiveExamFromPersistedStudentSession();
        return;
      }
      const isLatestLocked = Boolean(latest.isLocked || latest.status === 'locked');
      const frozenOrCurrentSec = isLatestLocked
        ? (frozenRemainingSecondsRef.current ?? latest.frozenRemainingSeconds ?? timeRemainingRef.current)
        : timeRemainingRef.current;
      const snapshot: StudentExamSession = {
        ...latest,
        answers: localAnswersRef.current,
        currentQuestionIndex: currentQuestionIndexRef.current,
        timeRemainingSeconds: frozenOrCurrentSec,
        frozenRemainingSeconds: isLatestLocked ? frozenOrCurrentSec : undefined,
        lastHeartbeat: Date.now(),
        updatedAt: new Date().toISOString()
      };
      persistExamSnapshotLocally(snapshot, hasStartedRef.current);
    };

    const onPageShow = () => {
      isPageUnloadingRef.current = false;
    };

    window.addEventListener('beforeunload', flushBeforeUnload);
    window.addEventListener('pagehide', flushBeforeUnload);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      window.removeEventListener('beforeunload', flushBeforeUnload);
      window.removeEventListener('pagehide', flushBeforeUnload);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [student.id, student.nis, student.name, student.classId, student.className, exam.id]);

  // Keep local exam screen synchronized strictly with the currently selected `exam.id` & its own session
  useEffect(() => {
    const defaultSec = (exam.durationMinutes || 90) * 60;
    if (session.status === 'not_started' && !session.isLocked) {
      clearScreenHiddenMarker();
      setHasStarted(false);
      setViolationAlert(null);
      setShowSubmitConfirm(false);
      setSubmitError(null);
      setUnlockCheckNotice(null);
      setCooldownUntil(null);
      setFrozenRemainingSeconds(null);
      frozenRemainingSecondsRef.current = null;
      setCurrentQuestionIndex(0);
      const nextSec = session.timeRemainingSeconds > 0 ? session.timeRemainingSeconds : defaultSec;
      timeRemainingRef.current = nextSec;
      setTimeRemaining(nextSec);
    } else if (isSessionCompleted(session.status)) {
      clearScreenHiddenMarker();
      clearActiveExamFromPersistedStudentSession();
      setViolationAlert(null);
      setShowSubmitConfirm(false);
      setCooldownUntil(null);
      setFrozenRemainingSeconds(null);
      frozenRemainingSecondsRef.current = null;
      // Only show the completion card if the student JUST submitted this exam; otherwise keep on Schedule List
      if (justCompletedExamId !== exam.id) {
        setHasStarted(false);
      }
    } else if (session.isLocked || session.status === 'locked') {
      clearScreenHiddenMarker();
      setHasStarted(true);
      setViolationAlert(null);
      setCooldownUntil(null);
      const frozenSec = Math.max(
        0,
        Math.round(
          session.frozenRemainingSeconds ??
            frozenRemainingSecondsRef.current ??
            (session.timeRemainingSeconds > 0 ? session.timeRemainingSeconds : defaultSec)
        )
      );
      frozenRemainingSecondsRef.current = frozenSec;
      setFrozenRemainingSeconds(frozenSec);
      timeRemainingRef.current = frozenSec;
      setTimeRemaining(frozenSec);
    } else if (!session.isLocked && session.status === 'in_progress') {
      setJustCompletedExamId(prev => (prev === exam.id ? null : prev));
      setHasStarted(true);
      setViolationAlert(null);
      setFrozenRemainingSeconds(null);
      frozenRemainingSecondsRef.current = null;
      const nextCooldown =
        typeof session.unlockCooldownUntil === 'number' && session.unlockCooldownUntil > Date.now()
          ? session.unlockCooldownUntil
          : null;
      setCooldownUntil(prev => {
        if (nextCooldown) return nextCooldown;
        // Preserve unexpired localStorage cooldown on initial mount if prop hasn't synced yet
        if (prev && prev > Date.now() && lastExamIdRef.current === exam.id) return prev;
        return null;
      });
      setCurrentQuestionIndex(Math.max(0, session.currentQuestionIndex || 0));
      const restoredSec = session.timeRemainingSeconds > 0 ? session.timeRemainingSeconds : defaultSec;
      timeRemainingRef.current = restoredSec;
      setTimeRemaining(restoredSec);
    }
  }, [exam.id, session.status, session.isLocked, session.id, session.adminActionAt, session.unlockCooldownUntil, session.frozenRemainingSeconds, exam.durationMinutes, justCompletedExamId]);

  // Live Clock to track exam schedule timing & cooldown countdown in real-time
  const [nowTime, setNowTime] = useState<Date>(() => new Date());
  useEffect(() => {
    const clockTimer = setInterval(() => {
      setNowTime(new Date());
    }, 1000);
    return () => clearInterval(clockTimer);
  }, []);

  // Progressive Unlock Cooldown Penalty live status
  const isInCooldown =
    !isSessionCompleted(session.status) &&
    !session.isLocked &&
    session.status !== 'locked' &&
    session.status !== 'not_started' &&
    Boolean(cooldownUntil && cooldownUntil > nowTime.getTime());

  const cooldownRemainingSec =
    isInCooldown && cooldownUntil
      ? Math.max(0, Math.ceil((cooldownUntil - nowTime.getTime()) / 1000))
      : 0;

  // Automatically close cooldown screen & resume exam once countdown reaches 00:00
  useEffect(() => {
    if (!cooldownUntil) return;
    if (nowTime.getTime() >= cooldownUntil) {
      setCooldownUntil(null);
      setCooldownEscapeAlert(null);
      const latest = sessionRef.current;
      if (latest.unlockCooldownUntil) {
        const resumedSession: StudentExamSession = {
          ...latest,
          unlockCooldownUntil: undefined,
          lockReason: undefined,
          updatedAt: new Date().toISOString(),
        };
        sessionRef.current = resumedSession;
        persistExamSnapshotLocally(resumedSession, hasStartedRef.current);
        onUpdateSession(resumedSession, { skipSupabaseMirror: true });
      }
    }
  }, [cooldownUntil, nowTime]);

  // Safeguard: If session has floatingWindowCount >= 3 and is somehow not locked yet, lock & freeze remaining time immediately
  // (3x logout still triggers auto-submit).
  useEffect(() => {
    if (isSessionCompleted(session.status) || isSubmitting) {
      return;
    }
    if ((session.floatingWindowCount || 0) >= 3 && !session.isLocked && session.status !== 'locked') {
      const triggerKey = `${student.nis}_${exam.id}_fw_lock_${session.floatingWindowCount}`;
      if (autoSubmitFloatingTriggeredRef.current === triggerKey) return;
      autoSubmitFloatingTriggeredRef.current = triggerKey;
      const frozenSec = Math.max(
        0,
        Math.round(frozenRemainingSecondsRef.current ?? session.frozenRemainingSeconds ?? timeRemainingRef.current)
      );
      frozenRemainingSecondsRef.current = frozenSec;
      setFrozenRemainingSeconds(frozenSec);
      timeRemainingRef.current = frozenSec;
      setTimeRemaining(frozenSec);
      const lockedFloatingSession: StudentExamSession = {
        ...sessionRef.current,
        status: 'locked',
        isLocked: true,
        lockReason: FLOATING_WINDOW_LOCK_REASON,
        timeRemainingSeconds: frozenSec,
        frozenRemainingSeconds: frozenSec,
        unlockCooldownUntil: undefined,
        answers: localAnswersRef.current,
        updatedAt: new Date().toISOString(),
      };
      sessionRef.current = lockedFloatingSession;
      persistExamSnapshotLocally(lockedFloatingSession, true);
      onUpdateSession(lockedFloatingSession, { skipSupabaseMirror: true });
      return;
    }
    if (session.isLocked || session.status === 'locked') {
      return;
    }
    if ((session.logoutCount || 0) >= 3) {
      const triggerKey = `${student.nis}_${exam.id}_${session.logoutCount}`;
      if (autoSubmitLogoutTriggeredRef.current === triggerKey) return;
      autoSubmitLogoutTriggeredRef.current = triggerKey;
      void submitExam(
        'completed',
        'Auto-Submit: Mencapai batas 3x keluar akun (logout) saat ujian berlangsung'
      );
    }
  }, [
    session.status,
    session.isLocked,
    session.logoutCount,
    session.floatingWindowCount,
    student.nis,
    exam.id,
    isSubmitting,
  ]);

  // Hardened Cooldown Anti-Cheat Watchdog (ALL sensors fully active during 1m / 3m / 5m / 7m Cooldown):
  // - Monitors window.blur, !document.hasFocus() (1s interval), Floating Window / Pop-up View, Split Screen / resize, AND tab switch (visibilitychange)
  // - Immediately freezes & resets timer to 7 minutes (Date.now() + 7 * 60 * 1000) and saves to Supabase
  // - Displays opaque full-screen red alert covering the entire viewport until acknowledged
  // - Sustained Floating Window / Split Screen (>5s) escalates repeatedly until max violations -> re-lock (is_locked=true) or Auto-Submit
  useEffect(() => {
    if (!isInCooldown || isSessionCompleted(session.status) || session.isLocked) {
      setCooldownFocusShield(null);
      cooldownFocusLostStartedAtRef.current = null;
      cooldownLastSustainedPenaltyAtRef.current = 0;
      cooldownIsSplitScreenRef.current = false;
      return;
    }

    const SUSTAINED_COOLDOWN_FLOATING_MS = 5000;
    const COOLDOWN_FLOATING_REASON =
      'Membuka jendela mengambang (Floating Window) / aplikasi lain saat masa tunggu';

    const cooldownBaseline: ViewportBaseline = {
      width: window.innerWidth,
      height: window.innerHeight,
      outerWidth: window.outerWidth || window.innerWidth,
      outerHeight: window.outerHeight || window.innerHeight,
    };

    let blurCheckTimer: ReturnType<typeof setTimeout> | null = null;
    let cooldownFsVerifyTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerCooldownEscape = (reason: string, bypassCooldown = false) => {
      if (isPageUnloadingRef.current) return;
      const latest = sessionRef.current;
      if (isSessionCompleted(latest.status) || latest.isLocked) return;

      const now = Date.now();
      if (!bypassCooldown && now - lastCooldownEscapeAtRef.current < 2500) return;
      lastCooldownEscapeAtRef.current = now;

      // Optimistically reset cooldown timer to 7 minutes immediately & persist to localStorage
      const optimisticUntil = Math.max(
        cooldownUntilRef.current || 0,
        now + 7 * 60 * 1000
      );
      cooldownUntilRef.current = optimisticUntil;
      setCooldownUntil(optimisticUntil);

      const latestWithAnswers: StudentExamSession = {
        ...latest,
        answers: localAnswersRef.current,
        currentQuestionIndex: currentQuestionIndexRef.current,
        timeRemainingSeconds: timeRemainingRef.current,
        unlockCooldownUntil: optimisticUntil,
      };
      sessionRef.current = latestWithAnswers;
      persistExamSnapshotLocally(latestWithAnswers, true);

      onRecordViolation('cooldown_escape', `Pelanggaran saat masa tunggu (${reason})`);

      void recordCooldownEscapeToSupabase({
        session: latestWithAnswers,
        questions,
        exam,
        reason,
        maxViolations: schoolSetting.maxViolations || 3,
      }).then(res => {
        if (!res.success && res.error) {
          reportSyncError(`Gagal mencatat pelanggaran masa tunggu ke Supabase: ${res.error}`);
        } else if (res.success) {
          clearSyncError();
        }

        sessionRef.current = res.session;
        onUpdateSession(res.session, { skipSupabaseMirror: true });

        if (res.autoSubmitted) {
          setCooldownUntil(null);
          setCooldownEscapeAlert(null);
          setCooldownFocusShield(null);
          clearScreenHiddenMarker();
          clearActiveExamFromPersistedStudentSession();
          setJustCompletedExamId(exam.id);
          return;
        }

        if (res.reLocked || res.session.isLocked || res.session.status === 'locked') {
          setCooldownUntil(null);
          setCooldownEscapeAlert(null);
          setCooldownFocusShield(null);
          clearScreenHiddenMarker();
          persistExamSnapshotLocally(res.session, true);
          return;
        }

        const nextUntil = Math.max(
          cooldownUntilRef.current || 0,
          res.session.unlockCooldownUntil || Date.now() + 7 * 60 * 1000
        );
        cooldownUntilRef.current = nextUntil;
        setCooldownUntil(nextUntil);
        setCooldownEscapeAlert(
          `PELANGGARAN SAAT MASA TUNGGU! ${reason}. Waktu tunggu diperpanjang menjadi 7 menit.`
        );
        persistExamSnapshotLocally(
          { ...res.session, unlockCooldownUntil: nextUntil },
          true
        );
      });
    };

    const engageCooldownShield = (
      reason: string,
      isSplitScreen = false,
      isFullscreenExit = false
    ) => {
      if (isPageUnloadingRef.current) return;
      const latest = sessionRef.current;
      if (isSessionCompleted(latest.status) || latest.isLocked) return;

      const now = Date.now();
      if (cooldownFocusLostStartedAtRef.current === null) {
        cooldownFocusLostStartedAtRef.current = now;
        cooldownLastSustainedPenaltyAtRef.current = now;
      }

      setCooldownFocusShield({
        active: true,
        reason,
        isSplitScreen,
        isFullscreenExit,
        focusReturned: document.hasFocus(),
      });

      triggerCooldownEscape(reason);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (blurCheckTimer) {
          clearTimeout(blurCheckTimer);
          blurCheckTimer = null;
        }
        engageCooldownShield('Berpindah tab atau keluar dari halaman masa tunggu', false);
      } else if (document.visibilityState === 'visible') {
        // Keep full-screen red alert visible until acknowledged so student sees the 7-minute penalty clearly
        setCooldownFocusShield(prev =>
          prev?.active ? { ...prev, focusReturned: document.hasFocus() } : prev
        );
      }
    };

    const onWindowBlur = () => {
      if (isPageUnloadingRef.current) return;
      if (cooldownPendingBlurStartedAtRef.current === null && !isInternalInteractionRef.current) {
        cooldownPendingBlurStartedAtRef.current = Date.now();
      }
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      blurCheckTimer = setTimeout(() => {
        blurCheckTimer = null;
        if (isPageUnloadingRef.current) return;
        if (document.visibilityState === 'hidden') return;
        if (!document.hasFocus()) {
          if (isInternalInteractionRef.current) {
            cooldownPendingBlurStartedAtRef.current = Date.now();
            return;
          }
          cooldownPendingBlurStartedAtRef.current = null;
          engageCooldownShield(COOLDOWN_FLOATING_REASON, cooldownIsSplitScreenRef.current);
        } else {
          cooldownPendingBlurStartedAtRef.current = null;
        }
      }, BLUR_VERIFY_DELAY_MS);
    };

    const onWindowFocus = () => {
      if (blurCheckTimer) {
        clearTimeout(blurCheckTimer);
        blurCheckTimer = null;
      }
      cooldownPendingBlurStartedAtRef.current = null;
      const stillSplit = detectSplitScreenViewport(cooldownBaseline);
      cooldownIsSplitScreenRef.current = stillSplit;
      if (document.hasFocus() && !stillSplit) {
        // Focus returned: stop sustained >5s escalation timer, keep red warning visible until student clicks confirm
        cooldownFocusLostStartedAtRef.current = null;
        cooldownLastSustainedPenaltyAtRef.current = 0;
        setCooldownFocusShield(prev =>
          prev?.active ? { ...prev, isSplitScreen: false, focusReturned: true } : null
        );
      } else if (stillSplit) {
        setCooldownFocusShield(prev => ({
          active: true,
          reason: prev?.reason || 'Mode Split Screen aktif saat masa tunggu. Kembalikan ke layar penuh!',
          isSplitScreen: true,
          focusReturned: document.hasFocus(),
        }));
      }
    };

    const onWindowResize = () => {
      if (isPageUnloadingRef.current) return;
      const isSplitNow = detectSplitScreenViewport(cooldownBaseline);
      cooldownIsSplitScreenRef.current = isSplitNow;
      if (isSplitNow) {
        cooldownPendingBlurStartedAtRef.current = null;
        engageCooldownShield(
          'Membuka Split Screen / mengecilkan layar saat masa tunggu',
          true
        );
      } else if (document.hasFocus()) {
        cooldownPendingBlurStartedAtRef.current = null;
        cooldownFocusLostStartedAtRef.current = null;
        cooldownLastSustainedPenaltyAtRef.current = 0;
        setCooldownFocusShield(prev =>
          prev?.active ? { ...prev, isSplitScreen: false, focusReturned: true } : null
        );
      }
    };

    const onFullscreenChange = () => {
      if (!isCurrentlyFullscreen()) {
        setIsFullscreen(false);
        if (
          isIntentionalFullscreenExitRef.current ||
          isSubmittingRef.current ||
          isPageUnloadingRef.current
        ) {
          return;
        }
        // Immediately cover cooldown screen with full-screen warning overlay
        setCooldownFocusShield(prev => ({
          active: true,
          reason: prev?.reason || 'Keluar dari mode layar penuh (Fullscreen) saat masa tunggu',
          isSplitScreen: cooldownIsSplitScreenRef.current,
          isFullscreenExit: true,
          focusReturned: document.hasFocus(),
        }));
        if (cooldownFsVerifyTimer) clearTimeout(cooldownFsVerifyTimer);
        cooldownFsVerifyTimer = setTimeout(() => {
          cooldownFsVerifyTimer = null;
          if (
            isIntentionalFullscreenExitRef.current ||
            isSubmittingRef.current ||
            isPageUnloadingRef.current
          ) {
            return;
          }
          if (!isCurrentlyFullscreen()) {
            engageCooldownShield(
              'Keluar dari mode layar penuh (Fullscreen) saat masa tunggu',
              cooldownIsSplitScreenRef.current,
              true
            );
          }
        }, 300);
      } else {
        if (cooldownFsVerifyTimer) {
          clearTimeout(cooldownFsVerifyTimer);
          cooldownFsVerifyTimer = null;
        }
        wasInFullscreenRef.current = true;
        setIsFullscreen(true);
        setIsFallbackFullscreen(false);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'F12' ||
        (e.ctrlKey && ['c', 'v', 'u', 'p', 's', 'C', 'V', 'U', 'P', 'S'].includes(e.key))
      ) {
        e.preventDefault();
        engageCooldownShield(`Menekan tombol terlarang (${e.key}) saat masa tunggu`, false);
      }
    };

    // Continuous 1-second Cooldown Anti-Cheat Watchdog:
    // 1. Split Screen & Tab Hidden trigger IMMEDIATELY (0ms grace)
    // 2. Focus-only loss (!hasDocFocus) honors 1.5s BLUR_VERIFY_DELAY_MS & internal interaction guard
    // 3. Escalates sustained Floating Window / Split Screen (>5s) every 5s until re-lock or Auto-Submit
    const cooldownWatchdog = setInterval(() => {
      if (isPageUnloadingRef.current) return;
      const latest = sessionRef.current;
      if (isSessionCompleted(latest.status) || latest.isLocked) {
        cooldownPendingBlurStartedAtRef.current = null;
        setCooldownFocusShield(null);
        return;
      }

      const isHidden = document.visibilityState === 'hidden';
      const hasDocFocus = document.hasFocus();
      const isSplitNow = !isHidden && detectSplitScreenViewport(cooldownBaseline);
      cooldownIsSplitScreenRef.current = isSplitNow;

      const now = Date.now();
      let isConfirmedFocusLoss = false;
      if (isHidden || isSplitNow) {
        cooldownPendingBlurStartedAtRef.current = null;
        isConfirmedFocusLoss = true;
      } else if (!hasDocFocus) {
        if (isInternalInteractionRef.current) {
          return;
        }
        if (cooldownFocusLostStartedAtRef.current !== null) {
          isConfirmedFocusLoss = true;
        } else {
          if (cooldownPendingBlurStartedAtRef.current === null) {
            cooldownPendingBlurStartedAtRef.current = now;
          }
          if (now - cooldownPendingBlurStartedAtRef.current >= BLUR_VERIFY_DELAY_MS) {
            isConfirmedFocusLoss = true;
          }
        }
      } else {
        cooldownPendingBlurStartedAtRef.current = null;
      }

      if (isConfirmedFocusLoss) {
        const reason = isHidden
          ? 'Berpindah tab atau keluar dari halaman masa tunggu'
          : isSplitNow
            ? 'Membuka Split Screen / mengecilkan layar saat masa tunggu'
            : COOLDOWN_FLOATING_REASON;

        // FREEZE & HOLD COOLDOWN AT FULL 7 MINUTES (+1000ms/tick) while Floating Window / Split Screen / backgrounded
        setCooldownUntil(prev => {
          const base = prev || now + 7 * 60 * 1000;
          const extended = Math.max(base + 1000, now + 7 * 60 * 1000);
          cooldownUntilRef.current = extended;
          const frozenSession: StudentExamSession = {
            ...sessionRef.current,
            unlockCooldownUntil: extended,
          };
          sessionRef.current = frozenSession;
          persistExamSnapshotLocally(frozenSession, true);
          return extended;
        });

        setCooldownFocusShield(prev =>
          prev?.active && prev.isSplitScreen === isSplitNow && prev.focusReturned === false
            ? prev
            : {
                active: true,
                reason,
                isSplitScreen: isSplitNow,
                focusReturned: false,
              }
        );

        if (cooldownFocusLostStartedAtRef.current === null) {
          cooldownFocusLostStartedAtRef.current = now;
          cooldownLastSustainedPenaltyAtRef.current = now;
          triggerCooldownEscape(reason);
        } else if (now - cooldownLastSustainedPenaltyAtRef.current >= SUSTAINED_COOLDOWN_FLOATING_MS) {
          cooldownLastSustainedPenaltyAtRef.current = now;
          triggerCooldownEscape(
            `${reason} (dibiarkan terbuka >5 detik)`,
            true
          );
        }
      } else if (hasDocFocus && !isSplitNow && cooldownFocusLostStartedAtRef.current !== null) {
        cooldownFocusLostStartedAtRef.current = null;
        cooldownLastSustainedPenaltyAtRef.current = 0;
        setCooldownFocusShield(prev =>
          prev?.active ? { ...prev, isSplitScreen: false, focusReturned: true } : null
        );
      }
    }, 1000);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('resize', onWindowResize);
    const removeCooldownFullscreenListener = addFullscreenChangeListener(onFullscreenChange);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      if (cooldownFsVerifyTimer) clearTimeout(cooldownFsVerifyTimer);
      clearInterval(cooldownWatchdog);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('resize', onWindowResize);
      removeCooldownFullscreenListener();
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isInCooldown, session.status, session.isLocked, exam.id, schoolSetting.maxViolations]);

  // Always pull fresh exam schedules from Supabase when student views the readiness / schedule screen
  useEffect(() => {
    if (!hasStarted && onRefreshSchedules) {
      void onRefreshSchedules();
    }
  }, [hasStarted, student.nis]);

  const handleManualRefreshSchedule = async () => {
    if (!onRefreshSchedules) return;
    setIsRefreshingSchedule(true);
    try {
      await onRefreshSchedules();
      setNowTime(new Date());
    } finally {
      setIsRefreshingSchedule(false);
    }
  };

  // Real-time schedule validation (strict time window enforcement)
  const scheduleCheck = validateExamSchedule(exam, nowTime);

  // STRICT: Questions MUST belong to this exam's subject AND the student's specific class/grade.
  // Deterministically shuffled (Fisher-Yates) per Student NISN/ID + Exam ID + Schedule Shuffle Salt:
  // - Full question-order shuffling (Objective group shuffled, then Essay group shuffled)
  // - Full PG / PG Kompleks option shuffling (display labels A..E sequential, stored values use original opt.id)
  // - Full Menjodohkan right-column & left-statement shuffling per student
  const questions = useMemo(() => {
    const eligible = questionBank.questions.filter(q => {
      const matchSubject = !exam.subjectId || q.subjectId === exam.subjectId || (exam.questionBankId && q.bankId === exam.questionBankId);
      const matchClass = isQuestionMatchingClass(q.classId, q.grade, student.classId);
      return matchSubject && matchClass;
    });
    return buildShuffledExamQuestions({
      rawQuestions: eligible,
      studentKey: student.nis || student.id,
      exam,
    });
  }, [
    questionBank.questions,
    exam.id,
    exam.subjectId,
    exam.questionBankId,
    exam.randomizeQuestions,
    exam.randomizeOptions,
    exam.shuffleSalt,
    exam.token,
    student.classId,
    student.nis,
    student.id,
  ]);

  const currentQ = questions[currentQuestionIndex] || questions[0];

  // Authoritative reconciler:
  // - On initial mount (`source === 'mount'`), merges remote answers with localStorage backup once.
  // - After initial load (`source === 'realtime' | 'poll' | 'manual'`), STRICTLY FORBIDS overwriting
  //   `answers` / `answers_json` from server echoes. Only Operator administrative actions
  //   (`is_locked`, `violations_count` reset, `extra_time_minutes`, `force_submitted`, or full reset)
  //   are applied so essay typing & deletion never suffer race conditions.
  const applyAuthoritativeRemoteState = (
    res: FetchStudentSessionStatusResult,
    source: 'mount' | 'realtime' | 'poll' | 'manual'
  ): { unlocked: boolean; statusText?: string } => {
    if (res.error) {
      return { unlocked: false, statusText: `Gagal memeriksa Supabase: ${res.error}` };
    }

    const localLatest: StudentExamSession = {
      ...sessionRef.current,
      answers: localAnswersRef.current,
    };
    const defaultDurationSec = (exam.durationMinutes || 90) * 60;

    // 1. No row in Supabase
    if (!res.found || !res.session) {
      // If student refreshed right after starting while offline / before initial upsert landed, preserve & backfill
      if (source === 'mount' && localLatest.status === 'in_progress' && !localLatest.isLocked) {
        initialMountHydratedExamRef.current = exam.id;
        setHasStarted(true);
        if (typeof localLatest.currentQuestionIndex === 'number') {
          const clampedIdx =
            questions.length > 0
              ? Math.max(0, Math.min(questions.length - 1, localLatest.currentQuestionIndex))
              : Math.max(0, localLatest.currentQuestionIndex);
          setCurrentQuestionIndex(clampedIdx);
        }
        if (localLatest.timeRemainingSeconds > 0) {
          setTimeRemaining(localLatest.timeRemainingSeconds);
        }
        persistExamSnapshotLocally(localLatest, true);
        if (isSupabaseConfigured) {
          void syncSessionProgressWithDetails(
            { ...localLatest, isOnline: true, lastHeartbeat: Date.now() },
            questions.length
          );
        }
        return { unlocked: false };
      }

      if (
        localLatest.isLocked ||
        localLatest.status !== 'not_started' ||
        localLatest.violationsCount > 0 ||
        Object.keys(localLatest.answers || {}).length > 0
      ) {
        clearTextDebounceTimer();
        hasPendingTextSyncRef.current = false;
        const cleanResetSession: StudentExamSession = {
          ...localLatest,
          status: 'not_started',
          isLocked: false,
          lockReason: undefined,
          lockCount: 0,
          logoutCount: 0,
          floatingWindowCount: 0,
          unlockCooldownUntil: undefined,
          violationsCount: 0,
          answers: {},
          scorePg: 0,
          scoreEssay: 0,
          finalScore: 0,
          isPassed: false,
          submittedAt: undefined,
          timeRemainingSeconds: defaultDurationSec,
          currentQuestionIndex: 0,
          adminActionAt: Date.now(),
          updatedAt: new Date().toISOString(),
        };
        localAnswersRef.current = {};
        setLocalAnswers({});
        sessionRef.current = cleanResetSession;
        onUpdateSession(cleanResetSession, { skipSupabaseMirror: true });
        persistExamSnapshotLocally(cleanResetSession, false);
        setHasStarted(false);
        setViolationAlert(null);
        setCooldownUntil(null);
        setCooldownEscapeAlert(null);
        setShowSubmitConfirm(false);
        setUnlockCheckNotice(null);
        setCurrentQuestionIndex(0);
        setTimeRemaining(defaultDurationSec);
        return { unlocked: true, statusText: 'Sesi ujian telah direset oleh Operator.' };
      }
      return { unlocked: false, statusText: 'Belum ada sesi ujian tersimpan di Supabase.' };
    }

    const remote = res.session;
    const isLocalLocked = Boolean(localLatest.isLocked || localLatest.status === 'locked');
    const isLocalDone = isSessionCompleted(localLatest.status);
    const isRemoteLocked = Boolean(remote.isLocked || remote.status === 'locked');
    const isRemoteReset = remote.status === 'not_started' && !isRemoteLocked;
    const isRemoteDone = isSessionCompleted(remote.status);
    const isOperatorResumedFromDone = isLocalDone && remote.status === 'in_progress' && !isRemoteLocked;
    const isAdminUnlocked = isLocalLocked && !isRemoteLocked;
    const isAdminLocked = !isLocalLocked && isRemoteLocked;
    const isAdminViolationReset =
      localLatest.violationsCount > 0 &&
      (remote.violationsCount || 0) === 0 &&
      !isRemoteLocked &&
      Boolean(remote.adminActionAt);
    const isAdminExtraTime = (remote.extraTimeMinutes || 0) > (localLatest.extraTimeMinutes || 0);
    const isAdminActionChanged = Boolean(
      remote.adminActionAt && remote.adminActionAt !== localLatest.adminActionAt
    );
    const isAdminCooldownChanged =
      (remote.unlockCooldownUntil || 0) !== (localLatest.unlockCooldownUntil || 0);

    // A. POST-INITIAL-LOAD (Realtime / Polling / Manual Check):
    // ONLY process Operator administrative changes; NEVER overwrite student's localAnswers!
    if (source !== 'mount') {
      // 1. Operator reset exam completely
      if (isRemoteReset && (localLatest.status !== 'not_started' || isLocalLocked || Object.keys(localAnswersRef.current).length > 0)) {
        clearTextDebounceTimer();
        hasPendingTextSyncRef.current = false;
        const cleanResetSession: StudentExamSession = {
          ...remote,
          status: 'not_started',
          isLocked: false,
          lockReason: undefined,
          lockCount: 0,
          logoutCount: 0,
          floatingWindowCount: 0,
          unlockCooldownUntil: undefined,
          violationsCount: 0,
          answers: {},
          scorePg: 0,
          scoreEssay: 0,
          finalScore: 0,
          isPassed: false,
          submittedAt: undefined,
          currentQuestionIndex: 0,
          timeRemainingSeconds: remote.timeRemainingSeconds || defaultDurationSec,
        };
        localAnswersRef.current = {};
        setLocalAnswers({});
        sessionRef.current = cleanResetSession;
        onUpdateSession(cleanResetSession, { skipSupabaseMirror: true });
        persistExamSnapshotLocally(cleanResetSession, false);
        setHasStarted(false);
        setViolationAlert(null);
        setCooldownUntil(null);
        setCooldownEscapeAlert(null);
        setShowSubmitConfirm(false);
        setUnlockCheckNotice(null);
        setCurrentQuestionIndex(0);
        setTimeRemaining(cleanResetSession.timeRemainingSeconds);
        return { unlocked: true, statusText: 'Sesi ujian telah direset oleh Operator.' };
      }

      // 2. Operator force-submitted or exam confirmed completed in DB
      if (isRemoteDone && !isSessionCompleted(localLatest.status)) {
        clearTextDebounceTimer();
        hasPendingTextSyncRef.current = false;
        const doneSession: StudentExamSession = {
          ...remote,
          unlockCooldownUntil: undefined,
          answers:
            Object.keys(localAnswersRef.current).length > 0
              ? mergeExamAnswers(remote.answers, localAnswersRef.current)
              : remote.answers,
        };
        sessionRef.current = doneSession;
        onUpdateSession(doneSession, { skipSupabaseMirror: true });
        clearActiveExamFromPersistedStudentSession();
        setCooldownUntil(null);
        setCooldownEscapeAlert(null);
        if (justCompletedExamId !== exam.id) {
          setHasStarted(false);
        }
        setViolationAlert(null);
        setUnlockCheckNotice(null);
        return { unlocked: true, statusText: 'Ujian sudah berstatus selesai di Supabase.' };
      }

      // 3. Operator administrative interventions (allow resume, unlock, lock, violation reset, extra time, cooldown)
      const hasAdminChange =
        isOperatorResumedFromDone ||
        isAdminUnlocked ||
        isAdminLocked ||
        isAdminViolationReset ||
        isAdminExtraTime ||
        isAdminActionChanged ||
        isAdminCooldownChanged;

      if (!hasAdminChange) {
        // Pure echo of the student's own debounced save / heartbeat -> IGNORE COMPLETELY!
        if (isLocalLocked) {
          return {
            unlocked: false,
            statusText: `Status di Supabase masih TERKUNCI (${localLatest.violationsCount}/${schoolSetting.maxViolations || 3} pelanggaran). Pastikan Operator sudah menekan tombol "Buka Kunci" atau "Izinkan Lanjutkan Ujian" di Dashboard Operator.`,
          };
        }
        return { unlocked: false };
      }

      // If Operator allowed resume from completed/locked state, restore full answers from Supabase merged with local
      const shouldRestoreRemoteAnswers =
        isOperatorResumedFromDone ||
        (isAdminUnlocked &&
          Object.keys(remote.answers || {}).length > Object.keys(localAnswersRef.current || {}).length);
      const effectiveAnswers = shouldRestoreRemoteAnswers
        ? mergeExamAnswers(remote.answers, localAnswersRef.current)
        : localAnswersRef.current;

      if (shouldRestoreRemoteAnswers) {
        localAnswersRef.current = effectiveAnswers;
        setLocalAnswers(effectiveAnswers);
      }

      const isFullResumeWithoutCooldown =
        (isOperatorResumedFromDone || isAdminUnlocked || (isAdminActionChanged && !isRemoteLocked && remote.status === 'in_progress')) &&
        !isRemoteLocked &&
        remote.status === 'in_progress' &&
        !remote.unlockCooldownUntil &&
        (remote.violationsCount || 0) === 0;

      const isResumingFromLockedOrStopped =
        isOperatorResumedFromDone ||
        isAdminUnlocked ||
        isFullResumeWithoutCooldown;

      // Always restore remaining seconds directly from Supabase (`remote.frozenRemainingSeconds ?? remote.timeRemainingSeconds`),
      // falling back to locally frozen seconds if remote is 0/missing — NEVER calculate `duration - (now - originalStartTime)`!
      const restoredFromRemoteSec =
        (typeof remote.frozenRemainingSeconds === 'number' && remote.frozenRemainingSeconds > 0
          ? Math.round(remote.frozenRemainingSeconds)
          : null) ??
        (typeof remote.timeRemainingSeconds === 'number' && remote.timeRemainingSeconds > 0
          ? Math.round(remote.timeRemainingSeconds)
          : null) ??
        (frozenRemainingSecondsRef.current !== null && frozenRemainingSecondsRef.current > 0
          ? frozenRemainingSecondsRef.current
          : null) ??
        (timeRemainingRef.current > 0 ? timeRemainingRef.current : defaultDurationSec);

      const nextTimeRemaining = isResumingFromLockedOrStopped
        ? restoredFromRemoteSec
        : isAdminExtraTime
          ? Math.max(
              timeRemainingRef.current + ((remote.extraTimeMinutes || 0) - (localLatest.extraTimeMinutes || 0)) * 60,
              remote.timeRemainingSeconds || timeRemainingRef.current
            )
          : isRemoteLocked
            ? (remote.frozenRemainingSeconds ?? remote.timeRemainingSeconds ?? frozenRemainingSecondsRef.current ?? timeRemainingRef.current)
            : timeRemainingRef.current;

      const resolvedLockCount = isFullResumeWithoutCooldown
        ? (remote.lockCount || 0)
        : Math.max(remote.lockCount || 0, localLatest.lockCount || 0);
      const resolvedLogoutCount = isFullResumeWithoutCooldown
        ? (remote.logoutCount || 0)
        : Math.max(remote.logoutCount || 0, localLatest.logoutCount || 0);
      const resolvedCooldownUntil = isRemoteLocked
        ? undefined
        : isFullResumeWithoutCooldown
          ? undefined
          : remote.unlockCooldownUntil ?? localLatest.unlockCooldownUntil ?? undefined;

      const adminUpdatedSession: StudentExamSession = {
        ...localLatest,
        status: isRemoteLocked ? 'locked' : (remote.status === 'in_progress' ? 'in_progress' : localLatest.status),
        isLocked: isRemoteLocked,
        lockReason: isRemoteLocked
          ? remote.lockReason
          : resolvedCooldownUntil
            ? (remote.lockReason || localLatest.lockReason)
            : undefined,
        lockCount: resolvedLockCount,
        logoutCount: resolvedLogoutCount,
        floatingWindowCount: isFullResumeWithoutCooldown || isAdminUnlocked || isAdminViolationReset
          ? (remote.floatingWindowCount || 0)
          : Math.max(localLatest.floatingWindowCount || 0, remote.floatingWindowCount || 0),
        unlockCooldownUntil: resolvedCooldownUntil,
        startedAt: isResumingFromLockedOrStopped ? (remote.startedAt || localLatest.startedAt) : localLatest.startedAt,
        submittedAt: isOperatorResumedFromDone ? undefined : localLatest.submittedAt,
        violationsCount: isOperatorResumedFromDone || isAdminUnlocked || isAdminViolationReset || isAdminActionChanged
          ? (remote.violationsCount || 0)
          : Math.max(localLatest.violationsCount || 0, remote.violationsCount || 0),
        extraTimeMinutes: Math.max(localLatest.extraTimeMinutes || 0, remote.extraTimeMinutes || 0),
        timeRemainingSeconds: nextTimeRemaining,
        frozenRemainingSeconds: isRemoteLocked ? nextTimeRemaining : undefined,
        currentQuestionIndex: isOperatorResumedFromDone
          ? Math.max(0, remote.currentQuestionIndex ?? localLatest.currentQuestionIndex ?? 0)
          : localLatest.currentQuestionIndex,
        adminActionAt: remote.adminActionAt || localLatest.adminActionAt,
        answers: effectiveAnswers,
      };

      sessionRef.current = adminUpdatedSession;
      onUpdateSession(adminUpdatedSession, { skipSupabaseMirror: true });

      if (isRemoteLocked) {
        frozenRemainingSecondsRef.current = nextTimeRemaining;
        setFrozenRemainingSeconds(nextTimeRemaining);
        timeRemainingRef.current = nextTimeRemaining;
        setTimeRemaining(nextTimeRemaining);
      } else if ((isAdminExtraTime || isResumingFromLockedOrStopped) && nextTimeRemaining > 0) {
        frozenRemainingSecondsRef.current = null;
        setFrozenRemainingSeconds(null);
        timeRemainingRef.current = nextTimeRemaining;
        setTimeRemaining(nextTimeRemaining);
      }
      if (isOperatorResumedFromDone) {
        setCurrentQuestionIndex(Math.max(0, adminUpdatedSession.currentQuestionIndex || 0));
      }

      if (!adminUpdatedSession.isLocked && adminUpdatedSession.status !== 'locked') {
        const startedNow = adminUpdatedSession.status === 'in_progress';
        if (startedNow) {
          setJustCompletedExamId(null);
          setHasStarted(true);
        }
        frozenRemainingSecondsRef.current = null;
        setFrozenRemainingSeconds(null);
        autoSubmitFloatingTriggeredRef.current = null;
        const activeCooldownMs =
          typeof adminUpdatedSession.unlockCooldownUntil === 'number' &&
          adminUpdatedSession.unlockCooldownUntil > Date.now()
            ? adminUpdatedSession.unlockCooldownUntil
            : null;
        setCooldownUntil(activeCooldownMs);
        removePendingSubmission(student.nis, exam.id);
        persistExamSnapshotLocally(adminUpdatedSession, startedNow);
        setViolationAlert(null);
        setUnlockCheckNotice(null);
        if (isFullResumeWithoutCooldown) {
          setLocalResumeNotice(OPERATOR_RESUME_APPROVAL_MESSAGE);
          void requestBrowserFullscreen();
          return { unlocked: true, statusText: OPERATOR_RESUME_APPROVAL_MESSAGE };
        }
        if (isAdminUnlocked || isAdminViolationReset) {
          return { unlocked: true, statusText: 'Kunci ujian telah dibuka oleh Operator/Guru dan sisa waktu dipulihkan utuh!' };
        }
      } else {
        setCooldownUntil(null);
        persistExamSnapshotLocally(adminUpdatedSession, true);
        setHasStarted(true);
        setViolationAlert(null);
      }

      if (adminUpdatedSession.isLocked || adminUpdatedSession.status === 'locked') {
        return {
          unlocked: false,
          statusText: `Status di Supabase masih TERKUNCI (${adminUpdatedSession.violationsCount}/${schoolSetting.maxViolations || 3} pelanggaran). Pastikan Operator sudah menekan tombol "Buka Kunci" atau "Izinkan Lanjutkan Ujian" di Dashboard Operator.`,
        };
      }
      return { unlocked: false };
    }

    // B. INITIAL MOUNT LOAD (`source === 'mount'`):
    // Reconcile once per exam load so refreshing restores server + localStorage state accurately
    initialMountHydratedExamRef.current = exam.id;
    const mergedResult = mergeActiveStudentSessionWithRemote({
      local: localLatest,
      remote,
      defaultDurationSec,
    });
    const {
      session: nextSess,
      unlockedOrReset,
      isRemoteReset: mergedIsReset,
      isRemoteDone: mergedIsDone,
      needsRemoteBackfill,
    } = mergedResult;

    const mergedAnswers = mergedIsReset ? {} : { ...(nextSess.answers || {}) };
    localAnswersRef.current = mergedAnswers;
    setLocalAnswers(mergedAnswers);

    const hydratedSession: StudentExamSession = {
      ...nextSess,
      answers: mergedAnswers,
    };
    sessionRef.current = hydratedSession;
    onUpdateSession(hydratedSession, { skipSupabaseMirror: true });

    if (mergedIsReset) {
      clearTextDebounceTimer();
      hasPendingTextSyncRef.current = false;
      persistExamSnapshotLocally(hydratedSession, false);
      setHasStarted(false);
      setViolationAlert(null);
      setCooldownUntil(null);
      setShowSubmitConfirm(false);
      setUnlockCheckNotice(null);
      setCurrentQuestionIndex(0);
      setTimeRemaining(hydratedSession.timeRemainingSeconds || defaultDurationSec);
      return { unlocked: true, statusText: 'Sesi ujian telah direset oleh Operator.' };
    }

    if (mergedIsDone) {
      clearTextDebounceTimer();
      hasPendingTextSyncRef.current = false;
      clearActiveExamFromPersistedStudentSession();
      setCooldownUntil(null);
      if (justCompletedExamId !== exam.id) {
        setHasStarted(false);
      }
      setViolationAlert(null);
      setUnlockCheckNotice(null);
      return { unlocked: true, statusText: 'Ujian sudah berstatus selesai di Supabase.' };
    }

    const hydratedCooldownMs =
      !hydratedSession.isLocked &&
      hydratedSession.status === 'in_progress' &&
      typeof hydratedSession.unlockCooldownUntil === 'number' &&
      hydratedSession.unlockCooldownUntil > Date.now()
        ? hydratedSession.unlockCooldownUntil
        : null;
    setCooldownUntil(hydratedCooldownMs);

    const restoredQuestionIdx =
      questions.length > 0
        ? Math.max(0, Math.min(questions.length - 1, hydratedSession.currentQuestionIndex || 0))
        : Math.max(0, hydratedSession.currentQuestionIndex || 0);

    setCurrentQuestionIndex(restoredQuestionIdx);
    const hydratedRemainingSec =
      hydratedSession.timeRemainingSeconds > 0 ? hydratedSession.timeRemainingSeconds : defaultDurationSec;
    timeRemainingRef.current = hydratedRemainingSec;
    setTimeRemaining(hydratedRemainingSec);

    if (!hydratedSession.isLocked && hydratedSession.status !== 'locked') {
      frozenRemainingSecondsRef.current = null;
      setFrozenRemainingSeconds(null);
      autoSubmitFloatingTriggeredRef.current = null;
      const startedNow = hydratedSession.status === 'in_progress';
      if (startedNow) {
        setJustCompletedExamId(null);
        setHasStarted(true);
      }
      if (mergedResult.resumedByOperator) {
        removePendingSubmission(student.nis, exam.id);
      }
      persistExamSnapshotLocally(hydratedSession, startedNow);
      setViolationAlert(null);
      setUnlockCheckNotice(null);

      // Only backfill to Supabase if refresh genuinely merged newer unsynced local answers/state
      if (isSupabaseConfigured && needsRemoteBackfill) {
        void syncLightweightStudentProgressToSupabase(
          { ...hydratedSession, isOnline: true, lastHeartbeat: Date.now() },
          questions.length
        );
      }

      if (mergedResult.resumedByOperator) {
        setLocalResumeNotice(OPERATOR_RESUME_APPROVAL_MESSAGE);
        void requestBrowserFullscreen();
        return { unlocked: true, statusText: OPERATOR_RESUME_APPROVAL_MESSAGE };
      }

      if (unlockedOrReset) {
        return { unlocked: true, statusText: 'Kunci ujian telah dibuka oleh Operator/Guru dan sisa waktu dipulihkan utuh!' };
      }
    } else {
      const frozenHydratedSec = hydratedSession.frozenRemainingSeconds ?? hydratedRemainingSec;
      frozenRemainingSecondsRef.current = frozenHydratedSec;
      setFrozenRemainingSeconds(frozenHydratedSec);
      timeRemainingRef.current = frozenHydratedSec;
      setTimeRemaining(frozenHydratedSec);
      persistExamSnapshotLocally(
        { ...hydratedSession, timeRemainingSeconds: frozenHydratedSec, frozenRemainingSeconds: frozenHydratedSec },
        true
      );
      setHasStarted(true);
      setViolationAlert(null);
      if (isSupabaseConfigured && needsRemoteBackfill) {
        void syncLightweightStudentProgressToSupabase(hydratedSession, questions.length);
      }
      return {
        unlocked: false,
        statusText: `Status di Supabase masih TERKUNCI (${hydratedSession.violationsCount}/${schoolSetting.maxViolations || 3} pelanggaran). Pastikan Operator/Guru sudah menekan tombol "Izinkan Melanjutkan" di Monitor Real-Time.`,
      };
    }

    return { unlocked: false };
  };

  // 1. Extreme Local-First Mount Check: ONLY query Supabase on mount if student is LOCKED or was auto-submitted by violation
  // waiting for Coordinator/Operator approval ("Izinkan Lanjutkan Ujian").
  // Active `in_progress` exams and `not_started` cards read straight from `localStorage` (0 Supabase SELECTs on page refresh).
  useEffect(() => {
    if (!isSupabaseConfigured || !student.nis || !exam.id) return;
    const current = sessionRef.current;
    const wasStoppedByViolation =
      isSessionCompleted(current.status) &&
      (current.violationsCount > 0 ||
        (current.floatingWindowCount || 0) >= 3 ||
        (current.logoutCount || 0) >= 3 ||
        Boolean(current.lockReason));
    const needsRemoteReconcile = Boolean(
      current.isLocked || current.status === 'locked' || wasStoppedByViolation
    );
    if (!needsRemoteReconcile) return;

    let cancelled = false;
    fetchStudentSessionStatusFromSupabase(student.nis, exam.id).then(res => {
      if (cancelled) return;
      applyAuthoritativeRemoteState(res, 'mount');
    });
    return () => {
      cancelled = true;
    };
  }, [student.nis, exam.id]);

  // 2. NO Supabase Realtime WebSocket channels on student devices.
  // ONLY while the student's screen is actively LOCKED waiting for Operator unlock, run a low-frequency
  // visibility-aware status check (15-20s with random jitter) alongside the manual "Cek Status Kunci" button.
  useEffect(() => {
    if (!session.isLocked && session.status !== 'locked') return;

    let cancelled = false;
    let unlockTimer: ReturnType<typeof setTimeout> | null = null;

    const checkLockFromDb = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        if (isSupabaseConfigured) {
          const res = await fetchStudentSessionStatusFromSupabase(student.nis, exam.id);
          if (!cancelled) {
            applyAuthoritativeRemoteState(res, 'poll');
          }
          return;
        }
        const fullData = await fetchServerData();
        if (!cancelled && fullData?.data?.sessions) {
          const remoteSession = fullData.data.sessions.find(
            s => s.id === session.id || (s.nis === student.nis && s.examId === exam.id)
          );
          if (remoteSession && !remoteSession.isLocked && remoteSession.status !== 'locked') {
            applyAuthoritativeRemoteState({ found: true, session: remoteSession }, 'poll');
          }
        }
      } catch (err) {
        console.warn('Unlock poll check failed:', err);
      }
    };

    const scheduleNextCheck = () => {
      if (cancelled) return;
      const jitterMs = 15_000 + Math.floor(Math.random() * 5_000);
      unlockTimer = setTimeout(async () => {
        await checkLockFromDb();
        scheduleNextCheck();
      }, jitterMs);
    };

    scheduleNextCheck();

    return () => {
      cancelled = true;
      if (unlockTimer) clearTimeout(unlockTimer);
    };
  }, [session.isLocked, session.status, session.id, student.nis, exam.id, exam.durationMinutes]);

  // Build the latest authoritative local session snapshot from `localAnswersRef.current`
  // (Never reads answer keys inside SiswaExamView — official grading runs in guarded submit handler)
  const buildLocalSessionSnapshot = (overrides?: Partial<StudentExamSession>): StudentExamSession => {
    const latest = sessionRef.current;
    const answersSnapshot = overrides?.answers ?? localAnswersRef.current;
    const answeredCount = Object.values(answersSnapshot).filter(
      a => a && a.answer !== '' && a.answer !== undefined && (!Array.isArray(a.answer) || a.answer.length > 0)
    ).length;
    return {
      ...latest,
      ...overrides,
      answers: answersSnapshot,
      answeredCount,
      totalQuestions: questions.length,
      currentQuestionIndex: overrides?.currentQuestionIndex ?? currentQuestionIndexRef.current,
      timeRemainingSeconds: overrides?.timeRemainingSeconds ?? timeRemainingRef.current,
      isOnline: overrides?.isOnline ?? true,
      lastHeartbeat: overrides?.lastHeartbeat ?? Date.now(),
      updatedAt: overrides?.updatedAt || new Date().toISOString(),
    };
  };

  // Helper to update local React state & localStorage immediately (0ms).
  // Network mirror (`mirrorToSupabase`) is disabled for routine clicks and reserved strictly for
  // batched 60s+jitter progress sync or explicit crucial events (Start, Violation, Submit).
  const updateSessionWithSync = (
    updated: StudentExamSession,
    mirrorToSupabase = false,
    options?: { lightweight?: boolean; silentError?: boolean }
  ) => {
    const stamped: StudentExamSession = {
      ...updated,
      answers: updated.answers ?? localAnswersRef.current,
      updatedAt: updated.updatedAt || new Date().toISOString(),
    };
    sessionRef.current = stamped;
    persistExamSnapshotLocally(stamped);
    onUpdateSession(stamped, { skipSupabaseMirror: true });
    if (mirrorToSupabase && isSupabaseConfigured) {
      setSaveStatus('saving');
      const syncPromise = options?.lightweight
        ? syncLightweightStudentProgressToSupabase(stamped, questions.length)
        : syncSessionProgressWithDetails(stamped, questions.length);

      void syncPromise.then(res => {
        if (!res.success && !res.skipped && res.error) {
          if (!options?.silentError) {
            reportSyncError(`Gagal menyimpan progres/jawaban ke Supabase: ${res.error}`);
          } else {
            console.warn('[CBT Batched Sync] Ditunda ke siklus berikutnya (jawaban aman di lokal):', res.error);
          }
        } else if (res.success) {
          clearSyncError();
        }
        if (!hasPendingTextSyncRef.current) {
          setSaveStatus('saved');
        }
      });
    }
  };

  // Save latest answers & navigation snapshot strictly to localStorage & local state (0ms, ZERO Supabase requests)
  const persistLocalProgressSnapshot = (overrides?: Partial<StudentExamSession>) => {
    clearTextDebounceTimer();
    hasPendingTextSyncRef.current = false;
    const snapshot = buildLocalSessionSnapshot(overrides);
    updateSessionWithSync(snapshot, false);
    return snapshot;
  };

  // Navigate to a question index: instant local-first save (ZERO Supabase write on Next/Prev/Number click)
  const goToQuestion = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(Math.max(0, questions.length - 1), nextIndex));
    currentQuestionIndexRef.current = clamped;
    setCurrentQuestionIndex(clamped);
    if (hasStarted && sessionRef.current.status === 'in_progress' && !sessionRef.current.isLocked) {
      persistLocalProgressSnapshot({
        currentQuestionIndex: clamped,
        timeRemainingSeconds: timeRemainingRef.current,
        isOnline: true,
        lastHeartbeat: Date.now()
      });
    }
  };

  // Auto-save feedback ticker
  const triggerSaveIndicator = () => {
    setSaveStatus('saving');
    setTimeout(() => {
      if (!hasPendingTextSyncRef.current) {
        setSaveStatus('saved');
      }
    }, 300);
  };

  // Cross-browser Fullscreen controller with graceful fixed inset-0 fallback for older iOS Safari
  const enterFullscreen = async (): Promise<boolean> => {
    isIntentionalFullscreenExitRef.current = false;
    const res = await requestBrowserFullscreen();
    if (res.entered) {
      wasInFullscreenRef.current = true;
      setIsFullscreen(true);
      setIsFallbackFullscreen(false);
      return true;
    }
    // Graceful fallback (older iOS Safari or restricted iframe): never crash, activate fixed inset-0 shell
    if (res.fallback) {
      setIsFallbackFullscreen(true);
      setIsFullscreen(true);
      return true;
    }
    return false;
  };

  const executeStartExam = async (
    targetExamOverride?: ExamSchedule,
    options?: { fullscreenPromise?: Promise<boolean> }
  ) => {
    const activeExam = targetExamOverride || exam;
    const activeQuestionsCount = questionBank.questions.filter(
      q => q.subjectId === activeExam.subjectId && isQuestionMatchingClass(q.classId, q.grade, student.classId)
    ).length;

    const liveScheduleCheck = validateExamSchedule(activeExam, new Date());
    if (!liveScheduleCheck.canStart) {
      setStartGuardError(`Peringatan Akses: ${liveScheduleCheck.message}`);
      return;
    }
    if (activeQuestionsCount === 0) {
      setStartGuardError(
        `Soal belum tersedia untuk Kelas ${student.className}. Silakan hubungi guru mapel atau operator.`
      );
      return;
    }

    setStartGuardError(null);
    if (options?.fullscreenPromise) {
      await options.fullscreenPromise;
    } else {
      await enterFullscreen();
    }
    setHasStarted(true);
    const latest = sessionRef.current;
    const isSameExamSession = latest.examId === activeExam.id;
    const startSession: StudentExamSession = {
      ...latest,
      id: isSameExamSession ? latest.id : `${student.nis.trim()}_${activeExam.id.trim()}`,
      examId: activeExam.id,
      examTitle: activeExam.title,
      status: isSameExamSession && latest.isLocked ? 'locked' : 'in_progress',
      violationsCount: isSameExamSession ? latest.violationsCount || 0 : 0,
      isLocked: isSameExamSession ? Boolean(latest.isLocked) : false,
      startedAt: (isSameExamSession ? latest.startedAt : undefined) || new Date().toISOString(),
      isOnline: true,
      deviceSessionId: latest.deviceSessionId || getStudentSessionDeviceId(student.nis),
      deviceInfo: detectClientDeviceInfo(),
      currentQuestionIndex: isSameExamSession ? currentQuestionIndex : 0,
      lastHeartbeat: Date.now(),
      timeRemainingSeconds:
        (isSameExamSession && latest.timeRemainingSeconds > 0
          ? latest.timeRemainingSeconds
          : activeExam.durationMinutes * 60),
      updatedAt: new Date().toISOString()
    };
    updateSessionWithSync(startSession, false);
    persistExamSnapshotLocally(startSession, true);
    if (isSupabaseConfigured) {
      const syncRes = await syncSessionProgressWithDetails(startSession, activeQuestionsCount);
      if (!syncRes.success && !syncRes.skipped && syncRes.error) {
        reportSyncError(`Gagal menyimpan status mulai ujian ke Supabase: ${syncRes.error}`);
      } else if (syncRes.success) {
        hasUnsavedCloudDeltaRef.current = false;
        clearSyncError();
      }
    }
  };

  const handleStartExam = async () => {
    if (!scheduleCheck.canStart) {
      setStartGuardError(`Peringatan Akses: ${scheduleCheck.message}`);
      return;
    }
    if (questions.length === 0) {
      setStartGuardError(
        `Soal belum tersedia untuk Kelas ${student.className}. Silakan hubungi guru mapel atau operator.`
      );
      return;
    }
    setStartGuardError(null);

    // Require Pakta Integritas modal before first start on this exam_id
    if (session.status !== 'in_progress' && !hasAcceptedExamIntegrity(student.nis, exam.id)) {
      setRulesModalExam(exam);
      return;
    }

    // Call enterFullscreen() synchronously within the user click gesture before displaying exam questions
    const fsPromise = enterFullscreen();
    await executeStartExam(exam, { fullscreenPromise: fsPromise });
  };

  const handleConfirmRulesAndStart = async () => {
    // Call enterFullscreen() FIRST synchronously within the click gesture of "Mulai Kerjakan Ujian"
    const fsPromise = enterFullscreen();
    const targetExam = rulesModalExam || exam;
    setIsStartingFromModal(true);
    try {
      saveExamIntegrityAgreement(student.nis, targetExam.id);
      setRulesModalExam(null);
      await executeStartExam(targetExam, { fullscreenPromise: fsPromise });
    } finally {
      setIsStartingFromModal(false);
    }
  };

  // Timer countdown (strictly HALTED via clearInterval whenever locked, frozen, or in cooldown; 5-second localStorage checkpoint)
  useEffect(() => {
    if (
      !hasStarted ||
      isSessionCompleted(session.status) ||
      session.isLocked ||
      session.status === 'locked' ||
      isInCooldown ||
      frozenRemainingSeconds !== null
    ) {
      return;
    }

    const timer = setInterval(() => {
      // Double-guard against stale closure ticking after a lock event
      if (
        sessionRef.current.isLocked ||
        sessionRef.current.status === 'locked' ||
        frozenRemainingSecondsRef.current !== null
      ) {
        clearInterval(timer);
        return;
      }
      setTimeRemaining(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          timeRemainingRef.current = 0;
          void handleAutoSubmit('Waktu ujian telah habis');
          return 0;
        }
        const nextVal = prev - 1;
        timeRemainingRef.current = nextVal;
        if (nextVal % 5 === 0) {
          persistExamSnapshotLocally(
            {
              ...sessionRef.current,
              currentQuestionIndex: currentQuestionIndexRef.current,
              timeRemainingSeconds: nextVal
            },
            true
          );
        }
        return nextVal;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [hasStarted, session.status, session.isLocked, isInCooldown, frozenRemainingSeconds]);

  // Extreme Local-First Emergency Periodic Sync: every 4 minutes (240s) + random jitter (0–30s),
  // AND strictly skipped if no new answer changes occurred since the last sync (`hasUnsavedCloudDeltaRef`).
  // On network/429/503 failure, enqueues silently for 15-second background retry with ZERO red errors shown to students.
  useEffect(() => {
    if (!hasStarted || session.status !== 'in_progress' || session.isLocked) return;

    let cancelled = false;
    let batchedSyncTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextBatchedSync = () => {
      if (cancelled) return;
      const delayMs = 240_000 + Math.floor(Math.random() * 30_000);
      batchedSyncTimer = setTimeout(async () => {
        if (cancelled) return;
        const latest = sessionRef.current;
        if (
          latest.isLocked ||
          latest.status !== 'in_progress' ||
          isSubmittingRef.current ||
          !hasUnsavedCloudDeltaRef.current
        ) {
          scheduleNextBatchedSync();
          return;
        }
        const activeSession = buildLocalSessionSnapshot({
          timeRemainingSeconds: timeRemainingRef.current,
          isOnline: true,
          lastHeartbeat: Date.now()
        });
        updateSessionWithSync(activeSession, false);
        if (isSupabaseConfigured) {
          setSaveStatus('saving');
          const res = await syncLightweightStudentProgressToSupabase(activeSession, questions.length);
          if (!cancelled) {
            if (res.success) {
              hasUnsavedCloudDeltaRef.current = false;
              clearSyncError();
            } else if (!res.skipped && res.error) {
              console.warn('[CBT Emergency 4m Sync] Masuk antrean latar belakang 15d (jawaban aman di lokal):', res.error);
            }
            if (!hasPendingTextSyncRef.current) {
              setSaveStatus('saved');
            }
          }
        }
        scheduleNextBatchedSync();
      }, delayMs);
    };

    scheduleNextBatchedSync();

    return () => {
      cancelled = true;
      if (batchedSyncTimer) clearTimeout(batchedSyncTimer);
    };
  }, [hasStarted, session.status, session.isLocked]);

  // Anti-Cheat Event Listeners (3x tolerance: 1/3 warning, 2/3 final warning, 3/3 auto-lock)
  // Hardened against Android Floating Window / Pop-up View / Split Screen with zero false positives
  // Paused automatically while student is waiting on the Progressive Cooldown Penalty screen
  useEffect(() => {
    if (!hasStarted || session.status !== 'in_progress' || session.isLocked || isInCooldown) {
      setFocusLostWarning(null);
      focusLostStartedAtRef.current = null;
      lastSustainedPenaltyAtRef.current = 0;
      isSplitScreenActiveRef.current = false;
      return;
    }

    const maxViolations = schoolSetting.maxViolations || 3;
    const VIOLATION_COOLDOWN_MS = 2500;
    const SUSTAINED_FLOATING_PENALTY_MS = 5000;
    const FLOATING_WINDOW_REASON =
      'Membuka jendela mengambang (Floating Window) / Split Screen / Keluar fokus ujian';

    // Capture baseline viewport dimensions for accurate Split-Screen detection
    const baseline: ViewportBaseline = {
      width: window.innerWidth,
      height: window.innerHeight,
      outerWidth: window.outerWidth || window.innerWidth,
      outerHeight: window.outerHeight || window.innerHeight,
    };

    const checkIsSplitScreenViewport = (): boolean => detectSplitScreenViewport(baseline);

    const handleViolation = (
      type: ViolationType,
      details: string,
      bypassCooldown = false,
      options?: { isFloatingWindow?: boolean; isSplitScreen?: boolean }
    ) => {
      if (isPageUnloadingRef.current) return;
      const latestSession = sessionRef.current;
      if (
        isSessionCompleted(latestSession.status) ||
        latestSession.isLocked ||
        latestSession.status !== 'in_progress'
      ) {
        return;
      }

      // Cooldown 2.5 seconds so a single action (blur + visibilitychange + resize) never double-counts
      const now = Date.now();
      if (!bypassCooldown && now - lastViolationAtRef.current < VIOLATION_COOLDOWN_MS) return;
      lastViolationAtRef.current = now;

      const isFloatingViolation = Boolean(options?.isFloatingWindow || type === 'blur_loss');
      const isSplitScreenViolation = Boolean(options?.isSplitScreen);
      const newCount = (latestSession.violationsCount || 0) + 1;
      const currentFloatingCount = Math.max(0, latestSession.floatingWindowCount || 0);
      const newFloatingCount = isFloatingViolation ? currentFloatingCount + 1 : currentFloatingCount;
      const isFloatingLock = isFloatingViolation && newFloatingCount >= 3;

      // Floating Window strict tiered penalty:
      // - 1st & 2nd strike: full-screen red warning overlay (session stays active with "Aktifkan Layar Penuh & Lanjutkan")
      // - 3rd strike (>= 3): immediate LOCK (`status = 'locked'`, `is_locked = true`) & FREEZE remaining time exactly at this second!
      const isNowLocked = isFloatingViolation ? isFloatingLock : newCount >= maxViolations;
      const nextLockCount = isNowLocked
        ? (latestSession.lockCount || 0) + 1
        : Math.max(0, latestSession.lockCount || 0);

      onRecordViolation(type, details);

      const latestWithAnswers: StudentExamSession = {
        ...latestSession,
        answers: localAnswersRef.current,
      };

      // TIER 3 FLOATING WINDOW / SPLIT SCREEN (floating_window_count >= 3):
      // Lock session (`status = 'locked'`, `is_locked = true`) and FREEZE exact remaining seconds!
      if (isFloatingLock) {
        const frozenSec = Math.max(0, Math.round(timeRemainingRef.current));
        frozenRemainingSecondsRef.current = frozenSec;
        setFrozenRemainingSeconds(frozenSec);
        timeRemainingRef.current = frozenSec;
        setTimeRemaining(frozenSec);

        clearTextDebounceTimer();
        hasPendingTextSyncRef.current = false;
        setFocusLostWarning(null);
        setViolationAlert(null);
        setCooldownUntil(null);

        const lockedFloatingSession: StudentExamSession = {
          ...latestWithAnswers,
          status: 'locked',
          violationsCount: newCount,
          floatingWindowCount: newFloatingCount,
          isLocked: true,
          lockCount: nextLockCount,
          lockReason: FLOATING_WINDOW_LOCK_REASON,
          unlockCooldownUntil: undefined,
          currentQuestionIndex: currentQuestionIndexRef.current,
          timeRemainingSeconds: frozenSec,
          frozenRemainingSeconds: frozenSec,
          lastHeartbeat: Date.now(),
          updatedAt: new Date().toISOString(),
        };

        // Immediately halt countdown, persist frozen remaining time + answers locally & push to Supabase
        updateSessionWithSync(lockedFloatingSession, false);
        persistExamSnapshotLocally(lockedFloatingSession, true);

        void recordViolationToSupabase({
          session: latestWithAnswers,
          violationType: type,
          details: `${details} (Percobaan Floating Window ke-${newFloatingCount}/3 — Sesi Dikunci & Sisa Waktu Dibekukan: ${formatTimer(frozenSec)})`,
          maxViolations,
          timeRemainingSeconds: frozenSec,
          totalQuestions: questions.length,
          isFloatingWindow: true,
          floatingWindowCount: newFloatingCount,
        }).then(res => {
          if (!res.success && res.error) {
            reportSyncError(`Gagal menyimpan status kunci pelanggaran ke Supabase: ${res.error}`);
          } else if (res.success) {
            clearSyncError();
          }
        });
        return;
      }

      const frozenSecOnLock = isNowLocked ? Math.max(0, Math.round(timeRemainingRef.current)) : null;
      if (isNowLocked && frozenSecOnLock !== null) {
        frozenRemainingSecondsRef.current = frozenSecOnLock;
        setFrozenRemainingSeconds(frozenSecOnLock);
        timeRemainingRef.current = frozenSecOnLock;
        setTimeRemaining(frozenSecOnLock);
        clearTextDebounceTimer();
        hasPendingTextSyncRef.current = false;
        setFocusLostWarning(null);
        setCooldownUntil(null);
      }

      const effectiveRemainingForUpdate = frozenSecOnLock ?? timeRemainingRef.current;

      const updatedSession: StudentExamSession = {
        ...latestWithAnswers,
        violationsCount: newCount,
        floatingWindowCount: newFloatingCount,
        isLocked: isNowLocked,
        lockCount: nextLockCount,
        unlockCooldownUntil: isNowLocked ? undefined : latestWithAnswers.unlockCooldownUntil,
        status: isNowLocked ? 'locked' : 'in_progress',
        lockReason: isNowLocked
          ? `Pemblokiran ke-${nextLockCount}: Mencapai batas ${maxViolations}x pelanggaran (${details})`
          : isFloatingViolation
            ? `Peringatan Keras Floating Window (${newFloatingCount}/3): ${details}`
            : undefined,
        currentQuestionIndex: currentQuestionIndexRef.current,
        timeRemainingSeconds: effectiveRemainingForUpdate,
        frozenRemainingSeconds: isNowLocked ? effectiveRemainingForUpdate : undefined,
        lastHeartbeat: Date.now(),
        updatedAt: new Date().toISOString()
      };

      // Update local state & localStorage immediately WITHOUT racing syncSessionProgress, then persist authoritatively via recordViolationToSupabase
      updateSessionWithSync(updatedSession, false);
      persistExamSnapshotLocally(updatedSession, true);
      void recordViolationToSupabase({
        session: latestWithAnswers,
        violationType: type,
        details: isFloatingViolation
          ? `${details} (Floating Window ${newFloatingCount}/3)`
          : details,
        maxViolations,
        timeRemainingSeconds: effectiveRemainingForUpdate,
        totalQuestions: questions.length,
        isFloatingWindow: isFloatingViolation,
        floatingWindowCount: newFloatingCount,
      }).then(res => {
        if (!res.success && res.error) {
          reportSyncError(`Gagal mencatat pelanggaran ke Supabase: ${res.error}`);
        } else if (res.success) {
          clearSyncError();
        }
      });

      if (isFloatingViolation) {
        // TIER 1 & 2 FLOATING WINDOW (floating_window_count === 1 or 2):
        // Show full-screen red warning overlay with exact count (1/3 or 2/3) & Fullscreen restore button
        setViolationAlert(null);
        setFocusLostWarning({
          active: true,
          reason: details,
          isSplitScreen: isSplitScreenViolation,
          isFullscreenExit: false,
          isFloatingWindow: true,
          floatingWindowCount: newFloatingCount,
          focusReturned: document.hasFocus(),
        });
      } else if (isNowLocked) {
        setViolationAlert(null);
      } else if (newCount === 1) {
        setViolationAlert({
          show: true,
          title: `Peringatan 1/${maxViolations}: Dilarang meninggalkan halaman ujian!`,
          msg: `Sistem mendeteksi pelanggaran: ${details}. Tutup jendela mengambang / aplikasi lain dan tetap di layar penuh ujian.`,
          count: newCount,
          max: maxViolations
        });
      } else {
        setViolationAlert({
          show: true,
          title: `Peringatan ${newCount}/${maxViolations}: Satu kali lagi pelanggaran, akun Anda akan dikunci otomatis!`,
          msg: `Pelanggaran terdeteksi: ${details}. Jika terulang 1x lagi, ujian Anda akan diblokir dan harus dibuka Operator.`,
          count: newCount,
          max: maxViolations
        });
      }
    };

    const engageFocusLossShield = (
      type: ViolationType,
      reason: string,
      isSplitScreen = false,
      isFullscreenExit = false
    ) => {
      if (isPageUnloadingRef.current) return;
      const latestSession = sessionRef.current;
      if (
        isSessionCompleted(latestSession.status) ||
        latestSession.isLocked ||
        latestSession.status !== 'in_progress'
      ) {
        return;
      }

      const isFloatingViolation = type === 'blur_loss';
      const now = Date.now();
      if (focusLostStartedAtRef.current === null && !isFullscreenExit) {
        focusLostStartedAtRef.current = now;
        lastSustainedPenaltyAtRef.current = now;
      }

      const previewFloatingCount = isFloatingViolation
        ? Math.min(3, (latestSession.floatingWindowCount || 0) + 1)
        : latestSession.floatingWindowCount || 0;

      // Immediately blackout/hide exam questions so student cannot read questions behind a floating window or after exiting fullscreen
      if (!isFloatingViolation || previewFloatingCount < 3) {
        setFocusLostWarning({
          active: true,
          reason,
          isSplitScreen,
          isFullscreenExit,
          isFloatingWindow: isFloatingViolation,
          floatingWindowCount: previewFloatingCount,
          focusReturned: document.hasFocus(),
        });
      }

      handleViolation(type, reason, false, {
        isFloatingWindow: isFloatingViolation,
        isSplitScreen,
      });
    };

    let blurVerifyTimer: ReturnType<typeof setTimeout> | null = null;
    let fullscreenVerifyTimer: ReturnType<typeof setTimeout> | null = null;

    // Evaluate elapsed screen-off / hidden duration when returning to visible:
    // <= 3 minutes (180,000 ms) -> NOT a violation (show brief non-penalty notice)
    // > 3 minutes -> Violation recorded immediately & full-screen warning overlay shown
    const resolveReturnFromScreenHidden = () => {
      const hiddenAt = getPersistedScreenHiddenAt();
      if (hiddenAt === null) return;
      clearScreenHiddenMarker();
      const elapsedMs = Date.now() - hiddenAt;

      if (elapsedMs > SCREEN_OFF_GRACE_MS) {
        const durLabel = formatCooldownMMSS(Math.ceil(elapsedMs / 1000));
        const reason = `Layar HP mati / keluar dari halaman ujian lebih dari 3 menit (${durLabel})`;
        setFocusLostWarning({
          active: true,
          reason,
          isSplitScreen: false,
          isFullscreenExit: false,
          focusReturned: document.hasFocus(),
        });
        handleViolation('tab_switch', reason, true);
      } else {
        // Screen sleep <= 3 minutes: NOT a violation! Clear focus loss timers cleanly.
        focusLostStartedAtRef.current = null;
        lastSustainedPenaltyAtRef.current = 0;
        if (document.hasFocus() && !checkIsSplitScreenViewport()) {
          setFocusLostWarning(null);
        }
        showBriefScreenOffNotice(Math.round(elapsedMs / 1000));
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // Cancel pending blur/fullscreen timers so OS power-button / screen sleep is NEVER miscounted
        if (blurVerifyTimer) {
          clearTimeout(blurVerifyTimer);
          blurVerifyTimer = null;
        }
        pendingBlurStartedAtRef.current = null;
        if (fullscreenVerifyTimer) {
          clearTimeout(fullscreenVerifyTimer);
          fullscreenVerifyTimer = null;
        }
        markScreenHiddenNow();
      } else if (document.visibilityState === 'visible') {
        resolveReturnFromScreenHidden();
      }
    };

    const onBlur = () => {
      if (isPageUnloadingRef.current) return;
      // If blur was triggered immediately during an internal button/option/modal/input touch (500ms guard),
      // do NOT mark immediate violation — still schedule a 1.5s verification check in case a real Floating Window opens next.
      if (pendingBlurStartedAtRef.current === null && !isInternalInteractionRef.current) {
        pendingBlurStartedAtRef.current = Date.now();
      }
      if (blurVerifyTimer) clearTimeout(blurVerifyTimer);
      blurVerifyTimer = setTimeout(() => {
        blurVerifyTimer = null;
        if (isPageUnloadingRef.current) return;
        if (document.visibilityState === 'hidden' || getPersistedScreenHiddenAt() !== null) {
          pendingBlurStartedAtRef.current = null;
          return;
        }
        // Only record violation if focus is STILL lost after full 1.5-second grace delay
        if (!document.hasFocus()) {
          if (isInternalInteractionRef.current) {
            // Re-arm timestamp so focusWatchdog checks again after internal touch finishes
            pendingBlurStartedAtRef.current = Date.now();
            return;
          }
          pendingBlurStartedAtRef.current = null;
          engageFocusLossShield('blur_loss', FLOATING_WINDOW_REASON, isSplitScreenActiveRef.current, false);
        } else {
          // Focus returned within < 1.5 seconds (hard touch / accidental slip) -> cancel violation!
          pendingBlurStartedAtRef.current = null;
        }
      }, BLUR_VERIFY_DELAY_MS);
    };

    const onFocus = () => {
      if (blurVerifyTimer) {
        clearTimeout(blurVerifyTimer);
        blurVerifyTimer = null;
      }
      // Cancel any pending <1.5s focus-loss grace check cleanly
      pendingBlurStartedAtRef.current = null;
      if (document.visibilityState === 'visible') {
        resolveReturnFromScreenHidden();
      }
      const stillSplit = checkIsSplitScreenViewport();
      isSplitScreenActiveRef.current = stillSplit;

      if (document.hasFocus() && !stillSplit) {
        // Stop 5s sustained escalation timer, but KEEP the full-screen warning overlay open
        // so the student MUST tap "Aktifkan Layar Penuh & Lanjutkan" to re-enter Fullscreen!
        focusLostStartedAtRef.current = null;
        lastSustainedPenaltyAtRef.current = 0;
        setFocusLostWarning(prev =>
          prev?.active ? { ...prev, isSplitScreen: false, focusReturned: true } : null
        );
      } else if (stillSplit) {
        setFocusLostWarning(prev =>
          prev
            ? { ...prev, isSplitScreen: true, focusReturned: document.hasFocus() }
            : {
                active: true,
                reason: 'Mode Split Screen masih aktif. Kembalikan layar ke ukuran penuh untuk melanjutkan ujian.',
                isSplitScreen: true,
                isFullscreenExit: false,
                focusReturned: document.hasFocus(),
              }
        );
      }
    };

    const onFullscreenChange = () => {
      if (!isCurrentlyFullscreen()) {
        setIsFullscreen(false);
        // Never penalize intentional fullscreen exit (clicking Kumpulkan / Logout / page unload)
        if (
          isIntentionalFullscreenExitRef.current ||
          isSubmittingRef.current ||
          isPageUnloadingRef.current
        ) {
          return;
        }
        const latestSession = sessionRef.current;
        if (latestSession.isLocked || latestSession.status !== 'in_progress') {
          return;
        }

        // Immediately cover exam questions with opaque full-screen warning overlay
        setFocusLostWarning({
          active: true,
          reason: 'Keluar dari mode layar penuh (Fullscreen)',
          isSplitScreen: false,
          isFullscreenExit: true,
          focusReturned: document.hasFocus(),
        });

        // Verify after 300ms that fullscreen exit was NOT caused by phone screen turning off
        if (fullscreenVerifyTimer) clearTimeout(fullscreenVerifyTimer);
        fullscreenVerifyTimer = setTimeout(() => {
          fullscreenVerifyTimer = null;
          if (
            isIntentionalFullscreenExitRef.current ||
            isSubmittingRef.current ||
            isPageUnloadingRef.current
          ) {
            return;
          }
          if (document.visibilityState === 'hidden' || getPersistedScreenHiddenAt() !== null) {
            return;
          }
          if (!isCurrentlyFullscreen()) {
            handleViolation('exit_fullscreen', 'Keluar dari mode layar penuh (Fullscreen)');
          }
        }, 300);
      } else {
        if (fullscreenVerifyTimer) {
          clearTimeout(fullscreenVerifyTimer);
          fullscreenVerifyTimer = null;
        }
        wasInFullscreenRef.current = true;
        setIsFullscreen(true);
        setIsFallbackFullscreen(false);
      }
    };

    const onWindowResize = () => {
      if (isPageUnloadingRef.current) return;
      if (document.visibilityState === 'hidden') return;
      const isSplitNow = checkIsSplitScreenViewport();
      isSplitScreenActiveRef.current = isSplitNow;

      // Split Screen (>20% viewport shrink) is ALWAYS detected immediately (no 1.5s grace delay)
      if (isSplitNow) {
        pendingBlurStartedAtRef.current = null;
        engageFocusLossShield(
          'blur_loss',
          'Membuka jendela mengambang (Floating Window) / Split Screen / Ukuran layar menyusut drastis',
          true,
          false
        );
      } else if (document.hasFocus()) {
        pendingBlurStartedAtRef.current = null;
        focusLostStartedAtRef.current = null;
        lastSustainedPenaltyAtRef.current = 0;
        setFocusLostWarning(prev =>
          prev?.active ? { ...prev, isSplitScreen: false, focusReturned: true } : null
        );
      }
    };

    // 1-second continuous watchdog:
    // - While visibilityState === 'hidden': enforces 3-minute screen-off tolerance (NO Floating Window false positive!)
    // - Split Screen (>20% width/height shrink): ALWAYS caught IMMEDIATELY (0ms grace)
    // - Focus loss only (!document.hasFocus()): honors 1.5-second BLUR_VERIFY_DELAY_MS & 500ms internal interaction guard
    //   so hard/long touch taps on mobile buttons NEVER cause false positives, while real Floating Windows are caught
    //   after 1.5s and escalated every 5s if kept open.
    const focusWatchdog = setInterval(() => {
      if (isPageUnloadingRef.current) return;
      const latestSession = sessionRef.current;
      if (latestSession.isLocked || latestSession.status !== 'in_progress') {
        pendingBlurStartedAtRef.current = null;
        setFocusLostWarning(null);
        return;
      }

      // If screen is off / page hidden: honor 3-minute grace period
      if (document.visibilityState === 'hidden') {
        pendingBlurStartedAtRef.current = null;
        const hiddenAt = markScreenHiddenNow();
        const elapsedHiddenMs = Date.now() - hiddenAt;
        if (elapsedHiddenMs > SCREEN_OFF_GRACE_MS) {
          clearScreenHiddenMarker();
          const durLabel = formatCooldownMMSS(Math.ceil(elapsedHiddenMs / 1000));
          const reason = `Layar HP mati / keluar dari halaman ujian lebih dari 3 menit (${durLabel})`;
          setFocusLostWarning({
            active: true,
            reason,
            isSplitScreen: false,
            isFullscreenExit: false,
            focusReturned: false,
          });
          handleViolation('tab_switch', reason, true);
          // Re-arm hidden marker so staying hidden > 3 more minutes counts again
          markScreenHiddenNow();
        }
        return;
      }

      // Page is visible — resolve any completed screen-off period first
      if (getPersistedScreenHiddenAt() !== null) {
        resolveReturnFromScreenHidden();
      }

      const hasDocFocus = document.hasFocus();
      const isSplitNow = checkIsSplitScreenViewport();
      isSplitScreenActiveRef.current = isSplitNow;

      const now = Date.now();
      let isConfirmedFocusViolation = false;

      if (isSplitNow) {
        // Split Screen (>20% viewport shrink): immediate trigger, zero delay
        pendingBlurStartedAtRef.current = null;
        isConfirmedFocusViolation = true;
      } else if (!hasDocFocus) {
        // Ignore transient focus blip while student is actively tapping internal buttons/options/modals/inputs
        if (isInternalInteractionRef.current) {
          return;
        }
        if (focusLostStartedAtRef.current !== null) {
          // Already confirmed focus loss — continue sustained 5s escalation tracking
          isConfirmedFocusViolation = true;
        } else {
          // Enforce 1.5-second grace verification window before flagging Floating Window
          if (pendingBlurStartedAtRef.current === null) {
            pendingBlurStartedAtRef.current = now;
          }
          if (now - pendingBlurStartedAtRef.current >= BLUR_VERIFY_DELAY_MS) {
            pendingBlurStartedAtRef.current = null;
            isConfirmedFocusViolation = true;
          }
        }
      } else {
        // Focus is healthy — clear any pending <1.5s blur timer cleanly
        pendingBlurStartedAtRef.current = null;
      }

      if (isConfirmedFocusViolation) {
        const reason = isSplitNow
          ? 'Membuka jendela mengambang (Floating Window) / Split Screen / Ukuran layar menyusut drastis'
          : FLOATING_WINDOW_REASON;

        const currentFloating = Math.max(0, sessionRef.current.floatingWindowCount || 0);

        if (focusLostStartedAtRef.current === null) {
          // Newly confirmed focus loss (after 1.5s grace for blur, or immediate for Split Screen)
          focusLostStartedAtRef.current = now;
          lastSustainedPenaltyAtRef.current = now;
          handleViolation('blur_loss', reason, false, {
            isFloatingWindow: true,
            isSplitScreen: isSplitNow,
          });
        } else if (now - lastSustainedPenaltyAtRef.current >= SUSTAINED_FLOATING_PENALTY_MS) {
          // Student kept Floating Window / Split Screen open for > 5 seconds -> escalate Floating Window count until 3/3 Auto-Submit
          lastSustainedPenaltyAtRef.current = now;
          handleViolation(
            'blur_loss',
            `${FLOATING_WINDOW_REASON} (dibiarkan terbuka >5 detik)`,
            true,
            { isFloatingWindow: true, isSplitScreen: isSplitNow }
          );
        } else if (currentFloating < 3) {
          // Keep full-screen red warning overlay active while Floating Window / Split Screen remains open
          setFocusLostWarning(prev =>
            prev?.active && prev.isSplitScreen === isSplitNow && prev.focusReturned === hasDocFocus
              ? prev
              : {
                  active: true,
                  reason,
                  isSplitScreen: isSplitNow,
                  isFullscreenExit: false,
                  isFloatingWindow: true,
                  floatingWindowCount: Math.max(1, currentFloating),
                  focusReturned: hasDocFocus,
                }
          );
        }
      } else if (hasDocFocus && !isSplitNow && focusLostStartedAtRef.current !== null) {
        // Focus returned & viewport restored: stop 5s escalation timer, keep overlay visible until student taps "Aktifkan Layar Penuh & Lanjutkan"
        focusLostStartedAtRef.current = null;
        lastSustainedPenaltyAtRef.current = 0;
        setFocusLostWarning(prev =>
          prev?.active ? { ...prev, isSplitScreen: false, focusReturned: true } : null
        );
      }
    }, 1000);

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      // Always block the OS context menu popup above, but do NOT falsely penalize mobile touch long-presses
      // on navigation buttons / exam area (only log genuine desktop right-click attempts).
      const pointerType = (e as unknown as { pointerType?: string }).pointerType;
      const isRecentTouchPress =
        pointerType === 'touch' ||
        pointerType === 'pen' ||
        isInternalInteractionRef.current ||
        Date.now() - lastTouchInteractionAtRef.current < TOUCH_CONTEXTMENU_SUPPRESS_MS;
      if (isRecentTouchPress) {
        return;
      }
      handleViolation('context_menu', 'Mencoba klik kanan');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Block F12 (DevTools), Ctrl+C, Ctrl+V, Ctrl+U, Ctrl+P, Ctrl+S
      if (
        e.key === 'F12' ||
        (e.ctrlKey && ['c', 'v', 'u', 'p', 's', 'C', 'V', 'U', 'P', 'S'].includes(e.key))
      ) {
        e.preventDefault();
        handleViolation('devtools_or_shortcut', `Menekan kombinasi tombol terlarang (${e.key})`);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    const removeExamFullscreenListener = addFullscreenChangeListener(onFullscreenChange);
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      if (blurVerifyTimer) clearTimeout(blurVerifyTimer);
      if (fullscreenVerifyTimer) clearTimeout(fullscreenVerifyTimer);
      pendingBlurStartedAtRef.current = null;
      clearInterval(focusWatchdog);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      removeExamFullscreenListener();
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [hasStarted, session.status, session.isLocked, isInCooldown, schoolSetting.maxViolations]);

  // Discrete answer handler (PG, PG Kompleks, Benar/Salah, Mencocokkan, Ragu-ragu):
  // 100% Local-First (0ms localStorage write, 0 Supabase requests per click; synced via 3m+jitter emergency sync or Submit)
  const applyAnswersUpdate = (updatedAnswers: StudentExamSession['answers']) => {
    localAnswersRef.current = updatedAnswers;
    setLocalAnswers(updatedAnswers);
    hasUnsavedCloudDeltaRef.current = true;
    persistLocalProgressSnapshot({ answers: updatedAnswers });
    triggerSaveIndicator();
  };

  const handleSelectOption = (questionId: string, optionId: string) => {
    const latest = sessionRef.current;
    if (latest.isLocked || latest.status === 'locked') return;
    const prevAnswers = localAnswersRef.current;
    const currentAnswerObj = prevAnswers[questionId] || { answer: '', isDoubtful: false, updatedAt: Date.now() };
    applyAnswersUpdate({
      ...prevAnswers,
      [questionId]: {
        ...currentAnswerObj,
        answer: optionId,
        updatedAt: Date.now()
      }
    });
  };

  const handleToggleComplexOption = (questionId: string, optionId: string) => {
    const latest = sessionRef.current;
    if (latest.isLocked || latest.status === 'locked') return;
    const prevAnswers = localAnswersRef.current;
    const currentAnswerObj = prevAnswers[questionId] || { answer: [], isDoubtful: false, updatedAt: Date.now() };
    const currentList = Array.isArray(currentAnswerObj.answer) ? [...currentAnswerObj.answer] : [];

    const exists = currentList.includes(optionId);
    const updatedList = exists 
      ? currentList.filter(id => id !== optionId)
      : [...currentList, optionId].sort();

    applyAnswersUpdate({
      ...prevAnswers,
      [questionId]: {
        ...currentAnswerObj,
        answer: updatedList,
        updatedAt: Date.now()
      }
    });
  };

  // Essay (`uraian`) & Short Answer (`isian`) handler:
  // 100% Local-First instant localStorage write (0ms lag, 0 Supabase requests while typing;
  // synced automatically in 3m+jitter emergency sync when changed and immediately on Submit).
  const handleTextAnswerChange = (questionId: string, text: string) => {
    const latest = sessionRef.current;
    if (latest.isLocked || latest.status === 'locked') return;

    const prevAnswers = localAnswersRef.current;
    const currentAnswerObj = prevAnswers[questionId] || { answer: '', isDoubtful: false, updatedAt: Date.now() };
    const updatedAnswers: StudentExamSession['answers'] = {
      ...prevAnswers,
      [questionId]: {
        ...currentAnswerObj,
        answer: text,
        updatedAt: Date.now()
      }
    };

    localAnswersRef.current = updatedAnswers;
    setLocalAnswers(updatedAnswers);
    hasUnsavedCloudDeltaRef.current = true;

    // Synchronously snapshot to localStorage so sudden refresh or offline drop never loses a single character
    const localSnapshot = buildLocalSessionSnapshot({ answers: updatedAnswers });
    sessionRef.current = localSnapshot;
    persistExamSnapshotLocally(localSnapshot, true);

    hasPendingTextSyncRef.current = true;
    setSaveStatus('saving');

    clearTextDebounceTimer();
    textDebounceTimerRef.current = setTimeout(() => {
      textDebounceTimerRef.current = null;
      if (isSessionCompleted(sessionRef.current.status) || sessionRef.current.isLocked) {
        hasPendingTextSyncRef.current = false;
        return;
      }
      persistLocalProgressSnapshot({ answers: localAnswersRef.current });
      setSaveStatus('saved');
    }, 600);
  };

  // Commit essay/short-answer locally when the student leaves the input box (`onBlur`) — no network burst
  const handleTextAnswerBlur = () => {
    if (hasPendingTextSyncRef.current || textDebounceTimerRef.current !== null) {
      if (!isSessionCompleted(sessionRef.current.status) && !sessionRef.current.isLocked) {
        persistLocalProgressSnapshot({ answers: localAnswersRef.current });
        setSaveStatus('saved');
      }
    }
  };

  const handleToggleDoubtful = (questionId: string) => {
    const prevAnswers = localAnswersRef.current;
    const currentAnswerObj = prevAnswers[questionId] || { answer: '', isDoubtful: false, updatedAt: Date.now() };
    applyAnswersUpdate({
      ...prevAnswers,
      [questionId]: {
        ...currentAnswerObj,
        isDoubtful: !currentAnswerObj.isDoubtful,
        updatedAt: Date.now()
      }
    });
  };

  const handleMatchingSelect = (questionId: string, pairId: string, rightVal: string) => {
    const latest = sessionRef.current;
    if (latest.isLocked || latest.status === 'locked') return;
    const prevAnswers = localAnswersRef.current;
    const currentAnswerObj = prevAnswers[questionId] || { answer: '{}', isDoubtful: false, updatedAt: Date.now() };
    let currentMap: Record<string, string> = {};
    try {
      currentMap = typeof currentAnswerObj.answer === 'string' && currentAnswerObj.answer.startsWith('{')
        ? JSON.parse(currentAnswerObj.answer)
        : {};
    } catch {
      currentMap = {};
    }

    currentMap[pairId] = rightVal;

    applyAnswersUpdate({
      ...prevAnswers,
      [questionId]: {
        ...currentAnswerObj,
        answer: JSON.stringify(currentMap),
        updatedAt: Date.now()
      }
    });
  };

  // Keep isQueuedOffline synced when switching between exams
  useEffect(() => {
    setIsQueuedOffline(Boolean(getPendingSubmissionForExam(student.nis, exam.id)));
  }, [student.nis, exam.id]);

  // Silent Background Auto-Retry for queued offline exam submission:
  // Listens to `window` online event AND retries silently every 15 seconds until delivered to Supabase
  // (continues running seamlessly even after student transitions to the Completed screen).
  useEffect(() => {
    if (!isQueuedOffline) return;

    let cancelled = false;
    const tryAutoFlushPending = async () => {
      if (cancelled || isSubmitting) return;
      const queued = getPendingSubmissionForExam(student.nis, exam.id);
      if (!queued) {
        setIsQueuedOffline(false);
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      setIsAutoSyncingQueue(true);
      try {
        const res = await flushPendingSubmissionsToSupabase({
          filterNis: student.nis,
          filterExamId: exam.id,
        });
        if (cancelled) return;
        const synced = res.syncedSessions.find(
          s => s.nis.trim() === student.nis.trim() && s.examId === exam.id
        );
        if (synced || !getPendingSubmissionForExam(student.nis, exam.id)) {
          clearSyncError();
          clearActiveExamFromPersistedStudentSession();
          if (synced) {
            sessionRef.current = synced;
            onUpdateSession(synced, { skipSupabaseMirror: true });
          }
          setIsQueuedOffline(false);
          setSubmitError(null);
          setSubmitRetryStatus(null);
          setJustCompletedExamId(exam.id);
          setShowSubmitConfirm(false);
          setSaveStatus('saved');
        }
      } finally {
        if (!cancelled) {
          setIsAutoSyncingQueue(false);
        }
      }
    };

    const handleOnline = () => {
      void tryAutoFlushPending();
    };

    window.addEventListener('online', handleOnline);
    const pollInterval = setInterval(() => {
      void tryAutoFlushPending();
    }, 15_000);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      clearInterval(pollInterval);
    };
  }, [isQueuedOffline, isSubmitting, student.nis, exam.id]);

  // Submission function (`submitExam`): flushes local essay answers, attempts fast delivery,
  // and on Load failed / 429 / 503 silently queues in localStorage for 15-second background auto-retry
  // WITHOUT ever displaying a red error banner to the student.
  const submitExam = async (
    forcedStatus: 'completed' | 'force_submitted' = 'completed',
    customLockReason?: string,
    options?: { keepLocked?: boolean; floatingWindowCount?: number }
  ): Promise<boolean> => {
    if (isSubmittingRef.current) return false;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitRetryStatus('Mengirim lembar jawaban ke server...');

    try {
      // Cancel any pending essay debounce and guarantee the very latest localAnswers are persisted & submitted
      clearTextDebounceTimer();
      hasPendingTextSyncRef.current = false;
      hasUnsavedCloudDeltaRef.current = false;
      const latestSnapshot = buildLocalSessionSnapshot({
        answers: localAnswersRef.current,
        ...(typeof options?.floatingWindowCount === 'number'
          ? { floatingWindowCount: options.floatingWindowCount }
          : {}),
        ...(options?.keepLocked ? { isLocked: true } : {}),
        ...(customLockReason ? { lockReason: customLockReason } : {}),
      });
      sessionRef.current = latestSnapshot;
      flushSingleSessionToLocalStorage(latestSnapshot);

      const result = onSubmitStudentExam
        ? await onSubmitStudentExam({
            session: latestSnapshot,
            exam,
            forcedStatus,
            customLockReason,
            keepLocked: Boolean(options?.keepLocked),
            floatingWindowCount: options?.floatingWindowCount,
            onRetryStatus: (_attempt, _max, statusMsg) => {
              setSubmitRetryStatus(statusMsg);
            },
          })
        : await submitExamToSupabase({
            session: latestSnapshot,
            questions,
            exam,
            forcedStatus,
            customLockReason,
            keepLocked: Boolean(options?.keepLocked),
            floatingWindowCount: options?.floatingWindowCount,
            onRetryStatus: (_attempt, _max, statusMsg) => {
              setSubmitRetryStatus(statusMsg);
            },
          });

      if (!result.success) {
        // Silent Background Queue Mode: NEVER show red error or trap student on submit modal!
        // Transition calmly to Completed Screen while the 15-second background queue delivers automatically.
        setIsQueuedOffline(true);
        setSubmitError(null);
        isIntentionalFullscreenExitRef.current = true;
        setIsFallbackFullscreen(false);
        clearSyncError();
        clearActiveExamFromPersistedStudentSession();
        sessionRef.current = result.session;
        flushSingleSessionToLocalStorage(result.session);
        setJustCompletedExamId(exam.id);
        onUpdateSession(result.session, { skipSupabaseMirror: true });
        setShowSubmitConfirm(false);
        setFocusLostWarning(null);
        setViolationAlert(null);
        setSaveStatus('saved');
        void exitFullscreenSafely();
        return true;
      }

      // Database persistence confirmed immediately
      isIntentionalFullscreenExitRef.current = true;
      setIsFallbackFullscreen(false);
      clearSyncError();
      setIsQueuedOffline(false);
      clearActiveExamFromPersistedStudentSession();
      sessionRef.current = result.session;
      setJustCompletedExamId(exam.id);
      onUpdateSession(result.session, { skipSupabaseMirror: true });
      setShowSubmitConfirm(false);
      setFocusLostWarning(null);
      setViolationAlert(null);
      setSaveStatus('saved');
      void exitFullscreenSafely();
      return true;
    } catch (err) {
      console.warn('[CBT Student Silent Submit Fallback]:', err);
      setIsQueuedOffline(true);
      setSubmitError(null);
      return false;
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setSubmitRetryStatus(null);
    }
  };

  // Look up a student's session strictly by `exam_id`
  const getSessionForExam = (targetExamId: string): StudentExamSession | undefined => {
    const matched = studentSessions.find(s => s.examId === targetExamId);
    if (matched) return matched;
    return session.examId === targetExamId ? session : undefined;
  };

  const studentEligibleExams = availableExams.filter(ex =>
    isExamMatchingStudentClass(ex, student.classId, student.className)
  );

  // Next uncompleted & unlocked exam (e.g. Session 2 on the same day after Session 1 finishes)
  const nextAvailableExam = (() => {
    const others = studentEligibleExams.filter(ex => {
      if (ex.id === exam.id) return false;
      const s = getSessionForExam(ex.id);
      const done = s ? isSessionCompleted(s.status) : false;
      const locked = s ? Boolean(s.isLocked || s.status === 'locked') : false;
      return !done && !locked;
    });
    return others.find(ex => validateExamSchedule(ex, nowTime).canStart) || others[0] || null;
  })();

  const handleGoToScheduleList = async (preferredNextExamId?: string) => {
    isIntentionalFullscreenExitRef.current = true;
    setIsFallbackFullscreen(false);
    setJustCompletedExamId(null);
    setHasStarted(false);
    setViolationAlert(null);
    setShowSubmitConfirm(false);
    setSubmitError(null);
    setUnlockCheckNotice(null);
    setCurrentQuestionIndex(0);
    await exitFullscreenSafely();
    if (onReturnToScheduleList) {
      await onReturnToScheduleList(preferredNextExamId);
    } else if (preferredNextExamId && onSelectExam) {
      const target = studentEligibleExams.find(e => e.id === preferredNextExamId);
      if (target) onSelectExam(target);
    }
  };

  const openSubmitConfirm = () => {
    // Commit any pending debounced essay/short-answer input locally before opening confirmation modal
    if (hasPendingTextSyncRef.current || textDebounceTimerRef.current !== null) {
      persistLocalProgressSnapshot();
    }
    setSubmitError(null);
    setShowSubmitConfirm(true);
  };

  const handleFinalSubmit = async () => {
    await submitExam('completed');
  };

  const handleAutoSubmit = async (reason: string) => {
    const ok = await submitExam('force_submitted');
    if (ok) {
      alert(`Ujian Anda otomatis dikumpulkan karena: ${reason}`);
    } else {
      setShowSubmitConfirm(true);
    }
  };

  const formatTimer = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // 1. If not started yet, display Exam Greeting & Readiness Check
  if (!hasStarted) {
    return (
      <div className="max-w-2xl mx-auto my-8 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden p-6 space-y-6">
        <div className="text-center space-y-2 pb-4 border-b border-slate-100">
          <div className="w-16 h-16 rounded-full bg-white p-1 border border-slate-200 shadow-sm flex items-center justify-center mx-auto overflow-hidden">
            <img 
              src={schoolSetting?.logoUrl || '/assets/aistudio/IMG-20261025-WA0001_14b3123f.jpg'} 
              alt="Logo SMP Negeri 12 Banjarbaru" 
              className="w-full h-full object-contain rounded-full" 
            />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Konfirmasi Kesiapan Peserta Ujian</h2>
          <p className="text-xs text-slate-500 font-medium">
            {schoolSetting.name} · Ruang Ujian CBT
          </p>
        </div>

        {!isSupabaseConfigured && supabaseConfigError && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <span className="font-bold block">Konfigurasi Supabase Belum Aktif:</span>
              <span className="font-mono text-[11px] break-words">{supabaseConfigError}</span>
            </div>
          </div>
        )}

        {syncErrorBanner && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-800 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <span className="font-bold text-rose-900 block">Sinkronisasi Supabase Bermasalah:</span>
              <span className="font-mono text-[11px] break-words">{syncErrorBanner}</span>
            </div>
            <button
              type="button"
              onClick={clearSyncError}
              className="p-0.5 text-rose-500 hover:text-rose-800 rounded cursor-pointer"
              aria-label="Tutup peringatan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Available Exams Selector (Daftar Jadwal Ujian Siswa per exam_id — Kelas Siswa) */}
        {(() => {
          if (!studentEligibleExams || studentEligibleExams.length === 0) return null;

          return (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-800">
                  Daftar Jadwal Ujian Kelas {student.className} ({studentEligibleExams.length} Jadwal):
                </label>
                <span className="text-[10px] font-medium text-slate-500">
                  Status berlaku terpisah per mata pelajaran
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {studentEligibleExams.map(ex => {
                  const isSelected = ex.id === exam.id;
                  const exCheck = validateExamSchedule(ex, nowTime);
                  const exSession = getSessionForExam(ex.id);
                  const exIsDone = exSession ? isSessionCompleted(exSession.status) : false;
                  const exIsFloatingAutoSubmit =
                    exIsDone &&
                    ((exSession?.floatingWindowCount || 0) >= 3 ||
                      Boolean(exSession?.lockReason?.toLowerCase().includes('floating window')));
                  const exIsLocked =
                    !exIsDone && Boolean(exSession?.isLocked || exSession?.status === 'locked');
                  const exInProgress = exSession?.status === 'in_progress' && !exIsLocked;
                  const exCooldownSec =
                    exInProgress &&
                    typeof exSession?.unlockCooldownUntil === 'number' &&
                    exSession.unlockCooldownUntil > nowTime.getTime()
                      ? Math.ceil((exSession.unlockCooldownUntil - nowTime.getTime()) / 1000)
                      : 0;
                  const count = questionBank.questions.filter(q => 
                    q.subjectId === ex.subjectId && isQuestionMatchingClass(q.classId, q.grade, student.classId)
                  ).length;

                  const statusLabel = exIsFloatingAutoSubmit
                    ? 'Auto-Submit (3x Floating)'
                    : exIsDone
                      ? 'Selesai Dikerjakan'
                      : exIsLocked
                        ? `Terkunci (${exSession?.violationsCount || 3}/${schoolSetting.maxViolations || 3})`
                        : exCooldownSec > 0
                          ? `Masa Tunggu (${formatCooldownMMSS(exCooldownSec)})`
                          : exInProgress
                            ? 'Sedang Dikerjakan'
                            : exCheck.canStart
                              ? 'Tersedia / Mulai Ujian'
                              : exCheck.statusBadge;

                  const statusBadgeStyle = exIsFloatingAutoSubmit
                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                    : exIsDone
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : exIsLocked
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : exCooldownSec > 0
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : exInProgress
                            ? 'bg-blue-100 text-blue-800 border-blue-300'
                            : exCheck.canStart
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                              : exCheck.badgeClass;

                  return (
                    <button
                      key={ex.id}
                      type="button"
                      disabled={exIsDone}
                      onClick={() => {
                        if (exIsDone || !onSelectExam) return;
                        if (exInProgress && !exIsLocked) {
                          // Immediately request fullscreen on user click when resuming an active in_progress exam
                          void enterFullscreen();
                        }
                        setJustCompletedExamId(null);
                        setStartGuardError(null);
                        onSelectExam(ex);
                        setCurrentQuestionIndex(exInProgress ? Math.max(0, exSession?.currentQuestionIndex || 0) : 0);
                        // Show Pakta Integritas modal immediately when selecting an active unstarted exam for the first time
                        if (
                          exCheck.canStart &&
                          count > 0 &&
                          !exInProgress &&
                          !exIsLocked &&
                          !hasAcceptedExamIntegrity(student.nis, ex.id)
                        ) {
                          setRulesModalExam(ex);
                        }
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        exIsDone
                          ? 'border-emerald-200 bg-emerald-50/40 opacity-80 cursor-not-allowed'
                          : isSelected
                            ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20 shadow-xs cursor-pointer'
                            : 'border-slate-200 bg-white hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                          {exIsDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                          {ex.subjectName}
                        </span>
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold shrink-0 ${
                          exIsDone
                            ? 'bg-emerald-100 text-emerald-800'
                            : isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-700'
                        }`}>
                          {exIsDone && schoolSetting.allowStudentViewResult
                            ? `Nilai: ${exSession?.finalScore ?? 0}`
                            : `${count} Soal`}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">{ex.title}</p>
                      <div className="flex items-center justify-between gap-1.5 mt-2 pt-1.5 border-t border-slate-200/70">
                        <span className="text-[10px] font-mono text-slate-500">
                          {ex.date} · {ex.startTime}-{ex.endTime}
                        </span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${statusBadgeStyle}`}>
                          {statusLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* 1. Schedule Timing Verification Card (Strict Schedule Window — Live from Supabase) */}
        <div className={`rounded-xl p-4 border transition-all text-xs space-y-3 ${
          scheduleCheck.canStart 
            ? 'bg-emerald-50/70 border-emerald-200' 
            : scheduleCheck.status === 'upcoming' 
              ? 'bg-amber-50/80 border-amber-200' 
              : 'bg-rose-50/80 border-rose-200'
        }`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <Calendar className="w-4 h-4 text-slate-700" />
              <span className="text-slate-900">Jadwal Pelaksanaan Ujian</span>
            </div>
            <div className="flex items-center gap-1.5">
              {onRefreshSchedules && (
                <button
                  type="button"
                  onClick={() => void handleManualRefreshSchedule()}
                  disabled={isRefreshingSchedule}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white hover:bg-slate-50 text-blue-700 border border-blue-200 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
                  title="Ambil jadwal terbaru langsung dari Supabase"
                >
                  <RefreshCw className={`w-3 h-3 ${isRefreshingSchedule ? 'animate-spin' : ''}`} />
                  <span>{isRefreshingSchedule ? 'Memuat...' : 'Refresh Jadwal'}</span>
                </button>
              )}
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shadow-2xs ${scheduleCheck.badgeClass}`}>
                {scheduleCheck.statusBadge}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
            <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 space-y-1">
              <span className="text-slate-500 block">Jadwal Tanggal & Waktu:</span>
              <span className="font-semibold text-slate-900 block">
                {formatDateIndo(exam.date)}
              </span>
              <span className="font-mono text-blue-700 font-bold block">
                Pukul {exam.startTime} - {exam.endTime} WITA
              </span>
            </div>
            <div className="bg-white/80 p-2.5 rounded-lg border border-slate-200/80 space-y-1">
              <span className="text-slate-500 block">Waktu Sistem Saat Ini:</span>
              <span className="font-semibold text-slate-900 block flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-blue-600 animate-pulse" />
                {scheduleCheck.currentTimeString} WITA
              </span>
              <span className="text-[10px] text-slate-500 block">
                {scheduleCheck.isToday ? 'Hari pelaksanaan ujian (Hari ini)' : 'Di luar tanggal pelaksanaan'}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2 pt-1 text-[11px] leading-relaxed">
            {scheduleCheck.canStart ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : scheduleCheck.status === 'upcoming' ? (
              <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <p className={scheduleCheck.canStart ? 'text-emerald-900 font-medium' : scheduleCheck.status === 'upcoming' ? 'text-amber-900 font-medium' : 'text-rose-900 font-medium'}>
              {scheduleCheck.message}
            </p>
          </div>
        </div>

        {/* 2. Student Identity & Question Source Card */}
        <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-xs space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 font-semibold text-slate-700">
            <span>Identitas Peserta Ujian</span>
            <span className="text-blue-700 font-mono">Ruang Ujian Mandiri</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Nomor Induk Siswa (NIS):</span>
            <span className="font-mono font-bold text-slate-900">{student.nis}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Nama Lengkap Siswa:</span>
            <span className="font-semibold text-slate-900">{student.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Rombongan Belajar / Kelas:</span>
            <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
              Kelas {student.className}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Mata Pelajaran:</span>
            <span className="font-bold text-slate-900">{exam.subjectName}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-500">Naskah Soal Resmi (Guru & Operator):</span>
            <span className={`font-mono font-bold px-2 py-0.5 rounded ${questions.length > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
              {questions.length} Butir Soal Khusus Kelas {student.className}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Alokasi Waktu Pengerjaan:</span>
            <span className="font-medium text-slate-900">{exam.durationMinutes} Menit</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Kriteria Ketuntasan Minimal (KKM):</span>
            <span className="font-mono font-bold text-slate-900">{exam.kkm}</span>
          </div>
        </div>

        {/* 3. Cross-Device Compatibility & Real-Time Sync Banner */}
        <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1.5 text-xs text-blue-950">
          <div className="flex items-center gap-2 font-bold text-blue-900">
            <div className="flex items-center gap-1">
              <Smartphone className="w-4 h-4 text-blue-600" />
              <Laptop className="w-4 h-4 text-emerald-600" />
            </div>
            <span>Dukungan Ponsel (HP) & Laptop · Sinkronisasi Otomatis</span>
          </div>
          <p className="text-[11px] text-blue-900/90 leading-relaxed">
            Aplikasi CBT ini dirancang responsif untuk digunakan melalui <strong>telepon genggam (ponsel) maupun laptop</strong>. Data soal yang Anda kerjakan bersumber langsung dari bank soal yang diunggah oleh guru atau operator. Jawaban dan sisa waktu tersinkronisasi terpusat ke server sehingga data di HP dan laptop selalu sama persis.
          </p>
        </div>

        {/* Notice when no questions uploaded yet for this class */}
        {questions.length === 0 && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-xs text-amber-900">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Paket Soal Belum Tersedia untuk Kelas {student.className}</span>
            </div>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              Mata pelajaran <strong>{exam.subjectName}</strong> belum memiliki soal yang diunggah oleh guru atau operator untuk <strong>Kelas {student.className}</strong>. Silakan pilih mata pelajaran lain yang terjadwal atau hubungi operator/guru pengampu.
            </p>
          </div>
        )}

        {/* Anti-Cheat Regulations */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs text-slate-800">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <ShieldAlert className="w-4 h-4 text-slate-700" />
            <span>Tata Tertib Ujian CBT:</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-slate-700 text-[11px] leading-relaxed">
            <li>Pengerjaan soal hanya dapat dilakukan saat jam jadwal berlangsung (Pukul {exam.startTime} - {exam.endTime} WITA).</li>
            <li>Ujian wajib dilaksanakan dalam mode <strong>Layar Penuh (Fullscreen)</strong>.</li>
            <li>Dilarang membuka <strong>Jendela Mengambang (Floating Window)</strong>, <strong>Split Screen</strong>, atau berpindah aplikasi selama ujian maupun saat masa tunggu sanksi berlangsung.</li>
            <li><strong>Toleransi Layar HP Mati:</strong> Jika layar HP mati/redup otomatis <strong>≤ 3 menit</strong>, tidak dihitung sebagai pelanggaran. Jika layar mati / keluar halaman lebih dari 3 menit, otomatis tercatat sebagai pelanggaran.</li>
            <li>Batas toleransi pelanggaran <strong>{schoolSetting.maxViolations}x</strong> sebelum lembar ujian terkunci otomatis.</li>
            <li><strong>Dilarang keluar akun (Logout)</strong> sebelum ujian dikumpulkan — keluar ke-1 sanksi tunggu 5 menit, ke-2 sanksi 7 menit, ke-3 <strong>dikumpulkan otomatis (Auto-Submit)</strong>.</li>
          </ul>
        </div>

        <div className="space-y-2 pt-1">
          {startGuardError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="flex-1 leading-relaxed font-medium">{startGuardError}</span>
              <button
                type="button"
                onClick={() => setStartGuardError(null)}
                className="p-0.5 text-rose-500 hover:text-rose-800 rounded cursor-pointer"
                aria-label="Tutup pesan"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isSessionCompleted(session.status) ? (
            <div className="space-y-2">
              {((session.logoutCount || 0) >= 3 || session.lockReason?.includes('3x keluar akun')) ? (
                <div className="p-3.5 bg-rose-50 text-rose-900 rounded-xl text-xs border border-rose-300 space-y-1 text-left">
                  <div className="font-bold flex items-center gap-1.5 text-rose-700">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Ujian {exam.subjectName} Ditutup &amp; Dikumpulkan Otomatis (3x Keluar Akun)</span>
                  </div>
                  <p className="leading-relaxed text-rose-800">
                    Sesi ujian ini telah ditutup otomatis karena mencapai batas maksimal 3x keluar akun saat ujian berlangsung. Nilai berdasarkan jawaban terakhir sudah tersimpan di server.
                  </p>
                </div>
              ) : (
                <button
                  disabled
                  className="w-full py-3.5 px-4 bg-emerald-50 text-emerald-800 font-semibold rounded-xl text-sm cursor-not-allowed flex items-center justify-center gap-2 border border-emerald-300"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Ujian {exam.subjectName} Sudah Selesai Dikerjakan</span>
                </button>
              )}
              {nextAvailableExam && (
                <button
                  type="button"
                  onClick={() => void handleGoToScheduleList(nextAvailableExam.id)}
                  className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Maximize className="w-4 h-4" />
                  <span>Pilih Jadwal Ujian Berikutnya: {nextAvailableExam.subjectName}</span>
                </button>
              )}
            </div>
          ) : scheduleCheck.canStart && questions.length > 0 ? (
            <button
              onClick={handleStartExam}
              className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-sm transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
            >
              <Maximize className="w-4 h-4" />
              <span>
                {session.status === 'in_progress'
                  ? `Lanjutkan Ujian ${exam.subjectName} (${questions.length} Soal)`
                  : `Mulai Kerjakan Ujian ${exam.subjectName} (${questions.length} Soal · Kelas ${student.className})`}
              </span>
            </button>
          ) : (
            <div className="space-y-2">
              <button
                disabled
                className="w-full py-3.5 px-4 bg-slate-200 text-slate-500 font-semibold rounded-xl text-sm cursor-not-allowed flex items-center justify-center gap-2 border border-slate-300 shadow-none"
              >
                {!scheduleCheck.canStart ? (
                  <>
                    <Lock className="w-4 h-4 text-slate-400" />
                    <span>
                      {scheduleCheck.status === 'upcoming' 
                        ? `Ujian Belum Dimulai (Jadwal: ${exam.startTime} - ${exam.endTime} WITA)`
                        : scheduleCheck.status === 'ended'
                          ? `Waktu Ujian Telah Berakhir (Ditutup Pukul ${exam.endTime} WITA)`
                          : `Ujian Ditutup (${scheduleCheck.statusBadge})`}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    <span>Soal Belum Diunggah untuk Kelas {student.className}</span>
                  </>
                )}
              </button>
              {!scheduleCheck.canStart && (
                <p className="text-center text-[11px] text-rose-600 font-medium bg-rose-50 p-2 rounded-lg border border-rose-200">
                  ⛔ Pengerjaan soal hanya bisa dikerjakan pada saat jadwal yang ditentukan ({formatDateIndo(exam.date)} pukul {exam.startTime} - {exam.endTime} WITA).
                </p>
              )}
            </div>
          )}

          {/* Pakta Integritas & Peraturan Ujian Modal */}
          {rulesModalExam && (
            <ExamRulesModal
              isOpen={Boolean(rulesModalExam)}
              student={student}
              exam={rulesModalExam}
              questionCount={
                questionBank.questions.filter(
                  q =>
                    q.subjectId === rulesModalExam.subjectId &&
                    isQuestionMatchingClass(q.classId, q.grade, student.classId)
                ).length
              }
              schoolSetting={schoolSetting}
              isStarting={isStartingFromModal}
              onCancel={() => setRulesModalExam(null)}
              onConfirmStart={() => void handleConfirmRulesAndStart()}
            />
          )}

          <button
            type="button"
            onClick={() => downloadExamCardsAsHtml([student], schoolSetting, `Kartu_Ujian_${student.nis}_${student.name.replace(/\s+/g, '_')}`, student.name)}
            className="w-full py-2.5 px-4 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold rounded-xl text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-2xs active:scale-[0.99]"
            title="Download kartu peserta ujian resmi siswa dalam format file siap cetak / PDF"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>Unduh Kartu Peserta Ujian Saya (PDF / Cetak)</span>
          </button>

          <button
            type="button"
            onClick={onExitExam}
            className="w-full py-2.5 px-4 text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer text-center font-medium"
          >
            Keluar dari Sesi Siswa
          </button>
        </div>
      </div>
    );
  }

  // 2A. Non-dismissible Final Termination Screen for 3x Floating Window Auto-Submit (checked BEFORE regular lock!)
  const isCompletedFloatingAutoSubmit =
    isSessionCompleted(session.status) &&
    ((session.floatingWindowCount || 0) >= 3 ||
      Boolean(session.lockReason?.toLowerCase().includes('floating window')));

  if (isCompletedFloatingAutoSubmit) {
    return (
      <div className="fixed inset-0 z-[80] overflow-y-auto bg-rose-950/98 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6 select-none">
        <div className="max-w-lg w-full bg-white border-4 border-rose-600 rounded-2xl shadow-2xl p-6 sm:p-7 text-center space-y-5">
          <div className="w-16 h-16 bg-rose-100 text-rose-600 border-2 border-rose-300 rounded-2xl flex items-center justify-center mx-auto">
            <ShieldAlert className="w-10 h-10" />
          </div>

          <div className="space-y-2">
            <span className="inline-block text-[11px] font-mono font-extrabold uppercase tracking-wider text-white bg-rose-600 px-3 py-1 rounded-full">
              AUTO-SUBMIT · 3x PELANGGARAN FLOATING WINDOW
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-rose-700 leading-tight">
              UJIAN DIHENTIKAN &amp; DIKUMPULKAN OTOMATIS!
            </h2>
          </div>

          <div className="p-4 bg-rose-50 border-2 border-rose-200 rounded-xl text-xs sm:text-sm text-rose-900 leading-relaxed font-medium text-left space-y-2">
            <p>
              <strong>UJIAN DIHENTIKAN &amp; DIKUMPULKAN OTOMATIS!</strong> Akun Anda telah terkunci karena terdeteksi membuka <strong>Floating Window sebanyak 3 kali</strong>. Jawaban terakhir Anda telah dikirim ke Operator/Admin.
            </p>
            <p className="text-[11px] text-rose-700 font-normal">
              Mata Pelajaran: <strong>{exam.subjectName}</strong> ({exam.title}) · Peserta: <strong>{student.name}</strong> ({student.className})
            </p>
          </div>

          {isQueuedOffline && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 flex items-center justify-center gap-2">
              <RefreshCw className={`w-4 h-4 text-amber-600 shrink-0 ${isAutoSyncingQueue ? 'animate-spin' : ''}`} />
              <span>
                Koneksi sempat terputus — sistem otomatis mengirim jawaban terakhir ke server Supabase begitu sinyal kembali.
              </span>
            </div>
          )}

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 leading-relaxed">
            Layar ujian ini tidak dapat ditutup atau dilanjutkan kembali. Hasil nilai dari jawaban terakhir Anda sudah tercatat di <strong>Rekap Nilai Dashboard Operator</strong>. Hubungi Pengawas/Operator apabila memerlukan penanganan lebih lanjut.
          </div>

          <button
            type="button"
            onClick={onExitExam}
            className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar dari Akun (Logout)</span>
          </button>
        </div>
      </div>
    );
  }

  // 2B. If Locked out due to 3x floating window or anti-cheat violations (remaining time is FROZEN!)
  if (!isSessionCompleted(session.status) && (session.isLocked || session.status === 'locked')) {
    const lockedCountInfo = calculateUnlockCooldown(Math.max(1, session.lockCount || 1));
    const isFloatingLocked =
      (session.floatingWindowCount || 0) >= 3 ||
      (session.lockReason || '').toLowerCase().includes('floating window');
    const displayFrozenSec = Math.max(
      0,
      Math.round(frozenRemainingSeconds ?? session.frozenRemainingSeconds ?? timeRemaining)
    );
    return (
      <div className="max-w-lg mx-auto my-12 bg-white border-2 border-rose-500 rounded-2xl shadow-2xl p-6 text-center space-y-4">
        <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mx-auto">
          <ShieldAlert className="w-10 h-10" />
        </div>
        <div className="space-y-1">
          <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
            {isFloatingLocked
              ? 'Terkunci · 3x Pelanggaran Floating Window'
              : `Pemblokiran ke-${lockedCountInfo.lockCount} · Sesi Dibekukan`}
          </span>
          <h2 className="text-xl font-bold text-slate-900">Ujian Terkunci Sementara</h2>
        </div>

        {/* Frozen Remaining Time Card */}
        <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-xl flex items-center justify-between gap-3 text-left">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-sky-900 uppercase tracking-wide">
                Sisa Waktu Dibekukan
              </div>
              <div className="text-[11px] text-sky-700">
                Timer berhenti total &amp; kembali utuh saat dilanjutkan
              </div>
            </div>
          </div>
          <span className="font-mono text-lg font-extrabold text-sky-900 bg-white border border-sky-200 px-3 py-1 rounded-lg shrink-0">
            {formatTimer(displayFrozenSec)}
          </span>
        </div>

        <div className="text-xs text-rose-700 bg-rose-50 p-3.5 rounded-xl border border-rose-200 text-left space-y-1">
          <div className="font-bold flex items-center gap-1.5 text-rose-800">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>Alasan Pemblokiran Sesi:</span>
          </div>
          <p className="leading-relaxed">
            {session.lockReason || `Anda telah melakukan ${session.violationsCount} kali pelanggaran tata tertib anti-curang.`}
          </p>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Seluruh jawaban terakhir dan sisa waktu <strong>{formatTimer(displayFrozenSec)}</strong> Anda aman dan dibekukan sementara. <strong>Segera laporkan kepada guru pengawas atau operator di ruang ujian</strong> agar menekan tombol <strong>&ldquo;Izinkan Melanjutkan&rdquo;</strong>. Setelah diizinkan, tekan tombol di bawah untuk melanjutkan soal dengan sisa waktu utuh.
        </p>

        {/* Lightweight manual-check instruction (Ultra-Low Traffic Mode — zero background polling) */}
        <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 flex items-center justify-center gap-2 text-xs text-amber-900">
          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Setelah Operator/Guru menekan <strong>Izinkan Melanjutkan</strong>, klik tombol <strong>Periksa Status &amp; Lanjutkan Ujian</strong> di bawah (atau muat ulang halaman).
          </span>
        </div>

        {unlockCheckNotice && (
          <div
            className={`p-3 rounded-xl border text-xs text-left leading-relaxed ${
              unlockCheckNotice.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : unlockCheckNotice.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
            }`}
          >
            {unlockCheckNotice.message}
          </div>
        )}

        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2">
          <button
            type="button"
            disabled={isCheckingUnlock}
            onClick={async () => {
              setIsCheckingUnlock(true);
              setUnlockCheckNotice(null);
              try {
                if (isSupabaseConfigured) {
                  const res = await fetchStudentSessionStatusFromSupabase(student.nis, exam.id);
                  const applied = applyAuthoritativeRemoteState(res, 'manual');
                  if (!applied.unlocked && applied.statusText) {
                    setUnlockCheckNotice({
                      type: res.error ? 'error' : 'warning',
                      message: applied.statusText,
                    });
                  }
                  return;
                }
                const fullData = await fetchServerData();
                if (fullData?.data?.sessions) {
                  const refreshed = fullData.data.sessions.find(
                    s => s.id === session.id || (s.nis === student.nis && s.examId === exam.id)
                  );
                  if (refreshed) {
                    const applied = applyAuthoritativeRemoteState({ found: true, session: refreshed }, 'manual');
                    if (!applied.unlocked && applied.statusText) {
                      setUnlockCheckNotice({ type: 'warning', message: applied.statusText });
                    }
                  }
                }
              } finally {
                setIsCheckingUnlock(false);
              }
            }}
            className="w-full sm:w-auto px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white font-semibold rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUnlock ? 'animate-spin' : ''}`} />
            <span>{isCheckingUnlock ? 'Memeriksa Status...' : 'Periksa Status & Lanjutkan Ujian'}</span>
          </button>
          {nextAvailableExam && (
            <button
              type="button"
              onClick={() => void handleGoToScheduleList(nextAvailableExam.id)}
              className="w-full sm:w-auto px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Pilih Jadwal Ujian Lain</span>
            </button>
          )}
          <button
            onClick={onExitExam}
            className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer border border-slate-200"
          >
            Keluar (Logout)
          </button>
        </div>
      </div>
    );
  }

  // 2.5. Progressive Cooldown Penalty Screen (Unlock Cooldown / Forced-Logout Cooldown / Cooldown Escape 7m)
  if (isInCooldown && cooldownRemainingSec > 0) {
    const activeLogoutCount = Math.max(
      0,
      session.logoutCount || persistedForExam?.logout_count || 0
    );
    const activeLockCount = Math.max(
      0,
      session.lockCount || persistedForExam?.lock_count || 0
    );
    const isEscalatedDuringCooldown = Boolean(
      cooldownEscapeAlert || session.lockReason?.includes('Masa Tunggu')
    );
    const isLogoutPenaltyScreen =
      activeLogoutCount > 0 &&
      (Boolean(session.lockReason?.includes('Logout')) || activeLockCount === 0);

    const logoutMeta = calculateLogoutPenalty(
      Math.max(1, activeLogoutCount),
      isEscalatedDuringCooldown
    );
    const unlockMeta = calculateUnlockCooldown(Math.max(1, activeLockCount));

    const displayPenaltyMinutes = isEscalatedDuringCooldown
      ? 7
      : isLogoutPenaltyScreen
        ? logoutMeta.penaltyMinutes
        : unlockMeta.penaltyMinutes;
    const totalPenaltySec = Math.max(1, displayPenaltyMinutes * 60);
    const elapsedPct = Math.min(
      100,
      Math.max(0, Math.round(((totalPenaltySec - cooldownRemainingSec) / totalPenaltySec) * 100))
    );

    const headerBg = isEscalatedDuringCooldown
      ? 'bg-rose-600'
      : isLogoutPenaltyScreen
        ? 'bg-orange-600'
        : 'bg-amber-500';
    const cardBorder = isEscalatedDuringCooldown
      ? 'border-rose-500'
      : isLogoutPenaltyScreen
        ? 'border-orange-500'
        : 'border-amber-500';

    const isCooldownPausedByFloat = Boolean(cooldownFocusShield?.active);
    const needsCooldownFullscreenGate =
      !isCooldownPausedByFloat &&
      !isFullscreen &&
      !isFallbackFullscreen &&
      isFullscreenSupported();

    const handleRestoreCooldownFullscreen = async () => {
      window.focus();
      await enterFullscreen();
      if (document.hasFocus() && !cooldownIsSplitScreenRef.current) {
        cooldownFocusLostStartedAtRef.current = null;
        cooldownLastSustainedPenaltyAtRef.current = 0;
        setCooldownFocusShield(null);
      }
    };

    return (
      <div
        className={
          isFallbackFullscreen
            ? 'fixed inset-0 z-[55] overflow-y-auto bg-slate-950/95 p-4 flex items-center justify-center'
            : ''
        }
      >
      <div
        className={`max-w-lg mx-auto my-10 w-full bg-white border-2 ${cardBorder} rounded-2xl shadow-2xl overflow-hidden select-none`}
        onContextMenu={e => e.preventDefault()}
        onCopy={e => e.preventDefault()}
      >
        {/* Non-Punitive Fullscreen Restore Gate during Cooldown (e.g. after page refresh) */}
        {needsCooldownFullscreenGate && (
          <div
            onClick={() => void enterFullscreen()}
            className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/95 backdrop-blur-xl p-5 select-none cursor-pointer"
          >
            <div className="bg-slate-900 border-2 border-amber-500 rounded-2xl max-w-md w-full p-6 shadow-2xl text-center space-y-4 text-white">
              <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-400 text-amber-300 flex items-center justify-center mx-auto">
                <Maximize className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <span className="inline-block text-[11px] font-mono font-bold px-3 py-1 rounded-full bg-amber-500 text-slate-950">
                  MASA TUNGGU: {formatCooldownMMSS(cooldownRemainingSec)}
                </span>
                <h3 className="text-lg font-extrabold text-white">
                  Mode Layar Penuh Diperlukan
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Layar masa tunggu ujian wajib berjalan dalam mode Layar Penuh (Fullscreen). Ketuk tombol di bawah untuk mengaktifkan layar penuh kembali.
                </p>
              </div>
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  void enterFullscreen();
                }}
                className="w-full py-3 px-4 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Maximize className="w-4 h-4" />
                <span>Kembali ke Layar Penuh</span>
              </button>
            </div>
          </div>
        )}

        {/* Full-Screen Opaque Red Blocker During Cooldown when Fullscreen Exit / Floating Window / Split Screen / Tab Switch is Detected */}
        {isCooldownPausedByFloat && (
          <div
            onClick={() => void handleRestoreCooldownFullscreen()}
            className="fixed inset-0 z-[95] flex items-center justify-center bg-rose-950/98 backdrop-blur-xl p-5 select-none cursor-pointer"
          >
            <div className="bg-slate-950/95 border-2 border-rose-500 rounded-2xl max-w-md w-full p-6 shadow-2xl text-center space-y-4 text-white">
              <div className="w-16 h-16 rounded-2xl bg-rose-600/25 border border-rose-500 text-rose-400 flex items-center justify-center mx-auto animate-pulse">
                <ShieldAlert className="w-9 h-9" />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold px-3 py-1 rounded-full bg-amber-500 text-slate-950 tracking-wide">
                    <PauseCircle className="w-3.5 h-3.5" />
                    {cooldownFocusShield?.focusReturned
                      ? `MASA TUNGGU: ${formatCooldownMMSS(cooldownRemainingSec)}`
                      : `TIMER DIJEDA (${formatCooldownMMSS(cooldownRemainingSec)})`}
                  </span>
                  <span className="inline-block text-[11px] font-mono font-bold px-3 py-1 rounded-full bg-rose-600 text-white tracking-wide">
                    PELANGGARAN {session.violationsCount || 1} / {schoolSetting.maxViolations || 3}
                  </span>
                </div>
                <h3 className="text-lg font-extrabold text-white tracking-tight">
                  {cooldownFocusShield?.isFullscreenExit
                    ? 'KELUAR DARI LAYAR PENUH SAAT MASA TUNGGU!'
                    : 'PELANGGARAN SAAT MASA TUNGGU!'}
                </h3>
                <p className="text-xs text-rose-100 leading-relaxed">
                  {cooldownFocusShield?.isFullscreenExit
                    ? 'Anda terdeteksi keluar dari mode layar penuh (Fullscreen) saat masa tunggu berlangsung. Waktu tunggu diperpanjang menjadi 7 menit.'
                    : cooldownFocusShield?.isSplitScreen
                      ? 'Terdeteksi mengaktifkan mode Split Screen / mengecilkan layar. Waktu tunggu diperpanjang menjadi 7 menit.'
                      : 'Terdeteksi membuka jendela mengambang / aplikasi lain. Waktu tunggu diperpanjang menjadi 7 menit.'}
                </p>
                <p className="text-[11px] text-amber-300 bg-amber-950/70 border border-amber-500/40 rounded-lg p-2.5 leading-relaxed">
                  Aktifkan kembali mode Layar Penuh dan tutup semua jendela mengambang / aplikasi lain sekarang! Pelanggaran berulang akan mengunci akun kembali atau memicu <strong>Auto-Submit</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  void handleRestoreCooldownFullscreen();
                }}
                className="w-full py-3.5 px-4 rounded-xl text-xs sm:text-sm font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Maximize className="w-4 h-4 shrink-0" />
                <span>
                  {cooldownFocusShield?.isSplitScreen
                    ? 'Kembali ke Layar Penuh & Lanjutkan Masa Tunggu'
                    : 'Aktifkan Layar Penuh & Lanjutkan'}
                </span>
              </button>
            </div>
          </div>
        )}

        <div className={`${headerBg} px-6 py-4 text-white flex items-center justify-between gap-3`}>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
              <Clock className="w-6 h-6 text-white animate-pulse" />
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-white/90">
                {isLogoutPenaltyScreen
                  ? `Keluar Akun (Logout) ke-${activeLogoutCount} / 3 · ${exam.subjectName}`
                  : `Pemblokiran ke-${unlockMeta.lockCount} · ${exam.subjectName}`}
              </span>
              <h2 className="text-lg font-extrabold leading-tight">
                {isEscalatedDuringCooldown
                  ? `Sanksi Tambahan - Masa Tunggu (${displayPenaltyMinutes} Menit)`
                  : isLogoutPenaltyScreen
                    ? `Masa Tunggu Sanksi Logout (${displayPenaltyMinutes} Menit)`
                    : 'Sanksi Pelanggaran - Masa Tunggu'}
              </h2>
            </div>
          </div>
          <span className="text-xs font-bold bg-black/25 border border-white/30 px-2.5 py-1 rounded-lg font-mono shrink-0">
            {displayPenaltyMinutes} Menit
          </span>
        </div>

        <div className="p-6 text-center space-y-5">
          {screenOffNotice && (
            <div className="p-3 bg-sky-50 border border-sky-300 rounded-xl text-xs text-sky-900 text-left flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <span>{screenOffNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setScreenOffNotice(null)}
                className="text-sky-600 hover:text-sky-900 shrink-0 cursor-pointer"
                aria-label="Tutup pemberitahuan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {cooldownEscapeAlert && (
            <div className="p-3.5 bg-rose-50 border-2 border-rose-300 rounded-xl text-xs text-rose-900 text-left font-semibold flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{cooldownEscapeAlert}</span>
            </div>
          )}

          <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 leading-relaxed text-left">
            {isLogoutPenaltyScreen ? (
              <>
                Anda tercatat melakukan <strong>keluar akun (logout) ke-{activeLogoutCount}</strong> saat ujian sedang berlangsung. Anda dikenakan sanksi waktu tunggu selama{' '}
                <strong>{displayPenaltyMinutes} menit</strong> sebelum dapat melanjutkan soal.{' '}
                {activeLogoutCount === 2 ? (
                  <span className="text-rose-700 font-bold">
                    PERHATIAN: Keluar akun 1 kali lagi (ke-3) akan langsung menutup &amp; mengumpulkan ujian Anda secara otomatis!
                  </span>
                ) : (
                  <span>
                    Keluar akun ke-2 akan dikenakan sanksi <strong>7 menit</strong>, dan keluar akun ke-3 akan langsung <strong>dikumpulkan otomatis (Auto-Submit)</strong>.
                  </span>
                )}
              </>
            ) : isEscalatedDuringCooldown ? (
              <>
                Anda terdeteksi membuka jendela mengambang / aplikasi lain saat masa tunggu berlangsung. Sesuai aturan anti-kecurangan, sanksi waktu tunggu dinaikkan menjadi{' '}
                <strong>7 menit</strong> dan pengawasan fokus layar penuh diaktifkan setiap detik.
              </>
            ) : (
              <>
                Akun Anda telah dibuka oleh Operator. Karena ini merupakan{' '}
                <strong>pemblokiran ke-{unlockMeta.lockCount}</strong>, Anda dikenakan sanksi waktu tunggu selama{' '}
                <strong>{unlockMeta.penaltyMinutes} menit</strong> sebelum dapat melanjutkan ujian.
              </>
            )}
          </div>

          <div className="py-5 px-4 bg-slate-900 rounded-2xl text-white space-y-2 shadow-inner">
            <div className="flex items-center justify-center gap-2">
              <span className="text-[11px] uppercase tracking-widest text-amber-300 font-semibold">
                Sisa Waktu Tunggu Sanksi
              </span>
              {isCooldownPausedByFloat && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-rose-600 text-white animate-pulse">
                  <PauseCircle className="w-3 h-3" />
                  DIJEDA
                </span>
              )}
            </div>
            <div className={`text-5xl font-black font-mono tracking-wider ${isCooldownPausedByFloat ? 'text-rose-400' : 'text-amber-400'}`}>
              {formatCooldownMMSS(cooldownRemainingSec)}
            </div>
            <div className="w-full max-w-xs mx-auto h-2 bg-slate-700 rounded-full overflow-hidden mt-3">
              <div
                className={`h-full transition-all duration-700 ${isCooldownPausedByFloat ? 'bg-rose-500' : 'bg-amber-400'}`}
                style={{ width: `${elapsedPct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-300 pt-1">
              Layar ujian akan otomatis terbuka kembali saat hitungan mencapai <strong className="text-white">00:00</strong>.
            </p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 text-left space-y-1">
            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Larangan &amp; Pengawasan Ketat Selama Masa Tunggu:</span>
            </div>
            <ul className="list-disc pl-4 space-y-0.5 leading-relaxed">
              <li><strong>DILARANG membuka Jendela Mengambang (Floating Window), Split Screen, berpindah tab, atau keluar halaman tunggu</strong> — waktu tunggu akan dibekukan &amp; direset menjadi <strong>7 menit</strong>, dan jika mencapai batas maksimal akun akan <strong>dikunci kembali / Auto-Submit</strong>.</li>
              <li>Memuat ulang (refresh) halaman atau ganti perangkat <strong>tidak akan mereset</strong> sisa waktu tunggu.</li>
              <li>Jawaban yang sudah Anda isi sebelumnya tetap aman tersimpan di server.</li>
            </ul>
          </div>

          <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
            {!isFullscreen && (
              <button
                type="button"
                onClick={() => void enterFullscreen()}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                <Maximize className="w-3.5 h-3.5" />
                <span>Aktifkan Layar Penuh</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExitExam}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer border border-slate-200"
            >
              Keluar (Logout)
            </button>
          </div>
        </div>
      </div>
      </div>
    );
  }

  // 3. If submitted / completed
  if (isSessionCompleted(session.status)) {
    const isAutoSubmitLogout =
      (session.logoutCount || 0) >= 3 ||
      Boolean(session.lockReason?.includes('3x keluar akun')) ||
      Boolean(session.lockReason?.includes('Auto-Submit'));

    return (
      <div className={`max-w-md mx-auto my-10 bg-white border ${isAutoSubmitLogout ? 'border-rose-300 border-2' : 'border-slate-200'} rounded-2xl shadow-xl p-6 text-center space-y-5`}>
        <div className={`w-14 h-14 ${isAutoSubmitLogout ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600'} rounded-2xl flex items-center justify-center mx-auto`}>
          {isAutoSubmitLogout ? <ShieldAlert className="w-8 h-8" /> : <CheckCircle className="w-8 h-8" />}
        </div>
        <div>
          <span className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full mb-2 border ${
            isAutoSubmitLogout
              ? 'text-rose-700 bg-rose-50 border-rose-200'
              : 'text-emerald-700 bg-emerald-50 border-emerald-200'
          }`}>
            {isAutoSubmitLogout
              ? `${exam.subjectName} · Auto-Submit Sanksi`
              : `${exam.subjectName} · Selesai Dikerjakan`}
          </span>
          <h2 className="text-xl font-bold text-slate-900">
            {isAutoSubmitLogout ? 'Ujian Ditutup & Dikumpulkan Otomatis' : 'Ujian Berhasil Dikumpulkan'}
          </h2>
          {isAutoSubmitLogout ? (
            <div className="mt-2 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 text-left leading-relaxed">
              <strong>Pemberitahuan Sistem:</strong> Ujian Anda untuk <strong>{exam.title}</strong> telah ditutup dan dikumpulkan secara otomatis karena mencapai batas maksimal <strong>3 kali keluar akun (logout) / pelanggaran saat ujian berlangsung</strong>. Nilai Anda telah dihitung dari jawaban terakhir dan langsung tersimpan ke Rekap Nilai Operator.
            </div>
          ) : isQueuedOffline ? (
            <div className="mt-2 p-3 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-900 text-left leading-relaxed space-y-1">
              <div className="font-bold text-sky-950 flex items-center gap-1.5">
                <RefreshCw className={`w-3.5 h-3.5 text-sky-600 shrink-0 ${isAutoSyncingQueue ? 'animate-spin' : ''}`} />
                <span>Jawaban Aman Tersimpan · Sinkronisasi Latar Belakang Aktif</span>
              </div>
              <p className="text-[11px] text-sky-800">
                Terima kasih {student.name}, jawaban Anda untuk <strong>{exam.title}</strong> sudah aman tersimpan di perangkat ini. Server sedang padat dan sistem akan mengirim otomatis setiap 15 detik hingga selesai. Mohon biarkan halaman ini terbuka beberapa saat.
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500 mt-1">
              Terima kasih {student.name}, jawaban Anda untuk <strong>{exam.title}</strong> telah tersimpan dengan aman di server Supabase CBT.
            </p>
          )}
        </div>

        {schoolSetting.allowStudentViewResult && (() => {
          const examHasEssay = questions.some(q => isEssayQuestion(q));
          const maxPg = roundScore2(
            questions
              .filter(q => !isEssayQuestion(q))
              .reduce((acc, q) => acc + Math.max(0, Number(q.points) || 0), 0)
          );
          const maxEssay = roundScore2(
            questions
              .filter(q => isEssayQuestion(q))
              .reduce((acc, q) => acc + Math.max(0, Number(q.points) || 0), 0)
          );
          const maxTotal = roundScore2(maxPg + maxEssay) || 100;
          return (
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
              <span className="text-xs font-semibold text-slate-500">
                {examHasEssay
                  ? `Nilai Ujian Sementara (${exam.subjectName} — Menunggu Koreksi Esai):`
                  : `Nilai Ujian (${exam.subjectName}):`}
              </span>
              <div className="text-3xl font-bold font-mono text-blue-700">
                {formatPointsDisplay(session.finalScore)} / {formatPointsDisplay(maxTotal)}
              </div>
              {examHasEssay && (
                <div className="flex items-center justify-center gap-3 text-[11px] font-mono text-slate-600">
                  <span>PG/Objektif: <strong>{formatPointsDisplay(session.scorePg)}</strong> / {formatPointsDisplay(maxPg)}</span>
                  <span>·</span>
                  <span>Esai: <strong>{formatPointsDisplay(session.scoreEssay)}</strong> / {formatPointsDisplay(maxEssay)}</span>
                </div>
              )}
              <div className="text-xs">
                {session.finalScore >= exam.kkm ? (
                  <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    Tuntas KKM ({exam.kkm})
                  </span>
                ) : (
                  <span className="text-rose-700 font-bold bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                    Belum Tuntas KKM ({exam.kkm})
                  </span>
                )}
              </div>
            </div>
          );
        })()}

        {nextAvailableExam && (
          <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-left space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-blue-900">
                Jadwal Ujian Sesi Berikutnya Tersedia:
              </span>
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${validateExamSchedule(nextAvailableExam, nowTime).badgeClass}`}>
                {validateExamSchedule(nextAvailableExam, nowTime).canStart ? 'AKTIF SEKARANG' : validateExamSchedule(nextAvailableExam, nowTime).statusBadge}
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-900">
              {nextAvailableExam.subjectName} — {nextAvailableExam.title}
            </p>
            <p className="text-[11px] text-slate-600 font-mono">
              {formatDateIndo(nextAvailableExam.date)} · Pukul {nextAvailableExam.startTime} - {nextAvailableExam.endTime} WITA
            </p>
          </div>
        )}

        <div className="space-y-2 pt-1">
          {nextAvailableExam ? (
            <button
              type="button"
              onClick={() => void handleGoToScheduleList(nextAvailableExam.id)}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer shadow-sm flex items-center justify-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Lanjut ke Daftar Jadwal ({nextAvailableExam.subjectName})</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleGoToScheduleList()}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer shadow-sm flex items-center justify-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Kembali ke Daftar Jadwal Ujian</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExitExam}
            className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer border border-slate-200"
          >
            Selesai & Keluar (Logout)
          </button>
        </div>
      </div>
    );
  }

  // 4. Main Exam Workplace (read exclusively from pure localAnswers state)
  const studentAns = localAnswers[currentQ.id]?.answer;
  const isDoubtful = !!localAnswers[currentQ.id]?.isDoubtful;
  const isShieldActive = Boolean(focusLostWarning?.active);
  const needsFullscreenRestoreGate =
    !isShieldActive &&
    !(violationAlert && violationAlert.show) &&
    !isFullscreen &&
    !isFallbackFullscreen &&
    isFullscreenSupported();

  const handleRestoreExamFullscreenFromWarning = async () => {
    window.focus();
    // Always invoke enterFullscreen() FIRST before dismissing the warning overlay
    await enterFullscreen();
    if (document.hasFocus() && !isSplitScreenActiveRef.current) {
      focusLostStartedAtRef.current = null;
      lastSustainedPenaltyAtRef.current = 0;
      setFocusLostWarning(null);
      setViolationAlert(null);
    }
  };

  const handleDismissViolationModalWithFullscreen = async () => {
    window.focus();
    // Always invoke enterFullscreen() FIRST before closing the violation alert
    await enterFullscreen();
    setViolationAlert(null);
  };

  return (
    <div 
      ref={containerRef}
      className={
        isFallbackFullscreen
          ? 'fixed inset-0 z-[55] overflow-y-auto bg-slate-50 px-3 sm:px-6 py-4 space-y-4 select-none touch-manipulation notranslate cbt-secure-text'
          : 'space-y-4 select-none touch-manipulation notranslate cbt-secure-text'
      }
      translate="no"
      onTouchStartCapture={markTouchInternalInteraction}
      onPointerDownCapture={markPointerInternalInteraction}
      onContextMenu={e => e.preventDefault()}
      onCopy={e => e.preventDefault()}
      onCut={e => e.preventDefault()}
      onPaste={e => e.preventDefault()}
    >
      {/* Non-Punitive Mandatory Fullscreen Gate (e.g., immediately after mid-exam page reload) */}
      {needsFullscreenRestoreGate && (
        <div
          onClick={() => void enterFullscreen()}
          className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/95 backdrop-blur-xl p-5 select-none cursor-pointer"
        >
          <div className="bg-slate-900 border-2 border-blue-500 rounded-2xl max-w-md w-full p-6 shadow-2xl text-center space-y-4 text-white">
            <div className="w-16 h-16 rounded-2xl bg-blue-600/25 border border-blue-400 text-blue-300 flex items-center justify-center mx-auto">
              <Maximize className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <span className="inline-block text-[11px] font-mono font-bold px-3 py-1 rounded-full bg-blue-600 text-white tracking-wide">
                MODE LAYAR PENUH WAJIB
              </span>
              <h3 className="text-lg font-extrabold text-white tracking-tight">
                Aktifkan Layar Penuh untuk Melanjutkan
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Ujian <strong>{exam.subjectName}</strong> wajib dikerjakan dalam Mode Layar Penuh (Fullscreen). Jawaban dan sisa waktu Anda tetap aman tersimpan.
              </p>
            </div>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                void enterFullscreen();
              }}
              className="w-full py-3.5 px-4 rounded-xl text-xs sm:text-sm font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <Maximize className="w-4 h-4 shrink-0" />
              <span>Aktifkan Layar Penuh &amp; Lanjutkan</span>
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen Anti-Cheat Blackout Overlay (Immediately Hides Questions on Fullscreen Exit / Floating Window / Split Screen / Tab Switch) */}
      {isShieldActive && (() => {
        const fwCount = Math.max(
          1,
          Math.min(3, focusLostWarning?.floatingWindowCount || session.floatingWindowCount || 1)
        );
        const isFloatingWarning =
          Boolean(focusLostWarning?.isFloatingWindow) && !focusLostWarning?.isFullscreenExit;
        return (
          <div
            onClick={() => void handleRestoreExamFullscreenFromWarning()}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-rose-950/98 backdrop-blur-xl p-5 select-none cursor-pointer"
          >
            <div className="bg-slate-950/95 border-2 border-rose-500 rounded-2xl max-w-md w-full p-6 shadow-2xl text-center space-y-4 text-white">
              <div className="w-16 h-16 rounded-2xl bg-rose-600/25 border border-rose-500 text-rose-400 flex items-center justify-center mx-auto animate-pulse">
                <ShieldAlert className="w-9 h-9" />
              </div>
              <div className="space-y-2">
                <span className="inline-block text-[11px] font-mono font-bold px-3 py-1 rounded-full bg-rose-600 text-white tracking-wide">
                  {isFloatingWarning
                    ? `PERINGATAN KERAS FLOATING WINDOW (${fwCount}/3)`
                    : `PELANGGARAN ${session.violationsCount || 1} / ${schoolSetting.maxViolations || 3}`}
                </span>
                <h3 className="text-lg font-extrabold text-white tracking-tight">
                  {focusLostWarning?.isFullscreenExit
                    ? 'KELUAR DARI MODE LAYAR PENUH!'
                    : isFloatingWarning
                      ? `PERINGATAN KERAS (${fwCount}/3)`
                      : 'PERINGATAN PELANGGARAN!'}
                </h3>
                <p className="text-xs text-rose-100 leading-relaxed">
                  {focusLostWarning?.isFullscreenExit
                    ? 'Anda terdeteksi keluar dari mode layar penuh (Fullscreen). Pelanggaran telah dicatat dan soal ujian disembunyikan hingga Anda kembali ke layar penuh.'
                    : isFloatingWarning
                      ? `PERINGATAN KERAS (${fwCount}/3): Terdeteksi membuka Floating Window / Jendela Mengambang${focusLostWarning?.isSplitScreen ? ' atau Split Screen' : ''}! Pada pelanggaran ke-3, sesi ujian akan langsung dikunci dan sisa waktu dibekukan hingga Operator/Guru mengizinkan melanjutkan.`
                      : focusLostWarning?.reason
                        ? `${focusLostWarning.reason}. Tutup aplikasi/jendela mengambang dan aktifkan kembali layar penuh untuk melanjutkan.`
                        : 'Terdeteksi membuka aplikasi lain / jendela mengambang (Floating Window). Tutup jendela mengambang tersebut dan kembali ke layar penuh.'}
                </p>
                <p className="text-[11px] text-amber-300 bg-amber-950/60 border border-amber-500/40 rounded-lg p-2.5 leading-relaxed">
                  {isFloatingWarning ? (
                    <>
                      Soal ujian disembunyikan otomatis. Sisa toleransi Anda tinggal{' '}
                      <strong>{Math.max(0, 3 - fwCount)} kali</strong> — pada percobaan ke-<strong>3/3</strong>, akun akan langsung <strong>dikunci</strong> dan sisa waktu dibekukan sementara sampai diizinkan <strong>Operator/Guru</strong>!
                    </>
                  ) : (
                    <>
                      Soal ujian disembunyikan otomatis. Mencapai batas{' '}
                      <strong>
                        {schoolSetting.maxViolations || 3}/{schoolSetting.maxViolations || 3}
                      </strong>{' '}
                      pelanggaran akan langsung mengunci akun ujian Anda.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  void handleRestoreExamFullscreenFromWarning();
                }}
                className="w-full py-3.5 px-4 rounded-xl text-xs sm:text-sm font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Maximize className="w-4 h-4 shrink-0" />
                <span>Aktifkan Layar Penuh &amp; Lanjutkan</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Hard Blocking Full-Screen Warning Modal for Violation 1/3 and 2/3 */}
      {!isShieldActive && violationAlert && violationAlert.show && (
        <div
          onClick={() => void handleDismissViolationModalWithFullscreen()}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/95 backdrop-blur-md p-4 cursor-pointer"
        >
          <div
            onClick={e => e.stopPropagation()}
            className={`bg-white max-w-md w-full rounded-2xl p-6 shadow-2xl border-2 text-center space-y-4 cursor-default ${
              violationAlert.count >= 2 ? 'border-rose-600' : 'border-amber-500'
            }`}
          >
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto ${
              violationAlert.count >= 2 ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600'
            }`}>
              <ShieldAlert className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <span className={`inline-block text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full ${
                violationAlert.count >= 2
                  ? 'bg-rose-100 text-rose-800 border border-rose-300'
                  : 'bg-amber-100 text-amber-800 border border-amber-300'
              }`}>
                PELANGGARAN {violationAlert.count} / {violationAlert.max}
              </span>
              <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                {violationAlert.title}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                {violationAlert.msg}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleDismissViolationModalWithFullscreen()}
              className={`w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-bold text-white shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                violationAlert.count >= 2
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              <Maximize className="w-4 h-4 shrink-0" />
              <span>Aktifkan Layar Penuh &amp; Lanjutkan</span>
            </button>
          </div>
        </div>
      )}

      {/* Polite Notification Banner when Coordinator/Operator Approves Exam Resume */}
      {(localResumeNotice || operatorResumeNotice) && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-950 rounded-xl px-3.5 py-2.5 text-xs flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 shadow-xs">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            <span className="font-medium leading-snug">
              {localResumeNotice || operatorResumeNotice}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            {!isFullscreen && isFullscreenSupported() && (
              <button
                type="button"
                onClick={() => {
                  markInternalInteraction();
                  void requestBrowserFullscreen();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors cursor-pointer"
              >
                <Maximize className="w-3 h-3" />
                <span>Layar Penuh</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setLocalResumeNotice(null);
                onDismissOperatorResumeNotice?.();
              }}
              className="text-emerald-700 hover:text-emerald-950 p-0.5 rounded cursor-pointer shrink-0"
              aria-label="Tutup pemberitahuan persetujuan lanjutkan ujian"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Calm Non-Penalty Notice when Phone Screen Slept <= 3 Minutes */}
      {screenOffNotice && (
        <div className="bg-sky-50 border border-sky-300 text-sky-900 rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-sky-600 shrink-0" />
            <span className="font-medium leading-snug">{screenOffNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setScreenOffNotice(null)}
            className="text-sky-600 hover:text-sky-900 p-0.5 rounded cursor-pointer shrink-0"
            aria-label="Tutup pemberitahuan layar mati"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mobile Sticky Top Bar (Smartphone View) */}
      <div className="flex md:hidden items-center justify-between bg-white border border-slate-200 rounded-xl p-2.5 shadow-xs sticky top-2 z-20 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold bg-blue-100 text-blue-900 px-2 py-1 rounded-md font-mono shrink-0">
            #{currentQuestionIndex + 1}/{questions.length}
          </span>
          <span className="text-xs font-semibold text-slate-800 truncate" title={exam.subjectName}>
            {exam.subjectName}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className={`flex items-center gap-1 px-2 py-1 rounded-lg font-mono font-bold text-xs ${
            timeRemaining < 300 
              ? 'bg-rose-100 text-rose-800 animate-pulse' 
              : 'bg-slate-900 text-amber-300'
          }`}>
            <Clock className="w-3.5 h-3.5" />
            <span>{formatTimer(timeRemaining)}</span>
          </div>

          <button
            type="button"
            onTouchStart={markTouchInternalInteraction}
            onPointerDown={markPointerInternalInteraction}
            onContextMenu={e => e.preventDefault()}
            onClick={() => setShowMobileQuestionList(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold cursor-pointer shadow-2xs select-none touch-manipulation"
            title="Daftar Nomor Soal"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Soal</span>
          </button>
        </div>
      </div>

      {/* Desktop Exam Navigation Bar */}
      <div className="hidden md:flex bg-white border border-slate-200 rounded-xl p-3 shadow-xs flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="text-xs">
            <span className="text-slate-400 block">Peserta Ujian:</span>
            <span className="font-semibold text-slate-900">{student.name} ({student.className})</span>
          </div>
          <div className="border-l border-slate-200 pl-3 text-xs">
            <span className="text-slate-400 block">Mata Pelajaran:</span>
            <span className="font-semibold text-blue-700">{exam.subjectName}</span>
          </div>
        </div>

        {/* Server Countdown Timer & Autosave Status */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className={`w-2 h-2 rounded-full ${saveStatus === 'saved' ? 'bg-emerald-500' : 'bg-amber-500 animate-ping'}`} />
            <span className="font-mono text-[11px]">{saveStatus === 'saved' ? 'Tersimpan otomatis' : 'Menyimpan...'}</span>
          </div>

          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono font-bold text-sm ${
            timeRemaining < 300 
              ? 'bg-rose-100 text-rose-800 animate-pulse' 
              : 'bg-slate-900 text-amber-300'
          }`}>
            <Clock className="w-4 h-4" />
            <span>{formatTimer(timeRemaining)}</span>
          </div>

          {!isFullscreen && (
            <button
              onClick={enterFullscreen}
              className="p-1.5 text-slate-500 hover:text-slate-800 bg-slate-100 rounded-lg cursor-pointer"
              title="Layar Penuh"
            >
              <Maximize className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Offline Queued Submission Banner (Auto-Syncs When Signal Returns) */}
      {isQueuedOffline && !showSubmitConfirm && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
          <div className="flex items-start gap-2.5">
            <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block text-amber-950">
                Jawaban Aman Tersimpan di HP (Menunggu Sinyal Internet)
              </span>
              <span className="text-[11px] text-amber-800 leading-relaxed">
                {FRIENDLY_OFFLINE_SUBMIT_MESSAGE}
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => {
              setShowSubmitConfirm(true);
              void handleFinalSubmit();
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isAutoSyncingQueue || isSubmitting ? 'animate-spin' : ''}`} />
            <span>{isAutoSyncingQueue ? 'Mengirim Otomatis...' : 'Coba Kirim Lagi'}</span>
          </button>
        </div>
      )}

      {/* Inline Sync Error Banner during Exam */}
      {syncErrorBanner && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-800 flex items-start gap-2.5 shadow-xs">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <span className="font-bold text-rose-900 block">Gagal Menyimpan ke Database Supabase (Cek Koneksi / SQL Migration):</span>
            <span className="font-mono text-[11px] break-words">{syncErrorBanner}</span>
          </div>
          <button
            type="button"
            onClick={clearSyncError}
            className="p-0.5 text-rose-500 hover:text-rose-800 rounded cursor-pointer"
            aria-label="Tutup peringatan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Grid: Question Content (Left) & Palette Navigator (Right) */}
      <div className={`grid grid-cols-1 lg:grid-cols-12 gap-5 transition-all duration-150 ${
        isShieldActive ? 'blur-xl opacity-0 pointer-events-none select-none' : ''
      }`}>
        {/* Left: Question Box */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                Soal Nomor {currentQuestionIndex + 1}
              </span>
              <span className="text-[11px] font-sans px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                {currentQ.type === 'pg' && 'Pilihan Ganda'}
                {currentQ.type === 'pg_kompleks' && 'Pilihan Ganda Kompleks'}
                {currentQ.type === 'benar_salah' && 'Benar / Salah'}
                {currentQ.type === 'isian' && 'Isian Singkat'}
                {currentQ.type === 'uraian' && 'Uraian / Essay'}
                {currentQ.type === 'mencocokkan' && 'Mencocokkan (Menjodohkan)'}
              </span>
            </div>

            <label
              onTouchStart={markTouchInternalInteraction}
              onPointerDown={markPointerInternalInteraction}
              onContextMenu={e => e.preventDefault()}
              className="flex items-center gap-2 cursor-pointer text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 px-3 py-1 rounded-lg border border-amber-200 transition-colors select-none touch-manipulation"
            >
              <input
                type="checkbox"
                checked={isDoubtful}
                onChange={() => handleToggleDoubtful(currentQ.id)}
                className="rounded text-amber-600"
              />
              <Bookmark className="w-3.5 h-3.5" />
              <span>Ragu-ragu</span>
            </label>
          </div>

          {/* Question Prompt with KaTeX (Mobile-safe horizontal scroll + Protected from smart keyboard/browser translation) */}
          <div 
            className="text-slate-800 text-sm leading-relaxed p-4 bg-slate-50 rounded-xl border border-slate-200 notranslate cbt-secure-text overflow-x-auto"
            translate="no"
          >
            {currentQ.imageUrl && (
              <div className="mb-3 flex flex-col items-center">
                <button
                  type="button"
                  onClick={() =>
                    setZoomedImage({
                      src: currentQ.imageUrl!,
                      caption: `Gambar Soal Nomor ${currentQuestionIndex + 1}`,
                    })
                  }
                  className="group relative inline-flex flex-col items-center rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-zoom-in"
                  title="Ketuk untuk memperbesar gambar soal"
                >
                  <img
                    src={currentQ.imageUrl}
                    alt={`Gambar Soal Nomor ${currentQuestionIndex + 1}`}
                    loading="eager"
                    draggable={false}
                    onContextMenu={e => e.preventDefault()}
                    className="object-contain max-h-72 w-auto max-w-full mx-auto rounded-lg border border-slate-200 bg-white shadow-xs select-none transition-transform group-hover:scale-[1.01]"
                  />
                  <span className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-800/80 text-white text-[10px] font-medium group-hover:bg-blue-700 transition-colors">
                    <ZoomIn className="w-3 h-3" />
                    <span>Ketuk gambar untuk memperbesar</span>
                  </span>
                </button>
              </div>
            )}
            <MathTextRenderer content={currentQ.prompt} />
          </div>

          {/* Answer Options */}
          <div className="space-y-3 pt-2">
            {/* Multiple Choice (PG) — Shuffled per student with sequential A-E labels; stores original opt.id */}
            {currentQ.type === 'pg' && (
              <div className="space-y-2">
                {currentQ.options.map((opt, optIdx) => {
                  const isSelected = studentAns === opt.id;
                  const shownLetter = opt.displayLabel || getDisplayOptionLetter(optIdx);
                  return (
                    <div
                      key={`${currentQ.id}-opt-${optIdx}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectOption(currentQ.id, opt.id)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectOption(currentQ.id, opt.id);
                        }
                      }}
                      className={`w-full p-3.5 rounded-xl border text-left text-xs transition-all flex items-start gap-3 cursor-pointer ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/70 text-blue-950 font-medium shadow-xs'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold font-mono text-xs shrink-0 ${
                        isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                      }`}>
                        {shownLetter}
                      </span>
                      <div className="min-w-0 flex-1 overflow-x-auto space-y-2">
                        {opt.imageUrl && (
                          <div className="flex flex-wrap items-end gap-2">
                            <img
                              src={opt.imageUrl}
                              alt={`Gambar Opsi ${shownLetter}`}
                              draggable={false}
                              onContextMenu={e => e.preventDefault()}
                              className="object-contain max-h-40 w-auto max-w-full rounded-lg border border-slate-200 bg-white select-none"
                            />
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setZoomedImage({
                                  src: opt.imageUrl!,
                                  caption: `Gambar Opsi ${shownLetter} — Soal Nomor ${currentQuestionIndex + 1}`,
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 border border-slate-200 text-[10px] font-semibold transition-colors cursor-zoom-in shrink-0"
                              title={`Perbesar gambar opsi ${shownLetter}`}
                            >
                              <ZoomIn className="w-3 h-3" />
                              <span>Perbesar</span>
                            </button>
                          </div>
                        )}
                        {opt.text.trim().length > 0 && <MathTextRenderer content={opt.text} />}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Multiple Choice Complex (PG Kompleks) — Shuffled per student with sequential A-E labels; stores original opt.id */}
            {currentQ.type === 'pg_kompleks' && (
              <div className="space-y-2">
                <p className="text-xs text-blue-700 font-medium">
                  * Anda dapat memilih lebih dari satu jawaban yang benar:
                </p>
                {currentQ.options.map((opt, optIdx) => {
                  const selectedList = Array.isArray(studentAns) ? studentAns : [];
                  const isSelected = selectedList.includes(opt.id);
                  const shownLetter = opt.displayLabel || getDisplayOptionLetter(optIdx);
                  return (
                    <div
                      key={`${currentQ.id}-opt-${optIdx}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleToggleComplexOption(currentQ.id, opt.id)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleToggleComplexOption(currentQ.id, opt.id);
                        }
                      }}
                      className={`w-full p-3.5 rounded-xl border text-left text-xs transition-all flex items-start gap-3 cursor-pointer ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/70 text-blue-950 font-medium shadow-xs'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        readOnly
                        className="w-4 h-4 mt-0.5 rounded text-blue-600 shrink-0 pointer-events-none"
                      />
                      <span className="font-bold font-mono text-slate-700 shrink-0">{shownLetter}.</span>
                      <div className="min-w-0 flex-1 overflow-x-auto space-y-2">
                        {opt.imageUrl && (
                          <div className="flex flex-wrap items-end gap-2">
                            <img
                              src={opt.imageUrl}
                              alt={`Gambar Opsi ${shownLetter}`}
                              draggable={false}
                              onContextMenu={e => e.preventDefault()}
                              className="object-contain max-h-40 w-auto max-w-full rounded-lg border border-slate-200 bg-white select-none"
                            />
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setZoomedImage({
                                  src: opt.imageUrl!,
                                  caption: `Gambar Opsi ${shownLetter} — Soal Nomor ${currentQuestionIndex + 1}`,
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 border border-slate-200 text-[10px] font-semibold transition-colors cursor-zoom-in shrink-0"
                              title={`Perbesar gambar opsi ${shownLetter}`}
                            >
                              <ZoomIn className="w-3 h-3" />
                              <span>Perbesar</span>
                            </button>
                          </div>
                        )}
                        {opt.text.trim().length > 0 && <MathTextRenderer content={opt.text} />}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Matching (Mencocokkan / Menjodohkan) */}
            {currentQ.type === 'mencocokkan' && currentQ.matchingPairs && (() => {
              const rightChoices =
                currentQ.matchingRightOptions && currentQ.matchingRightOptions.length > 0
                  ? currentQ.matchingRightOptions
                  : Array.from(new Set(currentQ.matchingPairs.map(m => m.rightText)));
              const hasMathRight = rightChoices.some(r => containsMathSyntax(r));

              return (
                <div className="space-y-3">
                  <p className="text-xs text-blue-700 font-medium">
                    * Pasangkan setiap item pada kolom kiri dengan jawaban yang sesuai pada pilihan kanan:
                  </p>

                  {/* Rendered math reference list when right-hand options contain LaTeX formulas */}
                  {hasMathRight && (
                    <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-xl space-y-1.5 text-xs">
                      <span className="font-semibold text-blue-900 block">
                        Pilihan Jawaban Kolom B:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {rightChoices.map((choiceText, mIdx) => (
                          <div
                            key={`${mIdx}-${choiceText}`}
                            className="px-2.5 py-1 bg-white border border-blue-200 rounded-lg inline-flex items-center gap-1.5 max-w-full overflow-x-auto"
                          >
                            <span className="font-mono font-bold text-blue-700 text-[11px] shrink-0">
                              {String.fromCharCode(65 + mIdx)}.
                            </span>
                            <MathTextRenderer content={choiceText} inline />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {currentQ.matchingPairs.map((pair, pIdx) => {
                      let studentPairs: Record<string, string> = {};
                      try {
                        studentPairs = typeof studentAns === 'string' && studentAns.startsWith('{')
                          ? JSON.parse(studentAns)
                          : {};
                      } catch {
                        studentPairs = {};
                      }
                      const selectedVal = studentPairs[pair.id] || '';

                      return (
                        <div 
                          key={pair.id} 
                          className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="w-6 h-6 rounded-md bg-white border border-slate-200 font-mono font-bold text-slate-600 flex items-center justify-center shrink-0">
                              {pIdx + 1}
                            </span>
                            <div className="font-medium text-slate-900 min-w-0 flex-1 overflow-x-auto">
                              <MathTextRenderer content={pair.leftText} />
                            </div>
                          </div>

                          <div className="flex flex-col gap-1.5 w-full sm:w-64 shrink-0">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400 font-bold hidden sm:inline">↔</span>
                              <select
                                value={selectedVal}
                                onChange={e => handleMatchingSelect(currentQ.id, pair.id, e.target.value)}
                                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white outline-none focus:border-blue-500 font-medium text-slate-800"
                              >
                                <option value="">-- Pilih Pasangan --</option>
                                {rightChoices.map((choiceText, mIdx) => (
                                  <option key={`${mIdx}-${choiceText}`} value={choiceText}>
                                    {hasMathRight ? `${String.fromCharCode(65 + mIdx)}. ${choiceText}` : choiceText}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {selectedVal && containsMathSyntax(selectedVal) && (
                              <div className="sm:ml-5 px-2.5 py-1 bg-white border border-blue-200 rounded-lg text-blue-900 overflow-x-auto">
                                <MathTextRenderer content={selectedVal} inline />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* True / False (Benar / Salah) — supports both multi-statement table and single-statement */}
            {currentQ.type === 'benar_salah' && (
              currentQ.statements && currentQ.statements.length > 0 ? (() => {
                let studentMap: Record<string, string> = {};
                try {
                  studentMap = typeof studentAns === 'string' && studentAns.startsWith('{')
                    ? JSON.parse(studentAns)
                    : {};
                } catch {
                  studentMap = {};
                }

                return (
                  <div className="space-y-2.5">
                    <p className="text-xs text-blue-700 font-medium">
                      * Tentukan pilihan BENAR atau SALAH untuk setiap pernyataan di bawah ini:
                    </p>
                    {currentQ.statements.map((stmt, sIdx) => {
                      const chosen = studentMap[stmt.id] || '';
                      return (
                        <div
                          key={stmt.id}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <span className="w-6 h-6 rounded-md bg-white border border-slate-200 font-mono font-bold text-slate-600 flex items-center justify-center shrink-0">
                              {String.fromCharCode(97 + sIdx)}
                            </span>
                            <div className="font-medium text-slate-900 min-w-0 flex-1 overflow-x-auto pt-0.5">
                              <MathTextRenderer content={stmt.text} />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2 w-full sm:w-44 shrink-0">
                            {(['BENAR', 'SALAH'] as const).map(val => {
                              const isPicked = chosen === val;
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => handleMatchingSelect(currentQ.id, stmt.id, val)}
                                  className={`py-2 px-3 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                                    isPicked
                                      ? val === 'BENAR'
                                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                        : 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                  }`}
                                >
                                  {val}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })() : (
                <div className="grid grid-cols-2 gap-4">
                  {['BENAR', 'SALAH'].map(val => {
                    const isSelected = studentAns === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleSelectOption(currentQ.id, val)}
                        className={`p-4 rounded-xl border text-center font-bold text-sm transition-all cursor-pointer ${
                          isSelected
                            ? val === 'BENAR'
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
                              : 'bg-rose-600 text-white border-rose-600 shadow-md'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>
              )
            )}

            {/* Short Answer (Isian Singkat) */}
            {currentQ.type === 'isian' && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Tuliskan jawaban singkat Anda:
                </label>
                <input
                  type="text"
                  value={typeof studentAns === 'string' ? studentAns : ''}
                  onTouchStart={markTouchInternalInteraction}
                  onPointerDown={markPointerInternalInteraction}
                  onFocus={markInternalInteraction}
                  onChange={e => handleTextAnswerChange(currentQ.id, e.target.value)}
                  onBlur={handleTextAnswerBlur}
                  placeholder="Ketik jawaban di sini..."
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck="false"
                  translate="no"
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl outline-none focus:border-blue-500 font-mono notranslate select-text touch-manipulation"
                />
              </div>
            )}

            {/* Essay / Uraian */}
            {currentQ.type === 'uraian' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Tuliskan langkah-langkah dan jawaban lengkap Anda:
                  </label>
                  <span className="text-[11px] font-mono text-slate-400">
                    {saveStatus === 'saving' ? 'Menyimpan otomatis...' : 'Tersimpan lokal & server'}
                  </span>
                </div>
                <textarea
                  rows={6}
                  value={typeof studentAns === 'string' ? studentAns : ''}
                  onTouchStart={markTouchInternalInteraction}
                  onPointerDown={markPointerInternalInteraction}
                  onFocus={markInternalInteraction}
                  onChange={e => handleTextAnswerChange(currentQ.id, e.target.value)}
                  onBlur={handleTextAnswerBlur}
                  placeholder="Ketikkan penjabaran uraian jawaban Anda secara rinci..."
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck="false"
                  translate="no"
                  className="w-full p-4 text-xs border border-slate-300 rounded-xl outline-none focus:border-blue-500 leading-relaxed font-sans notranslate select-text touch-manipulation"
                />
              </div>
            )}
          </div>

          {/* Bottom Question Controls */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            <button
              type="button"
              disabled={currentQuestionIndex === 0}
              onTouchStart={markTouchInternalInteraction}
              onPointerDown={markPointerInternalInteraction}
              onContextMenu={e => e.preventDefault()}
              onClick={() => goToQuestion(currentQuestionIndex - 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors cursor-pointer select-none touch-manipulation"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Sebelumnya</span>
            </button>

            {currentQuestionIndex < questions.length - 1 ? (
              <button
                type="button"
                onTouchStart={markTouchInternalInteraction}
                onPointerDown={markPointerInternalInteraction}
                onContextMenu={e => e.preventDefault()}
                onClick={() => goToQuestion(currentQuestionIndex + 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer select-none touch-manipulation"
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onTouchStart={markTouchInternalInteraction}
                onPointerDown={markPointerInternalInteraction}
                onContextMenu={e => e.preventDefault()}
                onClick={openSubmitConfirm}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-xs cursor-pointer select-none touch-manipulation"
              >
                <Send className="w-4 h-4" />
                <span>Kumpulkan Ujian</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Palette & Overview Navigator */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
              Nomor &amp; Status Soal
            </h3>

            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {questions.map((q, idx) => {
                const ans = localAnswers[q.id]?.answer;
                const doubtful = localAnswers[q.id]?.isDoubtful;
                const hasAnswer = ans !== undefined && ans !== '' && (!Array.isArray(ans) || ans.length > 0);
                const isCurrent = currentQuestionIndex === idx;

                let colorClasses = 'bg-slate-50 text-slate-700 border-slate-200';
                if (doubtful) {
                  colorClasses = 'bg-amber-400 text-slate-900 border-amber-500 font-bold';
                } else if (hasAnswer) {
                  colorClasses = 'bg-emerald-600 text-white border-emerald-600 font-bold';
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onTouchStart={markTouchInternalInteraction}
                    onPointerDown={markPointerInternalInteraction}
                    onContextMenu={e => e.preventDefault()}
                    onClick={() => goToQuestion(idx)}
                    className={`h-10 rounded-lg border text-xs flex items-center justify-center font-mono transition-all cursor-pointer select-none touch-manipulation ${colorClasses} ${
                      isCurrent ? 'ring-2 ring-blue-500 ring-offset-1 font-extrabold' : ''
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="pt-3 border-t border-slate-100 text-[11px] space-y-1.5 text-slate-500">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-emerald-600" />
                <span>Sudah dijawab</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-amber-400" />
                <span>Ragu-ragu</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-slate-100 border border-slate-200" />
                <span>Belum dijawab</span>
              </div>
            </div>

            <button
              type="button"
              onTouchStart={markTouchInternalInteraction}
              onPointerDown={markPointerInternalInteraction}
              onContextMenu={e => e.preventDefault()}
              onClick={openSubmitConfirm}
              className="w-full mt-2 py-2 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer select-none touch-manipulation"
            >
              Kumpulkan Ujian Sekarang
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Floating Action Bar (Smartphone) */}
      <div
        onContextMenu={e => e.preventDefault()}
        className="flex md:hidden items-center justify-between gap-2 sticky bottom-2 z-20 bg-white/95 backdrop-blur-md p-2.5 rounded-xl border border-slate-200 shadow-lg mt-4 select-none touch-manipulation"
      >
        <button
          type="button"
          disabled={currentQuestionIndex === 0}
          onTouchStart={markTouchInternalInteraction}
          onPointerDown={markPointerInternalInteraction}
          onContextMenu={e => e.preventDefault()}
          onClick={() => goToQuestion(currentQuestionIndex - 1)}
          className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 disabled:opacity-40 rounded-lg min-w-[85px] cursor-pointer select-none touch-manipulation"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Sebelumnya</span>
        </button>

        <button
          type="button"
          onTouchStart={markTouchInternalInteraction}
          onPointerDown={markPointerInternalInteraction}
          onContextMenu={e => e.preventDefault()}
          onClick={() => handleToggleDoubtful(currentQ.id)}
          className={`inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border transition-all cursor-pointer select-none touch-manipulation ${
            isDoubtful 
              ? 'bg-amber-400 text-slate-900 border-amber-500 shadow-xs font-bold' 
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>{isDoubtful ? 'Ragu ✓' : 'Ragu'}</span>
        </button>

        {currentQuestionIndex < questions.length - 1 ? (
          <button
            type="button"
            onTouchStart={markTouchInternalInteraction}
            onPointerDown={markPointerInternalInteraction}
            onContextMenu={e => e.preventDefault()}
            onClick={() => goToQuestion(currentQuestionIndex + 1)}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs min-w-[85px] cursor-pointer select-none touch-manipulation"
          >
            <span>Lanjut</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onTouchStart={markTouchInternalInteraction}
            onPointerDown={markPointerInternalInteraction}
            onContextMenu={e => e.preventDefault()}
            onClick={openSubmitConfirm}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs min-w-[85px] cursor-pointer select-none touch-manipulation"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Kirim</span>
          </button>
        )}
      </div>

      {/* Mobile Question List Bottom Sheet / Modal */}
      {showMobileQuestionList && (
        <div
          onContextMenu={e => e.preventDefault()}
          onTouchStartCapture={markTouchInternalInteraction}
          onPointerDownCapture={markPointerInternalInteraction}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4 select-none touch-manipulation"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 shadow-2xl border border-slate-200 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">Daftar Nomor Soal</h4>
                <p className="text-[11px] text-slate-500">Kelas {student.className} · {exam.subjectName}</p>
              </div>
              <button
                type="button"
                onTouchStart={markTouchInternalInteraction}
                onPointerDown={markPointerInternalInteraction}
                onContextMenu={e => e.preventDefault()}
                onClick={() => setShowMobileQuestionList(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer select-none touch-manipulation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const ans = localAnswers[q.id]?.answer;
                const doubtful = localAnswers[q.id]?.isDoubtful;
                const hasAnswer = ans !== undefined && ans !== '' && (!Array.isArray(ans) || ans.length > 0);
                const isCurrent = currentQuestionIndex === idx;

                let colorClasses = 'bg-slate-50 text-slate-700 border-slate-200';
                if (doubtful) {
                  colorClasses = 'bg-amber-400 text-slate-900 border-amber-500 font-bold';
                } else if (hasAnswer) {
                  colorClasses = 'bg-emerald-600 text-white border-emerald-600 font-bold';
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onTouchStart={markTouchInternalInteraction}
                    onPointerDown={markPointerInternalInteraction}
                    onContextMenu={e => e.preventDefault()}
                    onClick={() => {
                      goToQuestion(idx);
                      setShowMobileQuestionList(false);
                    }}
                    className={`h-11 rounded-xl border text-xs flex items-center justify-center font-mono font-bold transition-all cursor-pointer select-none touch-manipulation ${colorClasses} ${
                      isCurrent ? 'ring-2 ring-blue-600 ring-offset-2' : ''
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-[10px] text-slate-600">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-600 shrink-0" />
                <span>Dijawab</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-400 shrink-0" />
                <span>Ragu-ragu</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-slate-100 border border-slate-300 shrink-0" />
                <span>Belum</span>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onTouchStart={markTouchInternalInteraction}
                onPointerDown={markPointerInternalInteraction}
                onContextMenu={e => e.preventDefault()}
                onClick={() => {
                  setShowMobileQuestionList(false);
                  openSubmitConfirm();
                }}
                className="w-full py-2.5 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl cursor-pointer select-none touch-manipulation"
              >
                Selesai & Kumpulkan Ujian
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {showSubmitConfirm && (
        <div
          onContextMenu={e => e.preventDefault()}
          onTouchStartCapture={markTouchInternalInteraction}
          onPointerDownCapture={markPointerInternalInteraction}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 select-none touch-manipulation"
        >
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4 text-center">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center mx-auto ${
              isQueuedOffline && !isSubmitting
                ? 'bg-amber-100 text-amber-600'
                : 'bg-emerald-100 text-emerald-600'
            }`}>
              {isSubmitting || isAutoSyncingQueue ? (
                <RefreshCw className="w-6 h-6 animate-spin" />
              ) : isQueuedOffline ? (
                <WifiOff className="w-6 h-6" />
              ) : (
                <Send className="w-6 h-6" />
              )}
            </div>
            <h4 className="font-bold text-slate-900 text-base">
              {isSubmitting
                ? 'Mengirim Lembar Jawaban...'
                : isQueuedOffline
                  ? 'Jawaban Aman Tersimpan di HP'
                  : 'Konfirmasi Pengumpulan'}
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isSubmitting
                ? (submitRetryStatus || 'Menghubungkan ke server... Mohon jangan tutup halaman ini.')
                : isQueuedOffline
                  ? 'Jawaban Anda aman tersimpan di perangkat ini. Sistem akan mengirim otomatis di latar belakang setiap 15 detik.'
                  : 'Apakah Anda yakin ingin menyelesaikan dan mengumpulkan lembar jawaban ujian ini? Nilai akan langsung dikirim ke Operator dan Guru.'}
            </p>
            {isSubmitting && submitRetryStatus && (
              <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-[11px] font-medium text-blue-800 flex items-center justify-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-blue-600" />
                <span>{submitRetryStatus}</span>
              </div>
            )}
            {!isSubmitting && isQueuedOffline && (
              <div className="p-3 rounded-xl text-left text-xs space-y-1.5 border bg-sky-50 border-sky-200 text-sky-900">
                <div className="font-bold flex items-center gap-1.5 text-sky-950">
                  <RefreshCw className={`w-4 h-4 shrink-0 text-sky-600 ${isAutoSyncingQueue ? 'animate-spin' : ''}`} />
                  <span>Antrean Sinkronisasi Latar Belakang Aktif</span>
                </div>
                <p className="text-[11px] break-words leading-relaxed text-sky-800">
                  {FRIENDLY_OFFLINE_SUBMIT_MESSAGE}
                </p>
              </div>
            )}
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setSubmitError(null);
                  setShowSubmitConfirm(false);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                Batal &amp; Lanjut
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleFinalSubmit}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 rounded-lg shadow-sm cursor-pointer"
              >
                {isSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {isSubmitting
                    ? (submitRetryStatus?.includes('Percobaan')
                        ? submitRetryStatus.slice(submitRetryStatus.indexOf('('))
                        : 'Mengirim...')
                    : submitError || isQueuedOffline
                      ? 'Coba Kirim Lagi'
                      : 'Ya, Kumpulkan'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Image Lightbox / Zoom Modal for Question & Option Images */}
      <ImageZoomModal
        src={zoomedImage?.src || null}
        caption={zoomedImage?.caption}
        onClose={() => setZoomedImage(null)}
      />
    </div>
  );
};
