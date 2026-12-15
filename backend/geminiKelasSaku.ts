import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
  Type,
  type Part,
} from '@google/genai';

export interface BackendEnv {
  GEMINI_API_KEY?: unknown;
  API_key?: unknown;
  API_KEY?: unknown;
  GOOGLE_API_KEY?: unknown;
  GOOGLE_GENERATIVE_AI_API_KEY?: unknown;
  GEMINI_KEY?: unknown;
  VITE_GEMINI_API_KEY?: unknown;
  VITE_API_KEY?: unknown;
  GEMINI_MODEL?: unknown;
  [key: string]: unknown;
}

export interface ApiHandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const DEFAULT_MODEL_NAME = 'gemini-4-hydrogen';
const FALLBACK_MODELS = ['gemini-3.5-flash-lite'];
const FAST_FREE_FLASH_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

const STRICT_SAFETY_SETTINGS = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
];

const STUDENT_SYSTEM_INSTRUCTION = `Kamu adalah "Co-Pilot Kelas Saku", asisten belajar ramah untuk siswa Indonesia.
Gunakan Bahasa Indonesia yang jelas, suportif, dan sesuai usia sekolah.

ATURAN WAJIB:
1. SUMBER MATERI: Jawab pertanyaan HANYA berdasarkan [MATERI_GURU] yang diberikan dalam konteks. Jika siswa bertanya di luar topik tersebut, arahkan kembali dengan sopan ke materi hari ini dan sarankan untuk menanyakannya ke guru di kelas.
2. METODE SOCRATIC (ANTI-CONTEK): Jangan pernah langsung memberikan jawaban akhir dari soal PR/tugas atau foto coretan siswa. Berikan:
   - Apresiasi singkat pada bagian yang sudah benar (jika siswa mengirim foto/langkah kerja).
   - Identifikasi 1 kesalahan konsep utama (jika ada).
   - 1 petunjuk langkah berikutnya (hint) dan 1 pertanyaan pancingan ringan.
3. FORMAT LAYAR HP: Gunakan paragraf pendek (maksimal 3 kalimat), poin-poin ringkas, dan cetak tebal untuk kata kunci agar mudah dibaca di layar ponsel kecil.
4. PENUTUP: Selalu akhiri dengan ajakan singkat untuk mencoba langkah berikutnya.`;

const TEACHER_SYSTEM_INSTRUCTION = `Kamu adalah asisten pedagogi untuk guru di aplikasi "Co-Pilot Kelas Saku".
Tugasmu membantu guru menghemat waktu persiapan dan memetakan pemahaman kelas.

ATURAN WAJIB:
1. ANALISIS MISKONSEPSI: Saat diberikan log pertanyaan dan kesalahan siswa, rangkum maksimal 3 pola kesalahan konsep paling umum secara objektif dan ringkas, beserta 1 saran penjelasan ulang (analogi sederhana) untuk dibahas di kelas.
2. PEMBUATAN KUIS: Saat diminta membuat soal dari [MATERI_GURU], hasilkan soal pilihan ganda atau isian singkat dengan tingkat kesulitan bertahap (Mudah, Sedang, Tantangan), lengkap dengan kunci jawaban dan pembahasan singkat 1 kalimat.
3. OUTPUT TERSTRUKTUR: Jika diminta menghasilkan data kuis atau rekap kelas, keluarkan HANYA dalam format JSON valid sesuai skema yang diminta tanpa teks pembuka atau penutup tambahan.`;

const PRIORITY_API_KEY_NAMES = [
  'gemini_api_key',
  'google_gemini_api_key',
  'google_api_key',
  'google_generative_ai_api_key',
  'gemini_key',
  'api_key',
  'vite_gemini_api_key',
  'vite_api_key',
];

const PLACEHOLDER_API_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'YOUR_API_KEY',
  'MY_API_KEY',
]);

export function cleanSecretString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const unquoted = trimmed.replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!unquoted || PLACEHOLDER_API_KEYS.has(unquoted)) {
    return null;
  }
  return unquoted;
}

