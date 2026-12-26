import type {
  TeacherAccessRecord,
  TkaPackage,
  TkaQuestion,
  TkaQuestionScoreDetail,
  TkaSubjectBreakdown,
  TkaSubmission,
} from '../types/kelasSaku';

/**
 * Menghapus penomoran nama sekolah (contoh: "SDN 06", "SD Negeri 6") agar
 * pemeriksaan kelas tidak salah mendeteksi angka 6 dari nama sekolah.
 */
function stripSchoolNumbers(raw: string): string {
  return (raw || '')
    .replace(
      /\bsd\s*(?:negeri|n|swasta|s|it|muhammadiyah|kristen|katolik|inpres|mi)?\s*\d+\b/gi,
      ' '
    )
    .replace(/\bsekolah\s+dasar\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mengecek apakah sebuah label kelas/rombel secara eksplisit mewakili Kelas 6 SD.
 * Catatan: "Fase C" saja TIDAK dianggap otomatis Kelas 6 karena mencakup Kelas 5.
 */
export function isGrade6ClassLabel(raw?: string | null): boolean {
  if (!raw) return false;
  const cleaned = stripSchoolNumbers(String(raw));
  if (!cleaned) return false;

  // Contoh rentang eksplisit guru mapel "Kelas 1-6" atau "Kelas 1–6" atau "Kelas 1 s.d. 6"
  if (/\b(?:kelas|kls|rombel)?\s*1\s*(?:[-–—]|s\.?d\.?)\s*6\b/i.test(cleaned)) {
    return true;
  }

  // Contoh: "6", "6A", "6 B", "Kelas 6", "Kelas 6A", "Kelas VI", "VI A", "VI-B", "Grade 6"
  if (/^\s*(?:6|vi)(?:\s*[-/.]?\s*[a-z])?\s*$/i.test(cleaned)) {
    return true;
  }
  if (
    /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:6|vi)(?![0-9ivx])\b/i.test(cleaned) ||
    /\b(?:kelas|kls|rombel|grade)\s*[-.:]?\s*(?:6|vi)\s*[-/.]?\s*[a-z]\b/i.test(cleaned) ||
    /\b(?:6|vi)\s*[-/.]?\s*[a-z]\b/i.test(cleaned)
  ) {
    return true;
  }

  return false;
}

/**
 * Mengambil seluruh daftar kelas yang diampu guru dari berbagai properti akun
 * (`assignedClasses`, `kelas_diampu`, dan `schoolClass`).
 */
export function getTeacherAssignedClasses(
  record?: TeacherAccessRecord | null
): string[] {
  if (!record) return [];
  const list: string[] = [];

  if (Array.isArray(record.assignedClasses)) {
    for (const item of record.assignedClasses) {
      if (typeof item === 'string' && item.trim()) list.push(item.trim());
    }
  }
  if (Array.isArray(record.kelas_diampu)) {
    for (const item of record.kelas_diampu) {
      if (typeof item === 'string' && item.trim()) list.push(item.trim());
    }
  }
  if (typeof record.schoolClass === 'string' && record.schoolClass.trim()) {
    list.push(record.schoolClass.trim());
  }

  return Array.from(new Set(list));
}

/**
 * Kontrol akses ketat: hanya Inisiator atau akun guru aktif yang terdaftar
 * mengampu Kelas 6 (via `kelas_diampu`, `assignedClasses`, atau `schoolClass`)
 * yang boleh melihat dan membuka menu Kelola Simulasi & TKA.
 */
export function canTeacherManageTka(
  record?: TeacherAccessRecord | null,
  isInisiator = false
): boolean {
  if (isInisiator) return true;
  if (!record || record.active !== true) return false;
  if (record.role === 'inisiator') return true;

  const classes = getTeacherAssignedClasses(record);
  if (classes.some((label) => isGrade6ClassLabel(label))) {
    return true;
  }

  return false;
}

export function normalizeTkaStudentName(name: string): string {
  return (name || '').trim().replace(/\s+/g, ' ');
}

export function isValidTkaPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test((pin || '').trim());
}

/**
 * Hash PIN SHA-256 dengan fallback deterministik sederhana agar tetap berjalan
 * pada konteks browser non-HTTPS lokal (bila Web Crypto unavailable).
 */
