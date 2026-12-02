import {
  ExamSchedule,
  PackageScoringMode,
  Question,
  QuestionBank,
  StudentExamSession
} from '../types/cbt';
import { isQuestionMatchingClass } from './classGroups';

export const OBJECTIVE_ONLY_TARGET_POINTS = 100;
export const MIXED_OBJECTIVE_TARGET_POINTS = 80;
export const MIXED_ESSAY_TARGET_POINTS = 20;

export function roundScore2(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

export function formatPointsDisplay(points: number): string {
  const rounded = roundScore2(points);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/0$/, '');
}

/**
 * Checks whether a question is an Essay / Uraian item.
 */
export function isEssayQuestion(q: Pick<Question, 'type'> | null | undefined): boolean {
  if (!q) return false;
  const t = String(q.type || '').toLowerCase().trim();
  return t === 'uraian' || t === 'essay';
}

/**
 * Difficulty weighting ratio (used when running optional Automatic 100 / 80+20 recalculation):
 * - Mudah  = 1
 * - Sedang = 1.5
 * - Sulit / Sukar = 2
 */
export function getDifficultyWeightRatio(difficulty?: string): number {
  const normalized = String(difficulty || 'sedang').toLowerCase().trim();
  if (normalized === 'mudah') return 1;
  if (normalized === 'sukar' || normalized === 'sulit') return 2;
  return 1.5;
}

export function getDifficultyRatioLabel(difficulty?: string): string {
  const ratio = getDifficultyWeightRatio(difficulty);
  if (ratio === 1) return 'Mudah (1×)';
  if (ratio === 2) return 'Sukar (2×)';
  return 'Sedang (1.5×)';
}

/**
 * Normalizes classId / grade into a canonical grade bucket per package
 * so Kelas VIII-A & VIII-B ('cls-8', 'cls-8a', 'cls-8b', 'VIII') share one package.
 */
export function normalizeQuestionGradeBucket(classId?: string, grade?: string): string {
  const cid = (classId || '').trim().toLowerCase();
  const gr = (grade || '').trim().toUpperCase();

  if (cid === 'cls-1' || gr === 'VII') return 'VII';
  if (cid === 'cls-8' || cid === 'cls-8a' || cid === 'cls-8b' || gr === 'VIII') return 'VIII';
  if (cid === 'cls-9' || gr === 'IX') return 'IX';
  if (!cid || cid === 'all' || cid === 'semua' || gr === 'SEMUA' || gr === 'ALL') return 'ALL';
  return `${cid || gr}`;
}

export function getQuestionPackageKey(
  q: Pick<Question, 'subjectId' | 'bankId' | 'classId' | 'grade'>
): string {
  const subjectKey = (q.subjectId || q.bankId || 'sbj-mat').trim();
  const gradeBucket = normalizeQuestionGradeBucket(q.classId, q.grade);
  return `${subjectKey}::${gradeBucket}`;
}

export function buildPackageKeyFromFilter(subjectId?: string, classId?: string): string {
  const sub = (subjectId && subjectId !== 'all' ? subjectId : 'sbj-mat').trim();
  const gr = normalizeQuestionGradeBucket(classId, undefined);
  return `${sub}::${gr}`;
}

/**
 * Returns the scoring mode for a specific Subject × Class package.
 * Defaults to 'manual' so manual edits are NEVER overwritten unless the teacher explicitly
 * enables 'auto' mode for that package or clicks the optional recalculation button.
 */
export function getPackageScoringMode(
  bank: Pick<QuestionBank, 'packageScoringModes'> | null | undefined,
  subjectId?: string,
  classId?: string
): PackageScoringMode {
  if (!bank?.packageScoringModes) return 'manual';
  const key = buildPackageKeyFromFilter(subjectId, classId);
  return bank.packageScoringModes[key] === 'auto' ? 'auto' : 'manual';
}

export function withPackageScoringMode(
  bank: QuestionBank,
  packageKey: string,
  mode: PackageScoringMode
): QuestionBank {
  return {
    ...bank,
    weightSchemaVersion: 2,
    packageScoringModes: {
      ...(bank.packageScoringModes || {}),
      [packageKey]: mode
    }
  };
}

/**
 * Distributes `targetTotal` points across `questions` proportionally to each question's
 * difficulty ratio (`Mudah=1`, `Sedang=1.5`, `Sukar/Sulit=2`) to 2 decimal places,
 * guaranteeing that the exact sum equals `targetTotal` with zero rounding drift.
 */
