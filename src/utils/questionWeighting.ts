import { ExamSchedule, Question, StudentExamSession } from '../types/cbt';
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
 * Difficulty weighting ratio:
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
    let remainder = targetCents - equalBase * questions.length;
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
  let remainingCents = targetCents - baseSum;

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
 * Checks whether any Subject × Class package in `questions` deviates from its exact
 * proportional target weights (e.g., legacy `points: 5` totaling 150/175/200 instead of 100).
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

    // Also verify proportional weights match difficulty ratios
    const expectedWeighted = recalculatePackageWeights(group);
    for (let i = 0; i < group.length; i++) {
      if (Math.abs(roundScore2(group[i].points) - expectedWeighted[i].points) > 0.01) {
        return true;
      }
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
  isAllNormalized: boolean;
  packages: PackageBreakdownItem[];
  summaryText: string;
}

/**
 * Computes a clear, UI-ready weight composition summary for a filtered question list
 * (used in Bank Soal headers for both Guru and Operator dashboards).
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
  const isAllNormalized = packages.every(p => p.isNormalized);

  let summaryText = 'Belum ada butir soal pada paket ini.';
  if (safeQs.length > 0) {
    if (packageCount === 1) {
      if (hasEssay && objectiveQs.length > 0) {
        summaryText = `Total: ${objectiveQs.length} Soal PG/Objektif (Total Bobot: ${formatPointsDisplay(objectiveTotalPoints)} Poin) + ${essayQs.length} Soal Esai (Total Bobot: ${formatPointsDisplay(essayTotalPoints)} Poin) = ${formatPointsDisplay(grandTotalPoints)} Poin`;
      } else if (hasEssay && objectiveQs.length === 0) {
        summaryText = `Total: ${essayQs.length} Soal Esai/Uraian (Total Bobot: ${formatPointsDisplay(essayTotalPoints)} Poin)`;
      } else {
        summaryText = `Total: ${objectiveQs.length} Soal PG/Objektif (Total Bobot: ${formatPointsDisplay(objectiveTotalPoints)} Poin)`;
      }
    } else {
      const avgPerPkg = roundScore2(grandTotalPoints / packageCount);
      if (hasEssay) {
        summaryText = `Total: ${objectiveQs.length} Soal PG/Objektif + ${essayQs.length} Soal Esai pada ${packageCount} Paket Mapel/Kelas (Rata-rata ${formatPointsDisplay(avgPerPkg)} Poin/Paket)`;
      } else {
        summaryText = `Total: ${objectiveQs.length} Soal PG/Objektif pada ${packageCount} Paket Mapel/Kelas (${formatPointsDisplay(avgPerPkg)} Poin/Paket)`;
      }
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
    isAllNormalized,
    packages,
    summaryText
  };
}

/**
 * Estimates the automatic weight a single new/edited question will receive inside its
 * target Subject × Class package (used for live informational preview in QuestionEditorModal).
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
 * Computes exact objective score from a package's weighted questions (automatically
 * normalizing package weights defensively if stale un-normalized points were passed).
 */