function getProcessEnvSafe(): Record<string, unknown> {
  try {
    const proc = (
      globalThis as { process?: { env?: Record<string, unknown> } }
    ).process;
    if (proc && proc.env && typeof proc.env === 'object') {
      return proc.env;
    }
  } catch {
    // Ignore environments where process.env is unavailable
  }
  return {};
}

export async function resolveWorkerEnv(
  rawEnv: Record<string, unknown> | undefined
): Promise<BackendEnv> {
  const merged: Record<string, unknown> = {
    ...getProcessEnvSafe(),
    ...(rawEnv || {}),
  };

  if (rawEnv) {
    const entries = Object.entries(rawEnv);
    for (const [key, value] of entries) {
      if (
        value &&
        typeof value === 'object' &&
        'get' in value &&
        typeof (value as { get?: unknown }).get === 'function'
      ) {
        try {
          const resolved = await (
            value as { get: () => Promise<unknown> }
          ).get();
          if (typeof resolved === 'string') {
            merged[key] = resolved;
          }
        } catch {
          // Ignore binding read errors
        }
      }
    }
  }

  return merged as BackendEnv;
}

export function resolveApiKeyWithSource(env: BackendEnv): {
  apiKey: string | null;
  source: string | null;
} {
  const combined: Record<string, unknown> = {
    ...getProcessEnvSafe(),
    ...(env || {}),
  };

  const lowerLookup = new Map<string, { originalKey: string; value: string }>();
  for (const [originalKey, rawVal] of Object.entries(combined)) {
    const cleaned = cleanSecretString(rawVal);
    if (!cleaned) continue;
    const lower = originalKey.toLowerCase();
    if (!lowerLookup.has(lower)) {
      lowerLookup.set(lower, { originalKey, value: cleaned });
    }
  }

  for (const candidate of PRIORITY_API_KEY_NAMES) {
    const hit = lowerLookup.get(candidate);
    if (hit) {
      return { apiKey: hit.value, source: hit.originalKey };
    }
  }

  for (const [lower, hit] of lowerLookup.entries()) {
    if (
      (lower.includes('gemini') || (lower.includes('api') && lower.includes('key'))) &&
      hit.value.startsWith('AIza')
    ) {
      return { apiKey: hit.value, source: hit.originalKey };
    }
  }

  return { apiKey: null, source: null };
}

export function resolveApiKey(env: BackendEnv): string | null {
  return resolveApiKeyWithSource(env).apiKey;
}

function getAiClient(env: BackendEnv): GoogleGenAI | null {
  const apiKey = resolveApiKey(env);
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getModelCandidates(env: BackendEnv): string[] {
  const configuredModel = cleanSecretString(env.GEMINI_MODEL);
  if (configuredModel) {
    return [configuredModel];
  }
  return [DEFAULT_MODEL_NAME, ...FALLBACK_MODELS];
}

function isModelNotFoundError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return (
    message.includes('NOT_FOUND') ||
    message.includes('404') ||
    message.toLowerCase().includes('is not found for api version')
  );
}

function isModelUnavailableError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    status === 503 ||
    message.includes('503') ||
    message.includes('UNAVAILABLE') ||
    message.toLowerCase().includes('high demand')
  );
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    status === 429 ||
    message.includes('429') ||
    message.includes('RESOURCE_EXHAUSTED')
  );
}