export function distributePointsProportionally(
  questions: Question[],
  targetTotal: number
): Map<string, number> {
  const result = new Map<string, number>();
  if (questions.length === 0 || targetTotal <= 0) return result;

  const targetCents = Math.round(targetTotal * 100);
  const ratios = questions.map(q => getDifficultyWeightRatio(q.difficulty));
  const totalRatio = ratios.reduce((acc, r) => acc + r, 0);

  if (totalRatio <= 0) {
    const equalBase = Math.floor(targetCents / questions.length);
    const remainder = targetCents - equalBase * questions.length;
    questions.forEach((q, idx) => {
      const bonus = idx >= questions.length - remainder ? 1 : 0;
      result.set(q.id, roundScore2((equalBase + bonus) / 100));
    });
    return result;
  }

  const rawEntries = questions.map((q, index) => {
    const exactCents = (ratios[index] / totalRatio) * targetCents;
    const baseCents = Math.floor(exactCents);
    const fractional = exactCents - baseCents;
    return {
      id: q.id,
      index,
      baseCents,
      fractional
    };
  });

  const baseSum = rawEntries.reduce((acc, entry) => acc + entry.baseCents, 0);
  const remainingCents = targetCents - baseSum;

  // Largest-remainder distribution (deterministic tie-break toward later items)
  const sortedForBonus = [...rawEntries].sort((a, b) => {
    const diff = b.fractional - a.fractional;
    if (Math.abs(diff) > 1e-12) return diff;
    return b.index - a.index;
  });

  const bonusSet = new Set<number>();
  for (let i = 0; i < remainingCents && i < sortedForBonus.length; i++) {
    bonusSet.add(sortedForBonus[i].index);
  }

  rawEntries.forEach(entry => {
    const finalCents = entry.baseCents + (bonusSet.has(entry.index) ? 1 : 0);
    result.set(entry.id, roundScore2(finalCents / 100));
  });

  return result;
}

/**
 * Recalculates automatic score weights for a SINGLE Subject × Class package:
 * - Scenario A (NO essay questions): objective total = 100.00
 * - Scenario B (HAS essay questions): objective total = 80.00, essay total = 20.00 (combined = 100.00)
 * - Edge case (essay-only package): essay total = 100.00
 */
export function recalculatePackageWeights(packageQuestions: Question[]): Question[] {
  if (!Array.isArray(packageQuestions) || packageQuestions.length === 0) return [];

  const objectiveQs = packageQuestions.filter(q => !isEssayQuestion(q));
  const essayQs = packageQuestions.filter(q => isEssayQuestion(q));

  const hasEssay = essayQs.length > 0;
  const hasObjective = objectiveQs.length > 0;

  const objectiveTarget = hasObjective
    ? hasEssay
      ? MIXED_OBJECTIVE_TARGET_POINTS
      : OBJECTIVE_ONLY_TARGET_POINTS
    : 0;
  const essayTarget = hasEssay
    ? hasObjective
      ? MIXED_ESSAY_TARGET_POINTS
      : OBJECTIVE_ONLY_TARGET_POINTS
    : 0;

  const objectiveMap = distributePointsProportionally(objectiveQs, objectiveTarget);
  const essayMap = distributePointsProportionally(essayQs, essayTarget);

  return packageQuestions.map(q => {
    const nextPoints = isEssayQuestion(q)
      ? essayMap.get(q.id) ?? q.points
      : objectiveMap.get(q.id) ?? q.points;
    return nextPoints === q.points ? q : { ...q, points: nextPoints };
  });
}

/**
 * Recalculates automatic score weights across all Subject × Class packages in a question list,
 * preserving exact question ordering. Optionally scopes recalculation to a specific subject/class.
 */
export function recalculateAllQuestionWeights(
  allQuestions: Question[],
  scopeFilter?: { subjectId?: string; classId?: string }
): Question[] {
  if (!Array.isArray(allQuestions) || allQuestions.length === 0) return [];

  const groups = new Map<string, Question[]>();
  allQuestions.forEach(q => {
    const key = getQuestionPackageKey(q);
    const list = groups.get(key);
    if (list) list.push(q);
    else groups.set(key, [q]);
  });

  const updatedPointsById = new Map<string, number>();

  groups.forEach(groupQuestions => {
    if (scopeFilter) {
      const sample = groupQuestions[0];
      const matchSub =
        !scopeFilter.subjectId ||
        scopeFilter.subjectId === 'all' ||
        (sample.subjectId || 'sbj-mat') === scopeFilter.subjectId;
      const matchCls =
        !scopeFilter.classId ||
        scopeFilter.classId === 'all' ||
        isQuestionMatchingClass(sample.classId, sample.grade, scopeFilter.classId);
      if (!matchSub || !matchCls) {
        return;
      }
    }

    const weighted = recalculatePackageWeights(groupQuestions);
    weighted.forEach(q => updatedPointsById.set(q.id, q.points));
  });

  return allQuestions.map(q => {
    const nextPoints = updatedPointsById.get(q.id);
    if (nextPoints === undefined || nextPoints === q.points) return q;
    return { ...q, points: nextPoints };
  });
}