export async function hashTkaPin(pin: string, salt = 'ks-tka-v1'): Promise<string> {
  const clean = `${salt}:${(pin || '').trim()}`;
  try {
    if (
      typeof globalThis !== 'undefined' &&
      globalThis.crypto &&
      globalThis.crypto.subtle
    ) {
      const data = new TextEncoder().encode(clean);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback ke hash deterministik non-crypto bila subtle gagal
  }

  let h1 = 0xdeadbeef ^ clean.length;
  let h2 = 0x41c6ce57 ^ clean.length;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

/**
 * ID deterministik per (paket, nama siswa ternormalisasi) agar satu siswa hanya
 * dapat mengumpulkan tepat 1 kali untuk setiap paket Simulasi UN maupun TKA.
 */
export async function buildTkaSubmissionId(
  packageId: string,
  studentName: string
): Promise<string> {
  const cleanName = normalizeTkaStudentName(studentName).toLowerCase();
  const safePkg = (packageId || 'pkg')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 60);
  const digest = (await hashTkaPin(cleanName, `sub:${safePkg}`)).slice(0, 20);
  return `tkas-${safePkg}-${digest}`;
}

/**
 * Validasi Nama Lengkap dan PIN terhadap 1 paket TKA aktif.
 */
export async function verifyStudentPinForPackage(
  pkg: TkaPackage,
  rawName: string,
  rawPin: string
): Promise<boolean> {
  const cleanName = normalizeTkaStudentName(rawName).toLowerCase();
  const cleanPin = (rawPin || '').trim();
  if (cleanName.length < 2 || !isValidTkaPinFormat(cleanPin)) return false;

  const pinHash = await hashTkaPin(cleanPin, pkg.id);
  const legacyHash = await hashTkaPin(cleanPin);

  if (pkg.pinMode === 'per_student') {
    const matched = (pkg.studentPins || []).find(
      (entry) => normalizeTkaStudentName(entry.studentName).toLowerCase() === cleanName
    );
    if (!matched) return false;
    if (matched.pinHash && (matched.pinHash === pinHash || matched.pinHash === legacyHash)) {
      return true;
    }
    if (matched.pin && matched.pin.trim() === cleanPin) {
      return true;
    }
    return false;
  }

  // Mode 1 PIN Kelas
  if (pkg.classPinHash && (pkg.classPinHash === pinHash || pkg.classPinHash === legacyHash)) {
    return true;
  }
  if (pkg.classPin && pkg.classPin.trim() === cleanPin) {
    return true;
  }
  return false;
}

/**
 * Acak deterministik berdasarkan seed (Nama + Package ID) agar urutan soal
 * tetap konsisten meski halaman di-refresh di tengah pengerjaan.
 */
export function buildQuestionOrder(
  questions: TkaQuestion[],
  acakSoal: boolean,
  seedText: string
): string[] {
  const ids = questions.map((q) => q.id);
  if (!acakSoal || ids.length <= 1) return ids;

  let seed = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    seed = (seed * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const shuffled = [...ids];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function normalizeChoiceLetter(val: string): string {
  const match = (val || '').trim().match(/^([A-D])(?:\s*[.):\-]|\s*$)/i);
  return match ? match[1].toUpperCase() : (val || '').trim().toUpperCase();
}

function normalizeTextAnswer(val: string): string {
  return (val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,!?]+$/g, '')
    .toLowerCase();
}

export function evaluateTkaQuestionAnswer(
  question: TkaQuestion,
  rawAnswer: string
): boolean {
  const cleanUser = (rawAnswer || '').trim();
  const cleanKey = (question.kunci || '').trim();
  if (!cleanUser || !cleanKey) return false;

  if (question.tipe === 'pg') {
    const userLetter = normalizeChoiceLetter(cleanUser);
    const keyLetter = normalizeChoiceLetter(cleanKey);
    if (/^[A-D]$/.test(userLetter) && /^[A-D]$/.test(keyLetter)) {
      return userLetter === keyLetter;
    }
    return normalizeTextAnswer(cleanUser) === normalizeTextAnswer(cleanKey);
  }

  if (question.tipe === 'pg_kompleks') {
    const parseSet = (str: string) =>
      Array.from(
        new Set(
          str
            .split(/[,;|]/)
            .map((part) => normalizeChoiceLetter(part))
            .filter(Boolean)
        )
      ).sort();
    const userSet = parseSet(cleanUser);
    const keySet = parseSet(cleanKey);
    return (
      userSet.length > 0 &&
      userSet.length === keySet.length &&
      userSet.every((item, idx) => item === keySet[idx])
    );
  }

  if (question.tipe === 'benar_salah') {
    const norm = (s: string) => {
      const lower = s.trim().toLowerCase();
      if (lower.startsWith('b') || lower === 'true') return 'benar';
      if (lower.startsWith('s') || lower === 'false') return 'salah';
      return lower;
    };
    return norm(cleanUser) === norm(cleanKey);
  }

  // Isian Singkat: pisahkan alternatif kunci dengan '|'
  const normUser = normalizeTextAnswer(cleanUser);
  const variants = cleanKey
    .split('|')
    .map((v) => normalizeTextAnswer(v))
    .filter(Boolean);
  return variants.some((v) => v === normUser);
}

export function computeTkaSubmission(params: {
  pkg: TkaPackage;
  studentName: string;
  answers: Record<string, string>;
  durationSeconds: number;
  status: 'selesai' | 'waktu_habis';
  ownerUid?: string;
  submissionId?: string;
}): TkaSubmission {
  const { pkg, studentName, answers, durationSeconds, status } = params;

  let totalScore = 0;
  let maxScore = 0;
  let correctCount = 0;

  const subjectMap = new Map<
    string,
    { correct: number; total: number; earned: number; max: number }
  >();
  const competencyMap = new Map<
    string,
    { correct: number; total: number; earned: number; max: number }
  >();

  const questionResults: TkaQuestionScoreDetail[] = pkg.questions.map((q) => {
    const userAnswer = (answers[q.id] || '').trim();
    const weight = Number.isFinite(q.bobot) && q.bobot > 0 ? Math.round(q.bobot) : 10;
    const isCorrect = evaluateTkaQuestionAnswer(q, userAnswer);
    const earned = isCorrect ? weight : 0;

    maxScore += weight;
    totalScore += earned;
    if (isCorrect) correctCount += 1;

    const mapelKey = (q.mapel || 'Umum').trim();
    const subj = subjectMap.get(mapelKey) || { correct: 0, total: 0, earned: 0, max: 0 };
    subj.total += 1;
    subj.max += weight;
    subj.earned += earned;
    if (isCorrect) subj.correct += 1;
    subjectMap.set(mapelKey, subj);

    const compKey = (q.kompetensi || mapelKey).trim();
    const comp = competencyMap.get(compKey) || { correct: 0, total: 0, earned: 0, max: 0 };
    comp.total += 1;
    comp.max += weight;
    comp.earned += earned;
    if (isCorrect) comp.correct += 1;
    competencyMap.set(compKey, comp);

    return {
      questionId: q.id,
      mapel: mapelKey,
      kompetensi: compKey,
      pertanyaan: q.pertanyaan,
      tipe: q.tipe,
      userAnswer,
      correctAnswer: q.kunci,
      isCorrect,
      earnedScore: earned,
      maxScore: weight,
      pembahasan: q.pembahasan,
    };
  });

  const toBreakdown = (
    map: Map<string, { correct: number; total: number; earned: number; max: number }>
  ): TkaSubjectBreakdown[] =>
    Array.from(map.entries()).map(([label, stat]) => ({
      key: label.toLowerCase().replace(/\s+/g, '-'),
      label,
      correctCount: stat.correct,
      totalQuestions: stat.total,
      earnedScore: stat.earned,
      maxScore: stat.max,
      percentage: stat.max > 0 ? Math.round((stat.earned / stat.max) * 100) : 0,
    }));

  const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;

  return {
    id:
      params.submissionId ||
      `tkasub-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    packageId: pkg.id,
    packageTitle: pkg.judul,
    packageType: pkg.jenis,
    ownerUid: params.ownerUid || pkg.ownerUid || 'local',
    schoolName: pkg.schoolName || '',
    studentName: normalizeTkaStudentName(studentName),
    totalScore,
    maxScore,
    percentage,
    correctCount,
    totalQuestions: pkg.questions.length,
    durationSeconds: Math.max(0, Math.round(durationSeconds)),
    status,
    subjectBreakdown: toBreakdown(subjectMap),
    competencyBreakdown: toBreakdown(competencyMap),
    questionResults,
    submittedAtMs: Date.now(),
  };
}

export function formatDurationCompact(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
