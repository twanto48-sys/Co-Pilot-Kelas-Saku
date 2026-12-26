import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import {
  resolveApiKey,
  type BackendEnv,
} from './geminiKelasSaku.ts';

export type ExamEnv = BackendEnv;

export interface ExamApiResult {
  status: number;
  body: Record<string, unknown>;
}

const BOOTSTRAPPED_INISIATOR_EMAIL = 'twanto48@gmail.com';
const FIRESTORE_DOCUMENTS_BASE = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
const FIRESTORE_COMMIT_URL = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents:commit`;
const GOOGLE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface CachedJwkSet {
  keys: JsonWebKeyWithKid[];
  expiresAt: number;
}

interface JsonWebKeyWithKid extends JsonWebKey {
  kid?: string;
}

let jwkCache: CachedJwkSet | null = null;

interface VerifiedTeacher {
  uid: string;
  email: string;
  isInisiator: boolean;
  idToken: string;
}

interface PublicQuestionItem {
  id: string;
  number: number;
  difficulty: string;
  type: string;
  question: string;
  options: string[];
  scoreWeight: number;
}

interface VaultAnswerItem {
  id: string;
  number: number;
  type: string;
  question: string;
  options: string[];
  answerKey: string;
  explanation: string;
  scoreWeight: number;
}

const CANDIDATE_SECRET_NAMES = [
  'vault_signing_secret',
  'exam_vault_secret',
  'gemini_api_key',
  'api_key',
  'google_api_key',
  'google_generative_ai_api_key',
  'gemini_key',
  'vite_gemini_api_key',
  'vite_api_key',
];

function cleanSecretValue(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^['"]|['"]$/g, '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveCandidateSecrets(env: ExamEnv): string[] {
  const combined: Record<string, unknown> = {
    ...(typeof process !== 'undefined' && process.env ? process.env : {}),
    ...(env || {}),
  };

  const lowerLookup = new Map<string, string>();
  for (const [k, v] of Object.entries(combined)) {
    const cleaned = cleanSecretValue(v);
    if (!cleaned) continue;
    const lower = k.toLowerCase();
    if (!lowerLookup.has(lower)) {
      lowerLookup.set(lower, cleaned);
    }
  }

  const ordered: string[] = [];
  const pushUnique = (val: string | null | undefined) => {
    if (val && !ordered.includes(val)) {
      ordered.push(val);
    }
  };

  for (const name of CANDIDATE_SECRET_NAMES) {
    pushUnique(lowerLookup.get(name));
  }
  pushUnique(resolveApiKey(env));

  return ordered;
}

function resolveSigningSecret(env: ExamEnv): string | null {
  return resolveCandidateSecrets(env)[0] || null;
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtSegment(segment: string): Record<string, unknown> | null {
  try {
    const bytes = base64UrlToUint8Array(segment);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function fetchGoogleJwks(): Promise<JsonWebKeyWithKid[]> {
  const now = Date.now();
  if (jwkCache && jwkCache.expiresAt > now) {
    return jwkCache.keys;
  }

  const res = await fetch(GOOGLE_JWK_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Google JWKs (${res.status})`);
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  const data = (await res.json()) as { keys?: JsonWebKeyWithKid[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  jwkCache = {
    keys,
    expiresAt: now + Math.max(60, maxAgeSec) * 1000,
  };
  return keys;
}

async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email: string }> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('INVALID_JWT_FORMAT');
  }

  const header = decodeJwtSegment(parts[0]);
  const payload = decodeJwtSegment(parts[1]);
  if (!header || !payload) {
    throw new Error('INVALID_JWT_PAYLOAD');
  }

  const kid = typeof header.kid === 'string' ? header.kid : '';
  const alg = typeof header.alg === 'string' ? header.alg : '';
  if (!kid || alg !== 'RS256') {
    throw new Error('INVALID_JWT_HEADER');
  }

  const aud = payload.aud;
  const iss = payload.iss;
  const sub = typeof payload.sub === 'string' ? payload.sub : '';
  const email =
    typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const nowSec = Math.floor(Date.now() / 1000);

  if (
    aud !== firebaseConfig.projectId ||
    iss !== `https://securetoken.google.com/${firebaseConfig.projectId}` ||
    !sub ||
    !email ||
    !emailVerified ||
    exp <= nowSec
  ) {
    throw new Error('JWT_CLAIMS_INVALID');
  }

  const keys = await fetchGoogleJwks();
  const jwk = keys.find((k) => k.kid === kid);
  if (!jwk) {
    jwkCache = null;
    const refreshed = await fetchGoogleJwks();
    const retryJwk = refreshed.find((k) => k.kid === kid);
    if (!retryJwk) {
      throw new Error('JWK_NOT_FOUND');
    }
    return verifySignatureWithJwk(parts, retryJwk, sub, email);
  }

  return verifySignatureWithJwk(parts, jwk, sub, email);
}

async function verifySignatureWithJwk(
  parts: string[],
  jwk: JsonWebKeyWithKid,
  uid: string,
  email: string
): Promise<{ uid: string; email: string }> {
  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signature = base64UrlToUint8Array(parts[2]);

  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature as BufferSource,
    signingInput as BufferSource
  );

  if (!valid) {
    throw new Error('JWT_SIGNATURE_INVALID');
  }

  return { uid, email };
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret) as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(message) as BufferSource
  );
  const bytes = new Uint8Array(sigBuffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveVaultId(
  secret: string,
  assignmentId: string
): Promise<string> {
  return hmacSha256Hex(secret, `vault:${assignmentId.trim()}`);
}

async function deriveAttemptLockId(
  secret: string,
  assignmentId: string,
  studentId: string
): Promise<string> {
  return hmacSha256Hex(
    secret,
    `lock:${assignmentId.trim()}:${studentId.trim()}`
  );
}

async function findExistingVaultDoc(
  assignmentId: string,
  secrets: string[],
  idToken?: string
): Promise<{
  vaultId: string;
  vaultDoc: { id: string; data: Record<string, unknown> };
  secret: string;
} | null> {
  for (const candidateSecret of secrets) {
    const vaultId = await deriveVaultId(candidateSecret, assignmentId);
    const vaultDoc = await firestoreGetDoc(
      `examAnswerVaults/${encodeURIComponent(vaultId)}`,
      idToken
    );
    if (vaultDoc) {
      return { vaultId, vaultDoc, secret: candidateSecret };
    }
  }
  return null;
}

async function hasExistingAttemptLock(
  assignmentId: string,
  studentId: string,
  secrets: string[]
): Promise<boolean> {
  for (const candidateSecret of secrets) {
    const lockId = await deriveAttemptLockId(
      candidateSecret,
      assignmentId,
      studentId
    );
    const lockDoc = await firestoreGetDoc(
      `examAttemptLocks/${encodeURIComponent(lockId)}`
    );
    if (lockDoc) {
      return true;
    }
  }
  return false;
}

// Firestore JSON Value Codec
type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(
  obj: Record<string, unknown>
): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

function fromFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return null;
  const v = val as Record<string, unknown>;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) {
    const arr = v.arrayValue as { values?: unknown[] } | undefined;
    return Array.isArray(arr?.values)
      ? arr.values.map((item) => fromFirestoreValue(item))
      : [];
  }
  if ('mapValue' in v) {
    const map = v.mapValue as { fields?: Record<string, unknown> } | undefined;
    return fromFirestoreFields(map?.fields);
  }
  return null;
}

function fromFirestoreFields(
  fields?: Record<string, unknown>
): Record<string, unknown> {
  if (!fields) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

interface FirestoreDocResponse {
  name?: string;
  fields?: Record<string, unknown>;
}

function firestoreDocPath(relativePath: string): string {
  return `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${relativePath}`;
}

interface TtlCacheEntry<T> {
  value: T;
  expiresAt: number;
}

const EXAM_READ_CACHE_TTL_MS = 15_000;
const FIRESTORE_REQUEST_TIMEOUT_MS = 10_000;
const FIRESTORE_RETRY_DELAYS_MS = [200, 600];

const publicDocCache = new Map<string, TtlCacheEntry<{ id: string; data: Record<string, unknown> } | null>>();
const publicListCache = new Map<string, TtlCacheEntry<Array<{ id: string; data: Record<string, unknown> }>>>();
const publicDocInFlight = new Map<string, Promise<{ id: string; data: Record<string, unknown> } | null>>();
const publicListInFlight = new Map<string, Promise<Array<{ id: string; data: Record<string, unknown> }>>>();

function invalidateExamReadCaches(assignmentId?: string, rombelId?: string): void {
  if (assignmentId) {
    const encoded = encodeURIComponent(assignmentId);
    publicDocCache.delete(`examAssignments/${encoded}`);
    publicDocCache.delete(`examAssignments/${assignmentId}`);
    for (const key of publicDocCache.keys()) {
      if (key.startsWith('examAnswerVaults/')) {
        publicDocCache.delete(key);
      }
    }
  } else {
    publicDocCache.clear();
  }
  if (rombelId) {
    const encodedRombel = encodeURIComponent(rombelId);
    publicListCache.delete(`rombels/${encodedRombel}/students`);
    publicListCache.delete(`rombels/${rombelId}/students`);
  }
}

function isTransientHttpStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function isAlreadyExistsCommitResponse(status: number, text: string): boolean {
  if (status === 409) return true;
  if (status === 400 || status === 412) {
    const lower = text.toLowerCase();
    return (
      lower.includes('already_exists') ||
      lower.includes('already exists') ||
      (lower.includes('failed_precondition') && lower.includes('exists'))
    );
  }
  return false;
}

async function fetchFirestoreWithRetry(
  url: string,
  init: RequestInit,
  options?: { maxRetries?: number }
): Promise<Response> {
  const maxRetries = options?.maxRetries ?? 2;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FIRESTORE_REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (!isTransientHttpStatus(res.status) || attempt === maxRetries) {
        return res;
      }
      // Consume body to release socket before retrying
      await res.text().catch(() => '');
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt === maxRetries) {
        throw err;
      }
    }
    const baseDelay = FIRESTORE_RETRY_DELAYS_MS[attempt] ?? 600;
    const jitter = Math.floor(Math.random() * 180);
    await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter));
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('FIRESTORE_REQUEST_FAILED');
}