/**
 * Checks whether a legacy un-migrated question bank still has raw flat `points: 5`
 * on large packages (e.g. 30-40 questions totaling 150-200 instead of 100).
 * Used ONLY for one-time initial schema migration when `weightSchemaVersion` is absent.
 */
export function doesBankNeedWeightNormalization(questions: Question[]): boolean {
  if (!Array.isArray(questions) || questions.length === 0) return false;

  const groups = new Map<string, Question[]>();
  questions.forEach(q => {
    const key = getQuestionPackageKey(q);
    const list = groups.get(key);
    if (list) list.push(q);
    else groups.set(key, [q]);
  });

  for (const group of groups.values()) {
    const objectiveQs = group.filter(q => !isEssayQuestion(q));
    const essayQs = group.filter(q => isEssayQuestion(q));
    const hasEssay = essayQs.length > 0;
    const hasObjective = objectiveQs.length > 0;

    const expectedObj = hasObjective
      ? hasEssay
        ? MIXED_OBJECTIVE_TARGET_POINTS
        : OBJECTIVE_ONLY_TARGET_POINTS
      : 0;
    const expectedEssay = hasEssay
      ? hasObjective
        ? MIXED_ESSAY_TARGET_POINTS
        : OBJECTIVE_ONLY_TARGET_POINTS
      : 0;

    const actualObj = roundScore2(objectiveQs.reduce((acc, q) => acc + (Number(q.points) || 0), 0));
    const actualEssay = roundScore2(essayQs.reduce((acc, q) => acc + (Number(q.points) || 0), 0));

    if (Math.abs(actualObj - expectedObj) > 0.01 || Math.abs(actualEssay - expectedEssay) > 0.01) {
      return true;
    }
  }

  return false;
}

export interface PackageBreakdownItem {
  key: string;
  subjectId: string;
  gradeBucket: string;
  objectiveCount: number;
  essayCount: number;
  objectiveTotalPoints: number;
  essayTotalPoints: number;
  grandTotalPoints: number;
  hasEssay: boolean;
  isExact100: boolean;
  isNormalized: boolean;
}

export interface PackageWeightSummary {
  totalCount: number;
  objectiveCount: number;
  essayCount: number;
  objectiveTotalPoints: number;
  essayTotalPoints: number;
  grandTotalPoints: number;
  hasEssay: boolean;
  packageCount: number;
  isExact100: boolean;
  isAllNormalized: boolean;
  packages: PackageBreakdownItem[];
  summaryText: string;
}

/**
 * Computes a real-time score accumulation summary based on the ACTUAL `points` configured
 * on each question in the filtered view (for both Manual and Automatic modes).
 */
