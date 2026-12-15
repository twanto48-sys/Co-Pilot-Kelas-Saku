import {
  handleHealthCheck,
  handleMisconceptionAnalysis,
  handleQuizGeneration,
  handleStudentChat,
} from '../backend/geminiKelasSaku';

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  ASSETS: AssetsBinding;
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function readJsonBody(request: Request): Promise<{ ok: true; data: unknown } | { ok: false }> {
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
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
          },
        });
      }

      if (pathname === '/api/health' && request.method === 'GET') {
        const result = handleHealthCheck(env, 'cloudflare-workers');
        return jsonResponse(result.status, result.body);
      }

      if (request.method === 'POST') {
        const parsedBody = await readJsonBody(request);
        if (!parsedBody.ok) {
          return jsonResponse(400, {
            code: 'INVALID_JSON',
            error: 'Format permintaan JSON tidak valid.',
          });
        }

        if (pathname === '/api/siswa/chat') {
          const result = await handleStudentChat(parsedBody.data, env);
          return jsonResponse(result.status, result.body);
        }

        if (pathname === '/api/guru/miskonsepsi') {
          const result = await handleMisconceptionAnalysis(parsedBody.data, env);
          return jsonResponse(result.status, result.body);
        }

        if (pathname === '/api/guru/kuis') {
          const result = await handleQuizGeneration(parsedBody.data, env);
          return jsonResponse(result.status, result.body);
        }
      }

      return jsonResponse(404, {
        code: 'API_ROUTE_NOT_FOUND',
        error: 'Endpoint API tidak ditemukan.',
      });
    }

    return env.ASSETS.fetch(request);
  },
};
