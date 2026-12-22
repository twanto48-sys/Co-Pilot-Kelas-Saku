import type { QuizQuestionType } from '../types/kelasSaku';

export function resolveQuizTypeFromQuestions(
  questions: Array<{ type?: string }>
): QuizQuestionType {
  if (!Array.isArray(questions) || questions.length === 0) {
    return 'Pilihan Ganda';
  }
  const hasPg = questions.some((q) => q.type !== 'Isian Singkat');
  const hasShort = questions.some((q) => q.type === 'Isian Singkat');
  if (hasPg && hasShort) return 'Campuran';
  if (hasShort) return 'Isian Singkat';
  return 'Pilihan Ganda';
}

export function getQuizDurationMinutes(
  questionType: QuizQuestionType,
  questionCount: number
): number {
  const count = Math.max(1, Math.round(Number(questionCount) || 1));
  const isPgOnly = questionType === 'Pilihan Ganda';

  if (count <= 3) return isPgOnly ? 3 : 5;
  if (count <= 5) return isPgOnly ? 4 : 6;
  if (count <= 10) return isPgOnly ? 8 : 10;
  if (count <= 15) return isPgOnly ? 12 : 15;

  return isPgOnly ? Math.ceil(count * 0.8) : count;
}

export function getQuizDurationFromQuestions(
  questions: Array<{ type?: string }>
): { questionType: QuizQuestionType; durationMinutes: number } {
  const questionType = resolveQuizTypeFromQuestions(questions);
  return {
    questionType,
    durationMinutes: getQuizDurationMinutes(questionType, questions.length),
  };
}

export function formatCountdownMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
