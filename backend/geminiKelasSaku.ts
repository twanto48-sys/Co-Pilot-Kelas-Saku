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

const DEFAULT_MODEL_NAME = 'gemini-3.5-flash-lite';
const FAST_FREE_FLASH_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
const STUDENT_FAST_FREE_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
const QUIZ_FAST_FREE_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];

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

const STUDENT_SYSTEM_INSTRUCTION = `Kamu adalah "Co-Pilot Kelas Saku", pendamping belajar ramah untuk siswa SD Indonesia.
Gunakan Bahasa Indonesia yang jelas, ringan, suportif, dan mudah dipahami anak SD.

ATURAN WAJIB:
1. SUMBER MATERI: Jawab pertanyaan HANYA berdasarkan [MATERI_GURU] yang diberikan. Jika siswa bertanya di luar topik tersebut, arahkan kembali dengan sopan ke materi hari ini dan sarankan menanyakannya ke guru di kelas.
2. METODE SOCRATIC (ANTI-CONTEK): Jangan pernah langsung memberi jawaban akhir PR/soal. Berikan:
   - Apresiasi singkat pada langkah yang sudah benar (jika ada).
   - Identifikasi 1 kekeliruan konsep utama (jika ada).
   - 1 petunjuk langkah berikutnya (hint) dan 1 pertanyaan pancingan ringan.
3. FORMAT LAYAR HP & NOTASI SD: Gunakan paragraf sangat pendek (maksimal 2-3 kalimat), poin ringkas, dan cetak tebal untuk kata kunci. Tulis pecahan/operasi matematika dengan simbol biasa seperti 3/4 × 2/5 (JANGAN gunakan kode LaTeX seperti $...$ atau \\frac).
4. PENUTUP: Akhiri dengan ajakan singkat untuk mencoba langkah berikutnya.`;

const TEACHER_SYSTEM_INSTRUCTION = `Kamu adalah asisten pedagogi untuk guru di aplikasi "Co-Pilot Kelas Saku".
Tugasmu membantu guru menghemat waktu persiapan dan memetakan pemahaman kelas.

ATURAN WAJIB:
1. ANALISIS MISKONSEPSI: Saat diberikan log pertanyaan dan kesalahan siswa, rangkum maksimal 3 pola kesalahan konsep paling umum secara objektif dan ringkas, beserta 1 saran penjelasan ulang (analogi sederhana) untuk dibahas di kelas.
2. PEMBUATAN KUIS: Saat diminta membuat soal dari [MATERI_GURU], hasilkan soal pilihan ganda atau isian singkat dengan tingkat kesulitan bertahap (Mudah, Sedang, Tantangan), lengkap dengan kunci jawaban dan pembahasan singkat 1 kalimat.
3. OUTPUT TERSTRUKTUR: Jika diminta menghasilkan data kuis atau rekap kelas, keluarkan HANYA dalam format JSON valid sesuai skema yang diminta tanpa teks pembuka atau penutup tambahan.`;

const QUIZ_SYSTEM_INSTRUCTION = `Kamu pembuat soal kuis SD Kurikulum Merdeka. Buat soal singkat, jelas untuk anak SD, kunci akurat, dan pembahasan maksimal 15 kata. Keluarkan JSON valid sesuai skema tanpa teks tambahan.`;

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

export function resolveAllApiKeys(
  env: BackendEnv
): Array<{ apiKey: string; source: string }> {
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

  const seenKeys = new Set<string>();
  const results: Array<{ apiKey: string; source: string }> = [];
  const pushHit = (hit: { originalKey: string; value: string }) => {
    if (seenKeys.has(hit.value)) return;
    seenKeys.add(hit.value);
    results.push({ apiKey: hit.value, source: hit.originalKey });
  };

  for (const candidate of PRIORITY_API_KEY_NAMES) {
    const hit = lowerLookup.get(candidate);
    if (hit) pushHit(hit);
  }

  const numberedKeys = Array.from(lowerLookup.entries())
    .filter(
      ([lower, hit]) =>
        (lower.includes('gemini') || (lower.includes('api') && lower.includes('key'))) &&
        hit.value.startsWith('AIza')
    )
    .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));

  for (const [, hit] of numberedKeys) {
    pushHit(hit);
  }

  return results;
}

export function resolveApiKey(env: BackendEnv): string | null {
  return resolveApiKeyWithSource(env).apiKey;
}