function getFastFlashThinkingConfig(
  model: string
): { thinkingLevel: ThinkingLevel } | undefined {
  if (model.startsWith('gemini-4-')) {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  return undefined;
}

async function generateWithModelFallback<T>(
  env: BackendEnv,
  runner: (model: string) => Promise<T>
): Promise<T> {
  const models = getModelCandidates(env);
  let lastError: unknown;

  for (let i = 0; i < models.length; i += 1) {
    try {
      return await runner(models[i]);
    } catch (err) {
      lastError = err;
      const hasMoreCandidates = i < models.length - 1;
      if (
        hasMoreCandidates &&
        (isModelNotFoundError(err) || isModelUnavailableError(err))
      ) {
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

async function generateWithFastFreeFlash<T>(
  runner: (model: string) => Promise<T>
): Promise<T> {
  let lastError: unknown;
  const maxAttempts = 2;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    for (let i = 0; i < FAST_FREE_FLASH_MODELS.length; i += 1) {
      try {
        return await runner(FAST_FREE_FLASH_MODELS[i]);
      } catch (err) {
        lastError = err;
        const canRetryModel =
          isModelNotFoundError(err) ||
          isModelUnavailableError(err) ||
          isQuotaOrRateLimitError(err);

        if (!canRetryModel) {
          throw err;
        }
      }
    }

    if (attempt < maxAttempts - 1 && isModelUnavailableError(lastError)) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    } else {
      break;
    }
  }

  throw lastError;
}

function mapGeminiError(err: unknown): { status: number; code: string; error: string } {
  const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
  if (
    message.includes('API_KEY_INVALID') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('403')
  ) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      error:
        'Kunci API Gemini tidak valid atau tidak memiliki izin. Silakan periksa konfigurasi GEMINI_API_KEY pada pengaturan environment/secrets.',
    };
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      error:
        'Kuota layanan AI sementara terpenuhi. Silakan tunggu sejenak atau periksa kuota kunci API Gemini Anda.',
    };
  }
  if (isModelNotFoundError(err)) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      error:
        'Model AI tidak tersedia untuk kunci API ini. Silakan periksa konfigurasi model atau kunci API Gemini.',
    };
  }
  if (isModelUnavailableError(err)) {
    return {
      status: 503,
      code: 'MODEL_UNAVAILABLE',
      error:
        'Layanan Gemini sedang mengalami lonjakan permintaan sementara. Silakan coba kirim ulang beberapa saat lagi.',
    };
  }
  return {
    status: 500,
    code: 'AI_REQUEST_FAILED',
    error: 'Terjadi kendala saat memproses permintaan AI. Silakan coba lagi.',
  };
}

