import {
  createStudentChatSseStream,
  handleHealthCheck,
  handleMisconceptionAnalysis,
  handleQuizGeneration,
  handleStudentChat,
  handleTkaQuestionGeneration,
  resolveWorkerEnv,
} from '../backend/geminiKelasSaku.ts';
import {
  handleCreateExamAssignment,
  handleDeleteExamAssignment,
  handleStudentEnterExam,
  handleStudentSubmitExam,
  handleSyncAllExamAssignments,
  handleUpdateExamAssignment,
  type ExamEnv,
} from '../backend/examService.ts';

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  GEMINI_API_KEY?: unknown;
  API_key?: unknown;
  API_KEY?: unknown;
  GOOGLE_API_KEY?: unknown;
  GEMINI_KEY?: unknown;
  GEMINI_MODEL?: unknown;
  ASSETS: AssetsBinding;
  [key: string]: unknown;
}

const ALLOWED_CORS_ORIGINS = new Set<string>([
  'https://twanto48-sys.github.io',
  'https://co-pilot-kelas-saku.twanto48.workers.dev',
]);

function buildCorsHeaders(request: Request): Record<string, string> {
  const origin = (request.headers.get('Origin') || '').trim();
  if (!origin || !ALLOWED_CORS_ORIGINS.has(origin)) {
    return {};
  }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  corsHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}

async function readJsonBody(
  request: Request
): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const data = await request.json();
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      const corsHeaders = buildCorsHeaders(request);

      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: corsHeaders,
        });
      }

      const resolvedEnv = (await resolveWorkerEnv(
        env as unknown as Record<string, unknown>
      )) as ExamEnv;

      if (pathname === '/api/health' && request.method === 'GET') {
        const result = handleHealthCheck(resolvedEnv, 'cloudflare-workers');
        return jsonResponse(result.status, result.body, corsHeaders);
      }

      if (pathname === '/api/guru/assignments/sync-all' && request.method === 'POST') {
        const result = await handleSyncAllExamAssignments(
          request.headers.get('Authorization'),
          resolvedEnv
        );
        return jsonResponse(result.status, result.body, corsHeaders);
      }

      if (pathname.startsWith('/api/guru/assignments/')) {
        const assignmentId = decodeURIComponent(
          pathname.slice('/api/guru/assignments/'.length)
        );
        const authHeader = request.headers.get('Authorization');

        if (request.method === 'PATCH') {
          const parsedBody = await readJsonBody(request);
          if (!parsedBody.ok) {
            return jsonResponse(
              400,
              {
                code: 'INVALID_JSON',
                error: 'Format permintaan JSON tidak valid.',
              },
              corsHeaders
            );
          }
          const result = await handleUpdateExamAssignment(
            authHeader,
            assignmentId,
            parsedBody.data,
            resolvedEnv
          );
          return jsonResponse(result.status, result.body, corsHeaders);
        }

        if (request.method === 'DELETE') {
          const result = await handleDeleteExamAssignment(
            authHeader,
            assignmentId,
            resolvedEnv
          );
          return jsonResponse(result.status, result.body, corsHeaders);
        }
      }

      if (request.method === 'POST') {
        const parsedBody = await readJsonBody(request);
        if (!parsedBody.ok) {
          return jsonResponse(
            400,
            {
              code: 'INVALID_JSON',
              error: 'Format permintaan JSON tidak valid.',
            },
            corsHeaders
          );
        }

        if (pathname === '/api/siswa/chat') {
          const result = await handleStudentChat(parsedBody.data, resolvedEnv);
          return jsonResponse(result.status, result.body, corsHeaders);
        }

        if (pathname === '/api/siswa/chat/stream') {
          const result = await createStudentChatSseStream(
            parsedBody.data,
            resolvedEnv
          );
          if (!result.stream) {
            return jsonResponse(
              result.status,
              result.errorBody || { error: 'Gagal memulai stream AI.' },
              corsHeaders
            );
          }
          return new Response(result.stream, {
            status: 200,
            headers: {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-cache',
              ...corsHeaders,
            },
          });
        }

        if (pathname === '/api/guru/miskonsepsi') {
          const result = await handleMisconceptionAnalysis(
            parsedBody.data,
            resolvedEnv
          );
          return jsonResponse(result.status, result.body, corsHeaders);
        }

        if (pathname === '/api/guru/kuis') {
          const result = await handleQuizGeneration(
            parsedBody.data,
            resolvedEnv
          );
          return jsonResponse(result.status, result.body, corsHeaders);
        }

        if (pathname === '/api/guru/tka/generate') {
          const result = await handleTkaQuestionGeneration(
            parsedBody.data,
            resolvedEnv
          );
          return jsonResponse(result.status, result.body, corsHeaders);
        }

        if (pathname === '/api/guru/assignments') {
          const result = await handleCreateExamAssignment(
            request.headers.get('Authorization'),
            parsedBody.data,
            resolvedEnv
          );
          return jsonResponse(result.status, result.body, corsHeaders);
        }

        if (pathname === '/api/ujian/masuk') {
          const result = await handleStudentEnterExam(
            parsedBody.data,
            resolvedEnv
          );
          return jsonResponse(result.status, result.body, corsHeaders);
        }

        if (pathname === '/api/ujian/submit') {
          const result = await handleStudentSubmitExam(
            parsedBody.data,
            resolvedEnv
          );
          return jsonResponse(result.status, result.body, corsHeaders);
        }
      }

      return jsonResponse(
        404,
        {
          code: 'API_ROUTE_NOT_FOUND',
          error: 'Endpoint API tidak ditemukan.',
        },
        corsHeaders
      );
    }

    return env.ASSETS.fetch(request);
  },
};
