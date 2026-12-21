import type { ExamAssignmentRecord, RombelMaterialEntry } from '../types/kelasSaku';

const INDONESIAN_STOPWORDS = new Set([
  'dan',
  'yang',
  'dengan',
  'untuk',
  'dari',
  'pada',
  'dalam',
  'atau',
  'ini',
  'itu',
  'adalah',
  'akan',
  'bisa',
  'dapat',
  'cara',
  'materi',
  'kuis',
  'soal',
  'kelas',
  'evaluasi',
  'ulangan',
  'latihan',
  'tugas',
  'paket',
  'bagian',
  'tentang',
  'membuat',
  'memahami',
  'mengenal',
]);

export function normalizeMatchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/^\s*(?:bab\s*)?\d+\s*[.):\-–—]\s*/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSubjectKey(subject: string): string {
  return subject.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function extractMeaningfulKeywords(title: string): Set<string> {
  const normalized = normalizeMatchText(title);
  if (!normalized) return new Set();
  const tokens = normalized
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !INDONESIAN_STOPWORDS.has(t));
  return new Set(tokens);
}

export function scoreQuizTitleAgainstMaterial(
  quizTitle: string,
  materialTitle: string
): number {
  const normQuiz = normalizeMatchText(quizTitle);
  const normMat = normalizeMatchText(materialTitle);
  if (!normQuiz || !normMat) return 0;

  let score = 0;
  if (normQuiz.includes(normMat) || normMat.includes(normQuiz)) {
    score += 10;
  }

  const matKeywords = extractMeaningfulKeywords(materialTitle);
  const quizKeywords = extractMeaningfulKeywords(quizTitle);
  for (const token of matKeywords) {
    if (quizKeywords.has(token)) {
      score += 1;
    }
  }
  return score;
}

function getAssignmentUpdatedMs(a: ExamAssignmentRecord): number {
  const val = a.updatedAt || a.createdAt;
  if (!val) return 0;
  if (typeof val === 'object' && val !== null) {
    if ('toMillis' in val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
      return Number((val as { toMillis: () => number }).toMillis()) || 0;
    }
    if ('seconds' in val) {
      return Number((val as { seconds?: unknown }).seconds || 0) * 1000;
    }
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Memfilter daftar kuis aktif agar hanya menampilkan kuis yang sesuai dengan
 * mata pelajaran dan judul materi yang sedang dibuka siswa (tidak mencampur
 * kuis dari materi/mata pelajaran lain).
 */
export function filterAssignmentsForMaterial(params: {
  assignments: ExamAssignmentRecord[];
  rombelIds: string[];
  targetMaterial: Pick<RombelMaterialEntry, 'id' | 'title' | 'subject'>;
  siblingMaterials: Array<Pick<RombelMaterialEntry, 'id' | 'title' | 'subject'>>;
}): ExamAssignmentRecord[] {
  const { assignments, rombelIds, targetMaterial, siblingMaterials } = params;
  const rombelIdSet = new Set(rombelIds);
  const targetSubject = normalizeSubjectKey(targetMaterial.subject);

  const sameSubjectSiblings = siblingMaterials.filter(
    (m) =>
      m.id !== targetMaterial.id &&
      normalizeSubjectKey(m.subject) === targetSubject &&
      normalizeMatchText(m.title) !== normalizeMatchText(targetMaterial.title)
  );

  const scored: Array<{ item: ExamAssignmentRecord; score: number; ts: number }> = [];

  for (const item of assignments) {
    if (!rombelIdSet.has(item.rombelId)) continue;
    // Wajib cocok mata pelajaran (contoh: Bahasa Indonesia hanya untuk Bahasa Indonesia)
    if (normalizeSubjectKey(item.subject) !== targetSubject) continue;

    const targetScore = scoreQuizTitleAgainstMaterial(
      item.quizTitle,
      targetMaterial.title
    );

    if (sameSubjectSiblings.length > 0) {
      let bestOtherScore = 0;
      for (const sib of sameSubjectSiblings) {
        const s = scoreQuizTitleAgainstMaterial(item.quizTitle, sib.title);
        if (s > bestOtherScore) bestOtherScore = s;
      }

      // Jangan tampilkan kuis yang jelas milik materi lain di mapel yang sama
      if (bestOtherScore > targetScore && (bestOtherScore >= 2 || targetScore === 0)) {
        continue;
      }
    }

    scored.push({
      item,
      score: targetScore,
      ts: getAssignmentUpdatedMs(item),
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.ts - a.ts;
  });

  return scored.map((entry) => entry.item);
}