async function firestoreGetDocCached(
  relativePath: string
): Promise<{ id: string; data: Record<string, unknown> } | null> {
  const now = Date.now();
  const cached = publicDocCache.get(relativePath);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const existing = publicDocInFlight.get(relativePath);
  if (existing) {
    return existing;
  }
  const task = firestoreGetDoc(relativePath)
    .then((value) => {
      if (publicDocCache.size > 200) {
        publicDocCache.clear();
      }
      publicDocCache.set(relativePath, {
        value,
        expiresAt: Date.now() + EXAM_READ_CACHE_TTL_MS,
      });
      return value;
    })
    .finally(() => {
      publicDocInFlight.delete(relativePath);
    });
  publicDocInFlight.set(relativePath, task);
  return task;
}

async function firestoreListCollectionCached(
  relativeCollectionPath: string
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const now = Date.now();
  const cached = publicListCache.get(relativeCollectionPath);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const existing = publicListInFlight.get(relativeCollectionPath);
  if (existing) {
    return existing;
  }
  const task = firestoreListCollection(relativeCollectionPath)
    .then((value) => {
      if (publicListCache.size > 100) {
        publicListCache.clear();
      }
      publicListCache.set(relativeCollectionPath, {
        value,
        expiresAt: Date.now() + EXAM_READ_CACHE_TTL_MS,
      });
      return value;
    })
    .finally(() => {
      publicListInFlight.delete(relativeCollectionPath);
    });
  publicListInFlight.set(relativeCollectionPath, task);
  return task;
}

async function findExistingVaultDocCached(
  assignmentId: string,
  secrets: string[]
): Promise<{
  vaultId: string;
  vaultDoc: { id: string; data: Record<string, unknown> };
  secret: string;
} | null> {
  for (const candidateSecret of secrets) {
    const vaultId = await deriveVaultId(candidateSecret, assignmentId);
    const vaultDoc = await firestoreGetDocCached(
      `examAnswerVaults/${encodeURIComponent(vaultId)}`
    );
    if (vaultDoc) {
      return { vaultId, vaultDoc, secret: candidateSecret };
    }
  }
  return null;
}

async function firestoreGetDoc(
  relativePath: string,
  idToken?: string
): Promise<{ id: string; data: Record<string, unknown> } | null> {
  const url = idToken
    ? `${FIRESTORE_DOCUMENTS_BASE}/${relativePath}`
    : `${FIRESTORE_DOCUMENTS_BASE}/${relativePath}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

  const res = await fetchFirestoreWithRetry(url, {
    method: 'GET',
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
  });

  if (res.status === 404) {
    return null;
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`FIRESTORE_GET_FAILED:${res.status}:${relativePath}:${errText}`);
  }

  const json = (await res.json()) as FirestoreDocResponse;
  const fullName = json.name || relativePath;
  const id = fullName.split('/').pop() || '';
  return {
    id,
    data: fromFirestoreFields(json.fields),
  };
}

async function firestoreListCollection(
  relativeCollectionPath: string,
  idToken?: string
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const segments = relativeCollectionPath.split('/').filter(Boolean);
  const collectionId = segments.pop() || '';
  if (!collectionId) return [];

  const parentPath = segments.join('/');
  const baseRunQueryUrl = parentPath
    ? `${FIRESTORE_DOCUMENTS_BASE}/${parentPath}:runQuery`
    : `${FIRESTORE_DOCUMENTS_BASE}:runQuery`;

  const url = idToken
    ? baseRunQueryUrl
    : `${baseRunQueryUrl}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const res = await fetchFirestoreWithRetry(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: decodeURIComponent(collectionId) }],
        limit: 200,
      },
    }),
  });

  if (res.status === 404) {
    return [];
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`FIRESTORE_LIST_FAILED:${res.status}:${errText}`);
  }

  const rows = (await res.json()) as Array<{
    document?: FirestoreDocResponse;
  }>;

  const results: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row.document) continue;
    const id = (row.document.name || '').split('/').pop() || '';
    if (id) {
      results.push({ id, data: fromFirestoreFields(row.document.fields) });
    }
  }

  return results;
}

async function firestoreCommit(
  writes: Array<Record<string, unknown>>,
  idToken?: string
): Promise<{ status: number; ok: boolean; text: string }> {
  const url = idToken
    ? FIRESTORE_COMMIT_URL
    : `${FIRESTORE_COMMIT_URL}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const res = await fetchFirestoreWithRetry(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ writes }),
  });

  const text = await res.text();
  return { status: res.status, ok: res.ok, text };
}

async function verifyTeacherRequest(
  authHeader: string | null | undefined
): Promise<VerifiedTeacher> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('AUTH_REQUIRED');
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    throw new Error('AUTH_REQUIRED');
  }

  const { uid, email } = await verifyFirebaseIdToken(idToken);
  if (email === BOOTSTRAPPED_INISIATOR_EMAIL) {
    return { uid, email, isInisiator: true, idToken };
  }

  const accessDoc = await firestoreGetDoc(
    `teacherAccess/${encodeURIComponent(email)}`,
    idToken
  );
  if (!accessDoc || accessDoc.data.active !== true) {
    throw new Error('TEACHER_FORBIDDEN');
  }

  const role = accessDoc.data.role;
  if (
    role !== 'guru' &&
    role !== 'guru_pabp' &&
    role !== 'guru_pjok' &&
    role !== 'inisiator'
  ) {
    throw new Error('TEACHER_FORBIDDEN');
  }

  return {
    uid,
    email,
    isInisiator: role === 'inisiator',
    idToken,
  };
}

function generateAssignmentId(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `assign-${Date.now()}-${suffix}`;
}

function isValidAssignmentId(id: string): boolean {
  return id.length >= 2 && id.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(id);
}

function normalizeStudentName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ');
}

function sanitizeQuestions(rawQuestions: unknown): {
  publicQuestions: PublicQuestionItem[];
  vaultAnswers: VaultAnswerItem[];
  totalMaxScore: number;
} {
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    throw new Error('QUIZ_EMPTY');
  }

  const publicQuestions: PublicQuestionItem[] = [];
  const vaultAnswers: VaultAnswerItem[] = [];
  let totalMaxScore = 0;

  rawQuestions.slice(0, 30).forEach((item, index) => {
    const q = (item && typeof item === 'object' ? item : {}) as Record<
      string,
      unknown
    >;
    const number =
      typeof q.number === 'number' && q.number >= 1 ? Math.round(q.number) : index + 1;
    const id =
      typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q-${number}`;
    const difficulty =
      typeof q.difficulty === 'string' && q.difficulty.trim()
        ? q.difficulty.trim()
        : 'Sedang';
    const type =
      q.type === 'Isian Singkat' ? 'Isian Singkat' : 'Pilihan Ganda';
    const question =
      typeof q.question === 'string' ? q.question.trim() : '';
    const options = Array.isArray(q.options)
      ? q.options.filter((opt): opt is string => typeof opt === 'string')
      : [];
    const answerKey =
      typeof q.answerKey === 'string' ? q.answerKey.trim() : '';
    const explanation =
      typeof q.explanation === 'string' && q.explanation.trim()
        ? q.explanation.trim()
        : 'Sesuai materi pembelajaran yang dibahas guru.';
    const rawWeight = Number(q.scoreWeight);
    const scoreWeight =
      Number.isFinite(rawWeight) && rawWeight >= 1 && rawWeight <= 100
        ? Math.round(rawWeight)
        : 10;

    totalMaxScore += scoreWeight;

    publicQuestions.push({
      id,
      number,
      difficulty,
      type,
      question,
      options,
      scoreWeight,
    });

    vaultAnswers.push({
      id,
      number,
      type,
      question,
      options,
      answerKey,
      explanation,
      scoreWeight,
    });
  });

  return { publicQuestions, vaultAnswers, totalMaxScore };
}

