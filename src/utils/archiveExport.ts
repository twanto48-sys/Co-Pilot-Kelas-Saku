import type {
  ExamAssignmentRecord,
  ExamSubmissionRecord,
  Rombel,
  SavedQuiz,
  TeacherSavedMaterial,
} from '../types/kelasSaku';

export interface ArchiveMaterialRow {
  title: string;
  subject: string;
  gradeLevel: string;
  content: string;
  sourceLabel: string;
  updatedAtLabel: string;
}

export interface StudentQuestionArchiveItem {
  studentName: string;
  rombelName: string;
  materialLabel: string;
  question: string;
  recordedAt: string;
}

export interface ArchiveExportPayload {
  schoolScopeLabel: string;
  teacherName: string;
  generatedAtLabel: string;
  materials: ArchiveMaterialRow[];
  rombels: Rombel[];
  quizzes: SavedQuiz[];
  assignments: ExamAssignmentRecord[];
  submissions: ExamSubmissionRecord[];
  studentQuestions?: StudentQuestionArchiveItem[];
}

export type ArchiveExportFormat = 'pdf';

export function formatArchiveTimestamp(val: unknown): string {
  if (!val) return '-';
  let date: Date | null = null;
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    date = new Date(val);
  } else if (
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate?: unknown }).toDate === 'function'
  ) {
    date = (val as { toDate: () => Date }).toDate();
  } else if (typeof val === 'object' && 'seconds' in val) {
    const sec = Number((val as { seconds?: unknown }).seconds || 0);
    if (sec > 0) date = new Date(sec * 1000);
  } else if (typeof val === 'string') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date || Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function normalizeMaterialKey(
  title: string,
  subject: string,
  gradeLevel: string,
  content: string
): string {
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  return [clean(title), clean(subject), clean(gradeLevel), clean(content)].join('|');
}

export function collectArchiveMaterials(params: {
  rombels: Rombel[];
  savedMaterials: TeacherSavedMaterial[];
  includeAllSavedMaterials: boolean;
}): ArchiveMaterialRow[] {
  const { rombels, savedMaterials, includeAllSavedMaterials } = params;
  const map = new Map<string, ArchiveMaterialRow & { sources: Set<string> }>();

  for (const rombel of rombels) {
    const entries =
      rombel.materials && rombel.materials.length > 0
        ? rombel.materials
        : rombel.materialTitle.trim() && rombel.materialContent.trim()
        ? [
            {
              id: `legacy-${rombel.id}`,
              rombelId: rombel.id,
              ownerUid: rombel.ownerUid,
              authorName: rombel.teacherName,
              title: rombel.materialTitle,
              subject: rombel.subject,
              gradeLevel: rombel.gradeLevel,
              content: rombel.materialContent,
              createdAtMs: rombel.materialUpdatedAtMs,
            },
          ]
        : [];

    for (const mat of entries) {
      const key = normalizeMaterialKey(
        mat.title,
        mat.subject,
        mat.gradeLevel,
        mat.content
      );
      const sourceText = `Kelas ${rombel.name}`;
      const existing = map.get(key);
      if (existing) {
        existing.sources.add(sourceText);
      } else {
        map.set(key, {
          title: mat.title.trim() || 'Materi SD',
          subject: mat.subject.trim() || rombel.subject,
          gradeLevel: mat.gradeLevel.trim() || rombel.gradeLevel,
          content: mat.content.trim(),
          sourceLabel: sourceText,
          updatedAtLabel: formatArchiveTimestamp(mat.createdAtMs || rombel.materialUpdatedAtMs),
          sources: new Set([sourceText]),
        });
      }
    }
  }

  if (includeAllSavedMaterials) {
    for (const saved of savedMaterials) {
      if (!saved.title.trim() && !saved.content.trim()) continue;
      const key = normalizeMaterialKey(
        saved.title,
        saved.subject,
        saved.gradeLevel,
        saved.content
      );
      const existing = map.get(key);
      if (existing) {
        if (saved.isActive) existing.sources.add('Aktif di Sumber Materi');
      } else {
        const label = saved.isActive ? 'Aktif di Sumber Materi' : 'Tersimpan di Arsip';
        map.set(key, {
          title: saved.title.trim() || 'Materi SD',
          subject: saved.subject.trim() || '-',
          gradeLevel: saved.gradeLevel.trim() || '-',
          content: saved.content.trim(),
          sourceLabel: label,
          updatedAtLabel: formatArchiveTimestamp(saved.updatedAt || saved.createdAt),
          sources: new Set([label]),
        });
      }
    }
  }

  return Array.from(map.values()).map(({ sources, ...row }) => ({
    ...row,
    sourceLabel: Array.from(sources).join(', '),
  }));
}

export function buildArchiveFilename(
  scopeLabel: string,
  ext: ArchiveExportFormat
): string {
  const datePart = new Date().toISOString().slice(0, 10);
  const slug = scopeLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'semua-kelas';
  return `Arsip-Kelas-Saku-${slug}-${datePart}.${ext}`;
}