export function getPackageWeightSummary(questions: Question[]): PackageWeightSummary {
  const safeQs = Array.isArray(questions) ? questions : [];
  const groups = new Map<string, Question[]>();
  safeQs.forEach(q => {
    const key = getQuestionPackageKey(q);
    const list = groups.get(key);
    if (list) list.push(q);
    else groups.set(key, [q]);
  });

  const packages: PackageBreakdownItem[] = [];
  groups.forEach((group, key) => {
    const [subjectId, gradeBucket] = key.split('::');
    const objQs = group.filter(q => !isEssayQuestion(q));
    const essQs = group.filter(q => isEssayQuestion(q));
    const objPts = roundScore2(objQs.reduce((acc, q) => acc + (Number(q.points) || 0), 0));
    const essPts = roundScore2(essQs.reduce((acc, q) => acc + (Number(q.points) || 0), 0));
    const grandPts = roundScore2(objPts + essPts);
    const hasEssay = essQs.length > 0;
    const isExact100 = Math.abs(grandPts - 100) <= 0.01;
    const expectedObj = objQs.length > 0 ? (hasEssay ? 80 : 100) : 0;
    const expectedEss = hasEssay ? (objQs.length > 0 ? 20 : 100) : 0;
    const isNormalized =
      Math.abs(objPts - expectedObj) <= 0.01 && Math.abs(essPts - expectedEss) <= 0.01;

    packages.push({
      key,
      subjectId,
      gradeBucket,
      objectiveCount: objQs.length,
      essayCount: essQs.length,
      objectiveTotalPoints: objPts,
      essayTotalPoints: essPts,
      grandTotalPoints: grandPts,
      hasEssay,
      isExact100,
      isNormalized
    });
  });

  const objectiveQs = safeQs.filter(q => !isEssayQuestion(q));
  const essayQs = safeQs.filter(q => isEssayQuestion(q));
  const objectiveTotalPoints = roundScore2(
    objectiveQs.reduce((acc, q) => acc + (Number(q.points) || 0), 0)
  );
  const essayTotalPoints = roundScore2(
    essayQs.reduce((acc, q) => acc + (Number(q.points) || 0), 0)
  );
  const grandTotalPoints = roundScore2(objectiveTotalPoints + essayTotalPoints);
  const hasEssay = essayQs.length > 0;
  const packageCount = packages.length;
  const isExact100 = packageCount > 0 && packages.every(p => p.isExact100);
  const isAllNormalized = packageCount > 0 && packages.every(p => p.isNormalized);

  let summaryText = 'Belum ada butir soal pada paket ini.';
  if (safeQs.length > 0) {
    if (packageCount === 1) {
      if (hasEssay && objectiveQs.length > 0) {
        summaryText = `Total: ${objectiveQs.length} Soal PG/Objektif (${formatPointsDisplay(objectiveTotalPoints)} Poin) + ${essayQs.length} Soal Esai (${formatPointsDisplay(essayTotalPoints)} Poin) = ${formatPointsDisplay(grandTotalPoints)} Poin`;
      } else if (hasEssay && objectiveQs.length === 0) {
        summaryText = `Total: ${essayQs.length} Soal Esai/Uraian (Total Bobot: ${formatPointsDisplay(essayTotalPoints)} Poin)`;
      } else {
        summaryText = `Total: ${objectiveQs.length} Soal PG/Objektif (Total Bobot: ${formatPointsDisplay(objectiveTotalPoints)} Poin)`;
      }
    } else {
      const exactCount = packages.filter(p => p.isExact100).length;
      summaryText = `Menampilkan ${safeQs.length} Soal pada ${packageCount} Paket Mapel/Kelas (${exactCount}/${packageCount} paket tepat 100 Poin)`;
    }
  }

  return {
    totalCount: safeQs.length,
    objectiveCount: objectiveQs.length,
    essayCount: essayQs.length,
    objectiveTotalPoints,
    essayTotalPoints,
    grandTotalPoints,
    hasEssay,
    packageCount,
    isExact100,
    isAllNormalized,
    packages,
    summaryText
  };
}

/**
 * Estimates the automatic weight a single new/edited question would receive if Auto mode
 * (100 / 80+20) were applied — provided purely as an optional suggestion in QuestionEditorModal.
 */
export function estimateQuestionWeightInPackage(
  existingQuestions: Question[],
  draft: Pick<Question, 'id' | 'subjectId' | 'classId' | 'grade' | 'type' | 'difficulty'>
): {
  estimatedPoints: number;
  hasEssayInPackage: boolean;
  objectiveCount: number;
  essayCount: number;
  targetBucketTotal: number;
} {
  const targetKey = getQuestionPackageKey({
    subjectId: draft.subjectId,
    bankId: `qbank-${draft.subjectId || 'sbj-mat'}`,
    classId: draft.classId,
    grade: draft.grade
  });

  const draftId = draft.id || '__draft_preview__';
  const syntheticDraft: Question = {
    id: draftId,
    bankId: `qbank-${draft.subjectId || 'sbj-mat'}`,
    subjectId: draft.subjectId,
    classId: draft.classId,
    grade: draft.grade,
    number: 0,
    type: draft.type,
    prompt: '',
    points: 0,
    difficulty: draft.difficulty,
    options: []
  };

  const packageSiblings = existingQuestions.filter(
    q => q.id !== draftId && getQuestionPackageKey(q) === targetKey
  );
  const simulated = recalculatePackageWeights([...packageSiblings, syntheticDraft]);
  const draftResult = simulated.find(q => q.id === draftId);

  const essayCount = simulated.filter(q => isEssayQuestion(q)).length;
  const objectiveCount = simulated.length - essayCount;
  const hasEssayInPackage = essayCount > 0;
  const isDraftEssay = isEssayQuestion(draft);

  const targetBucketTotal = isDraftEssay
    ? objectiveCount > 0
      ? MIXED_ESSAY_TARGET_POINTS
      : OBJECTIVE_ONLY_TARGET_POINTS
    : hasEssayInPackage
      ? MIXED_OBJECTIVE_TARGET_POINTS
      : OBJECTIVE_ONLY_TARGET_POINTS;

  return {
    estimatedPoints: draftResult?.points ?? 0,
    hasEssayInPackage,
    objectiveCount,
    essayCount,
    targetBucketTotal
  };
}