function extractPgLetter(text: string): string | null {
  const match = text.trim().match(/^([A-D])(?:\s*[.):\-]|\s*$)/i);
  return match ? match[1].toUpperCase() : null;
}

function stripPgPrefix(text: string): string {
  return text
    .trim()
    .replace(/^[A-D]\s*[.):\-]\s*/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[.,!?]+$/g, '')
    .trim()
    .toLowerCase();
}

function normalizeShortText(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,!?]+$/g, '')
    .trim()
    .toLowerCase();
}

function evaluateStudentAnswer(
  vaultItem: VaultAnswerItem,
  rawUserAnswer: string
): boolean {
  const cleanUser = rawUserAnswer.trim();
  const cleanKey = vaultItem.answerKey.trim();
  if (!cleanUser || !cleanKey) return false;

  if (vaultItem.type === 'Pilihan Ganda') {
    const keyLetter = extractPgLetter(cleanKey);
    const userLetter = extractPgLetter(cleanUser);
    if (keyLetter && userLetter) {
      return keyLetter === userLetter;
    }

    const normKey = stripPgPrefix(cleanKey);
    const normUser = stripPgPrefix(cleanUser);
    if (normKey && normUser && normKey === normUser) {
      return true;
    }

    if (userLetter && !keyLetter && Array.isArray(vaultItem.options)) {
      const matchedOpt = vaultItem.options.find(
        (opt) => extractPgLetter(opt) === userLetter
      );
      if (matchedOpt && stripPgPrefix(matchedOpt) === normKey) {
        return true;
      }
    }
    if (keyLetter && !userLetter && Array.isArray(vaultItem.options)) {
      const matchedOpt = vaultItem.options.find(
        (opt) => extractPgLetter(opt) === keyLetter
      );
      if (matchedOpt && stripPgPrefix(matchedOpt) === normUser) {
        return true;
      }
    }

    return false;
  }

  const normalizedUser = normalizeShortText(cleanUser);
  const acceptedVariants = cleanKey
    .split('|')
    .map((v) => normalizeShortText(v))
    .filter(Boolean);

  return acceptedVariants.some((variant) => variant === normalizedUser);
}

