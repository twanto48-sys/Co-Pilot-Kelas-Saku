import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  Type,
  type Part,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

app.use(express.json({ limit: '15mb' }));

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

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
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
        'Kunci API Gemini tidak valid atau tidak memiliki izin. Silakan periksa panel Settings > Secrets.',
    };
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      error:
        'Kuota layanan AI sementara terpenuhi. Silakan tunggu sejenak atau periksa paket kunci API di Settings > Secrets.',
    };
  }
  if (message.includes('NOT_FOUND') || message.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      error:
        'Model AI tidak tersedia untuk kunci API ini. Silakan periksa konfigurasi model atau kunci API.',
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

// Endpoint 1: Mode Siswa (Socratic Chat + Photo of Scratch Work + Strict Safety)
app.post('/api/siswa/chat', async (req, res) => {
  const { message, materiGuru, materiTitle, materiAttachment, studentPhoto, history } =
    (req.body || {}) as {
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
    res.status(400).json({
      code: 'EMPTY_INPUT',
      error: 'Ketik pertanyaan atau unggah foto coretan langkah kerjamu terlebih dahulu.',
    });
    return;
  }

  if (!cleanMateri && !parsedMateriAtt) {
    res.status(400).json({
      code: 'MISSING_MATERI',
      error: '[MATERI_GURU] belum tersedia. Minta guru mengisi materi pelajaran terlebih dahulu.',
    });
    return;
  }

  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      code: 'API_NOT_CONFIGURED',
      error:
        'Layanan AI belum terhubung dengan kunci API. Pastikan GEMINI_API_KEY sudah diatur pada Settings > Secrets.',
    });
    return;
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

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction: STUDENT_SYSTEM_INSTRUCTION,
        safetySettings: STRICT_SAFETY_SETTINGS,
      },
    });

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason === 'SAFETY') {
      res.json({
        reply:
          'Maaf, pesan tersebut tidak dapat diproses oleh filter keamanan belajar kami. Yuk, fokus kembali pada materi pelajaran hari ini atau tanyakan langsung ke gurumu di kelas.',
        blockedBySafety: true,
      });
      return;
    }

    const replyText = (response.text ?? '').trim();
    if (!replyText) {
      res.status(502).json({
        code: 'EMPTY_RESPONSE',
        error: 'Asisten belum menghasilkan respons. Silakan coba kirim ulang pertanyaanmu.',
      });
      return;
    }

    res.json({
      reply: replyText,
      blockedBySafety: false,
    });
  } catch (err) {
    console.error('Error /api/siswa/chat:', err);
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.error });
  }
});

// Endpoint 2: Mode Guru — Analisis Miskonsepsi (Structured Outputs JSON Schema)
app.post('/api/guru/miskonsepsi', async (req, res) => {
  const { materiGuru, materiTitle, studentLogs } = (req.body || {}) as {
    materiGuru?: unknown;
    materiTitle?: unknown;
    studentLogs?: unknown;
  };

  const cleanMateri = typeof materiGuru === 'string' ? materiGuru.trim() : '';
  const cleanTitle = typeof materiTitle === 'string' ? materiTitle.trim() : 'Materi Kelas';

  if (!Array.isArray(studentLogs) || studentLogs.length === 0) {
    res.status(400).json({
      code: 'EMPTY_LOGS',
      error: 'Belum ada log pertanyaan atau kesalahan siswa untuk dianalisis.',
    });
    return;
  }

  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      code: 'API_NOT_CONFIGURED',
      error:
        'Layanan AI belum terhubung dengan kunci API. Pastikan GEMINI_API_KEY sudah diatur pada Settings > Secrets.',
    });
    return;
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

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction: TEACHER_SYSTEM_INSTRUCTION,
        safetySettings: STRICT_SAFETY_SETTINGS,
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

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason === 'SAFETY') {
      res.status(400).json({
        code: 'SAFETY_BLOCKED',
        error:
          'Sebagian catatan log terdeteksi sensitif oleh filter keamanan AI. Silakan rapikan isi log lalu coba lagi.',
      });
      return;
    }

    const parsed = parseJsonResponse<{
      summaryOverview?: unknown;
      patterns?: unknown;
      classAnalogy?: unknown;
    }>(response.text);

    if (!parsed || !Array.isArray(parsed.patterns)) {
      res.status(502).json({
        code: 'INVALID_AI_RESPONSE',
        error: 'Respons analisis miskonsepsi belum lengkap. Silakan coba klik analisis ulang.',
      });
      return;
    }

    res.json(parsed);
  } catch (err) {
    console.error('Error /api/guru/miskonsepsi:', err);
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.error });
  }
});

// Endpoint 3: Mode Guru — Pembuatan Kuis Bertahap (Structured Outputs JSON Schema)
app.post('/api/guru/kuis', async (req, res) => {
  const {
    materiGuru,
    materiTitle,
    materiAttachment,
    questionType,
    countPerDifficulty,
    totalQuestions,
  } = (req.body || {}) as {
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
    res.status(400).json({
      code: 'MISSING_MATERI',
      error: 'Isi teks [MATERI_GURU] atau unggah PDF/foto catatan materi terlebih dahulu.',
    });
    return;
  }

  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      code: 'API_NOT_CONFIGURED',
      error:
        'Layanan AI belum terhubung dengan kunci API. Pastikan GEMINI_API_KEY sudah diatur pada Settings > Secrets.',
    });
    return;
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

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction: TEACHER_SYSTEM_INSTRUCTION,
        safetySettings: STRICT_SAFETY_SETTINGS,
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

    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason === 'SAFETY') {
      res.status(400).json({
        code: 'SAFETY_BLOCKED',
        error:
          'Sebagian materi terdeteksi oleh filter keamanan AI saat menyusun kuis. Silakan sesuaikan teks materi lalu coba lagi.',
      });
      return;
    }

    const parsed = parseJsonResponse<{
      quizTitle?: unknown;
      questions?: unknown;
    }>(response.text);

    if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
      res.status(502).json({
        code: 'INVALID_AI_RESPONSE',
        error: 'Kuis belum berhasil dibuat oleh AI. Silakan coba klik Buat Kuis lagi.',
      });
      return;
    }

    res.json(parsed);
  } catch (err) {
    console.error('Error /api/guru/kuis:', err);
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.error });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: !disableHmr,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Co-Pilot Kelas Saku berjalan pada http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
