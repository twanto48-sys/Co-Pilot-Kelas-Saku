import type { StudentExamSession } from '../types/kelasSaku';

const DRAFT_KEY_PREFIX = 'ks_exam_draft_v1:';
const PENDING_SUBMISSIONS_KEY = 'ks_pending_exam_submissions_v1';
export const PENDING_SYNC_EVENT = 'ks:pending-exam-sync';

export interface SavedExamDraft {
  rombelId: string;
  studentNameNormalized: string;
  session: StudentExamSession;
  answersByQuestionId: Record<string, string>;
  deadlineMs: number | null;
  quizExitCount: number;
  updatedAt: number;
}

export interface PendingExamSubmission {
  id: string;
  assignmentId: string;
  studentId: string;
  studentName: string;
  quizTitle: string;
  rombelName: string;
  answers: Array<{ questionId: string; answer: string }>;
  exitAttemptCount: number;
  queuedAt: number;
}

function normalizeNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function buildDraftStorageKey(rombelId: string, studentName: string): string {
  return `${DRAFT_KEY_PREFIX}${rombelId}:${normalizeNameKey(studentName)}`;
}

function emitPendingSyncEvent(
  status: 'queued' | 'syncing' | 'synced' | 'error',
  count: number,
  message?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(PENDING_SYNC_EVENT, {
        detail: { status, count, message },
      })
    );
  } catch {
    // Abaikan jika event gagal dikirim
  }
}

export function saveExamDraft(
  rombelId: string,
  studentName: string,
  draft: Omit<SavedExamDraft, 'rombelId' | 'studentNameNormalized' | 'updatedAt'>
): void {
  if (typeof window === 'undefined' || !rombelId || !studentName.trim()) return;
  try {
    const payload: SavedExamDraft = {
      rombelId,
      studentNameNormalized: normalizeNameKey(studentName),
      session: draft.session,
      answersByQuestionId: draft.answersByQuestionId,
      deadlineMs: draft.deadlineMs,
      quizExitCount: draft.quizExitCount,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(
      buildDraftStorageKey(rombelId, studentName),
      JSON.stringify(payload)
    );
  } catch {
    // Abaikan jika storage penuh / dibatasi browser
  }
}

export function loadExamDraft(
  rombelId: string,
  studentName: string
): SavedExamDraft | null {
  if (typeof window === 'undefined' || !rombelId || !studentName.trim()) return null;
  try {
    const raw = window.localStorage.getItem(
      buildDraftStorageKey(rombelId, studentName)
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedExamDraft>;
    if (
      !parsed ||
      !parsed.session ||
      !Array.isArray(parsed.session.questions) ||
      parsed.session.questions.length === 0
    ) {
      return null;
    }
    // Kedaluwarsa draf otomatis setelah 12 jam
    if (typeof parsed.updatedAt === 'number' && Date.now() - parsed.updatedAt > 12 * 60 * 60 * 1000) {
      clearExamDraft(rombelId, studentName);
      return null;
    }
    return {
      rombelId,
      studentNameNormalized: normalizeNameKey(studentName),
      session: parsed.session,
      answersByQuestionId:
        parsed.answersByQuestionId && typeof parsed.answersByQuestionId === 'object'
          ? parsed.answersByQuestionId
          : {},
      deadlineMs: typeof parsed.deadlineMs === 'number' ? parsed.deadlineMs : null,
      quizExitCount:
        typeof parsed.quizExitCount === 'number' && parsed.quizExitCount >= 0
          ? parsed.quizExitCount
          : 0,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearExamDraft(rombelId: string, studentName: string): void {
  if (typeof window === 'undefined' || !rombelId || !studentName.trim()) return;
  try {
    window.localStorage.removeItem(buildDraftStorageKey(rombelId, studentName));
  } catch {
    // Abaikan
  }
}

export function listPendingSubmissions(): PendingExamSubmission[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_SUBMISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingExamSubmission[]) : [];
  } catch {
    return [];
  }
}

function writePendingSubmissions(items: PendingExamSubmission[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(PENDING_SUBMISSIONS_KEY);
    } else {
      window.localStorage.setItem(PENDING_SUBMISSIONS_KEY, JSON.stringify(items));
    }
  } catch {
    // Abaikan jika storage penuh
  }
}

export function enqueuePendingSubmission(
  entry: Omit<PendingExamSubmission, 'id' | 'queuedAt'>
): PendingExamSubmission {
  const existing = listPendingSubmissions();
  const id = `${entry.assignmentId}:${entry.studentId}`;
  const item: PendingExamSubmission = {
    ...entry,
    id,
    queuedAt: Date.now(),
  };
  const next = [...existing.filter((x) => x.id !== id), item];
  writePendingSubmissions(next);
  emitPendingSyncEvent('queued', next.length);
  return item;
}

export function removePendingSubmission(id: string): void {
  const existing = listPendingSubmissions();
  const next = existing.filter((x) => x.id !== id);
  writePendingSubmissions(next);
}

export function isLikelyNetworkOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!error) return false;
  if (error instanceof TypeError) return true;
  const code =
    typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  if (code === 'NETWORK_ERROR' || code === 'REQUEST_TIMEOUT') return true;
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('offline') ||
    msg.includes('koneksi')
  );
}