/**
 * Computes exam scores PURELY from the actual `points` configured on each question in the package
 * (respecting both Manual custom weights per number and Automatic 100 / 80+20 weights without ever
 * overwriting teacher-configured points).
 */
export function computeWeightedScore(
  questions: Question[],
  answers: StudentExamSession['answers'],
  essayScore = 0
): {
  scorePg: number;
  scoreEssay: number;
  finalScore: number;
  hasEssay: boolean;
  maxScorePg: number;
  maxScoreEssay: number;
  maxTotalScore: number;
} {
  if (!Array.isArray(questions) || questions.length === 0) {
    const safeEssay = roundScore2(Math.max(0, Number(essayScore) || 0));
    return {
      scorePg: 0,
      scoreEssay: safeEssay,
      finalScore: safeEssay,
      hasEssay: false,
      maxScorePg: 0,
      maxScoreEssay: 0,
      maxTotalScore: 100
    };
  }

  const objectiveQs = questions.filter(q => !isEssayQuestion(q));
  const essayQs = questions.filter(q => isEssayQuestion(q));
  const hasEssay = essayQs.length > 0;

  const maxScorePg = roundScore2(
    objectiveQs.reduce((acc, q) => acc + Math.max(0, Number(q.points) || 0), 0)
  );
  const maxScoreEssay = roundScore2(
    essayQs.reduce((acc, q) => acc + Math.max(0, Number(q.points) || 0), 0)
  );
  const maxTotalScore = roundScore2(maxScorePg + maxScoreEssay);

  let rawPgTotal = 0;

  objectiveQs.forEach(q => {
    const studentAns = answers?.[q.id]?.answer;
    const breakdown = calculateQuestionScore(q, studentAns);
    rawPgTotal += breakdown.score;
  });

  const scorePg = roundScore2(Math.max(0, Math.min(maxScorePg, rawPgTotal)));
  const clampedEssay = hasEssay
    ? roundScore2(Math.max(0, Math.min(maxScoreEssay, Number(essayScore) || 0)))
    : 0;
  const finalScore = roundScore2(scorePg + clampedEssay);

  return {
    scorePg,
    scoreEssay: clampedEssay,
    finalScore,
    hasEssay,
    maxScorePg,
    maxScoreEssay,
    maxTotalScore
  };
}

export interface QuestionScoreBreakdown {
  score: number;
  maxPoints: number;
  status: 'correct' | 'partial' | 'wrong' | 'unanswered' | 'manual';
  correctCount: number;
  wrongCount: number;
  totalExpected: number;
  detailLabel: string;
}

function normalizeComplexAnswerList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map(item => String(item ?? '').trim())
          .filter(Boolean)
      )
    );
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return Array.from(
            new Set(
              parsed
                .map(item => String(item ?? '').trim())
                .filter(Boolean)
            )
          );
        }
      } catch {
        // fallback to comma-separated parsing
      }
    }
    return Array.from(
      new Set(
        trimmed
          .split(',')
          .map(item => item.trim())
          .filter(Boolean)
      )
    );
  }
  return [];
}

function parsePairAnswerMap(raw: unknown): Record<string, string> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, string>;
  }
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Shared single-question scoring engine supporting Partial Credit (Penilaian Parsial)
 * across Student Submit, Auto-Submit, Guru Grading, and Operator Recalculation:
 *
 * - Menjodohkan (`mencocokkan` / `matching`):
 *     score = round2((B_benar / N) * P_maks)
 * - Pilihan Ganda Kompleks (`pg_kompleks` / `complex_mc`):
 *     score = round2(max(0, (B_benar - S_salah) / K) * P_maks)
 * - Benar/Salah (multi-statement):
 *     score = round2((B_benar / N) * P_maks)
 * - Pilihan Ganda (`pg`), Benar/Salah (tunggal), Isian (`isian`):
 *     full P_maks on exact match, else 0
 * - Uraian/Esai (`uraian` / `essay`):
 *     manual teacher score clamped to [0, P_maks]
 */
