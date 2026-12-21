import type {
  MediaAttachment,
  MisconceptionAnalysisResult,
  QuizGenerationResult,
  QuizQuestionType,
  StudentChatMessage,
  StudentErrorLog,
  StudentExamSession,
  StudentExamSubmitResult,
} from '../types/kelasSaku';

import { compressImageFile } from '../utils/imageCompression';

export class KelasSakuApiError extends Error {
  code: string;

  constructor(message: string, code = 'API_ERROR') {
    super(message);
    this.name = 'KelasSakuApiError';
    this.code = code;
  }
}

export async function readFileAsAttachment(file: File): Promise<MediaAttachment> {
  const isImage = file.type.startsWith('image/');
  const maxBytes = isImage ? 15 * 1024 * 1024 : 8 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new KelasSakuApiError(
      isImage
        ? 'Ukuran gambar terlalu besar (maksimal 15 MB). Silakan pilih gambar lain.'
        : 'Ukuran file terlalu besar (maksimal 8 MB). Silakan pilih file yang lebih ringkas.',
      'FILE_TOO_LARGE'
    );
  }

  if (isImage) {
    try {
      const compressed = await compressImageFile(file, {
        maxDimension: 1280,
        maxDataUrlLength: 320_000,
      });
      const safeName =
        compressed.mimeType === 'image/jpeg' && !/\.jpe?g$/i.test(file.name)
          ? `${file.name.replace(/\.[^.]+$/, '') || 'gambar'}.jpg`
          : file.name;
      return {
        name: safeName,
        mimeType: compressed.mimeType,
        data: compressed.base64Data,
        previewUrl: compressed.dataUrl,
      };
    } catch (err) {
      throw new KelasSakuApiError(
        err instanceof Error ? err.message : 'Gagal mengompresi gambar yang dipilih.',
        'IMAGE_COMPRESS_ERROR'
      );
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new KelasSakuApiError('Gagal membaca berkas yang dipilih.', 'READ_ERROR'));
        return;
      }
      const base64Data = result.slice(commaIndex + 1);
      resolve({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        data: base64Data,
        previewUrl: undefined,
      });
    };
    reader.onerror = () => {
      reject(new KelasSakuApiError('Tidak dapat membaca berkas dari perangkat.', 'READ_ERROR'));
    };
    reader.readAsDataURL(file);
  });
}

async function parseApiJson(
  response: Response,
  fallbackError: string
): Promise<Record<string, unknown>> {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new KelasSakuApiError(
      'Endpoint AI (/api) belum merespons dalam format JSON. Pastikan server atau Cloudflare Worker sudah aktif.',
      'NON_JSON_RESPONSE'
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new KelasSakuApiError(fallbackError, 'INVALID_JSON_RESPONSE');
  }

  const record =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : {};

  if (!response.ok) {
    throw new KelasSakuApiError(
      typeof record.error === 'string' ? record.error : fallbackError,
      typeof record.code === 'string' ? record.code : 'REQUEST_FAILED'
    );
  }

  return record;
}

