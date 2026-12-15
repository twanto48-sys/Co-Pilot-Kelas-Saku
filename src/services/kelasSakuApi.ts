import type {
  MediaAttachment,
  MisconceptionAnalysisResult,
  QuizGenerationResult,
  QuizQuestionType,
  StudentChatMessage,
  StudentErrorLog,
} from '../types/kelasSaku';

export class KelasSakuApiError extends Error {
  code: string;

  constructor(message: string, code = 'API_ERROR') {
    super(message);
    this.name = 'KelasSakuApiError';
    this.code = code;
  }
}

export async function readFileAsAttachment(file: File): Promise<MediaAttachment> {
  const maxBytes = 8 * 1024 * 1024; // 8 MB
  if (file.size > maxBytes) {
    throw new KelasSakuApiError(
      'Ukuran file terlalu besar (maksimal 8 MB). Silakan pilih file yang lebih ringkas.',
      'FILE_TOO_LARGE'
    );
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
        previewUrl: file.type.startsWith('image/') ? result : undefined,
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
      'Endpoint AI (/api) belum merespons dalam format JSON. Pastikan Cloudflare Worker dan GEMINI_API_KEY sudah aktif.',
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
}): Promise<{ reply: string; blockedBySafety: boolean }> {
  const response = await fetch('/api/siswa/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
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
      history: payload.history.map((h) => ({
        role: h.role,
        text: h.text,
      })),
    }),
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
}): Promise<QuizGenerationResult> {
  const response = await fetch('/api/guru/kuis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
}