export function calculateQuestionScore(
  question: Question,
  studentAnswer: unknown,
  manualScoreObtained?: number
): QuestionScoreBreakdown {
  const maxPoints = roundScore2(Math.max(0, Number(question.points) || 0));
  const maxLabel = formatPointsDisplay(maxPoints);
  const qType = String(question.type || '').toLowerCase().trim();

  // 1. Essay / Uraian (manual grading)
  if (isEssayQuestion(question)) {
    const hasManual =
      manualScoreObtained !== undefined &&
      manualScoreObtained !== null &&
      Number.isFinite(Number(manualScoreObtained));
    const clamped = hasManual
      ? roundScore2(Math.max(0, Math.min(maxPoints, Number(manualScoreObtained))))
      : 0;
    const hasText = typeof studentAnswer === 'string' && studentAnswer.trim().length > 0;
    return {
      score: clamped,
      maxPoints,
      status: hasManual ? (clamped >= maxPoints && maxPoints > 0 ? 'correct' : clamped > 0 ? 'partial' : 'wrong') : hasText ? 'manual' : 'unanswered',
      correctCount: 0,
      wrongCount: 0,
      totalExpected: 1,
      detailLabel: hasManual
        ? `${formatPointsDisplay(clamped)} / ${maxLabel} poin — Dinilai manual oleh guru`
        : hasText
          ? `Menunggu koreksi guru (maks. ${maxLabel} poin)`
          : `0 / ${maxLabel} poin — Belum dijawab`
    };
  }

  // 2. Pilihan Ganda Kompleks (`pg_kompleks` / `complex_mc`) — Partial credit with distractor penalty
  if (qType === 'pg_kompleks' || qType === 'complex_mc') {
    const correctKeys = Array.from(
      new Set(
        (Array.isArray(question.correctAnswers) ? question.correctAnswers : [])
          .map(k => String(k ?? '').trim())
          .filter(Boolean)
      )
    );
    const totalExpected = correctKeys.length;
    const selectedList = normalizeComplexAnswerList(studentAnswer);

    if (selectedList.length === 0) {
      return {
        score: 0,
        maxPoints,
        status: 'unanswered',
        correctCount: 0,
        wrongCount: 0,
        totalExpected,
        detailLabel: `0 / ${maxLabel} poin — Belum dijawab`
      };
    }

    if (totalExpected === 0 || maxPoints <= 0) {
      return {
        score: 0,
        maxPoints,
        status: 'wrong',
        correctCount: 0,
        wrongCount: selectedList.length,
        totalExpected,
        detailLabel: `0 / ${maxLabel} poin — Kunci jawaban belum diatur`
      };
    }

    const correctSet = new Set(correctKeys);
    let correctCount = 0;
    let wrongCount = 0;
    selectedList.forEach(choice => {
      if (correctSet.has(choice)) correctCount++;
      else wrongCount++;
    });

    const netRatio = Math.max(0, (correctCount - wrongCount) / totalExpected);
    const earned = roundScore2(Math.min(maxPoints, netRatio * maxPoints));
    const status: QuestionScoreBreakdown['status'] =
      correctCount === totalExpected && wrongCount === 0
        ? 'correct'
        : earned > 0
          ? 'partial'
          : 'wrong';

    const detailReason =
      wrongCount > 0
        ? `${correctCount} dari ${totalExpected} jawaban benar, ${wrongCount} pengecoh salah`
        : `${correctCount} dari ${totalExpected} jawaban benar`;

    return {
      score: earned,
      maxPoints,
      status,
      correctCount,
      wrongCount,
      totalExpected,
      detailLabel: `${formatPointsDisplay(earned)} / ${maxLabel} poin — ${detailReason}`
    };
  }

  // 3. Menjodohkan / Mencocokkan (`mencocokkan` / `matching`) — Proportional per correct pair
  if (qType === 'mencocokkan' || qType === 'matching') {
    const pairs = Array.isArray(question.matchingPairs) ? question.matchingPairs : [];
    const totalExpected = pairs.length;
    const answerMap = parsePairAnswerMap(studentAnswer);
    const answeredKeys = Object.values(answerMap).filter(v => String(v ?? '').trim().length > 0);

    if (answeredKeys.length === 0) {
      return {
        score: 0,
        maxPoints,
        status: 'unanswered',
        correctCount: 0,
        wrongCount: 0,
        totalExpected,
        detailLabel: `0 / ${maxLabel} poin — Belum dijawab`
      };
    }

    if (totalExpected === 0 || maxPoints <= 0) {
      return {
        score: 0,
        maxPoints,
        status: 'wrong',
        correctCount: 0,
        wrongCount: answeredKeys.length,
        totalExpected,
        detailLabel: `0 / ${maxLabel} poin — Pasangan kunci belum diatur`
      };
    }

    let correctCount = 0;
    let wrongCount = 0;
    pairs.forEach(pair => {
      const chosen = String(answerMap[pair.id] ?? '').trim();
      const expected = String(pair.rightText ?? '').trim();
      if (chosen && chosen === expected) {
        correctCount++;
      } else if (chosen) {
        wrongCount++;
      }
    });

    const earned = roundScore2(Math.min(maxPoints, (correctCount / totalExpected) * maxPoints));
    const status: QuestionScoreBreakdown['status'] =
      correctCount === totalExpected
        ? 'correct'
        : earned > 0
          ? 'partial'
          : 'wrong';

    return {
      score: earned,
      maxPoints,
      status,
      correctCount,
      wrongCount,
      totalExpected,
      detailLabel: `${formatPointsDisplay(earned)} / ${maxLabel} poin — ${correctCount} dari ${totalExpected} pasangan benar`
    };
  }

  // 4. Benar / Salah (multi-statement proportional OR single-statement exact)
  if (qType === 'benar_salah') {
    if (Array.isArray(question.statements) && question.statements.length > 0) {
      const statements = question.statements;
      const totalExpected = statements.length;
      const answerMap = parsePairAnswerMap(studentAnswer);
      const answeredCount = Object.values(answerMap).filter(v => String(v ?? '').trim().length > 0).length;

      if (answeredCount === 0) {
        return {
          score: 0,
          maxPoints,
          status: 'unanswered',
          correctCount: 0,
          wrongCount: 0,
          totalExpected,
          detailLabel: `0 / ${maxLabel} poin — Belum dijawab`
        };
      }

      let correctCount = 0;
      let wrongCount = 0;
      statements.forEach(st => {
        const chosen = String(answerMap[st.id] ?? '').trim();
        if (chosen && chosen === String(st.correctAnswer ?? '').trim()) {
          correctCount++;
        } else if (chosen) {
          wrongCount++;
        }
      });

      const earned = roundScore2(Math.min(maxPoints, (correctCount / totalExpected) * maxPoints));
      const status: QuestionScoreBreakdown['status'] =
        correctCount === totalExpected ? 'correct' : earned > 0 ? 'partial' : 'wrong';

      return {
        score: earned,
        maxPoints,
        status,
        correctCount,
        wrongCount,
        totalExpected,
        detailLabel: `${formatPointsDisplay(earned)} / ${maxLabel} poin — ${correctCount} dari ${totalExpected} pernyataan benar`
      };
    }

    const ansStr = typeof studentAnswer === 'string' ? studentAnswer.trim() : '';
    if (!ansStr) {
      return {
        score: 0,
        maxPoints,
        status: 'unanswered',
        correctCount: 0,
        wrongCount: 0,
        totalExpected: 1,
        detailLabel: `0 / ${maxLabel} poin — Belum dijawab`
      };
    }
    const expected = Array.isArray(question.correctAnswers) ? String(question.correctAnswers[0] ?? '').trim() : '';
    const isCorrect = Boolean(expected) && ansStr === expected;
    const earned = isCorrect ? maxPoints : 0;
    return {
      score: earned,
      maxPoints,
      status: isCorrect ? 'correct' : 'wrong',
      correctCount: isCorrect ? 1 : 0,
      wrongCount: isCorrect ? 0 : 1,
      totalExpected: 1,
      detailLabel: `${formatPointsDisplay(earned)} / ${maxLabel} poin — ${isCorrect ? 'Benar' : 'Salah'}`
    };
  }

  // 5. Isian Singkat (`isian`)
  if (qType === 'isian') {
    const ansStr = typeof studentAnswer === 'string' ? studentAnswer.trim() : '';
    if (!ansStr) {
      return {
        score: 0,
        maxPoints,
        status: 'unanswered',
        correctCount: 0,
        wrongCount: 0,
        totalExpected: 1,
        detailLabel: `0 / ${maxLabel} poin — Belum dijawab`
      };
    }
    const expected = String(question.correctAnswerText ?? '').trim().toLowerCase();
    const isCorrect = Boolean(expected) && ansStr.toLowerCase() === expected;
    const earned = isCorrect ? maxPoints : 0;
    return {
      score: earned,
      maxPoints,
      status: isCorrect ? 'correct' : 'wrong',
      correctCount: isCorrect ? 1 : 0,
      wrongCount: isCorrect ? 0 : 1,
      totalExpected: 1,
      detailLabel: `${formatPointsDisplay(earned)} / ${maxLabel} poin — ${isCorrect ? 'Jawaban tepat' : 'Jawaban salah'}`
    };
  }

  // 6. Pilihan Ganda Tunggal (`pg`)
  const ansStr = typeof studentAnswer === 'string' ? studentAnswer.trim() : '';
  if (!ansStr) {
    return {
      score: 0,
      maxPoints,
      status: 'unanswered',
      correctCount: 0,
      wrongCount: 0,
      totalExpected: 1,
      detailLabel: `0 / ${maxLabel} poin — Belum dijawab`
    };
  }
  const expected = Array.isArray(question.correctAnswers) ? String(question.correctAnswers[0] ?? '').trim() : '';
  const isCorrect = Boolean(expected) && ansStr === expected;
  const earned = isCorrect ? maxPoints : 0;
  return {
    score: earned,
    maxPoints,
    status: isCorrect ? 'correct' : 'wrong',
    correctCount: isCorrect ? 1 : 0,
    wrongCount: isCorrect ? 0 : 1,
    totalExpected: 1,
    detailLabel: `${formatPointsDisplay(earned)} / ${maxLabel} poin — ${isCorrect ? 'Benar' : 'Salah'}`
  };
}