export async function sendStudentSocraticMessage(payload: {
  message: string;
  materiGuru: string;
  materiTitle: string;
  materiAttachment?: MediaAttachment | null;
  studentPhoto?: MediaAttachment | null;
  history: StudentChatMessage[];
  onDelta?: (accumulatedText: string) => void;
}): Promise<{ reply: string; blockedBySafety: boolean }> {
  const requestBody = JSON.stringify({
    message: payload.message,
    materiGuru: payload.materiGuru,
    materiTitle: payload.materiTitle,
    materiAttachment: payload.materiAttachment
      ? {
          mimeType: payload.materiAttachment.mimeType,
          data: payload.materiAttachment.data,
        }
      : undefined,
    studentPhoto: payload.studentPhoto
      ? {
          mimeType: payload.studentPhoto.mimeType,
          data: payload.studentPhoto.data,
        }
      : undefined,
    history: payload.history.slice(-4).map((h) => ({
      role: h.role,
      text: h.text,
    })),
  });

  if (payload.onDelta) {
    try {
      const streamResp = await fetch('/api/siswa/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: requestBody,
      });

      const ct = streamResp.headers.get('content-type') || '';
      if (streamResp.ok && ct.includes('text/event-stream') && streamResp.body) {
        const reader = streamResp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        let blockedBySafety = false;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let splitIdx = buffer.indexOf('\n\n');
          while (splitIdx !== -1) {
            const rawEvent = buffer.slice(0, splitIdx);
            buffer = buffer.slice(splitIdx + 2);

            const dataLine = rawEvent
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (dataLine) {
              try {
                const evt = JSON.parse(dataLine.slice(6)) as {
                  type?: string;
                  text?: string;
                  reply?: string;
                  error?: string;
                  code?: string;
                };
                if (evt.type === 'delta' && evt.text) {
                  accumulated += evt.text;
                  payload.onDelta(accumulated);
                } else if (evt.type === 'safety' && evt.reply) {
                  accumulated = evt.reply;
                  blockedBySafety = true;
                  payload.onDelta(accumulated);
                } else if (evt.type === 'error') {
                  throw new KelasSakuApiError(
                    evt.error || 'Gagal menghubungi Co-Pilot Kelas Saku.',
                    evt.code || 'STREAM_ERROR'
                  );
                }
              } catch (innerErr) {
                if (innerErr instanceof KelasSakuApiError) throw innerErr;
              }
            }

            splitIdx = buffer.indexOf('\n\n');
          }
        }

        const cleanReply = accumulated.trim();
        if (cleanReply) {
          return { reply: cleanReply, blockedBySafety };
        }
      } else if (!streamResp.ok && ct.includes('application/json')) {
        await parseApiJson(streamResp, 'Gagal menghubungi Co-Pilot Kelas Saku.');
      }
    } catch (err) {
      if (err instanceof KelasSakuApiError) throw err;
      // Fallback ke endpoint JSON standar
    }
  }

  const response = await fetch('/api/siswa/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: requestBody,
  });

  const data = await parseApiJson(
    response,
    'Gagal menghubungi Co-Pilot Kelas Saku.'
  );
  const reply = typeof data.reply === 'string' ? data.reply.trim() : '';
  if (!reply) {
    throw new KelasSakuApiError(
      'Respons AI kosong. Silakan kirim ulang pertanyaanmu.',
      'EMPTY_AI_REPLY'
    );
  }

  return {
    reply,
    blockedBySafety: Boolean(data.blockedBySafety),
  };
}

export async function analyzeClassMisconceptions(payload: {
  materiGuru: string;
  materiTitle: string;
  studentLogs: StudentErrorLog[];
}): Promise<MisconceptionAnalysisResult> {
  const response = await fetch('/api/guru/miskonsepsi', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await parseApiJson(
    response,
    'Gagal menganalisis miskonsepsi kelas.'
  );

  return data as unknown as MisconceptionAnalysisResult;
}

export async function generateStructuredQuiz(payload: {
  materiGuru: string;
  materiTitle: string;
  materiAttachment?: MediaAttachment | null;
  questionType: QuizQuestionType;
  totalQuestions: number;
  signal?: AbortSignal;
}): Promise<QuizGenerationResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 32000);

  const forwardAbort = () => controller.abort();
  payload.signal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    const response = await fetch('/api/guru/kuis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        materiGuru: payload.materiGuru,
        materiTitle: payload.materiTitle,
        materiAttachment: payload.materiAttachment
          ? {
              mimeType: payload.materiAttachment.mimeType,
              data: payload.materiAttachment.data,
            }
          : undefined,
        questionType: payload.questionType,
        totalQuestions: payload.totalQuestions,
      }),
    });

    const data = await parseApiJson(
      response,
      'Gagal menyusun kuis bertahap.'
    );

    return data as unknown as QuizGenerationResult;
  } catch (err) {
    if (err instanceof KelasSakuApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (timedOut) {
        throw new KelasSakuApiError(
          'Pembuatan kuis melebihi batas waktu karena layanan AI sedang sibuk. Silakan coba klik Buat Kuis lagi.',
          'REQUEST_TIMEOUT'
        );
      }
      throw new KelasSakuApiError(
        'Pembuatan kuis dibatalkan.',
        'REQUEST_ABORTED'
      );
    }
    throw new KelasSakuApiError(
      'Koneksi terganggu saat membuat kuis. Periksa internet lalu coba lagi.',
      'NETWORK_ERROR'
    );
  } finally {
    globalThis.clearTimeout(timeoutId);
    payload.signal?.removeEventListener('abort', forwardAbort);
  }
}