// Endpoint Guru: Terbitkan Kuis ke Kelas/Rombel (Tanpa Kode Token, Soal & Kunci Diisolasi di Vault)
export async function handleCreateExamAssignment(
  authHeader: string | null | undefined,
  body: unknown,
  env: ExamEnv
): Promise<ExamApiResult> {
  const secret = resolveSigningSecret(env);
  if (!secret) {
    return {
      status: 503,
      body: {
        code: 'API_NOT_CONFIGURED',
        error:
          'Konfigurasi kunci API server belum tersedia (GEMINI_API_KEY / API_key).',
      },
    };
  }

  let teacher: VerifiedTeacher;
  try {
    teacher = await verifyTeacherRequest(authHeader);
  } catch {
    return {
      status: 401,
      body: {
        code: 'UNAUTHORIZED_TEACHER',
        error: 'Sesi login guru tidak valid atau belum terverifikasi.',
      },
    };
  }

  const { quizId, rombelId, singleAttempt, active } = (
    body && typeof body === 'object' ? body : {}
  ) as {
    quizId?: unknown;
    rombelId?: unknown;
    singleAttempt?: unknown;
    active?: unknown;
  };

  const cleanQuizId = typeof quizId === 'string' ? quizId.trim() : '';
  const cleanRombelId = typeof rombelId === 'string' ? rombelId.trim() : '';
  if (!cleanQuizId || !cleanRombelId) {
    return {
      status: 400,
      body: {
        code: 'MISSING_FIELDS',
        error: 'Pilih Bank Soal (Kuis) dan Kelas/Rombel terlebih dahulu.',
      },
    };
  }

  try {
    let quizDoc: { id: string; data: Record<string, unknown> } | null = null;
    let rombelDoc: { id: string; data: Record<string, unknown> } | null = null;
    try {
      [quizDoc, rombelDoc] = await Promise.all([
        firestoreGetDoc(`quizzes/${encodeURIComponent(cleanQuizId)}`, teacher.idToken),
        firestoreGetDoc(`rombels/${encodeURIComponent(cleanRombelId)}`, teacher.idToken),
      ]);
    } catch (readErr) {
      const msg = readErr instanceof Error ? readErr.message : '';
      if (msg.startsWith('FIRESTORE_GET_FAILED:403:')) {
        return {
          status: 403,
          body: {
            code: 'QUIZ_SOURCE_UNAVAILABLE',
            error:
              'Bank soal ini sudah dihapus atau tidak dapat diakses oleh akun Anda. Pilih Bank Soal lain atau muat ulang halaman.',
          },
        };
      }
      throw readErr;
    }

    if (!quizDoc) {
      return {
        status: 404,
        body: { code: 'QUIZ_NOT_FOUND', error: 'Bank soal tidak ditemukan atau sudah dihapus.' },
      };
    }
    if (!rombelDoc) {
      return {
        status: 404,
        body: { code: 'ROMBEL_NOT_FOUND', error: 'Kelas/rombel tidak ditemukan.' },
      };
    }

    if (!teacher.isInisiator && quizDoc.data.ownerUid !== teacher.uid) {
      return {
        status: 403,
        body: {
          code: 'FORBIDDEN_QUIZ',
          error: 'Anda tidak memiliki izin menggunakan bank soal milik guru lain.',
        },
      };
    }

    const { publicQuestions, vaultAnswers, totalMaxScore } = sanitizeQuestions(
      quizDoc.data.questions
    );

    const isActive = typeof active === 'boolean' ? active : true;
    const isSingleAttempt = Boolean(singleAttempt);

    // Cek apakah kombinasi Bank Soal + Kelas/Rombel sudah pernah diterbitkan (cegah dobel kuis)
    const existingAssignments = await firestoreListCollection(
      'examAssignments',
      teacher.idToken
    );
    const matchingExisting = existingAssignments.find(
      (docItem) =>
        String(docItem.data.rombelId || '') === cleanRombelId &&
        String(docItem.data.quizId || '') === cleanQuizId &&
        (teacher.isInisiator || String(docItem.data.ownerUid || '') === teacher.uid)
    );

    if (matchingExisting) {
      const existingId = String(matchingExisting.data.assignmentId || matchingExisting.id);
      const existingVaultId = await deriveVaultId(secret, existingId);
      const updatedTitle = String(quizDoc.data.title || matchingExisting.data.quizTitle || 'Kuis Kelas');
      const updatedSubject = String(
        quizDoc.data.subject || rombelDoc.data.subject || 'Tematik SD'
      );
      const updatedGrade = String(
        quizDoc.data.gradeLevel || rombelDoc.data.gradeLevel || 'Kelas SD'
      );
      const updatedRombelName = String(
        rombelDoc.data.name || matchingExisting.data.rombelName || 'Kelas SD'
      );

      const assignmentPatch = {
        rombelName: updatedRombelName,
        quizTitle: updatedTitle,
        subject: updatedSubject,
        gradeLevel: updatedGrade,
        active: isActive,
        singleAttempt: isSingleAttempt,
        questionCount: publicQuestions.length,
        totalMaxScore,
      };

      const existingVaultDoc = await firestoreGetDoc(
        `examAnswerVaults/${encodeURIComponent(existingVaultId)}`,
        teacher.idToken
      );

      const updateWrites: Array<Record<string, unknown>> = [
        {
          update: {
            name: firestoreDocPath(`examAssignments/${existingId}`),
            fields: toFirestoreFields(assignmentPatch),
          },
          updateMask: {
            fieldPaths: Object.keys(assignmentPatch),
          },
          currentDocument: { exists: true },
          updateTransforms: [
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ];

      if (existingVaultDoc) {
        const vaultPatch = {
          publicQuestions,
          answers: vaultAnswers,
          totalMaxScore,
        };
        updateWrites.push({
          update: {
            name: firestoreDocPath(`examAnswerVaults/${existingVaultId}`),
            fields: toFirestoreFields(vaultPatch),
          },
          updateMask: {
            fieldPaths: Object.keys(vaultPatch),
          },
          currentDocument: { exists: true },
          updateTransforms: [
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      } else {
        const vaultCreate = {
          ownerUid: teacher.uid,
          assignmentId: existingId,
          quizId: cleanQuizId,
          publicQuestions,
          answers: vaultAnswers,
          totalMaxScore,
        };
        updateWrites.push({
          update: {
            name: firestoreDocPath(`examAnswerVaults/${existingVaultId}`),
            fields: toFirestoreFields(vaultCreate),
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      }

      const updateCommitRes = await firestoreCommit(updateWrites, teacher.idToken);
      if (!updateCommitRes.ok) {
        console.error(
          'Update existing assignment commit failed:',
          updateCommitRes.status,
          updateCommitRes.text
        );
        return {
          status: 500,
          body: {
            code: 'ASSIGNMENT_UPDATE_FAILED',
            error: 'Gagal memperbarui kuis yang sudah terbit di Firestore.',
          },
        };
      }

      invalidateExamReadCaches(existingId, cleanRombelId);
      return {
        status: 200,
        body: {
          updatedExisting: true,
          assignment: {
            id: existingId,
            assignmentId: existingId,
            ownerUid: String(matchingExisting.data.ownerUid || teacher.uid),
            rombelId: cleanRombelId,
            rombelName: updatedRombelName,
            quizId: cleanQuizId,
            quizTitle: updatedTitle,
            subject: updatedSubject,
            gradeLevel: updatedGrade,
            active: isActive,
            singleAttempt: isSingleAttempt,
            questionCount: publicQuestions.length,
            totalMaxScore,
          },
        },
      };
    }

    const assignmentId = generateAssignmentId();
    const vaultId = await deriveVaultId(secret, assignmentId);

    const assignmentFields = toFirestoreFields({
      assignmentId,
      ownerUid: teacher.uid,
      ownerName:
        typeof quizDoc.data.ownerName === 'string' && quizDoc.data.ownerName
          ? quizDoc.data.ownerName
          : teacher.email.split('@')[0],
      rombelId: cleanRombelId,
      rombelName: String(rombelDoc.data.name || 'Kelas SD'),
      quizId: cleanQuizId,
      quizTitle: String(quizDoc.data.title || 'Kuis Kelas'),
      subject: String(quizDoc.data.subject || rombelDoc.data.subject || 'Tematik SD'),
      gradeLevel: String(
        quizDoc.data.gradeLevel || rombelDoc.data.gradeLevel || 'Kelas SD'
      ),
      active: isActive,
      singleAttempt: isSingleAttempt,
      questionCount: publicQuestions.length,
      totalMaxScore,
    });

    const vaultFields = toFirestoreFields({
      ownerUid: teacher.uid,
      assignmentId,
      quizId: cleanQuizId,
      publicQuestions,
      answers: vaultAnswers,
      totalMaxScore,
    });

    const commitRes = await firestoreCommit(
      [
        {
          update: {
            name: firestoreDocPath(`examAssignments/${assignmentId}`),
            fields: assignmentFields,
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
        {
          update: {
            name: firestoreDocPath(`examAnswerVaults/${vaultId}`),
            fields: vaultFields,
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ],
      teacher.idToken
    );

    if (!commitRes.ok) {
      console.error('Create assignment commit failed:', commitRes.status, commitRes.text);
      return {
        status: 500,
        body: {
          code: 'ASSIGNMENT_SAVE_FAILED',
          error: 'Gagal menerbitkan kuis ke kelas di Firestore.',
        },
      };
    }

    return {
      status: 201,
      body: {
        updatedExisting: false,
        assignment: {
          id: assignmentId,
          assignmentId,
          ownerUid: teacher.uid,
          rombelId: cleanRombelId,
          rombelName: String(rombelDoc.data.name || 'Kelas SD'),
          quizId: cleanQuizId,
          quizTitle: String(quizDoc.data.title || 'Kuis Kelas'),
          subject: String(quizDoc.data.subject || rombelDoc.data.subject || 'Tematik SD'),
          gradeLevel: String(
            quizDoc.data.gradeLevel || rombelDoc.data.gradeLevel || 'Kelas SD'
          ),
          active: isActive,
          singleAttempt: isSingleAttempt,
          questionCount: publicQuestions.length,
          totalMaxScore,
        },
      },
    };
  } catch (err) {
    console.error('Error handleCreateExamAssignment:', err);
    return {
      status: 500,
      body: {
        code: 'ASSIGNMENT_CREATE_ERROR',
        error: 'Terjadi kendala saat menerbitkan kuis ke kelas.',
      },
    };
  }
}

// Endpoint Guru: Perbarui Status / Mode 1x / Sinkron Soal Kuis Terbit
export async function handleUpdateExamAssignment(
  authHeader: string | null | undefined,
  rawAssignmentId: string,
  body: unknown,
  env: ExamEnv
): Promise<ExamApiResult> {
  const secret = resolveSigningSecret(env);
  if (!secret) {
    return {
      status: 503,
      body: {
        code: 'API_NOT_CONFIGURED',
        error: 'Konfigurasi keamanan server belum tersedia.',
      },
    };
  }

  let teacher: VerifiedTeacher;
  try {
    teacher = await verifyTeacherRequest(authHeader);
  } catch {
    return {
      status: 401,
      body: {
        code: 'UNAUTHORIZED_TEACHER',
        error: 'Sesi login guru tidak valid atau belum terverifikasi.',
      },
    };
  }

  const assignmentId = rawAssignmentId.trim();
  if (!isValidAssignmentId(assignmentId)) {
    return {
      status: 400,
      body: { code: 'INVALID_ASSIGNMENT_ID', error: 'ID penerbitan kuis tidak valid.' },
    };
  }

  const { active, singleAttempt, syncFromQuiz } = (
    body && typeof body === 'object' ? body : {}
  ) as {
    active?: unknown;
    singleAttempt?: unknown;
    syncFromQuiz?: unknown;
  };

  try {
    const existingDoc = await firestoreGetDoc(
      `examAssignments/${encodeURIComponent(assignmentId)}`,
      teacher.idToken
    );
    if (!existingDoc) {
      return {
        status: 404,
        body: { code: 'ASSIGNMENT_NOT_FOUND', error: 'Data kuis kelas tidak ditemukan.' },
      };
    }

    if (!teacher.isInisiator && existingDoc.data.ownerUid !== teacher.uid) {
      return {
        status: 403,
        body: {
          code: 'FORBIDDEN_ASSIGNMENT',
          error: 'Anda tidak memiliki izin mengubah kuis milik guru lain.',
        },
      };
    }

    const vaultId = await deriveVaultId(secret, assignmentId);
    const nextActive =
      typeof active === 'boolean' ? active : Boolean(existingDoc.data.active);
    const nextSingleAttempt =
      typeof singleAttempt === 'boolean'
        ? singleAttempt
        : Boolean(existingDoc.data.singleAttempt);

    const quizId = String(existingDoc.data.quizId || '');

    let nextPublicQuestions: PublicQuestionItem[] | null = null;
    let nextVaultAnswers: VaultAnswerItem[] | null = null;
    let nextQuestionCount = Number(existingDoc.data.questionCount || 1);
    let nextTotalMaxScore = Number(existingDoc.data.totalMaxScore || 10);
    let nextQuizTitle = String(existingDoc.data.quizTitle || 'Kuis Kelas');
    let nextSubject = String(existingDoc.data.subject || 'Tematik SD');
    let nextGrade = String(existingDoc.data.gradeLevel || 'Kelas SD');

    if (syncFromQuiz) {
      if (!quizId) {
        return {
          status: 404,
          body: {
            code: 'QUIZ_SOURCE_UNAVAILABLE',
            error:
              'Bank soal asal kuis ini tidak ditemukan. Hapus jadwal kuis ini atau terbitkan ulang dari Bank Soal yang tersedia.',
          },
        };
      }
      let quizDoc: { id: string; data: Record<string, unknown> } | null = null;
      try {
        quizDoc = await firestoreGetDoc(
          `quizzes/${encodeURIComponent(quizId)}`,
          teacher.idToken
        );
      } catch (readErr) {
        const msg = readErr instanceof Error ? readErr.message : '';
        if (msg.startsWith('FIRESTORE_GET_FAILED:403:')) {
          return {
            status: 403,
            body: {
              code: 'QUIZ_SOURCE_UNAVAILABLE',
              error:
                'Bank soal asal kuis ini sudah dihapus atau dimiliki oleh guru lain. Anda tetap dapat menonaktifkan atau menghapus jadwal kuis kelas ini.',
            },
          };
        }
        throw readErr;
      }
      if (!quizDoc) {
        return {
          status: 404,
          body: {
            code: 'QUIZ_SOURCE_UNAVAILABLE',
            error:
              'Bank soal asal kuis ini sudah dihapus. Anda tetap dapat menonaktifkan atau menghapus jadwal kuis kelas ini.',
          },
        };
      }
      const sanitized = sanitizeQuestions(quizDoc.data.questions);
      nextPublicQuestions = sanitized.publicQuestions;
      nextVaultAnswers = sanitized.vaultAnswers;
      nextQuestionCount = sanitized.publicQuestions.length;
      nextTotalMaxScore = sanitized.totalMaxScore;
      nextQuizTitle = String(quizDoc.data.title || nextQuizTitle);
      nextSubject = String(quizDoc.data.subject || nextSubject);
      nextGrade = String(quizDoc.data.gradeLevel || nextGrade);
    }

    const assignmentUpdatePayload: Record<string, unknown> = {
      active: nextActive,
      singleAttempt: nextSingleAttempt,
      quizTitle: nextQuizTitle,
      subject: nextSubject,
      gradeLevel: nextGrade,
      questionCount: nextQuestionCount,
      totalMaxScore: nextTotalMaxScore,
    };

    const writes: Array<Record<string, unknown>> = [
      {
        update: {
          name: firestoreDocPath(`examAssignments/${assignmentId}`),
          fields: toFirestoreFields(assignmentUpdatePayload),
        },
        updateMask: {
          fieldPaths: Object.keys(assignmentUpdatePayload),
        },
        currentDocument: { exists: true },
        updateTransforms: [
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ];

    if (nextVaultAnswers && nextPublicQuestions) {
      const existingVaultDoc = await firestoreGetDoc(
        `examAnswerVaults/${encodeURIComponent(vaultId)}`,
        teacher.idToken
      );

      if (existingVaultDoc) {
        const vaultUpdatePayload = {
          publicQuestions: nextPublicQuestions,
          answers: nextVaultAnswers,
          totalMaxScore: nextTotalMaxScore,
        };
        writes.push({
          update: {
            name: firestoreDocPath(`examAnswerVaults/${vaultId}`),
            fields: toFirestoreFields(vaultUpdatePayload),
          },
          updateMask: {
            fieldPaths: Object.keys(vaultUpdatePayload),
          },
          currentDocument: { exists: true },
          updateTransforms: [
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      } else {
        const vaultCreatePayload = {
          ownerUid: teacher.uid,
          assignmentId,
          quizId,
          publicQuestions: nextPublicQuestions,
          answers: nextVaultAnswers,
          totalMaxScore: nextTotalMaxScore,
        };
        writes.push({
          update: {
            name: firestoreDocPath(`examAnswerVaults/${vaultId}`),
            fields: toFirestoreFields(vaultCreatePayload),
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      }
    }

    const commitRes = await firestoreCommit(writes, teacher.idToken);
    if (!commitRes.ok) {
      console.error('Update assignment commit failed:', commitRes.status, commitRes.text);
      return {
        status: 500,
        body: {
          code: 'ASSIGNMENT_UPDATE_FAILED',
          error: 'Gagal memperbarui status kuis kelas.',
        },
      };
    }

    invalidateExamReadCaches(assignmentId);
    return {
      status: 200,
      body: {
        assignmentId,
        active: nextActive,
        singleAttempt: nextSingleAttempt,
      },
    };
  } catch (err) {
    console.error('Error handleUpdateExamAssignment:', err);
    return {
      status: 500,
      body: {
        code: 'ASSIGNMENT_UPDATE_ERROR',
        error: 'Terjadi kendala saat memperbarui kuis kelas.',
      },
    };
  }
}

function arePublicQuestionsEqual(
  existingRaw: unknown,
  expected: PublicQuestionItem[]
): boolean {
  if (!Array.isArray(existingRaw) || existingRaw.length !== expected.length) {
    return false;
  }
  for (let i = 0; i < expected.length; i += 1) {
    const a = existingRaw[i];
    if (!a || typeof a !== 'object') return false;
    const rec = a as Record<string, unknown>;
    const b = expected[i];
    if (
      String(rec.id || '') !== b.id ||
      Number(rec.number || 0) !== b.number ||
      String(rec.difficulty || '') !== b.difficulty ||
      String(rec.type || '') !== b.type ||
      String(rec.question || '') !== b.question ||
      Number(rec.scoreWeight || 0) !== b.scoreWeight
    ) {
      return false;
    }
    const aOpts = Array.isArray(rec.options) ? rec.options : [];
    if (aOpts.length !== b.options.length) return false;
    for (let j = 0; j < b.options.length; j += 1) {
      if (String(aOpts[j] ?? '') !== b.options[j]) return false;
    }
  }
  return true;
}

function areVaultAnswersEqual(
  existingRaw: unknown,
  expected: VaultAnswerItem[]
): boolean {
  if (!Array.isArray(existingRaw) || existingRaw.length !== expected.length) {
    return false;
  }
  for (let i = 0; i < expected.length; i += 1) {
    const a = existingRaw[i];
    if (!a || typeof a !== 'object') return false;
    const rec = a as Record<string, unknown>;
    const b = expected[i];
    if (
      String(rec.id || '') !== b.id ||
      Number(rec.number || 0) !== b.number ||
      String(rec.type || '') !== b.type ||
      String(rec.question || '') !== b.question ||
      String(rec.answerKey || '') !== b.answerKey ||
      String(rec.explanation || '') !== b.explanation ||
      Number(rec.scoreWeight || 0) !== b.scoreWeight
    ) {
      return false;
    }
    const aOpts = Array.isArray(rec.options) ? rec.options : [];
    if (aOpts.length !== b.options.length) return false;
    for (let j = 0; j < b.options.length; j += 1) {
      if (String(aOpts[j] ?? '') !== b.options[j]) return false;
    }
  }
  return true;
}

function parseFirestoreTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function clampRuleText(
  raw: unknown,
  fallback: string,
  minLen: number,
  maxLen: number
): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  const base = cleaned.length >= minLen ? cleaned : fallback;
  return base.slice(0, maxLen);
}

// Endpoint Guru: Sinkronisasi Otomatis Seluruh Kuis Terbit & Pemulihan Vault yang Hilang
export async function handleSyncAllExamAssignments(
  authHeader: string | null | undefined,
  env: ExamEnv
): Promise<ExamApiResult> {
  const secret = resolveSigningSecret(env);
  if (!secret) {
    return {
      status: 503,
      body: {
        code: 'API_NOT_CONFIGURED',
        error: 'Konfigurasi keamanan server belum tersedia.',
      },
    };
  }

  let teacher: VerifiedTeacher;
  try {
    teacher = await verifyTeacherRequest(authHeader);
  } catch {
    return {
      status: 401,
      body: {
        code: 'UNAUTHORIZED_TEACHER',
        error: 'Sesi login guru tidak valid atau belum terverifikasi.',
      },
    };
  }

  try {
    const allAssignments = await firestoreListCollection(
      'examAssignments',
      teacher.idToken
    );
    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
    const nowMs = Date.now();

    const targetAssignments = allAssignments.filter((doc) => {
      if (!teacher.isInisiator && doc.data.ownerUid !== teacher.uid) {
        return false;
      }
      const createdMs =
        parseFirestoreTimestampMs(doc.data.createdAt) ||
        parseFirestoreTimestampMs(doc.data.updatedAt);
      if (createdMs > 0 && nowMs - createdMs >= THREE_DAYS_MS) {
        return false;
      }
      return true;
    });

    const syncedAssignments: Array<{
      assignmentId: string;
      quizTitle: string;
      subject: string;
      gradeLevel: string;
      questionCount: number;
      totalMaxScore: number;
    }> = [];
    const skippedDetails: Array<{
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
    }> = [];
    let skippedCount = 0;

    for (const doc of targetAssignments) {
      const assignmentId = String(doc.data.assignmentId || doc.id || '').trim();
      const quizId = String(doc.data.quizId || '').trim();
      const fallbackTitle = String(doc.data.quizTitle || 'Kuis Kelas').trim();
      const rombelName = String(doc.data.rombelName || 'Kelas SD').trim();

      if (!isValidAssignmentId(assignmentId) || !quizId) {
        skippedCount += 1;
        skippedDetails.push({
          assignmentId: assignmentId || doc.id,
          quizId,
          quizTitle: fallbackTitle,
          rombelName,
          reason: 'INVALID_ID',
        });
        continue;
      }

      let quizDoc: { id: string; data: Record<string, unknown> } | null = null;
      try {
        quizDoc = await firestoreGetDoc(
          `quizzes/${encodeURIComponent(quizId)}`,
          teacher.idToken
        );
      } catch (readErr) {
        const msg = readErr instanceof Error ? readErr.message : String(readErr);
        const reason = msg.startsWith('FIRESTORE_GET_FAILED:403:')
          ? 'QUIZ_READ_FORBIDDEN'
          : 'QUIZ_READ_FAILED';
        console.warn('Auto-sync quiz read failed:', assignmentId, quizId, msg);
        skippedCount += 1;
        skippedDetails.push({
          assignmentId,
          quizId,
          quizTitle: fallbackTitle,
          rombelName,
          reason,
          detail: msg.slice(0, 180),
        });
        continue;
      }

      if (!quizDoc) {
        console.warn('Auto-sync skipped: source quiz missing:', assignmentId, quizId);
        skippedCount += 1;
        skippedDetails.push({
          assignmentId,
          quizId,
          quizTitle: fallbackTitle,
          rombelName,
          reason: 'QUIZ_NOT_FOUND',
        });
        continue;
      }

      let sanitized: ReturnType<typeof sanitizeQuestions>;
      try {
        sanitized = sanitizeQuestions(quizDoc.data.questions);
      } catch (sanitizeErr) {
        const msg =
          sanitizeErr instanceof Error ? sanitizeErr.message : String(sanitizeErr);
        console.warn('Auto-sync skipped: quiz empty/invalid:', assignmentId, quizId, msg);
        skippedCount += 1;
        skippedDetails.push({
          assignmentId,
          quizId,
          quizTitle: fallbackTitle,
          rombelName,
          reason: 'QUIZ_EMPTY',
          detail: msg.slice(0, 180),
        });
        continue;
      }

      if (sanitized.publicQuestions.length === 0) {
        skippedCount += 1;
        skippedDetails.push({
          assignmentId,
          quizId,
          quizTitle: fallbackTitle,
          rombelName,
          reason: 'QUIZ_EMPTY',
        });
        continue;
      }

      const nextQuizTitle = clampRuleText(
        quizDoc.data.title || doc.data.quizTitle,
        'Kuis Kelas',
        2,
        140
      );
      const nextSubject = clampRuleText(
        quizDoc.data.subject || doc.data.subject,
        'Tematik SD',
        2,
        60
      );
      const nextGrade = clampRuleText(
        quizDoc.data.gradeLevel || doc.data.gradeLevel,
        'Kelas SD',
        2,
        40
      );
      const nextQuestionCount = sanitized.publicQuestions.length;
      const nextTotalMaxScore = Math.max(
        1,
        Math.min(3000, Math.round(sanitized.totalMaxScore || 10))
      );

      const vaultId = await deriveVaultId(secret, assignmentId);
      const existingVaultDoc = await firestoreGetDoc(
        `examAnswerVaults/${encodeURIComponent(vaultId)}`,
        teacher.idToken
      );

      const assignmentOutOfSync =
        String(doc.data.quizTitle || '') !== nextQuizTitle ||
        String(doc.data.subject || '') !== nextSubject ||
        String(doc.data.gradeLevel || '') !== nextGrade ||
        Number(doc.data.questionCount || 0) !== nextQuestionCount ||
        Number(doc.data.totalMaxScore || 0) !== nextTotalMaxScore;

      const vaultOutOfSync =
        !existingVaultDoc ||
        !arePublicQuestionsEqual(
          existingVaultDoc.data.publicQuestions,
          sanitized.publicQuestions
        ) ||
        !areVaultAnswersEqual(
          existingVaultDoc.data.answers,
          sanitized.vaultAnswers
        ) ||
        Number(existingVaultDoc.data.totalMaxScore || 0) !== nextTotalMaxScore;

      if (!assignmentOutOfSync && !vaultOutOfSync) {
        continue;
      }

      const assignmentUpdatePayload = {
        quizTitle: nextQuizTitle,
        subject: nextSubject,
        gradeLevel: nextGrade,
        questionCount: nextQuestionCount,
        totalMaxScore: nextTotalMaxScore,
      };

      const writes: Array<Record<string, unknown>> = [
        {
          update: {
            name: firestoreDocPath(`examAssignments/${assignmentId}`),
            fields: toFirestoreFields(assignmentUpdatePayload),
          },
          updateMask: {
            fieldPaths: Object.keys(assignmentUpdatePayload),
          },
          currentDocument: { exists: true },
          updateTransforms: [
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ];

      if (existingVaultDoc) {
        const vaultUpdatePayload = {
          publicQuestions: sanitized.publicQuestions,
          answers: sanitized.vaultAnswers,
          totalMaxScore: nextTotalMaxScore,
        };
        writes.push({
          update: {
            name: firestoreDocPath(`examAnswerVaults/${vaultId}`),
            fields: toFirestoreFields(vaultUpdatePayload),
          },
          updateMask: {
            fieldPaths: Object.keys(vaultUpdatePayload),
          },
          currentDocument: { exists: true },
          updateTransforms: [
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      } else {
        const realOwnerUid = String(doc.data.ownerUid || teacher.uid).trim();
        const vaultCreatePayload = {
          ownerUid:
            teacher.isInisiator && realOwnerUid ? realOwnerUid : teacher.uid,
          assignmentId,
          quizId,
          publicQuestions: sanitized.publicQuestions,
          answers: sanitized.vaultAnswers,
          totalMaxScore: nextTotalMaxScore,
        };
        writes.push({
          update: {
            name: firestoreDocPath(`examAnswerVaults/${vaultId}`),
            fields: toFirestoreFields(vaultCreatePayload),
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        });
      }

      const commitRes = await firestoreCommit(writes, teacher.idToken);
      if (commitRes.ok) {
        invalidateExamReadCaches(assignmentId);
        syncedAssignments.push({
          assignmentId,
          quizTitle: nextQuizTitle,
          subject: nextSubject,
          gradeLevel: nextGrade,
          questionCount: nextQuestionCount,
          totalMaxScore: nextTotalMaxScore,
        });
      } else {
        console.error(
          'Auto-sync assignment commit failed:',
          assignmentId,
          commitRes.status,
          commitRes.text
        );
        skippedCount += 1;
        skippedDetails.push({
          assignmentId,
          quizId,
          quizTitle: nextQuizTitle,
          rombelName,
          reason: 'COMMIT_FAILED',
          detail: `${commitRes.status}: ${commitRes.text.slice(0, 160)}`,
        });
      }
    }

    return {
      status: 200,
      body: {
        checkedCount: targetAssignments.length,
        syncedCount: syncedAssignments.length,
        skippedCount,
        syncedAssignments,
        skippedDetails,
      },
    };
  } catch (err) {
    console.error('Error handleSyncAllExamAssignments:', err);
    return {
      status: 500,
      body: {
        code: 'SYNC_ALL_ERROR',
        error: 'Terjadi kendala saat menyinkronkan kuis aktif.',
      },
    };
  }
}

// Endpoint Guru: Hapus Penerbitan Kuis & Vault Terkait
export async function handleDeleteExamAssignment(
  authHeader: string | null | undefined,
  rawAssignmentId: string,
  env: ExamEnv
): Promise<ExamApiResult> {
  const secret = resolveSigningSecret(env);

  let teacher: VerifiedTeacher;
  try {
    teacher = await verifyTeacherRequest(authHeader);
  } catch {
    return {
      status: 401,
      body: {
        code: 'UNAUTHORIZED_TEACHER',
        error: 'Sesi login guru tidak valid atau belum terverifikasi.',
      },
    };
  }

  const assignmentId = rawAssignmentId.trim();
  if (!isValidAssignmentId(assignmentId)) {
    return {
      status: 400,
      body: { code: 'INVALID_ASSIGNMENT_ID', error: 'ID penerbitan kuis tidak valid.' },
    };
  }

  try {
    const existingDoc = await firestoreGetDoc(
      `examAssignments/${encodeURIComponent(assignmentId)}`,
      teacher.idToken
    );
    if (!existingDoc) {
      return { status: 200, body: { deleted: true, assignmentId } };
    }

    if (!teacher.isInisiator && existingDoc.data.ownerUid !== teacher.uid) {
      return {
        status: 403,
        body: {
          code: 'FORBIDDEN_ASSIGNMENT',
          error: 'Anda tidak memiliki izin menghapus kuis milik guru lain.',
        },
      };
    }

    const writes: Array<Record<string, unknown>> = [
      { delete: firestoreDocPath(`examAssignments/${assignmentId}`) },
    ];

    const candidateSecrets = resolveCandidateSecrets(env);
    if (candidateSecrets.length > 0) {
      const deletedVaultIds = new Set<string>();
      for (const candidateSecret of candidateSecrets) {
        const vaultId = await deriveVaultId(candidateSecret, assignmentId);
        if (deletedVaultIds.has(vaultId)) continue;
        deletedVaultIds.add(vaultId);
        try {
          const vaultDoc = await firestoreGetDoc(
            `examAnswerVaults/${encodeURIComponent(vaultId)}`,
            teacher.idToken
          );
          if (
            vaultDoc &&
            (teacher.isInisiator || vaultDoc.data.ownerUid === teacher.uid)
          ) {
            writes.push({ delete: firestoreDocPath(`examAnswerVaults/${vaultId}`) });
          }
        } catch (vaultErr) {
          console.warn('Skipping vault lookup during assignment delete:', vaultErr);
        }
      }
    }

    let commitRes = await firestoreCommit(writes, teacher.idToken);

    // Fallback: jika penghapusan gabungan gagal karena dokumen vault berubah/tidak ada, hapus assignment-nya saja
    if (!commitRes.ok && writes.length > 1) {
      console.error(
        'handleDeleteExamAssignment combined commit failed:',
        commitRes.status,
        commitRes.text
      );
      commitRes = await firestoreCommit([writes[0]], teacher.idToken);
    }

    if (!commitRes.ok) {
      console.error(
        'handleDeleteExamAssignment commit failed:',
        commitRes.status,
        commitRes.text
      );
      const isForbidden = commitRes.status === 403;
      return {
        status: isForbidden ? 403 : 500,
        body: {
          code: isForbidden ? 'FORBIDDEN_ASSIGNMENT' : 'ASSIGNMENT_DELETE_FAILED',
          error: isForbidden
            ? 'Tidak memiliki izin menghapus kuis kelas ini. Pastikan akun Guru SD Anda aktif.'
            : 'Gagal menghapus kuis kelas.',
        },
      };
    }

    invalidateExamReadCaches(assignmentId);
    return { status: 200, body: { deleted: true, assignmentId } };
  } catch (err) {
    console.error('Error handleDeleteExamAssignment:', err);
    return {
      status: 500,
      body: {
        code: 'ASSIGNMENT_DELETE_ERROR',
        error: 'Terjadi kendala saat menghapus kuis kelas.',
      },
    };
  }
}

// Endpoint Siswa: Gerbang Masuk Ketat Tanpa Token (Validasi Kuis Aktif + Whitelist Siswa Rombel + Cek 1x Pengerjaan)
// STRICT: Tidak pernah mengembalikan answerKey maupun explanation!
export async function handleStudentEnterExam(
  body: unknown,
  env: ExamEnv
): Promise<ExamApiResult> {
  const candidateSecrets = resolveCandidateSecrets(env);
  const secret = candidateSecrets[0] || null;
  if (!secret) {
    return {
      status: 503,
      body: {
        code: 'API_NOT_CONFIGURED',
        error: 'Layanan ujian belum terkonfigurasi di server. Hubungi guru.',
      },
    };
  }

  const { assignmentId: rawAssignmentId, studentName: rawName } = (
    body && typeof body === 'object' ? body : {}
  ) as {
    assignmentId?: unknown;
    studentName?: unknown;
  };

  const assignmentId =
    typeof rawAssignmentId === 'string' ? rawAssignmentId.trim() : '';
  const studentName = normalizeStudentName(rawName);

  if (!isValidAssignmentId(assignmentId)) {
    return {
      status: 400,
      body: {
        code: 'INVALID_ASSIGNMENT',
        error: 'Pilih paket kuis dan kelas terlebih dahulu.',
      },
    };
  }

  if (studentName.length < 2) {
    return {
      status: 400,
      body: {
        code: 'INVALID_STUDENT_NAME',
        error: 'Masukkan Nama Lengkapmu (minimal 2 huruf) sebelum masuk kuis.',
      },
    };
  }

  try {
    const assignmentDoc = await firestoreGetDocCached(
      `examAssignments/${encodeURIComponent(assignmentId)}`
    );

    if (!assignmentDoc) {
      return {
        status: 404,
        body: {
          code: 'ASSIGNMENT_NOT_FOUND',
          error: 'Paket kuis kelas tidak ditemukan atau sudah dihapus oleh guru.',
        },
      };
    }

    if (assignmentDoc.data.active !== true) {
      return {
        status: 403,
        body: {
          code: 'ASSIGNMENT_INACTIVE',
          error: 'Kuis ini sedang dinonaktifkan oleh guru. Tunggu sampai guru mengaktifkannya kembali.',
        },
      };
    }

    const rombelId = String(assignmentDoc.data.rombelId || '');
    const rombelName = String(assignmentDoc.data.rombelName || 'Kelas SD');
    if (!rombelId) {
      return {
        status: 404,
        body: {
          code: 'ROMBEL_NOT_BOUND',
          error: 'Kuis ini belum terhubung ke kelas resmi.',
        },
      };
    }

    const studentDocs = await firestoreListCollectionCached(
      `rombels/${encodeURIComponent(rombelId)}/students`
    );

    const normalizedInputName = studentName.toLowerCase();
    const matchedStudent = studentDocs.find((stu) => {
      const registered = normalizeStudentName(stu.data.studentName).toLowerCase();
      return registered === normalizedInputName;
    });

    if (!matchedStudent) {
      return {
        status: 403,
        body: {
          code: 'STUDENT_NOT_REGISTERED',
          error: `Akses ditolak: Nama "${studentName}" belum terdaftar di daftar siswa resmi kelas ${rombelName}. Pastikan ejaan nama lengkapmu sesuai dengan yang didaftarkan guru.`,
        },
      };
    }

    const officialStudentName = String(matchedStudent.data.studentName);
    const singleAttempt = assignmentDoc.data.singleAttempt === true;

    const [alreadyLocked, vaultHit] = await Promise.all([
      singleAttempt
        ? hasExistingAttemptLock(assignmentId, matchedStudent.id, candidateSecrets)
        : Promise.resolve(false),
      findExistingVaultDocCached(assignmentId, candidateSecrets),
    ]);

    if (alreadyLocked) {
      return {
        status: 409,
        body: {
          code: 'ALREADY_SUBMITTED',
          error: `Akses ditolak: ${officialStudentName} sudah pernah mengerjakan dan mengumpulkan kuis ini (batas 1x pengerjaan).`,
        },
      };
    }

    const vaultDoc = vaultHit?.vaultDoc || null;
    if (!vaultDoc || !Array.isArray(vaultDoc.data.publicQuestions)) {
      return {
        status: 404,
        body: {
          code: 'QUESTIONS_NOT_READY',
          error:
            'Soal kuis ini sedang disiapkan otomatis oleh sistem. Mohon tunggu sebentar lalu tekan Mulai Kerjakan Kuis lagi.',
        },
      };
    }

    // Pastikan hanya field publik yang dikirim (tanpa answerKey / explanation)
    const rawQuestions = vaultDoc.data.publicQuestions;
    const safeQuestions: PublicQuestionItem[] = rawQuestions.map((item, idx) => {
      const q = (item && typeof item === 'object' ? item : {}) as Record<
        string,
        unknown
      >;
      return {
        id: typeof q.id === 'string' && q.id ? q.id : `q-${idx + 1}`,
        number: typeof q.number === 'number' ? q.number : idx + 1,
        difficulty: typeof q.difficulty === 'string' ? q.difficulty : 'Sedang',
        type: typeof q.type === 'string' ? q.type : 'Pilihan Ganda',
        question: typeof q.question === 'string' ? q.question : '',
        options: Array.isArray(q.options)
          ? q.options.filter((o): o is string => typeof o === 'string')
          : [],
        scoreWeight: typeof q.scoreWeight === 'number' ? q.scoreWeight : 10,
      };
    });

    const gradeLevel = String(assignmentDoc.data.gradeLevel || 'Kelas SD');
    const stripSchoolNumber = (raw: string): string =>
      raw
        .replace(
          /\bsd\s*(?:negeri|n|swasta|s|it|muhammadiyah|kristen|katolik|inpres|mi)?\s*\d+\b/gi,
          ' '
        )
        .replace(/\bsekolah\s+dasar\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const isUpperGrade = (raw?: string): boolean => {
      if (!raw) return false;
      const text = stripSchoolNumber(String(raw));
      if (!text) return false;
      return (
        /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*[456](?![0-9])\b/i.test(text) ||
        /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*[456]\s*[-/.]?\s*[a-z]\b/i.test(text) ||
        /\b[456]\s*[-/.]?\s*[a-z]\b/i.test(text) ||
        /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:iv|vi|v)(?![ivx])\b/i.test(text) ||
        /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:iv|vi|v)\s*[-/.]?\s*[a-z]\b/i.test(text) ||
        /\b(?:iv|vi|v)\s*[-/.]?\s*[a-z]\b/i.test(text) ||
        /\bfase\s*c\b/i.test(text)
      );
    };
    const isLowerGrade = (raw?: string): boolean => {
      if (!raw) return false;
      const text = stripSchoolNumber(String(raw));
      if (!text) return false;
      return (
        /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*[123](?![0-9])\b/i.test(text) ||
        /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*[123]\s*[-/.]?\s*[a-z]\b/i.test(text) ||
        /\b[123]\s*[-/.]?\s*[a-z]\b/i.test(text) ||
        /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:iii|ii|i)(?![ivx])\b/i.test(text) ||
        /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:iii|ii|i)\s*[-/.]?\s*[a-z]\b/i.test(text) ||
        /\b(?:iii|ii|i)\s*[-/.]?\s*[a-z]\b/i.test(text) ||
        /\bfase\s*a\b/i.test(text)
      );
    };
    const noTimeLimit = isUpperGrade(rombelName)
      ? false
      : isLowerGrade(rombelName)
      ? true
      : isUpperGrade(gradeLevel)
      ? false
      : isLowerGrade(gradeLevel);

    const hasPg = safeQuestions.some((q) => q.type !== 'Isian Singkat');
    const hasShort = safeQuestions.some((q) => q.type === 'Isian Singkat');
    const isPgOnly = hasPg && !hasShort;
    const qCount = safeQuestions.length;
    const durationMinutes = noTimeLimit
      ? 0
      : qCount <= 3
      ? isPgOnly
        ? 2
        : 4
      : qCount <= 5
      ? isPgOnly
        ? 3
        : 5
      : qCount <= 10
      ? isPgOnly
        ? 6
        : 8
      : qCount <= 15
      ? isPgOnly
        ? 8
        : 10
      : isPgOnly
      ? Math.max(8, Math.ceil((qCount * 8) / 15))
      : Math.max(10, Math.ceil((qCount * 10) / 15));

    return {
      status: 200,
      body: {
        session: {
          assignmentId,
          rombelId,
          rombelName,
          quizId: String(assignmentDoc.data.quizId || ''),
          quizTitle: String(assignmentDoc.data.quizTitle || 'Kuis Kelas'),
          subject: String(assignmentDoc.data.subject || 'Tematik SD'),
          gradeLevel,
          studentId: matchedStudent.id,
          studentName: officialStudentName,
          singleAttempt,
          totalMaxScore: Number(assignmentDoc.data.totalMaxScore || 0),
          durationMinutes,
          questions: safeQuestions,
        },
      },
    };
  } catch (err) {
    console.error('Error handleStudentEnterExam:', err);
    return {
      status: 500,
      body: {
        code: 'EXAM_ENTER_ERROR',
        error: 'Terjadi kendala saat memverifikasi akses kuis. Silakan coba lagi.',
      },
    };
  }
}

// Endpoint Siswa: Submit Jawaban & Hitung Nilai Otomatis di Backend/Worker
export async function handleStudentSubmitExam(
  body: unknown,
  env: ExamEnv
): Promise<ExamApiResult> {
  const candidateSecrets = resolveCandidateSecrets(env);
  const secret = candidateSecrets[0] || null;
  if (!secret) {
    return {
      status: 503,
      body: {
        code: 'API_NOT_CONFIGURED',
        error: 'Layanan penilaian belum terkonfigurasi di server.',
      },
    };
  }

  const {
    assignmentId: rawAssignmentId,
    studentId: rawStudentId,
    studentName: rawStudentName,
    answers: rawAnswers,
    exitAttemptCount: rawExitAttemptCount,
  } = (body && typeof body === 'object' ? body : {}) as {
    assignmentId?: unknown;
    studentId?: unknown;
    studentName?: unknown;
    answers?: unknown;
    exitAttemptCount?: unknown;
  };

  const parsedExitCount = Number(rawExitAttemptCount);
  const exitAttemptCount = Number.isFinite(parsedExitCount)
    ? Math.max(0, Math.min(999, Math.round(parsedExitCount)))
    : 0;

  const assignmentId =
    typeof rawAssignmentId === 'string' ? rawAssignmentId.trim() : '';
  const studentId = typeof rawStudentId === 'string' ? rawStudentId.trim() : '';
  const studentNameInput = normalizeStudentName(rawStudentName);

  if (!isValidAssignmentId(assignmentId) || !studentId || !studentNameInput) {
    return {
      status: 400,
      body: {
        code: 'INVALID_SUBMIT_PAYLOAD',
        error: 'Data pengiriman jawaban tidak lengkap.',
      },
    };
  }

  try {
    const assignmentDoc = await firestoreGetDocCached(
      `examAssignments/${encodeURIComponent(assignmentId)}`
    );
    if (!assignmentDoc) {
      return {
        status: 404,
        body: {
          code: 'ASSIGNMENT_NOT_FOUND',
          error: 'Paket kuis tidak ditemukan.',
        },
      };
    }

    if (assignmentDoc.data.active !== true) {
      return {
        status: 403,
        body: {
          code: 'ASSIGNMENT_INACTIVE',
          error: 'Kuis ini sudah dinonaktifkan oleh guru.',
        },
      };
    }

    const rombelId = String(assignmentDoc.data.rombelId || '');
    const rombelName = String(assignmentDoc.data.rombelName || 'Kelas SD');
    const ownerUid = String(assignmentDoc.data.ownerUid || '');
    const quizId = String(assignmentDoc.data.quizId || '');
    const quizTitle = String(assignmentDoc.data.quizTitle || 'Kuis Kelas');
    const singleAttempt = assignmentDoc.data.singleAttempt === true;

    const cachedRoster = await firestoreListCollectionCached(
      `rombels/${encodeURIComponent(rombelId)}/students`
    ).catch(() => null);
    const studentDoc =
      cachedRoster?.find((s) => s.id === studentId) ||
      (await firestoreGetDoc(
        `rombels/${encodeURIComponent(rombelId)}/students/${encodeURIComponent(studentId)}`
      ));
    if (!studentDoc) {
      return {
        status: 403,
        body: {
          code: 'STUDENT_NOT_REGISTERED',
          error: `Nama siswa tidak ditemukan pada daftar resmi kelas ${rombelName}.`,
        },
      };
    }

    const officialStudentName = String(studentDoc.data.studentName || '');
    if (
      normalizeStudentName(officialStudentName).toLowerCase() !==
      studentNameInput.toLowerCase()
    ) {
      return {
        status: 403,
        body: {
          code: 'STUDENT_MISMATCH',
          error: 'Identitas siswa tidak cocok dengan daftar resmi rombel.',
        },
      };
    }

    const lockId = await deriveAttemptLockId(secret, assignmentId, studentId);
    if (singleAttempt) {
      const alreadyLocked = await hasExistingAttemptLock(
        assignmentId,
        studentId,
        candidateSecrets
      );
      if (alreadyLocked) {
        return {
          status: 409,
          body: {
            code: 'ALREADY_SUBMITTED',
            error: `${officialStudentName} sudah pernah mengumpulkan kuis ini (batas 1x pengerjaan).`,
          },
        };
      }
    }

    const vaultHit = await findExistingVaultDocCached(assignmentId, candidateSecrets);
    const vaultDoc = vaultHit?.vaultDoc || null;
    if (!vaultDoc || !Array.isArray(vaultDoc.data.answers)) {
      return {
        status: 404,
        body: {
          code: 'ANSWER_VAULT_NOT_FOUND',
          error:
            'Kunci jawaban kuis sedang disiapkan otomatis oleh sistem. Silakan coba kumpulkan ulang sebentar lagi.',
        },
      };
    }

    const answerMap = new Map<string, string>();
    if (Array.isArray(rawAnswers)) {
      for (const item of rawAnswers) {
        if (item && typeof item === 'object') {
          const entry = item as { questionId?: unknown; answer?: unknown };
          if (typeof entry.questionId === 'string') {
            answerMap.set(
              entry.questionId.trim(),
              typeof entry.answer === 'string' ? entry.answer.trim() : ''
            );
          }
        }
      }
    }

    const vaultItems = vaultDoc.data.answers as VaultAnswerItem[];
    let totalScore = 0;
    let maxScore = 0;
    let correctCount = 0;

    const gradedResults = vaultItems.map((vaultItem, idx) => {
      const qId = String(vaultItem.id || `q-${idx + 1}`);
      const weight =
        typeof vaultItem.scoreWeight === 'number' && vaultItem.scoreWeight > 0
          ? vaultItem.scoreWeight
          : 10;
      const userAnswer = answerMap.get(qId) || '';
      const isCorrect = evaluateStudentAnswer(vaultItem, userAnswer);
      const earnedScore = isCorrect ? weight : 0;

      maxScore += weight;
      totalScore += earnedScore;
      if (isCorrect) correctCount += 1;

      return {
        questionId: qId,
        number: typeof vaultItem.number === 'number' ? vaultItem.number : idx + 1,
        question: String(vaultItem.question || ''),
        userAnswer,
        isCorrect,
        earnedScore,
        maxScore: weight,
        correctAnswer: String(vaultItem.answerKey || ''),
        explanation: String(vaultItem.explanation || ''),
      };
    });

    const percentage =
      maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;

    const submissionId = singleAttempt
      ? `sub-${lockId}`
      : `sub-${lockId.slice(0, 24)}-${Date.now()}`;

    const storedAnswers = gradedResults.map((r) => ({
      questionId: r.questionId,
      number: r.number,
      userAnswer: r.userAnswer.slice(0, 500),
      isCorrect: r.isCorrect,
      earnedScore: r.earnedScore,
      maxScore: r.maxScore,
    }));

    const submissionFields = toFirestoreFields({
      assignmentId,
      ownerUid,
      rombelId,
      rombelName,
      quizId,
      quizTitle,
      studentId,
      studentName: officialStudentName,
      totalScore,
      maxScore,
      percentage,
      correctCount,
      totalQuestions: gradedResults.length,
      answers: storedAnswers,
      exitAttemptCount,
    });

    const writes: Array<Record<string, unknown>> = [
      {
        update: {
          name: firestoreDocPath(`examSubmissions/${submissionId}`),
          fields: submissionFields,
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'submittedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ];

    if (singleAttempt) {
      writes.push({
        update: {
          name: firestoreDocPath(`examAttemptLocks/${lockId}`),
          fields: toFirestoreFields({
            assignmentId,
            rombelId,
          }),
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        ],
      });
    }

    const commitRes = await firestoreCommit(writes);
    if (isAlreadyExistsCommitResponse(commitRes.status, commitRes.text)) {
      return {
        status: 409,
        body: {
          code: 'ALREADY_SUBMITTED',
          error: `${officialStudentName} sudah pernah mengumpulkan kuis ini.`,
        },
      };
    }

    if (!commitRes.ok) {
      console.error('Submit exam commit failed:', commitRes.status, commitRes.text);
      return {
        status: 500,
        body: {
          code: 'SUBMISSION_SAVE_FAILED',
          error: 'Gagal menyimpan hasil kuis ke database.',
        },
      };
    }

    return {
      status: 200,
      body: {
        submissionId,
        assignmentId,
        rombelName,
        quizTitle,
        studentName: officialStudentName,
        totalScore,
        maxScore,
        percentage,
        correctCount,
        totalQuestions: gradedResults.length,
        results: gradedResults,
      },
    };
  } catch (err) {
    console.error('Error handleStudentSubmitExam:', err);
    return {
      status: 500,
      body: {
        code: 'EXAM_SUBMIT_ERROR',
        error: 'Terjadi kendala saat menilai jawaban kuis.',
      },
    };
  }
}
