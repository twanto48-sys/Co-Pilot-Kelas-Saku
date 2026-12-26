import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createStudentChatSseStream,
  handleHealthCheck,
  handleMisconceptionAnalysis,
  handleQuizGeneration,
  handleStudentChat,
  handleTkaQuestionGeneration,
  type BackendEnv,
} from './backend/geminiKelasSaku.ts';
import {
  handleCreateExamAssignment,
  handleDeleteExamAssignment,
  handleStudentEnterExam,
  handleStudentSubmitExam,
  handleSyncAllExamAssignments,
  handleUpdateExamAssignment,
  type ExamEnv,
} from './backend/examService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

function getNodeEnv(): BackendEnv & ExamEnv {
  return { ...process.env } as BackendEnv & ExamEnv;
}

app.get('/api/health', (_req, res) => {
  const result = handleHealthCheck(getNodeEnv(), 'node-express');
  res.status(result.status).json(result.body);
});

// Endpoint 1: Mode Siswa (Socratic Chat + Fast Flash Lite)
app.post('/api/siswa/chat', async (req, res) => {
  const result = await handleStudentChat(req.body, getNodeEnv());
  res.status(result.status).json(result.body);
});

app.post('/api/siswa/chat/stream', async (req, res) => {
  const result = await createStudentChatSseStream(req.body, getNodeEnv());
  if (!result.stream) {
    res.status(result.status).json(result.errorBody || { error: 'Gagal memulai stream AI.' });
    return;
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const reader = result.stream.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        res.write(Buffer.from(value));
      }
    }
  } finally {
    reader.releaseLock();
    res.end();
  }
});

// Endpoint 2: Mode Guru — Analisis Miskonsepsi (Structured Outputs JSON Schema)
app.post('/api/guru/miskonsepsi', async (req, res) => {
  const result = await handleMisconceptionAnalysis(req.body, getNodeEnv());
  res.status(result.status).json(result.body);
});

// Endpoint 3: Mode Guru — Pembuatan Kuis Bertahap (Structured Outputs JSON Schema)
app.post('/api/guru/kuis', async (req, res) => {
  const result = await handleQuizGeneration(req.body, getNodeEnv());
  res.status(result.status).json(result.body);
});

app.post('/api/guru/tka/generate', async (req, res) => {
  const result = await handleTkaQuestionGeneration(req.body, getNodeEnv());
  res.status(result.status).json(result.body);
});

// Endpoint 4: Mode Guru — Terbitkan & Kelola Kuis per Rombel (Tanpa Kode Token, Kunci Terisolasi)
app.post('/api/guru/assignments', async (req, res) => {
  const result = await handleCreateExamAssignment(
    req.headers.authorization,
    req.body,
    getNodeEnv()
  );
  res.status(result.status).json(result.body);
});

app.post('/api/guru/assignments/sync-all', async (req, res) => {
  const result = await handleSyncAllExamAssignments(
    req.headers.authorization,
    getNodeEnv()
  );
  res.status(result.status).json(result.body);
});

app.patch('/api/guru/assignments/:assignmentId', async (req, res) => {
  const result = await handleUpdateExamAssignment(
    req.headers.authorization,
    req.params.assignmentId,
    req.body,
    getNodeEnv()
  );
  res.status(result.status).json(result.body);
});

app.delete('/api/guru/assignments/:assignmentId', async (req, res) => {
  const result = await handleDeleteExamAssignment(
    req.headers.authorization,
    req.params.assignmentId,
    getNodeEnv()
  );
  res.status(result.status).json(result.body);
});

// Endpoint 5: Mode Siswa — Validasi Nama Resmi Rombel & Penilaian Otomatis Server-Side
app.post('/api/ujian/masuk', async (req, res) => {
  const result = await handleStudentEnterExam(req.body, getNodeEnv());
  res.status(result.status).json(result.body);
});

app.post('/api/ujian/submit', async (req, res) => {
  const result = await handleStudentSubmitExam(req.body, getNodeEnv());
  res.status(result.status).json(result.body);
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
    const setNoCacheHeaders = (res: express.Response) => {
      res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate'
      );
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Surrogate-Control', 'no-store');
    };
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'version.json' ||
            base === 'manifest.webmanifest'
          ) {
            setNoCacheHeaders(res);
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      setNoCacheHeaders(res);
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