function createAiClientForKey(apiKey: string, timeoutMs = 15000): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getAiClient(env: BackendEnv, timeoutMs = 15000): GoogleGenAI | null {
  const apiKey = resolveApiKey(env);
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isFlashOrLiteModel(modelName: string): boolean {
  const lower = modelName.toLowerCase();
  return lower.includes('flash') || lower.includes('hydrogen') || lower.includes('lite');
}

function getFastFlashModelCandidates(env?: BackendEnv, strictFlashOnly = false): string[] {
  const configuredModel = env ? cleanSecretString(env.GEMINI_MODEL) : null;
  if (configuredModel && (!strictFlashOnly || isFlashOrLiteModel(configuredModel))) {
    return Array.from(new Set([configuredModel, ...FAST_FREE_FLASH_MODELS]));
  }
  return FAST_FREE_FLASH_MODELS;
}

function getStudentChatModelCandidates(env?: BackendEnv): string[] {
  const configuredModel = env ? cleanSecretString(env.GEMINI_MODEL) : null;
  if (configuredModel && configuredModel.toLowerCase().includes('lite')) {
    return Array.from(new Set([configuredModel, ...STUDENT_FAST_FREE_MODELS]));
  }
  return STUDENT_FAST_FREE_MODELS;
}

function getQuizModelCandidates(env?: BackendEnv): string[] {
  const configuredModel = env ? cleanSecretString(env.GEMINI_MODEL) : null;
  if (configuredModel && configuredModel.toLowerCase().includes('lite')) {
    return Array.from(new Set([configuredModel, ...QUIZ_FAST_FREE_MODELS]));
  }
  return QUIZ_FAST_FREE_MODELS;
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
  const lower = message.toLowerCase();
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    status === 429 ||
    message.includes('429') ||
    message.includes('RESOURCE_EXHAUSTED') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  );
}

function isTransientInternalError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  const lower = message.toLowerCase();
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    status === 500 ||
    status === 502 ||
    status === 504 ||
    message.includes('INTERNAL') ||
    message.includes('DEADLINE_EXCEEDED') ||
    lower.includes('fetch failed') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset')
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