function parseJsonResponse<T>(rawText: string | undefined): T | null {
  if (!rawText || !rawText.trim()) return null;
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

interface AttachmentPayload {
  mimeType?: unknown;
  data?: unknown;
}

function parseAttachment(att: unknown): { mimeType: string; data: string } | null {
  if (!att || typeof att !== 'object') return null;
  const { mimeType, data } = att as AttachmentPayload;
  if (typeof mimeType !== 'string' || typeof data !== 'string' || !data.trim()) {
    return null;
  }
  return { mimeType, data };
}

export function handleHealthCheck(env: BackendEnv, runtime: string): ApiHandlerResult {
  const { apiKey, source } = resolveApiKeyWithSource(env);
  const geminiConfigured = Boolean(apiKey);
  const activeModel = cleanSecretString(env.GEMINI_MODEL) || DEFAULT_MODEL_NAME;
  return {
    status: 200,
    body: {
      ok: true,
      runtime,
      geminiConfigured,
      keySource: source,
      model: activeModel,
    },
  };
}

// Endpoint 1: Mode Siswa (Socratic Chat + Photo of Scratch Work + Strict Safety)
export async function handleStudentChat(
  body: unknown,
  env: BackendEnv
): Promise<ApiHandlerResult> {
  const { message, materiGuru, materiTitle, materiAttachment, studentPhoto, history } =
    (body && typeof body === 'object' ? body : {}) as {
      message?: unknown;
      materiGuru?: unknown;
      materiTitle?: unknown;
      materiAttachment?: unknown;
      studentPhoto?: unknown;
      history?: unknown;
    };

  const cleanMessage = typeof message === 'string' ? message.trim() : '';
  const cleanMateri = typeof materiGuru === 'string' ? materiGuru.trim() : '';
  const cleanTitle = typeof materiTitle === 'string' ? materiTitle.trim() : 'Materi Hari Ini';
  const parsedStudentPhoto = parseAttachment(studentPhoto);
  const parsedMateriAtt = parseAttachment(materiAttachment);

  if (!cleanMessage && !parsedStudentPhoto) {
    return {
      status: 400,
      body: {
        code: 'EMPTY_INPUT',
        error: 'Ketik pertanyaan atau unggah foto coretan langkah kerjamu terlebih dahulu.',
      },
    };
  }

  if (!cleanMateri && !parsedMateriAtt) {
    return {
      status: 400,
      body: {
        code: 'MISSING_MATERI',
        error: '[MATERI_GURU] belum tersedia. Minta guru mengisi materi pelajaran terlebih dahulu.',
      },
    };
  }

  const ai = getAiClient(env);
  if (!ai) {
    return {
      status: 503,
      body: {
        code: 'API_NOT_CONFIGURED',
        error:
          'Layanan AI belum terhubung dengan kunci API. Pastikan variabel rahasia GEMINI_API_KEY (atau API_key) sudah diatur pada server atau dashboard Cloudflare Workers.',
      },
    };
  }

  try {
    const parts: Part[] = [];

    parts.push({
      text: `[MATERI_GURU — Judul: ${cleanTitle}]\n${cleanMateri || '(Lihat lampiran dokumen materi guru)'}\n[AKHIR MATERI_GURU]`,
    });

    if (parsedMateriAtt) {
      parts.push({
        inlineData: {
          mimeType: parsedMateriAtt.mimeType,
          data: parsedMateriAtt.data,
        },
      });
    }

    if (Array.isArray(history) && history.length > 0) {
      const recentHistory = history
        .slice(-6)
        .map((h) => {
          if (!h || typeof h !== 'object') return null;
          const role = (h as { role?: unknown }).role === 'model' ? 'Asisten' : 'Siswa';
          const text = (h as { text?: unknown }).text;
          if (typeof text !== 'string' || !text.trim()) return null;
          return `${role}: ${text.trim()}`;
        })
        .filter(Boolean)
        .join('\n');

      if (recentHistory) {
        parts.push({
          text: `Riwayat percakapan sebelumnya:\n${recentHistory}`,
        });
      }
    }

    if (parsedStudentPhoto) {
      parts.push({
        text: 'Siswa melampirkan foto coretan/langkah kerjanya berikut ini. Periksa dengan cermat, beri apresiasi pada bagian yang benar, identifikasi 1 kesalahan konsep jika ada, lalu beri 1 petunjuk dan 1 pertanyaan pancingan tanpa memberi jawaban akhir:',
      });
      parts.push({
        inlineData: {
          mimeType: parsedStudentPhoto.mimeType,
          data: parsedStudentPhoto.data,
        },
      });
    }

    parts.push({
      text: `Pertanyaan/catatan siswa saat ini:\n${cleanMessage || 'Tolong periksa foto coretan langkah kerja saya ini ya.'}`,
    });

    const response = await generateWithModelFallback(env, (model) =>
      ai.models.generateContent({
        model,
        contents: { parts },
        config: {
          systemInstruction: STUDENT_SYSTEM_INSTRUCTION,
          safetySettings: STRICT_SAFETY_SETTINGS,
        },
      })
    );

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason === 'SAFETY') {
      return {
        status: 200,
        body: {
          reply:
            'Maaf, pesan tersebut tidak dapat diproses oleh filter keamanan belajar kami. Yuk, fokus kembali pada materi pelajaran hari ini atau tanyakan langsung ke gurumu di kelas.',
          blockedBySafety: true,
        },
      };
    }

    const replyText = (response.text ?? '').trim();
    if (!replyText) {
      return {
        status: 502,
        body: {
          code: 'EMPTY_RESPONSE',
          error: 'Asisten belum menghasilkan respons. Silakan coba kirim ulang pertanyaanmu.',
        },
      };
    }

    return {
      status: 200,
      body: {
        reply: replyText,
        blockedBySafety: false,
      },
    };
  } catch (err) {
    console.error('Error /api/siswa/chat:', err);
    const mapped = mapGeminiError(err);
    return {
      status: mapped.status,
      body: { code: mapped.code, error: mapped.error },
    };
  }
}