export async function createExamAssignmentApi(
  idToken: string,
  payload: {
    quizId: string;
    rombelId: string;
    singleAttempt: boolean;
    active: boolean;
  }
): Promise<{ assignment: Record<string, unknown>; updatedExisting?: boolean }> {
  const response = await fetch('/api/guru/assignments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await parseApiJson(response, 'Gagal menerbitkan kuis ke kelas.');
  return data as { assignment: Record<string, unknown>; updatedExisting?: boolean };
}

export async function updateExamAssignmentApi(
  idToken: string,
  assignmentId: string,
  payload: {
    active?: boolean;
    singleAttempt?: boolean;
    syncFromQuiz?: boolean;
  }
): Promise<{
  assignmentId: string;
  active: boolean;
  singleAttempt: boolean;
}> {
  const response = await fetch(
    `/api/guru/assignments/${encodeURIComponent(assignmentId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    }
  );

  const data = await parseApiJson(response, 'Gagal memperbarui status kuis kelas.');
  return data as {
    assignmentId: string;
    active: boolean;
    singleAttempt: boolean;
  };
}

export async function deleteExamAssignmentApi(
  idToken: string,
  assignmentId: string
): Promise<void> {
  const response = await fetch(
    `/api/guru/assignments/${encodeURIComponent(assignmentId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    }
  );

  await parseApiJson(response, 'Gagal menghapus kuis kelas.');
}

export interface SyncedAssignmentSummary {
  assignmentId: string;
  quizTitle: string;
  subject: string;
  gradeLevel: string;
  questionCount: number;
  totalMaxScore: number;
}

export interface SkippedAssignmentDetail {
  assignmentId: string;
  quizId: string;
  quizTitle: string;
  rombelName: string;
  reason:
    | 'INVALID_ID'
    | 'QUIZ_NOT_FOUND'
    | 'QUIZ_READ_FORBIDDEN'
    | 'QUIZ_READ_FAILED'
    | 'QUIZ_EMPTY'
    | 'COMMIT_FAILED';
  detail?: string;
}

type SyncAllResponse = {
  checkedCount: number;
  syncedCount: number;
  skippedCount: number;
  syncedAssignments: SyncedAssignmentSummary[];
  skippedDetails?: SkippedAssignmentDetail[];
};

let syncAllInFlight: Promise<SyncAllResponse> | null = null;
let lastSyncAllResult: SyncAllResponse | null = null;
let lastSyncAllAtMs = 0;
const SYNC_ALL_COOLDOWN_MS = 15000;

export async function syncAllExamAssignmentsApi(
  idToken: string,
  options?: { force?: boolean }
): Promise<SyncAllResponse> {
  const force = Boolean(options?.force);
  if (
    !force &&
    lastSyncAllResult &&
    Date.now() - lastSyncAllAtMs < SYNC_ALL_COOLDOWN_MS
  ) {
    return lastSyncAllResult;
  }
  if (syncAllInFlight) {
    return syncAllInFlight;
  }

  syncAllInFlight = (async () => {
    const response = await fetch('/api/guru/assignments/sync-all', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });

    const data = await parseApiJson(
      response,
      'Gagal menyinkronkan kuis terbit secara otomatis.'
    );
    const typed = data as SyncAllResponse;
    lastSyncAllResult = typed;
    lastSyncAllAtMs = Date.now();
    return typed;
  })().finally(() => {
    syncAllInFlight = null;
  });

  return syncAllInFlight;
}

export async function enterStudentExamApi(payload: {
  assignmentId: string;
  studentName: string;
}): Promise<StudentExamSession> {
  const response = await fetch('/api/ujian/masuk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await parseApiJson(
    response,
    'Gagal memverifikasi kelas dan nama siswa.'
  );
  if (!data.session || typeof data.session !== 'object') {
    throw new KelasSakuApiError(
      'Data sesi ujian tidak valid dari server.',
      'INVALID_EXAM_SESSION'
    );
  }
  return data.session as StudentExamSession;
}

export async function submitStudentExamApi(payload: {
  assignmentId: string;
  studentId: string;
  studentName: string;
  answers: Array<{ questionId: string; answer: string }>;
  exitAttemptCount?: number;
}): Promise<StudentExamSubmitResult> {
  const response = await fetch('/api/ujian/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await parseApiJson(
    response,
    'Gagal mengumpulkan dan menilai jawaban kuis.'
  );
  return data as unknown as StudentExamSubmitResult;
}