/**
 * Recalculates a single saved student exam session purely from the ACTUAL `points` configured
 * on each question in the current question bank (supporting both manual custom weights and
 * automatic 100 / 80+20 weights).
 */
export function recalculateSessionWithQuestionBank(
  session: StudentExamSession,
  allQuestions: Question[],
  exams: ExamSchedule[],
  kkmOverride?: number
): { session: StudentExamSession; changed: boolean } {
  const answers = session.answers || {};
  const hasAnyAnswers = Object.keys(answers).length > 0;
  if (session.status === 'not_started' && !hasAnyAnswers && (session.finalScore || 0) === 0) {
    return { session, changed: false };
  }

  const matchedExam = exams.find(e => e.id === session.examId);
  const subjectId = matchedExam?.subjectId;
  if (!subjectId) {
    return { session, changed: false };
  }

  const packageQuestions = allQuestions.filter(q => {
    const matchSub = q.subjectId === subjectId || (!q.subjectId && subjectId === 'sbj-mat');
    const matchCls = isQuestionMatchingClass(q.classId, q.grade, session.classId);
    return matchSub && matchCls;
  });

  if (packageQuestions.length === 0) {
    return { session, changed: false };
  }

  const essayQs = packageQuestions.filter(q => isEssayQuestion(q));

  // Derive essay score from per-question graded `scoreObtained` if available, else fallback to existing scoreEssay
  let derivedEssayScore = 0;
  if (essayQs.length > 0) {
    let hasPerQuestionGrade = false;
    let sumGraded = 0;
    essayQs.forEach(eq => {
      const graded = answers[eq.id]?.scoreObtained;
      if (graded !== undefined && graded !== null && Number.isFinite(Number(graded))) {
        hasPerQuestionGrade = true;
        const maxEq = Math.max(0, Number(eq.points) || 0);
        sumGraded += Math.max(0, Math.min(maxEq, Number(graded)));
      }
    });
    derivedEssayScore = hasPerQuestionGrade ? roundScore2(sumGraded) : Number(session.scoreEssay) || 0;
  }

  const { scorePg, scoreEssay, finalScore } = computeWeightedScore(
    packageQuestions,
    answers,
    derivedEssayScore
  );

  const kkm = kkmOverride ?? matchedExam?.kkm ?? 75;
  const isPassed = finalScore >= kkm;

  const changed =
    Math.abs((Number(session.scorePg) || 0) - scorePg) > 0.009 ||
    Math.abs((Number(session.scoreEssay) || 0) - scoreEssay) > 0.009 ||
    Math.abs((Number(session.finalScore) || 0) - finalScore) > 0.009 ||
    Boolean(session.isPassed) !== isPassed;

  if (!changed) {
    return { session, changed: false };
  }

  return {
    session: {
      ...session,
      scorePg,
      scoreEssay,
      finalScore,
      isPassed,
      totalQuestions: packageQuestions.length,
      updatedAt: new Date().toISOString(),
      adminActionAt: Date.now()
    },
    changed: true
  };
}
