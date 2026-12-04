import { ExamSchedule, Question, QuestionOption } from '../types/cbt';
import { isEssayQuestion } from './questionWeighting';

export const DEFAULT_EXAM_SHUFFLE_SALT = 'CBT12-SALT-V2';

const OPTION_DISPLAY_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/**
 * Generates a high-entropy 128-bit hash state from an arbitrary seed string (cyrb128).
 */
function cyrb128(seedStr: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < seedStr.length; i++) {
    const k = seedStr.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [
    (h1 ^ h2 ^ h3 ^ h4) >>> 0,
    (h2 ^ h1) >>> 0,
    (h3 ^ h1) >>> 0,
    (h4 ^ h1) >>> 0,
  ];
}

/**
 * Deterministic 32-bit PRNG (sfc32) returning uniform floats in [0, 1).
 */
function createSeededRng(seedStr: string): () => number {
  let [a, b, c, d] = cyrb128(seedStr);
  return () => {
    a |= 0;
    b |= 0;
    c |= 0;
    d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

/**
 * Pure deterministic Fisher-Yates shuffle.
 * Never mutates the input array; identical seeds always produce identical permutations.
 */
export function seededFisherYatesShuffle<T>(items: readonly T[], seed: string): T[] {
  const arr = [...items];
  if (arr.length <= 1) return arr;
  const rng = createSeededRng(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Generates a fresh, readable, unpredictable exam shuffle salt when Operator clicks
 * "Acak Ulang Pola Soal" so all question & option permutations rotate away from prior patterns.
 */
export function generateExamShuffleSalt(): string {
  const now = new Date();
  const datePart = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let randomPart = '';

  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < bytes.length; i++) {
        randomPart += alphabet[bytes[i] % alphabet.length];
      }
    }
  } catch {
    // Fallback below
  }

  if (randomPart.length < 6) {
    while (randomPart.length < 6) {
      randomPart += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }

  return `S${datePart}-${randomPart}`;
}

/**
 * Resolves the active shuffle salt for an exam schedule.
 * Priority: explicit `shuffleSalt` -> legacy `token` (if present) -> `DEFAULT_EXAM_SHUFFLE_SALT`.
 */
export function resolveExamShuffleSalt(
  exam: Pick<ExamSchedule, 'shuffleSalt' | 'token'> | null | undefined
): string {
  const explicitSalt = (exam?.shuffleSalt || '').trim();
  if (explicitSalt) return explicitSalt;
  const rawToken = (exam?.token || '').trim();
  if (rawToken) {
    return rawToken.startsWith('SALT:') ? rawToken.slice(5).trim() || DEFAULT_EXAM_SHUFFLE_SALT : rawToken;
  }
  return DEFAULT_EXAM_SHUFFLE_SALT;
}

/**
 * Builds the canonical composite seed combining Student NISN/ID + Exam ID + Shuffle Salt.
 */
export function buildExamShuffleSeed(params: {
  studentKey: string;
  examId: string;
  shuffleSalt?: string;
  scope?: string;
}): string {
  const cleanStudent = (params.studentKey || 'anonymous').trim().toLowerCase();
  const cleanExam = (params.examId || 'exam').trim().toLowerCase();
  const cleanSalt = (params.shuffleSalt || DEFAULT_EXAM_SHUFFLE_SALT).trim();
  const cleanScope = (params.scope || 'ROOT').trim();
  return `SMPN12CBT::${cleanSalt}::${cleanExam}::${cleanStudent}::${cleanScope}`;
}

/**
 * Returns sequential display letter label ('A', 'B', 'C', 'D', 'E', ...) for a displayed option index.
 */
export function getDisplayOptionLetter(index: number): string {
  if (index >= 0 && index < OPTION_DISPLAY_LETTERS.length) {
    return OPTION_DISPLAY_LETTERS[index];
  }
  return String.fromCharCode(65 + (index % 26));
}

export interface ShuffledQuestionOption extends QuestionOption {
  /** Visual letter shown to the student ('A', 'B', 'C', 'D', 'E') in clean sequential order */
  displayLabel: string;
}

export interface ShuffledExamQuestion extends Question {
  options: ShuffledQuestionOption[];
}

/**
 * Produces a fully deterministic, student-unique exam question list:
 * 1. Canonical sort by `(number, id)` first so input array order never causes drift across reloads.
 * 2. Splits Objective (`pg`, `pg_kompleks`, `mencocokkan`, `benar_salah`, `isian`) and Essay (`uraian`),
 *    then performs full Fisher-Yates shuffle on each group independently when `randomizeQuestions !== false`
 *    (so objective questions are shuffled thoroughly first, followed by shuffled essays at the end).
 * 3. When `randomizeOptions !== false`:
 *    - Shuffles PG & PG Kompleks option order per student+question while assigning neat sequential
 *      `displayLabel` ('A', 'B', 'C', 'D', 'E') and preserving original `opt.id` as the stored answer value.
 *    - Shuffles Menjodohkan right-hand option pool (`matchingRightOptions`) AND left statements independently
 *      per student+question (answers remain keyed by `pair.id -> exact rightText`).
 *    - Shuffles multi-statement Benar/Salah statement order per student+question (answers remain keyed by `stmt.id`).
 */
export function buildShuffledExamQuestions(params: {
  rawQuestions: readonly Question[];
  studentKey: string;
  exam: Pick<ExamSchedule, 'id' | 'randomizeQuestions' | 'randomizeOptions' | 'shuffleSalt' | 'token'>;
}): ShuffledExamQuestion[] {
  const { rawQuestions, studentKey, exam } = params;
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) return [];

  const salt = resolveExamShuffleSalt(exam);
  const shouldShuffleQuestions = exam.randomizeQuestions !== false;
  const shouldShuffleOptions = exam.randomizeOptions !== false;

  // Canonical baseline ordering before Fisher-Yates so every device starts from identical order
  const canonical = [...rawQuestions].sort((a, b) => {
    const numDiff = (Number(a.number) || 0) - (Number(b.number) || 0);
    if (numDiff !== 0) return numDiff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  let orderedQuestions: Question[];
  if (shouldShuffleQuestions) {
    const objectiveQs = canonical.filter(q => !isEssayQuestion(q));
    const essayQs = canonical.filter(q => isEssayQuestion(q));

    const shuffledObjective = seededFisherYatesShuffle(
      objectiveQs,
      buildExamShuffleSeed({
        studentKey,
        examId: exam.id,
        shuffleSalt: salt,
        scope: 'QUESTIONS_OBJECTIVE',
      })
    );
    const shuffledEssay = seededFisherYatesShuffle(
      essayQs,
      buildExamShuffleSeed({
        studentKey,
        examId: exam.id,
        shuffleSalt: salt,
        scope: 'QUESTIONS_ESSAY',
      })
    );
    orderedQuestions = [...shuffledObjective, ...shuffledEssay];
  } else {
    orderedQuestions = canonical;
  }

  return orderedQuestions.map(q => {
    const qType = String(q.type || '').toLowerCase().trim();

    // 1. PG & PG Kompleks option shuffling (preserve original opt.id, re-label A..E sequentially)
    let processedOptions: ShuffledQuestionOption[] = (q.options || []).map((opt, idx) => ({
      id: opt.id,
      text: opt.text,
      ...(opt.imageUrl ? { imageUrl: opt.imageUrl } : {}),
      displayLabel: getDisplayOptionLetter(idx),
    }));

    if (
      shouldShuffleOptions &&
      (qType === 'pg' || qType === 'pg_kompleks') &&
      processedOptions.length > 1
    ) {
      const shuffledOpts = seededFisherYatesShuffle(
        processedOptions,
        buildExamShuffleSeed({
          studentKey,
          examId: exam.id,
          shuffleSalt: salt,
          scope: `OPT::${q.id}`,
        })
      );
      processedOptions = shuffledOpts.map((opt, idx) => ({
        ...opt,
        displayLabel: getDisplayOptionLetter(idx),
      }));
    }

    // 2. Menjodohkan (`mencocokkan`): shuffle right-side dropdown options AND left statements independently
    let processedMatchingPairs = q.matchingPairs;
    let processedMatchingRightOptions = q.matchingRightOptions;
    if (qType === 'mencocokkan' && Array.isArray(q.matchingPairs) && q.matchingPairs.length > 0) {
      const baseRightChoices =
        Array.isArray(q.matchingRightOptions) && q.matchingRightOptions.length > 0
          ? [...q.matchingRightOptions]
          : Array.from(new Set(q.matchingPairs.map(m => m.rightText).filter(Boolean))).sort((a, b) =>
              a.localeCompare(b, 'id-ID')
            );

      if (shouldShuffleOptions && baseRightChoices.length > 1) {
        processedMatchingRightOptions = seededFisherYatesShuffle(
          baseRightChoices,
          buildExamShuffleSeed({
            studentKey,
            examId: exam.id,
            shuffleSalt: salt,
            scope: `MATCH_RIGHT::${q.id}`,
          })
        );
      } else {
        processedMatchingRightOptions = baseRightChoices;
      }

      if (shouldShuffleOptions && q.matchingPairs.length > 1) {
        processedMatchingPairs = seededFisherYatesShuffle(
          q.matchingPairs,
          buildExamShuffleSeed({
            studentKey,
            examId: exam.id,
            shuffleSalt: salt,
            scope: `MATCH_LEFT::${q.id}`,
          })
        );
      }
    }

    // 3. Benar / Salah multi-statement: shuffle statement order per student (answers keyed by stmt.id)
    let processedStatements = q.statements;
    if (
      shouldShuffleOptions &&
      qType === 'benar_salah' &&
      Array.isArray(q.statements) &&
      q.statements.length > 1
    ) {
      processedStatements = seededFisherYatesShuffle(
        q.statements,
        buildExamShuffleSeed({
          studentKey,
          examId: exam.id,
          shuffleSalt: salt,
          scope: `TF_STMT::${q.id}`,
        })
      );
    }

    return {
      ...q,
      options: processedOptions,
      matchingPairs: processedMatchingPairs,
      matchingRightOptions: processedMatchingRightOptions,
      statements: processedStatements,
    };
  });
}