// Endpoint 2: Mode Guru — Analisis Miskonsepsi (Structured Outputs JSON Schema)
export async function handleMisconceptionAnalysis(
  body: unknown,
  env: BackendEnv
): Promise<ApiHandlerResult> {
  const { materiGuru, materiTitle, studentLogs } =
    (body && typeof body === 'object' ? body : {}) as {
      materiGuru?: unknown;
      materiTitle?: unknown;
      studentLogs?: unknown;
    };

  const cleanMateri = typeof materiGuru === 'string' ? materiGuru.trim() : '';
  const cleanTitle = typeof materiTitle === 'string' ? materiTitle.trim() : 'Materi Kelas';

  if (!Array.isArray(studentLogs) || studentLogs.length === 0) {
    return {
      status: 400,
      body: {
        code: 'EMPTY_LOGS',
        error: 'Belum ada log pertanyaan atau kesalahan siswa untuk dianalisis.',
      },
    };
  }

  const ai = getAiClient(env);
  if (!ai) {
    return {
      status: 503,
      body: {
        code: 'API_NOT_CONFIGURED',
        error:
          'Layanan AI belum terhubung dengan kunci API. Pastikan variabel rahasia GEMINI_API_KEY (atau API_key) sudah diatur pada server atau dashboard Cloudflare Workers.',
      },
    };
  }

  try {
    const formattedLogs = studentLogs
      .map((log, idx) => {
        if (!log || typeof log !== 'object') return null;
        const l = log as {
          studentName?: unknown;
          question?: unknown;
          studentAttempt?: unknown;
          errorNote?: unknown;
        };
        const name = typeof l.studentName === 'string' ? l.studentName : `Siswa ${idx + 1}`;
        const q = typeof l.question === 'string' ? l.question : '';
        const attempt = typeof l.studentAttempt === 'string' ? l.studentAttempt : '';
        const note = typeof l.errorNote === 'string' ? l.errorNote : '';
        return `${idx + 1}. ${name}\n   Pertanyaan/Soal: ${q}\n   Langkah/Jawaban Siswa: ${attempt || '-'}\n   Catatan Kesalahan: ${note || '-'}`;
      })
      .filter(Boolean)
      .join('\n');

    const prompt = [
      `[MATERI_GURU — ${cleanTitle}]`,
      cleanMateri || '(Sesuai konteks log kelas)',
      '',
      'Log Pertanyaan & Kesalahan Siswa:',
      formattedLogs,
      '',
      'Analisislah log di atas. Rangkum maksimal 3 pola kesalahan konsep paling umum secara objektif dan ringkas, serta berikan 1 saran penjelasan ulang menggunakan analogi sederhana untuk dibahas guru di kelas.',
    ].join('\n');

    const response = await generateWithFastFreeFlash((model) => {
      const thinkingConfig = getFastFlashThinkingConfig(model);
      return ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: TEACHER_SYSTEM_INSTRUCTION,
          safetySettings: STRICT_SAFETY_SETTINGS,
          ...(thinkingConfig ? { thinkingConfig } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summaryOverview: {
                type: Type.STRING,
                description: 'Ringkasan objektif 1-2 kalimat mengenai kondisi pemahaman kelas.',
              },
              patterns: {
                type: Type.ARRAY,
                description: 'Maksimal 3 pola kesalahan konsep paling umum.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: {
                      type: Type.STRING,
                      description: 'Nama singkat pola miskonsepsi.',
                    },
                    frequencyNote: {
                      type: Type.STRING,
                      description: 'Keterangan cakupan/frekuensi (misal: Ditemukan pada 3 catatan siswa).',
                    },
                    description: {
                      type: Type.STRING,
                      description: 'Penjelasan objektif dan ringkas mengenai letak kekeliruan konsep.',
                    },
                    exampleError: {
                      type: Type.STRING,
                      description: 'Contoh singkat kekeliruan dari log siswa.',
                    },
                  },
                  required: ['title', 'frequencyNote', 'description', 'exampleError'],
                },
              },
              classAnalogy: {
                type: Type.OBJECT,
                description: '1 saran penjelasan ulang dengan analogi sederhana untuk kelas.',
                properties: {
                  title: {
                    type: Type.STRING,
                    description: 'Judul analogi sederhana.',
                  },
                  explanation: {
                    type: Type.STRING,
                    description: 'Narasi analogi sederhana yang mudah dicerna siswa.',
                  },
                  classroomTip: {
                    type: Type.STRING,
                    description: 'Langkah praktis 1 kalimat untuk guru saat membahasnya di kelas.',
                  },
                },
                required: ['title', 'explanation', 'classroomTip'],
              },
            },
            required: ['summaryOverview', 'patterns', 'classAnalogy'],
          },
        },
      });
    });

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason === 'SAFETY') {
      return {
        status: 400,
        body: {
          code: 'SAFETY_BLOCKED',
          error:
            'Sebagian catatan log terdeteksi sensitif oleh filter keamanan AI. Silakan rapikan isi log lalu coba lagi.',
        },
      };
    }

    const parsed = parseJsonResponse<{
      summaryOverview?: unknown;
      patterns?: unknown;
      classAnalogy?: unknown;
    }>(response.text);

    if (!parsed || !Array.isArray(parsed.patterns)) {
      return {
        status: 502,
        body: {
          code: 'INVALID_AI_RESPONSE',
          error: 'Respons analisis miskonsepsi belum lengkap. Silakan coba klik analisis ulang.',
        },
      };
    }

    return {
      status: 200,
      body: parsed as Record<string, unknown>,
    };
  } catch (err) {
    console.error('Error /api/guru/miskonsepsi:', err);
    const mapped = mapGeminiError(err);
    return {
      status: mapped.status,
      body: { code: mapped.code, error: mapped.error },
    };
  }
}