export function computeWeightedScore(
  questions: Question[],
  answers: StudentExamSession['answers'],
  essayScore = 0
): { scorePg: number; scoreEssay: number; finalScore: number; hasEssay: boolean } {
  if (!Array.isArray(questions) || questions.length === 0) {
    const safeEssay = roundScore2(Math.max(0, Math.min(100, Number(essayScore) || 0)));
    return {
      scorePg: 0,
      scoreEssay: safeEssay,
      finalScore: safeEssay,
      hasEssay: false
    };
  }

  // Ensure package weights follow the exact 100 / (80+20) rule defensively
  const normalizedQuestions = doesBankNeedWeightNormalization(questions)
    ? recalculatePackageWeights(questions)
    : questions;

  const objectiveQs = normalizedQuestions.filter(q => !isEssayQuestion(q));
  const essayQs = normalizedQuestions.filter(q => isEssayQuestion(q));
  const hasEssay = essayQs.length > 0;
  const hasObjective = objectiveQs.length > 0;

  const maxObjectiveScore = hasObjective
    ? hasEssay
      ? MIXED_OBJECTIVE_TARGET_POINTS
      : OBJECTIVE_ONLY_TARGET_POINTS
    : 0;
  const maxEssayScore = hasEssay
    ? hasObjective
      ? MIXED_ESSAY_TARGET_POINTS
      : OBJECTIVE_ONLY_TARGET_POINTS
    : 0;

  let rawPgTotal = 0;

  objectiveQs.forEach(q => {
    const studentAns = answers?.[q.id]?.answer;
    if (studentAns === undefined || studentAns === null || studentAns === '') return;

    const qPoints = Number(q.points) || 0;

    if (q.type === 'pg' && Array.isArray(q.correctAnswers)) {
      if (studentAns === q.correctAnswers[0]) {
        rawPgTotal += qPoints;
      }
    } else if (q.type === 'benar_salah' && q.statements && q.statements.length > 0) {
      try {
        const map: Record<string, string> =
          typeof studentAns === 'string' && studentAns.startsWith('{') ? JSON.parse(studentAns) : {};
        let matches = 0;
        q.statements.forEach(st => {
          if (map[st.id] === st.correctAnswer) matches++;
        });
        rawPgTotal += roundScore2((matches / q.statements.length) * qPoints);
      } catch {
        // ignore invalid JSON
      }
    } else if (q.type === 'benar_salah' && Array.isArray(q.correctAnswers)) {
      if (studentAns === q.correctAnswers[0]) {
        rawPgTotal += qPoints;
      }
    } else if (q.type === 'isian' && q.correctAnswerText) {
      if (
        typeof studentAns === 'string' &&
        studentAns.trim().toLowerCase() === q.correctAnswerText.trim().toLowerCase()
      ) {
        rawPgTotal += qPoints;
      }
    } else if (
      q.type === 'pg_kompleks' &&
      Array.isArray(q.correctAnswers) &&
      Array.isArray(studentAns)
    ) {
      const sortedCorrect = [...q.correctAnswers].sort().join(',');
      const sortedStudent = [...studentAns].sort().join(',');
      if (sortedCorrect === sortedStudent) {
        rawPgTotal += qPoints;
      }
    } else if (q.type === 'mencocokkan' && q.matchingPairs && q.matchingPairs.length > 0) {
      try {
        const map: Record<string, string> =
          typeof studentAns === 'string' && studentAns.startsWith('{') ? JSON.parse(studentAns) : {};
        let matches = 0;
        q.matchingPairs.forEach(p => {
          if (map[p.id] === p.rightText) matches++;
        });
        rawPgTotal += roundScore2((matches / q.matchingPairs.length) * qPoints);
      } catch {
        // ignore invalid JSON
      }
    }
  });

  const scorePg = roundScore2(Math.max(0, Math.min(maxObjectiveScore, rawPgTotal)));
  const clampedEssay = hasEssay
    ? roundScore2(Math.max(0, Math.min(maxEssayScore, Number(essayScore) || 0)))
    : 0;
  const finalScore = roundScore2(Math.min(100, scorePg + clampedEssay));

  return {
    scorePg,
    scoreEssay: clampedEssay,
    finalScore,
    hasEssay
  };
}

/**
 * Recalculates a single saved student exam session against the current weighted question bank.
 * Preserves essay scores (from per-question `scoreObtained` or `session.scoreEssay`, capped at 20 / 100).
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

  const weightedPkg = recalculatePackageWeights(packageQuestions);
  const essayQs = weightedPkg.filter(q => isEssayQuestion(q));

  // Derive essay score from per-question graded `scoreObtained` if available, else fallback to existing scoreEssay
  let derivedEssayScore = 0;
  if (essayQs.length > 0) {
    let hasPerQuestionGrade = false;
    let sumGraded = 0;
    essayQs.forEach(eq => {
      const graded = answers[eq.id]?.scoreObtained;
      if (graded !== undefined && graded !== null && Number.isFinite(Number(graded))) {
        hasPerQuestionGrade = true;
        sumGraded += Math.max(0, Math.min(eq.points, Number(graded)));
      }
    });
    derivedEssayScore = hasPerQuestionGrade ? roundScore2(sumGraded) : Number(session.scoreEssay) || 0;
  }

  const { scorePg, scoreEssay, finalScore } = computeWeightedScore(
    weightedPkg,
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
      totalQuestions: weightedPkg.length,
      updatedAt: new Date().toISOString(),
      adminActionAt: Date.now()
    },
    changed: true
  };
}