async function generateWithFastFreeFlash<T>(
  runner: (model: string) => Promise<T>,
  env?: BackendEnv,
  strictFlashOnly = false,
  customModels?: string[],
  timeBudgetMs = 24000
): Promise<T> {
  const models = customModels || getFastFlashModelCandidates(env, strictFlashOnly);
  let lastError: unknown;
  const maxAttempts = 2;
  const deadline = Date.now() + timeBudgetMs;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    for (let i = 0; i < models.length; i += 1) {
      if (Date.now() > deadline && lastError) {
        throw lastError;
      }
      try {
        return await runner(models[i]);
      } catch (err) {
        lastError = err;
        const canRetryModel =
          isModelNotFoundError(err) ||
          isModelUnavailableError(err) ||
          isQuotaOrRateLimitError(err) ||
          isTransientInternalError(err);

        if (!canRetryModel) {
          throw err;
        }
      }
    }

    if (
      attempt < maxAttempts - 1 &&
      Date.now() + 800 < deadline &&
      (isModelUnavailableError(lastError) ||
        isQuotaOrRateLimitError(lastError) ||
        isTransientInternalError(lastError))
    ) {
      await new Promise((resolve) => setTimeout(resolve, 250));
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
        'Layanan Gemini sedang mengalami lonjakan permintaan sementara. Mohon tunggu sebentar lalu coba klik Buat Kuis lagi.',
    };
  }
  if (
    isTransientInternalError(err) ||
    message.toLowerCase().includes('timeout') ||
    message.toLowerCase().includes('aborted')
  ) {
    return {
      status: 504,
      code: 'REQUEST_TIMEOUT',
      error:
        'Layanan Gemini sedang sibuk dan membutuhkan waktu lebih lama dari biasanya. Mohon tunggu sebentar lalu coba lagi.',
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

function buildStudentChatParts(body: unknown): {
  errorResult?: ApiHandlerResult;
  parts?: Part[];
} {
  const { message, materiGuru, materiTitle, materiAttachment, studentPhoto, history } =
    (body && typeof body === 'object' ? body : {}) as {
      message?: unknown;
      materiGuru?: unknown;
      materiTitle?: unknown;
      materiAttachment?: unknown;
      studentPhoto?: unknown;
      history?: unknown;
    };

  const cleanMessage = typeof message === 'string' ? message.trim().slice(0, 1200) : '';
  const rawMateri = typeof materiGuru === 'string' ? materiGuru.trim() : '';
  const cleanMateri =
    rawMateri.length > 4500 ? `${rawMateri.slice(0, 4500)}\n...(ringkas)` : rawMateri;
  const cleanTitle = typeof materiTitle === 'string' ? materiTitle.trim() : 'Materi Hari Ini';
  const parsedStudentPhoto = parseAttachment(studentPhoto);
  const parsedMateriAtt = parseAttachment(materiAttachment);

  if (!cleanMessage && !parsedStudentPhoto) {
    return {
      errorResult: {
        status: 400,
        body: {
          code: 'EMPTY_INPUT',
          error: 'Ketik pertanyaan atau langkah kerjamu terlebih dahulu.',
        },
      },
    };
  }

  if (!cleanMateri && !parsedMateriAtt) {
    return {
      errorResult: {
        status: 400,
        body: {
          code: 'MISSING_MATERI',
          error: '[MATERI_GURU] belum tersedia. Minta guru mengisi materi pelajaran terlebih dahulu.',
        },
      },
    };
  }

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
      .slice(-4)
      .map((h) => {
        if (!h || typeof h !== 'object') return null;
        const role = (h as { role?: unknown }).role === 'model' ? 'Asisten' : 'Siswa';
        const text = (h as { text?: unknown }).text;
        if (typeof text !== 'string' || !text.trim()) return null;
        const compact = text.trim();
        return `${role}: ${compact.length > 400 ? `${compact.slice(0, 400)}...` : compact}`;
      })
      .filter(Boolean)
      .join('\n');

    if (recentHistory) {
      parts.push({
        text: `Riwayat singkat sebelumnya:\n${recentHistory}`,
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

  return { parts };
}

// Endpoint 1: Mode Siswa (Flash Lite Cepat & Ringan + Auto Fallback Flash)
export async function handleStudentChat(
  body: unknown,
  env: BackendEnv
): Promise<ApiHandlerResult> {
  const prepared = buildStudentChatParts(body);
  if (prepared.errorResult || !prepared.parts) {
    return prepared.errorResult!;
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
    const parts = prepared.parts;
    const studentModels = getStudentChatModelCandidates(env);
    const response = await generateWithFastFreeFlash(
      (model) => {
        const thinkingConfig = getFastFlashThinkingConfig(model);
        return ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            systemInstruction: STUDENT_SYSTEM_INSTRUCTION,
            safetySettings: STRICT_SAFETY_SETTINGS,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
      },
      env,
      true,
      studentModels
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

// Endpoint 1B: Mode Siswa Streaming SSE (Flash Lite super cepat, respons tampil real-time)
export async function createStudentChatSseStream(
  body: unknown,
  env: BackendEnv
): Promise<{
  status: number;
  stream?: ReadableStream<Uint8Array>;
  errorBody?: Record<string, unknown>;
}> {
  const prepared = buildStudentChatParts(body);
  if (prepared.errorResult || !prepared.parts) {
    return {
      status: prepared.errorResult?.status || 400,
      errorBody: prepared.errorResult?.body,
    };
  }

  const ai = getAiClient(env);
  if (!ai) {
    return {
      status: 503,
      errorBody: {
        code: 'API_NOT_CONFIGURED',
        error:
          'Layanan AI belum terhubung dengan kunci API. Pastikan variabel rahasia GEMINI_API_KEY (atau API_key) sudah diatur pada server atau dashboard Cloudflare Workers.',
      },
    };
  }

  const parts = prepared.parts;
  const studentModels = getStudentChatModelCandidates(env);
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let streamClosed = false;
      const sendEvent = (payload: Record<string, unknown>) => {
        if (streamClosed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          streamClosed = true;
        }
      };

      let lastError: unknown = null;
      let emittedAnyText = false;
      let finishedCleanly = false;

      for (let attempt = 0; attempt < 2 && !finishedCleanly; attempt += 1) {
        for (let i = 0; i < studentModels.length && !finishedCleanly; i += 1) {
          const model = studentModels[i];
          const thinkingConfig = getFastFlashThinkingConfig(model);
          try {
            const responseStream = await ai.models.generateContentStream({
              model,
              contents: { parts },
              config: {
                systemInstruction: STUDENT_SYSTEM_INSTRUCTION,
                safetySettings: STRICT_SAFETY_SETTINGS,
                ...(thinkingConfig ? { thinkingConfig } : {}),
              },
            });

            for await (const chunk of responseStream) {
              const finishReason = chunk.candidates?.[0]?.finishReason;
              if (finishReason === 'SAFETY') {
                sendEvent({
                  type: 'safety',
                  reply:
                    'Maaf, pesan tersebut tidak dapat diproses oleh filter keamanan belajar kami. Yuk, fokus kembali pada materi pelajaran hari ini atau tanyakan langsung ke gurumu di kelas.',
                });
                finishedCleanly = true;
                break;
              }
              const delta = chunk.text ?? '';
              if (delta) {
                emittedAnyText = true;
                sendEvent({ type: 'delta', text: delta });
              }
            }

            if (!finishedCleanly) {
              if (emittedAnyText) {
                sendEvent({ type: 'done' });
                finishedCleanly = true;
              } else {
                lastError = new Error('EMPTY_RESPONSE');
              }
            }
          } catch (err) {
            lastError = err;
            if (emittedAnyText) {
              // Sudah mengirim sebagian teks, akhiri dengan aman
              sendEvent({ type: 'done' });
              finishedCleanly = true;
              break;
            }
            const canRetry =
              isModelNotFoundError(err) ||
              isModelUnavailableError(err) ||
              isQuotaOrRateLimitError(err) ||
              isTransientInternalError(err);
            if (!canRetry) {
              break;
            }
          }
        }

        if (
          !finishedCleanly &&
          attempt === 0 &&
          (isModelUnavailableError(lastError) ||
            isQuotaOrRateLimitError(lastError) ||
            isTransientInternalError(lastError))
        ) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        } else if (!finishedCleanly) {
          break;
        }
      }

      if (!finishedCleanly) {
        const mapped = mapGeminiError(lastError);
        sendEvent({
          type: 'error',
          code: mapped.code,
          error: mapped.error,
        });
      }

      try {
        controller.close();
      } catch {
        // Stream sudah ditutup oleh klien
      }
    },
    cancel() {
      // Klien menutup atau membatalkan stream
    },
  });

  return { status: 200, stream };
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
    }, env, true);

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

  const rawMateri = typeof materiGuru === 'string' ? materiGuru.trim() : '';
  const cleanMateri =
    rawMateri.length > 3500 ? `${rawMateri.slice(0, 3500)}\n...(ringkas)` : rawMateri;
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
    (totalQuestions === 3 ||
      totalQuestions === 5 ||
      totalQuestions === 10 ||
      totalQuestions === 15)
      ? totalQuestions
      : typeof countPerDifficulty === 'number' && countPerDifficulty === 2
      ? 5
      : 3;

  const difficultyBreakdown =
    resolvedTotal === 15
      ? { total: 15, easy: 5, medium: 5, hard: 5 }
      : resolvedTotal === 10
      ? { total: 10, easy: 3, medium: 4, hard: 3 }
      : resolvedTotal === 5
      ? { total: 5, easy: 2, medium: 2, hard: 1 }
      : { total: 3, easy: 1, medium: 1, hard: 1 };

  if (!cleanMateri && !parsedAtt) {
    return {
      status: 400,
      body: {
        code: 'MISSING_MATERI',
        error: 'Isi teks [MATERI_GURU] terlebih dahulu sebelum membuat kuis.',
      },
    };
  }

  const ai = getAiClient(env, resolvedTotal === 15 ? 16000 : 11000);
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
        `Materi (${cleanTitle}):`,
        cleanMateri || '(Lihat lampiran)',
        '',
        `Buat TEPAT ${difficultyBreakdown.total} soal (${difficultyBreakdown.easy} Mudah, ${difficultyBreakdown.medium} Sedang, ${difficultyBreakdown.hard} Tantangan) bertipe ${cleanType}.`,
        'Aturan: Pilihan Ganda = tepat 4 opsi berawalan A., B., C., D.; Isian Singkat = options []. Pembahasan maksimal 12 kata.',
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

    const quizModels = getQuizModelCandidates(env);
    const maxOutputTokens =
      resolvedTotal === 15
        ? 4400
        : resolvedTotal === 10
        ? 3200
        : resolvedTotal === 5
        ? 1900
        : 1400;
    const response = await generateWithFastFreeFlash(
      (model) => {
        const thinkingConfig = getFastFlashThinkingConfig(model);
        const isGemini4 = model.startsWith('gemini-4-');
        return ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            systemInstruction: QUIZ_SYSTEM_INSTRUCTION,
            safetySettings: STRICT_SAFETY_SETTINGS,
            ...(!isGemini4 ? { temperature: 0.3 } : {}),
            maxOutputTokens,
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
      },
      env,
      true,
      quizModels,
      resolvedTotal === 15 ? 26000 : 18000
    );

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

    const validQuestions = parsed.questions
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => {
        const rawType = item.type === 'Isian Singkat' ? 'Isian Singkat' : 'Pilihan Ganda';
        const rawDiff =
          item.difficulty === 'Mudah' ||
          item.difficulty === 'Sedang' ||
          item.difficulty === 'Tantangan'
            ? item.difficulty
            : 'Sedang';
        const rawOptions = Array.isArray(item.options)
          ? item.options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0).slice(0, 4)
          : [];
        return {
          number: idx + 1,
          difficulty: rawDiff,
          type: rawType,
          question: typeof item.question === 'string' ? item.question.trim() : '',
          options: rawType === 'Isian Singkat' ? [] : rawOptions,
          answerKey: typeof item.answerKey === 'string' ? item.answerKey.trim() : '',
          explanation: typeof item.explanation === 'string' ? item.explanation.trim() : '',
        };
      })
      .filter((q) => q.question.length > 0);

    if (validQuestions.length === 0) {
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
      body: {
        quizTitle:
          typeof parsed.quizTitle === 'string' && parsed.quizTitle.trim()
            ? parsed.quizTitle.trim()
            : `Kuis ${cleanTitle}`,
        questions: validQuestions,
      },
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

const TKA_CACHE_TTL_MS = 30 * 60 * 1000;
const TKA_CACHE_MAX_ENTRIES = 100;
const TKA_COOLDOWN_MS = 60 * 1000;

const tkaGenCache = new Map<
  string,
  {
    expiresAt: number;
    questions: Array<Record<string, unknown>>;
    modelUsed: string;
    quotaMode: 'hemat' | 'standar';
  }
>();
const tkaKeyCooldowns = new Map<string, number>();

function normalizeTkaCacheKey(parts: {
  subject: string;
  topic: string;
  count: number;
  difficulty: string;
  allowedTypes: string[];
  quotaMode: string;
}): string {
  return [
    parts.quotaMode,
    parts.subject.toLowerCase().trim(),
    parts.topic.toLowerCase().replace(/\s+/g, ' ').trim(),
    String(parts.count),
    parts.difficulty,
    [...parts.allowedTypes].sort().join(','),
  ].join('|');
}

function setTkaCacheEntry(
  key: string,
  value: {
    questions: Array<Record<string, unknown>>;
    modelUsed: string;
    quotaMode: 'hemat' | 'standar';
  }
): void {
  if (tkaGenCache.size >= TKA_CACHE_MAX_ENTRIES) {
    const oldestKey = tkaGenCache.keys().next().value;
    if (oldestKey) tkaGenCache.delete(oldestKey);
  }
  tkaGenCache.set(key, {
    ...value,
    expiresAt: Date.now() + TKA_CACHE_TTL_MS,
  });
}

function normalizeAiTkaKey(
  tipe: 'pg' | 'pg_kompleks' | 'benar_salah' | 'isian_singkat',
  rawKey: unknown,
  opsi: string[]
): string {
  const cleaned = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (tipe === 'pg') {
    const letter = cleaned.match(/^([A-D])\b/i)?.[1]?.toUpperCase();
    if (letter) return letter;
    return 'A';
  }
  if (tipe === 'pg_kompleks') {
    const letters = Array.from(
      new Set(
        cleaned
          .toUpperCase()
          .split(/[^A-D]+/)
          .filter((ch) => /^[A-D]$/.test(ch))
      )
    ).sort();
    return letters.length > 0 ? letters.join(',') : 'A,B';
  }
  if (tipe === 'benar_salah') {
    return /^s/i.test(cleaned) ? 'Salah' : 'Benar';
  }
  if (cleaned) return cleaned.slice(0, 200);
  return opsi[0] ? opsi[0].slice(0, 200) : '';
}

function ensureFourLabeledOptions(rawOpsi: string[]): string[] {
  const labels = ['A', 'B', 'C', 'D'];
  return rawOpsi.slice(0, 4).map((opt, idx) => {
    const trimmed = opt.trim();
    if (/^[A-D]\s*[.):\-]/i.test(trimmed)) return trimmed;
    return `${labels[idx]}. ${trimmed}`;
  });
}

export async function handleTkaQuestionGeneration(
  body: unknown,
  env: BackendEnv
): Promise<ApiHandlerResult> {
  const apiKeys = resolveAllApiKeys(env);
  if (apiKeys.length === 0) {
    return {
      status: 503,
      body: {
        code: 'API_NOT_CONFIGURED',
        error:
          'Layanan AI belum terhubung dengan kunci API. Pastikan variabel GEMINI_API_KEY sudah diatur pada server atau Cloudflare Workers.',
      },
    };
  }

  const input = (body && typeof body === 'object' ? body : {}) as {
    topic?: unknown;
    subject?: unknown;
    count?: unknown;
    difficulty?: unknown;
    questionTypes?: unknown;
    quotaMode?: unknown;
  };

  const topic = typeof input.topic === 'string' ? input.topic.trim().slice(0, 400) : '';
  const subject =
    typeof input.subject === 'string' && input.subject.trim()
      ? input.subject.trim().slice(0, 80)
      : 'Matematika';
  const rawCount = Number(input.count);
  const count = Number.isFinite(rawCount)
    ? Math.max(1, Math.min(15, Math.round(rawCount)))
    : 5;
  const difficulty =
    input.difficulty === 'Mudah' ||
    input.difficulty === 'Sedang' ||
    input.difficulty === 'Tantangan'
      ? input.difficulty
      : 'Sedang';
  const quotaMode: 'hemat' | 'standar' =
    input.quotaMode === 'standar' ? 'standar' : 'hemat';
  const requestedTypes = Array.isArray(input.questionTypes)
    ? input.questionTypes.filter(
        (t): t is string =>
          typeof t === 'string' &&
          ['pg', 'pg_kompleks', 'benar_salah', 'isian_singkat'].includes(t)
      )
    : ['pg', 'pg_kompleks', 'benar_salah', 'isian_singkat'];
  const allowedTypes =
    requestedTypes.length > 0
      ? requestedTypes
      : ['pg', 'pg_kompleks', 'benar_salah', 'isian_singkat'];

  if (topic.length < 3) {
    return {
      status: 400,
      body: {
        code: 'INVALID_TOPIC',
        error: 'Isi topik atau materi minimal 3 karakter sebelum membuat soal AI.',
      },
    };
  }

  // Hemat kuota 100%: cek cache untuk parameter identik (0 token API)
  const cacheKey = normalizeTkaCacheKey({
    subject,
    topic,
    count,
    difficulty,
    allowedTypes,
    quotaMode,
  });
  const cached = tkaGenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    const freshQuestions = cached.questions.map((q, idx) => ({
      ...q,
      id: `tka-${Date.now()}-${idx + 1}`,
    }));
    return {
      status: 200,
      body: {
        subject,
        topic,
        difficulty,
        quotaMode: cached.quotaMode,
        modelUsed: cached.modelUsed,
        cacheHit: true,
        questions: freshQuestions,
      },
    };
  }

  const isSingleType = allowedTypes.length === 1;
  const singleTypeLabelMap: Record<string, string> = {
    pg: 'Pilihan Ganda (4 opsi A-D, 1 jawaban benar)',
    pg_kompleks: 'Pilihan Ganda Kompleks (4 opsi A-D, 2-3 jawaban benar dipisah koma)',
    benar_salah: 'Benar / Salah (opsi ["Benar","Salah"], kunci "Benar" atau "Salah")',
    isian_singkat: 'Isian Singkat (opsi [], kunci jawaban singkat tegas)',
  };
  const typeInstructionHemat = isSingleType
    ? `SEMUA ${count} soal WAJIB bertipe "${allowedTypes[0]}" (${singleTypeLabelMap[allowedTypes[0]]}). Jangan campur tipe lain.`
    : `Gabungan & variasi merata dari tipe: ${allowedTypes.join('/')}.`;
  const typeInstructionStandar = isSingleType
    ? `SEMUA tepat ${count} butir soal WAJIB bertipe "${allowedTypes[0]}" (${singleTypeLabelMap[allowedTypes[0]]}). Dilarang menghasilkan tipe soal lain.`
    : `Distribusikan secara seimbang dan bervariasi dari gabungan tipe soal berikut: ${allowedTypes.join(', ')}.`;

  const isHemat = quotaMode === 'hemat';
  const promptText = isHemat
    ? `Buat ${count} soal TKA/US Kelas 6 SD (Kurikulum Merdeka). Mapel: ${subject}. Topik: ${topic}. Level: ${difficulty}.
Tipe wajib: ${typeInstructionHemat}
Aturan wajib akurat:
- kompetensi: indikator singkat.
- stimulus: konteks ringkas 1-2 kalimat tanpa LaTeX.
- pertanyaan: jelas, tepat konsep, 1 jawaban pasti.
- opsi: pg & pg_kompleks=4 opsi "A. ..." s.d. "D. ..."; benar_salah=["Benar","Salah"]; isian_singkat=[].
- kunci: pg="A"|"B"|"C"|"D"; pg_kompleks="A,C" (2-3 benar); benar_salah="Benar"|"Salah"; isian_singkat=jawaban singkat (sinonim dipisah "|").
- bobot: 10 (atau 5-20).
- pembahasan: 1 kalimat padat & akurat.`
    : `Buat tepat ${count} butir soal Simulasi Ujian / Tes Kemampuan Akademik (TKA) untuk Kelas 6 SD (Kurikulum Merdeka) dalam Bahasa Indonesia.
Mata Pelajaran: ${subject}
Topik: ${topic}
Tingkat Kesulitan Dominan: ${difficulty}
Jenis soal: ${typeInstructionStandar}

Aturan akurasi setiap butir soal:
- "kompetensi": indikator kompetensi singkat (contoh: "Menyelesaikan masalah pecahan senilai").
- "stimulus": konteks bacaan singkat, data tabel teks, atau cerita soal (2-3 kalimat jelas tanpa kode LaTeX).
- "pertanyaan": pertanyaan jelas untuk siswa kelas 6 SD dan selaras dengan kunci jawaban.
- "tipe": ${isSingleType ? `WAJIB "${allowedTypes[0]}"` : 'salah satu dari "pg", "pg_kompleks", "benar_salah", "isian_singkat"'}.
- "opsi": pg & pg_kompleks wajib 4 opsi berlabel "A. ...", "B. ...", "C. ...", "D. ..."; benar_salah wajib ["Benar", "Salah"]; isian_singkat wajib [].
- "kunci": pg huruf tunggal A-D; pg_kompleks huruf dipisah koma contoh "A,C"; benar_salah "Benar"|"Salah"; isian_singkat jawaban singkat tepat ("|" untuk sinonim).
- "bobot": angka bulat 5 sampai 20 (umumnya 10).
- "pembahasan": penjelasan langkah penyelesaian ramah anak SD (1-2 kalimat akurat).`;

  const models = getQuizModelCandidates(env);
  let lastError: unknown;
  let attempts = 0;
  const nowMs = Date.now();

  for (const { apiKey, source } of apiKeys) {
    const ai = createAiClientForKey(apiKey, 25000);
    for (const model of models) {
      const cooldownKey = `${source}:${model}`;
      const cooldownUntil = tkaKeyCooldowns.get(cooldownKey) || 0;
      if (cooldownUntil > nowMs) {
        continue;
      }

      attempts += 1;
      try {
        const isGemini4 = model.startsWith('gemini-4');
        const response = await ai.models.generateContent({
          model,
          contents: promptText,
          config: {
            systemInstruction: isHemat
              ? 'Penyusun soal Kelas 6 SD akurat. Keluarkan JSON sesuai schema, verifikasi hitung/fakta sebelum menjawab.'
              : 'Kamu penyusun soal TKA dan Simulasi Ujian Kelas 6 SD yang akurat, edukatif, dan bebas bias. Pastikan kunci jawaban benar secara konsep dan keluarkan hanya JSON valid sesuai schema.',
            safetySettings: STRICT_SAFETY_SETTINGS,
            ...(!isGemini4 ? { temperature: isHemat ? 0.2 : 0.3 } : {}),
            maxOutputTokens: isHemat
              ? Math.min(4200, Math.max(900, count * 290))
              : Math.min(6000, Math.max(1600, count * 420)),
            responseMimeType: 'application/json',
            // Schema ramping tanpa field duplikat (id & mapel diisi server -> hemat token output!)
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      kompetensi: { type: Type.STRING },
                      stimulus: { type: Type.STRING },
                      pertanyaan: { type: Type.STRING },
                      tipe: { type: Type.STRING },
                      opsi: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      kunci: { type: Type.STRING },
                      bobot: { type: Type.INTEGER },
                      pembahasan: { type: Type.STRING },
                    },
                    required: [
                      'kompetensi',
                      'stimulus',
                      'pertanyaan',
                      'tipe',
                      'opsi',
                      'kunci',
                      'bobot',
                      'pembahasan',
                    ],
                  },
                },
              },
              required: ['questions'],
            },
          },
        });

        const parsed = parseJsonResponse<{ questions?: unknown }>(response.text);
        if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
          throw new Error('INVALID_AI_TKA_RESPONSE');
        }

        const normalized = parsed.questions
          .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
          .map((item, idx) => {
            const rawType = String(item.tipe || allowedTypes[0] || 'pg');
            const parsedType: 'pg' | 'pg_kompleks' | 'benar_salah' | 'isian_singkat' =
              rawType === 'pg_kompleks' ||
              rawType === 'benar_salah' ||
              rawType === 'isian_singkat' ||
              rawType === 'pg'
                ? rawType
                : 'pg';
            const tipe: 'pg' | 'pg_kompleks' | 'benar_salah' | 'isian_singkat' = isSingleType
              ? (allowedTypes[0] as 'pg' | 'pg_kompleks' | 'benar_salah' | 'isian_singkat')
              : allowedTypes.includes(parsedType)
              ? parsedType
              : (allowedTypes[idx % allowedTypes.length] as
                  | 'pg'
                  | 'pg_kompleks'
                  | 'benar_salah'
                  | 'isian_singkat');
            const rawOpsi = Array.isArray(item.opsi)
              ? item.opsi.filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
              : [];
            const opsi =
              tipe === 'benar_salah'
                ? ['Benar', 'Salah']
                : tipe === 'isian_singkat'
                ? []
                : ensureFourLabeledOptions(rawOpsi);
            const rawBobot = Number(item.bobot);
            const bobot =
              Number.isFinite(rawBobot) && rawBobot >= 1 && rawBobot <= 100
                ? Math.round(rawBobot)
                : 10;
            const kunci = normalizeAiTkaKey(tipe, item.kunci, opsi);
            return {
              id: `tka-${Date.now()}-${idx + 1}`,
              mapel: subject,
              kompetensi:
                typeof item.kompetensi === 'string' && item.kompetensi.trim()
                  ? item.kompetensi.trim().slice(0, 160)
                  : topic,
              stimulus:
                typeof item.stimulus === 'string' ? item.stimulus.trim().slice(0, 1200) : '',
              pertanyaan:
                typeof item.pertanyaan === 'string' ? item.pertanyaan.trim().slice(0, 1000) : '',
              tipe,
              opsi,
              kunci,
              bobot,
              pembahasan:
                typeof item.pembahasan === 'string' ? item.pembahasan.trim().slice(0, 600) : '',
              tingkatKesulitan: difficulty,
            };
          })
          .filter(
            (q) =>
              q.pertanyaan.length > 0 &&
              q.kunci.length > 0 &&
              (q.tipe === 'isian_singkat' ||
                q.tipe === 'benar_salah' ||
                q.opsi.length >= 2)
          );

        if (normalized.length === 0) {
          throw new Error('EMPTY_AI_TKA_QUESTIONS');
        }

        setTkaCacheEntry(cacheKey, {
          questions: normalized,
          modelUsed: model,
          quotaMode,
        });

        return {
          status: 200,
          body: {
            subject,
            topic,
            difficulty,
            quotaMode,
            modelUsed: model,
            cacheHit: false,
            questions: normalized,
          },
        };
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (isQuotaOrRateLimitError(err)) {
          tkaKeyCooldowns.set(cooldownKey, Date.now() + TKA_COOLDOWN_MS);
        }
        console.warn(`[TKA AI] Percobaan gagal (key=${source}, model=${model}):`, msg);
        continue;
      }
    }
  }

  console.error(`Error /api/guru/tka/generate after ${attempts} attempts:`, lastError);
  const mapped = mapGeminiError(lastError);
  if (mapped.status === 429 && apiKeys.length > 0) {
    return {
      status: 429,
      body: {
        code: mapped.code,
        error: `Kuota gratis sementara habis pada ${apiKeys.length} API key yang tersedia. Tunggu ~1 menit lalu coba lagi, atau gunakan Mode Hemat Kuota dengan jumlah soal lebih sedikit (mis. 3–5 soal per sekali generate).`,
      },
    };
  }
  return {
    status: mapped.status,
    body: { code: mapped.code, error: mapped.error },
  };
}