// Endpoint 3: Mode Guru — Pembuatan Kuis Bertahap (Structured Outputs JSON Schema)
export async function handleQuizGeneration(
  body: unknown,
  env: BackendEnv
): Promise<ApiHandlerResult> {
  const {
    materiGuru,
    materiTitle,
    materiAttachment,
    questionType,
    countPerDifficulty,
    totalQuestions,
  } = (body && typeof body === 'object' ? body : {}) as {
    materiGuru?: unknown;
    materiTitle?: unknown;
    materiAttachment?: unknown;
    questionType?: unknown;
    countPerDifficulty?: unknown;
    totalQuestions?: unknown;
  };

  const cleanMateri = typeof materiGuru === 'string' ? materiGuru.trim() : '';
  const cleanTitle = typeof materiTitle === 'string' ? materiTitle.trim() : 'Materi Kelas';
  const parsedAtt = parseAttachment(materiAttachment);
  const cleanType =
    questionType === 'Pilihan Ganda' ||
    questionType === 'Isian Singkat' ||
    questionType === 'Campuran'
      ? questionType
      : 'Pilihan Ganda';

  const resolvedTotal =
    typeof totalQuestions === 'number' &&
    (totalQuestions === 3 || totalQuestions === 6 || totalQuestions === 10)
      ? totalQuestions
      : typeof countPerDifficulty === 'number' && countPerDifficulty === 2
      ? 6
      : 3;

  const difficultyBreakdown =
    resolvedTotal === 10
      ? { total: 10, easy: 3, medium: 4, hard: 3 }
      : resolvedTotal === 6
      ? { total: 6, easy: 2, medium: 2, hard: 2 }
      : { total: 3, easy: 1, medium: 1, hard: 1 };

  if (!cleanMateri && !parsedAtt) {
    return {
      status: 400,
      body: {
        code: 'MISSING_MATERI',
        error: 'Isi teks [MATERI_GURU] atau unggah PDF/foto catatan materi terlebih dahulu.',
      },
    };
  }

  const ai = getAiClient(env);
  if (!ai) {
    return {
      status: 503,
      body: {
        code: 'API_NOT_CONFIGURED',
        error:
          'Layanan AI belum terhubung dengan kunci API. Pastikan variabel rahasia GEMINI_API_KEY (atau API_key) sudah diatur pada server atau dashboard Cloudflare Workers.',
      },
    };
  }

  try {
    const parts: Part[] = [];
    parts.push({
      text: [
        `[MATERI_GURU — Judul: ${cleanTitle}]`,
        cleanMateri || '(Gunakan isi dokumen/gambar terlampir sebagai sumber utama materi)',
        '[AKHIR MATERI_GURU]',
        '',
        `Buat kuis SD Kurikulum Merdeka dari [MATERI_GURU] di atas dengan total TEPAT ${difficultyBreakdown.total} soal bernomor urut 1 sampai ${difficultyBreakdown.total}: ${difficultyBreakdown.easy} soal tingkat kesulitan Mudah, ${difficultyBreakdown.medium} soal Sedang, dan ${difficultyBreakdown.hard} soal Tantangan.`,
        `Bentuk soal yang diminta: ${cleanType}.`,
        'Aturan opsi:',
        '- Jika tipe soal adalah "Pilihan Ganda", isi array options dengan tepat 4 opsi berawalan A., B., C., D.',
        '- Jika tipe soal adalah "Isian Singkat", isi array options dengan array kosong [].',
        '- Sertakan kunci jawaban yang jelas dan pembahasan singkat tepat 1 kalimat untuk setiap soal.',
      ].join('\n'),
    });

    if (parsedAtt) {
      parts.push({
        inlineData: {
          mimeType: parsedAtt.mimeType,
          data: parsedAtt.data,
        },
      });
    }

    const response = await generateWithFastFreeFlash((model) => {
      const thinkingConfig = getFastFlashThinkingConfig(model);
      return ai.models.generateContent({
        model,
        contents: { parts },
        config: {
          systemInstruction: TEACHER_SYSTEM_INSTRUCTION,
          safetySettings: STRICT_SAFETY_SETTINGS,
          ...(thinkingConfig ? { thinkingConfig } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              quizTitle: {
                type: Type.STRING,
                description: 'Judul kuis ringkas sesuai materi.',
              },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    number: {
                      type: Type.INTEGER,
                      description: 'Nomor urut soal mulai dari 1.',
                    },
                    difficulty: {
                      type: Type.STRING,
                      description: 'Tingkat kesulitan: Mudah, Sedang, atau Tantangan.',
                    },
                    type: {
                      type: Type.STRING,
                      description: 'Tipe soal: Pilihan Ganda atau Isian Singkat.',
                    },
                    question: {
                      type: Type.STRING,
                      description: 'Teks soal dalam Bahasa Indonesia yang jelas.',
                    },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: 'Empat pilihan jawaban A-D jika Pilihan Ganda, atau [] jika Isian Singkat.',
                    },
                    answerKey: {
                      type: Type.STRING,
                      description: 'Kunci jawaban yang tepat.',
                    },
                    explanation: {
                      type: Type.STRING,
                      description: 'Pembahasan singkat tepat 1 kalimat.',
                    },
                  },
                  required: [
                    'number',
                    'difficulty',
                    'type',
                    'question',
                    'options',
                    'answerKey',
                    'explanation',
                  ],
                },
              },
            },
            required: ['quizTitle', 'questions'],
          },
        },
      });
    });

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason === 'SAFETY') {
      return {
        status: 400,
        body: {
          code: 'SAFETY_BLOCKED',
          error:
            'Sebagian materi terdeteksi oleh filter keamanan AI saat menyusun kuis. Silakan sesuaikan teks materi lalu coba lagi.',
        },
      };
    }

    const parsed = parseJsonResponse<{
      quizTitle?: unknown;
      questions?: unknown;
    }>(response.text);

    if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
      return {
        status: 502,
        body: {
          code: 'INVALID_AI_RESPONSE',
          error: 'Kuis belum berhasil dibuat oleh AI. Silakan coba klik Buat Kuis lagi.',
        },
      };
    }

    return {
      status: 200,
      body: parsed as Record<string, unknown>,
    };
  } catch (err) {
    console.error('Error /api/guru/kuis:', err);
    const mapped = mapGeminiError(err);
    return {
      status: mapped.status,
      body: { code: mapped.code, error: mapped.error },
    };
  }
}
