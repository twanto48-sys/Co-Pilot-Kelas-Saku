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

function stripSchoolNumberPrefix(raw: string): string {
  return raw
    .replace(
      /\bsd\s*(?:negeri|n|swasta|s|it|muhammadiyah|kristen|katolik|inpres|mi)?\s*\d+\b/gi,
      ' '
    )
    .replace(/\bsekolah\s+dasar\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesUpperGradeLabel(raw?: string): boolean {
  if (!raw) return false;
  const text = stripSchoolNumberPrefix(String(raw));
  if (!text) return false;
  if (/\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*[456](?![0-9])\b/i.test(text)) {
    return true;
  }
  if (
    /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*[456]\s*[-/.]?\s*[a-z]\b/i.test(
      text
    )
  ) {
    return true;
  }
  if (/\b[456]\s*[-/.]?\s*[a-z]\b/i.test(text)) return true;
  if (
    /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:iv|vi|v)(?![ivx])\b/i.test(text)
  ) {
    return true;
  }
  if (
    /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:iv|vi|v)\s*[-/.]?\s*[a-z]\b/i.test(
      text
    )
  ) {
    return true;
  }
  if (/\b(?:iv|vi|v)\s*[-/.]?\s*[a-z]\b/i.test(text)) return true;
  if (/\bfase\s*c\b/i.test(text)) return true;
  return false;
}

function matchesLowerGradeLabel(raw?: string): boolean {
  if (!raw) return false;
  const text = stripSchoolNumberPrefix(String(raw));
  if (!text) return false;
  if (/\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*[123](?![0-9])\b/i.test(text)) {
    return true;
  }
  if (
    /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*[123]\s*[-/.]?\s*[a-z]\b/i.test(
      text
    )
  ) {
    return true;
  }
  if (/\b[123]\s*[-/.]?\s*[a-z]\b/i.test(text)) return true;
  if (
    /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:iii|ii|i)(?![ivx])\b/i.test(
      text
    )
  ) {
    return true;
  }
  if (
    /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:iii|ii|i)\s*[-/.]?\s*[a-z]\b/i.test(
      text
    )
  ) {
    return true;
  }
  if (/\b(?:iii|ii|i)\s*[-/.]?\s*[a-z]\b/i.test(text)) return true;
  // Fase A = Kelas 1–2 (Fase B tidak dicocokkan karena mencakup Kelas 4)
  if (/\bfase\s*a\b/i.test(text)) return true;
  return false;
}

/**
 * Mengembalikan true untuk Kelas 1, 2, dan 3 beserta seluruh rombelnya
 * agar tidak dikenakan batasan waktu pengerjaan kuis (kecuali masa aktif 3 hari berakhir).
 */
export function isLowerGradeNoTimeLimit(
  gradeLevel?: string,
  rombelName?: string
): boolean {
  if (matchesUpperGradeLabel(rombelName)) return false;
  if (matchesLowerGradeLabel(rombelName)) return true;
  if (matchesUpperGradeLabel(gradeLevel)) return false;
  return matchesLowerGradeLabel(gradeLevel);
}

export interface QuizDurationOptions {
  gradeLevel?: string;
  rombelName?: string;
}

export function getQuizDurationMinutes(
  questionType: QuizQuestionType,
  questionCount: number,
  options?: QuizDurationOptions
): number {
  if (isLowerGradeNoTimeLimit(options?.gradeLevel, options?.rombelName)) {
    return 0;
  }

  const count = Math.max(1, Math.round(Number(questionCount) || 1));
  const isPgOnly = questionType === 'Pilihan Ganda';

  if (count <= 3) return isPgOnly ? 2 : 4;
  if (count <= 5) return isPgOnly ? 3 : 5;
  if (count <= 10) return isPgOnly ? 6 : 8;
  if (count <= 15) return isPgOnly ? 8 : 10;

  return isPgOnly
    ? Math.max(8, Math.ceil((count * 8) / 15))
    : Math.max(10, Math.ceil((count * 10) / 15));
}

export function getQuizDurationFromQuestions(
  questions: Array<{ type?: string }>,
  options?: QuizDurationOptions
): { questionType: QuizQuestionType; durationMinutes: number } {
  const questionType = resolveQuizTypeFromQuestions(questions);
  return {
    questionType,
    durationMinutes: getQuizDurationMinutes(
      questionType,
      questions.length,
      options
    ),
  };
}

export function formatCountdownMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