let flushInFlight = false;

export async function flushPendingExamSubmissions(
  submitFn: (payload: {
    assignmentId: string;
    studentId: string;
    studentName: string;
    answers: Array<{ questionId: string; answer: string }>;
    exitAttemptCount?: number;
  }) => Promise<unknown>
): Promise<{ syncedCount: number; remainingCount: number }> {
  if (typeof window === 'undefined') return { syncedCount: 0, remainingCount: 0 };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { syncedCount: 0, remainingCount: listPendingSubmissions().length };
  }
  if (flushInFlight) {
    return { syncedCount: 0, remainingCount: listPendingSubmissions().length };
  }

  const queue = listPendingSubmissions();
  if (queue.length === 0) return { syncedCount: 0, remainingCount: 0 };

  flushInFlight = true;
  emitPendingSyncEvent('syncing', queue.length);
  let syncedCount = 0;
  const remaining: PendingExamSubmission[] = [];

  try {
    for (const item of queue) {
      try {
        await submitFn({
          assignmentId: item.assignmentId,
          studentId: item.studentId,
          studentName: item.studentName,
          answers: item.answers,
          exitAttemptCount: item.exitAttemptCount,
        });
        syncedCount += 1;
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        // Jika sudah terkumpul di server sebelumnya, anggap selesai & bersihkan dari antrean
        if (code === 'ALREADY_SUBMITTED' || code === 'CONFLICT') {
          syncedCount += 1;
          continue;
        }
        // Jangan ulangi selamanya jika ditolak permanen oleh server (4xx validasi/akses)
        if (
          code === 'INVALID_SUBMIT_PAYLOAD' ||
          code === 'ASSIGNMENT_NOT_FOUND' ||
          code === 'STUDENT_NOT_REGISTERED' ||
          code === 'STUDENT_MISMATCH'
        ) {
          continue;
        }
        // Jika kesalahan jaringan sementara atau 5xx/429, pertahankan di antrean
        if (isLikelyNetworkOfflineError(err)) {
          remaining.push(item);
        } else {
          remaining.push(item);
        }
      }
    }

    writePendingSubmissions(remaining);
    if (syncedCount > 0 && remaining.length === 0) {
      emitPendingSyncEvent(
        'synced',
        0,
        `${syncedCount} jawaban kuis yang tertunda berhasil terkirim ke guru.`
      );
    } else if (remaining.length > 0) {
      emitPendingSyncEvent('error', remaining.length);
    }
    return { syncedCount, remainingCount: remaining.length };
  } finally {
    flushInFlight = false;
  }
}
