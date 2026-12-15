import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleHealthCheck,
  handleMisconceptionAnalysis,
  handleQuizGeneration,
  handleStudentChat,
  type BackendEnv,
} from './backend/geminiKelasSaku.ts';
import {
  handleCreateExamAssignment,
  handleDeleteExamAssignment,
  handleStudentEnterExam,
  handleStudentSubmitExam,
  handleUpdateExamAssignment,
  type ExamEnv,
} from './backend/examService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

function getNodeEnv(): BackendEnv & ExamEnv {
  return {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    EXAM_SIGNING_SECRET: process.env.EXAM_SIGNING_SECRET,
  };
}

app.get('/api/health', (_req, res) => {
  const result = handleHealthCheck(getNodeEnv(), 'node-express');
  res.status(result.status).json(result.body);
});

// Endpoint 1: Mode Siswa (Socratic Chat + Photo of Scratch Work + Strict Safety)
app.post('/api/siswa/chat', async (req, res) => {
  const result = await handleStudentChat(req.body, getNodeEnv());
  res.status(result.status).json(result.body);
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

// Endpoint 4: Mode Guru — Terbitkan & Kelola Kuis per Rombel (Tanpa Kode Token, Kunci Terisolasi)
app.post('/api/guru/assignments', async (req, res) => {
  const result = await handleCreateExamAssignment(
    req.headers.authorization,
    req.body,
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
