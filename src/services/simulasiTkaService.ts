import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  TkaExamDraft,
  TkaPackage,
  TkaQuestion,
  TkaRosterStudent,
  TkaSubmission,
} from '../types/kelasSaku';
import {
  buildTkaSubmissionId,
  hashTkaPin,
  normalizeTkaStudentName,
  verifyStudentPinForPackage,
} from '../utils/tkaAccess';

const LOCAL_PACKAGES_KEY = 'ks_tka_packages_v1';
const LOCAL_SUBMISSIONS_KEY = 'ks_tka_submissions_v1';
const LOCAL_ROSTER_KEY = 'ks_tka_roster_v1';
const LOCAL_DRAFT_PREFIX = 'ks_tka_draft_v1:';
const LOCAL_COMPLETED_KEY = 'ks_tka_completed_v1';
const LOCAL_TEACHER_PINS_KEY = 'ks_tka_teacher_pins_v1';
const LOCAL_TEACHER_ROSTER_PINS_KEY = 'ks_tka_teacher_roster_pins_v1';
const LOCAL_UNSYNCED_PKG_IDS_KEY = 'ks_tka_unsynced_pkgs_v1';
const LOCAL_UNSYNCED_SUB_IDS_KEY = 'ks_tka_unsynced_subs_v1';
const LOCAL_UNSYNCED_ROSTER_IDS_KEY = 'ks_tka_unsynced_roster_v1';
const TKA_CACHE_TTL_MS = 15_000;
export const TKA_PACKAGE_RETENTION_MS = 3 * 24 * 60 * 60 * 1000; // 3 hari (72 jam)

let activePackagesCache: { data: TkaPackage[]; expiresAt: number } | null = null;

export function getTkaPackageAgeReferenceMs(pkg: Pick<TkaPackage, 'updatedAtMs' | 'createdAtMs'>): number {
  return pkg.updatedAtMs || pkg.createdAtMs || 0;
}

export function isTkaPackageExpired(
  pkg: Pick<TkaPackage, 'status' | 'updatedAtMs' | 'createdAtMs'>,
  nowMs = Date.now()
): boolean {
  // Mode hapus otomatis hanya aktif untuk paket dengan status publikasi 'aktif'
  if (pkg.status !== 'aktif') return false;
  const ref = getTkaPackageAgeReferenceMs(pkg);
  if (!ref) return false;
  return nowMs - ref >= TKA_PACKAGE_RETENTION_MS;
}

export function formatTkaExpiryRemaining(
  pkg: Pick<TkaPackage, 'status' | 'updatedAtMs' | 'createdAtMs'>,
  nowMs = Date.now()
): string {
  if (pkg.status === 'draft') return 'Draft · Tidak terhapus otomatis';
  if (pkg.status !== 'aktif') return 'Arsip · Tidak terhapus otomatis';
  const ref = getTkaPackageAgeReferenceMs(pkg);
  if (!ref) return 'Aktif 3 hari';
  const remainingMs = Math.max(0, TKA_PACKAGE_RETENTION_MS - (nowMs - ref));
  if (remainingMs <= 0) return 'Segera dibersihkan';
  const totalHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  if (totalHours >= 24) {
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    return hours > 0 ? `Hapus otomatis dlm ${days} hr ${hours} jam` : `Hapus otomatis dlm ${days} hari`;
  }
  return `Hapus otomatis dlm ${totalHours} jam`;
}

function cleanupPackageLocalTrash(packageIds: string[]): void {
  const uniqueIds = Array.from(new Set(packageIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;
  const idSet = new Set(uniqueIds);

  // Hapus paket kadaluarsa/terhapus dari cache lokal
  const remainingPkgs = getLocalPackages().filter((p) => !idSet.has(p.id));
  saveLocalPackages(remainingPkgs);

  // Bersihkan brankas PIN lokal paket terkait
  const pinVault = readTeacherPinVault();
  let vaultChanged = false;
  for (const id of uniqueIds) {
    if (pinVault[id]) {
      delete pinVault[id];
      vaultChanged = true;
    }
  }
  if (vaultChanged) {
    writeJsonLocal(LOCAL_TEACHER_PINS_KEY, pinVault);
  }

  // Bersihkan draf siswa sementara yang sudah tidak terpakai
  if (typeof window !== 'undefined') {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key || !key.startsWith(LOCAL_DRAFT_PREFIX)) continue;
        for (const id of uniqueIds) {
          if (key.startsWith(`${LOCAL_DRAFT_PREFIX}${id}:`)) {
            keysToRemove.push(key);
            break;
          }
        }
      }
      for (const k of keysToRemove) {
        window.localStorage.removeItem(k);
      }
    } catch {
      // Abaikan jika browser membatasi akses localStorage
    }
  }

  // Bersihkan ID yang sudah dihapus dari daftar tunggu sinkronisasi offline
  removeUnsyncedIds(LOCAL_UNSYNCED_PKG_IDS_KEY, uniqueIds);

  invalidateTkaPackagesCache();
}

/**
 * Membersihkan otomatis Paket & Jadwal (beserta Bank Soal di dalamnya)
 * berstatus publikasi 'aktif' yang sudah melewati masa simpan 3 hari (72 jam)
 * dari Firestore & sampah lokal. Paket berstatus 'draft' atau 'arsip' tidak terhapus.
 */
export async function purgeExpiredTkaPackages(
  packages: TkaPackage[]
): Promise<{
  activePackages: TkaPackage[];
  deletedCount: number;
  deletedTitles: string[];
}> {
  const nowMs = Date.now();
  const expired: TkaPackage[] = [];
  const activePackages: TkaPackage[] = [];

  for (const pkg of packages) {
    if (isTkaPackageExpired(pkg, nowMs)) {
      expired.push(pkg);
    } else {
      activePackages.push(pkg);
    }
  }

  if (expired.length === 0) {
    return { activePackages, deletedCount: 0, deletedTitles: [] };
  }

  const expiredIds = expired.map((p) => p.id);
  cleanupPackageLocalTrash(expiredIds);

  await Promise.allSettled(
    expiredIds.map((id) => deleteDoc(doc(db, 'simulasiTkaPackages', id)))
  );

  return {
    activePackages,
    deletedCount: expired.length,
    deletedTitles: expired.map((p) => p.judul),
  };
}

function readJsonLocal<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonLocal(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Abaikan jika localStorage penuh / dibatasi browser
  }
}

function readUnsyncedIds(key: string): Set<string> {
  const list = readJsonLocal<string[]>(key, []);
  return new Set(Array.isArray(list) ? list.filter((id) => typeof id === 'string' && id.length > 0) : []);
}

function addUnsyncedId(key: string, id: string): void {
  if (!id) return;
  const set = readUnsyncedIds(key);
  set.add(id);
  writeJsonLocal(key, Array.from(set));
}

function removeUnsyncedIds(key: string, ids: string[]): void {
  if (ids.length === 0) return;
  const set = readUnsyncedIds(key);
  let changed = false;
  for (const id of ids) {
    if (set.delete(id)) changed = true;
  }
  if (changed) {
    writeJsonLocal(key, Array.from(set));
  }
}

function readTeacherPinVault(): Record<
  string,
  { classPin?: string; studentPins?: Record<string, string> }
> {
  return readJsonLocal(LOCAL_TEACHER_PINS_KEY, {});
}

function writeTeacherPinVault(
  packageId: string,
  classPin?: string,
  studentPins?: Array<{ studentName: string; pin: string }>
): void {
  const vault = readTeacherPinVault();
  const studentMap: Record<string, string> = {};
  (studentPins || []).forEach((s) => {
    const key = normalizeTkaStudentName(s.studentName).toLowerCase();
    if (key && s.pin) studentMap[key] = s.pin;
  });
  vault[packageId] = {
    classPin: classPin || undefined,
    studentPins: studentMap,
  };
  writeJsonLocal(LOCAL_TEACHER_PINS_KEY, vault);
}

function hydrateTeacherPlainPins(pkg: TkaPackage): TkaPackage {
  const vault = readTeacherPinVault()[pkg.id];
  if (!vault) return pkg;
  return {
    ...pkg,
    classPin: pkg.classPin || vault.classPin || '',
    studentPins: (pkg.studentPins || []).map((entry) => {
      const key = normalizeTkaStudentName(entry.studentName).toLowerCase();
      return {
        ...entry,
        pin: entry.pin || vault.studentPins?.[key] || '',
      };
    }),
  };
}

function stripSensitivePinsForFirestore(pkg: TkaPackage): Record<string, unknown> {
  return {
    id: pkg.id,
    ownerUid: pkg.ownerUid,
    ownerName: pkg.ownerName,
    schoolName: pkg.schoolName || '',
    judul: pkg.judul.trim().slice(0, 140),
    jenis: pkg.jenis,
    durasiMenit: Math.max(5, Math.min(240, Math.round(pkg.durasiMenit || 60))),
    tanggalAktif: pkg.tanggalAktif || '',
    acakSoal: Boolean(pkg.acakSoal),
    tampilkanPembahasan: Boolean(pkg.tampilkanPembahasan),
    status: pkg.status,
    pinMode: pkg.pinMode,
    classPinHash: pkg.classPinHash || '',
    studentPins: (pkg.studentPins || []).slice(0, 120).map((s) => ({
      studentName: normalizeTkaStudentName(s.studentName).slice(0, 80),
      pinHash: s.pinHash || '',
    })),
    questions: (pkg.questions || []).slice(0, 60).map((q) => ({
      id: q.id,
      mapel: (q.mapel || 'Umum').trim().slice(0, 80),
      kompetensi: (q.kompetensi || '').trim().slice(0, 180),
      stimulus: (q.stimulus || '').trim().slice(0, 1500),
      pertanyaan: (q.pertanyaan || '').trim().slice(0, 1000),
      tipe: q.tipe,
      opsi: (q.opsi || []).slice(0, 6).map((o) => String(o).slice(0, 300)),
      kunci: String(q.kunci || '').trim().slice(0, 200),
      bobot: Math.max(1, Math.min(100, Math.round(q.bobot || 10))),
      pembahasan: String(q.pembahasan || '').trim().slice(0, 800),
      tingkatKesulitan: q.tingkatKesulitan || 'Sedang',
    })),
    createdAtMs: pkg.createdAtMs,
    updatedAtMs: pkg.updatedAtMs,
  };
}

export function invalidateTkaPackagesCache(): void {
  activePackagesCache = null;
}

function getLocalPackages(): TkaPackage[] {
  const list = readJsonLocal<TkaPackage[]>(LOCAL_PACKAGES_KEY, []);
  return Array.isArray(list) ? list : [];
}

function saveLocalPackages(items: TkaPackage[]): void {
  writeJsonLocal(LOCAL_PACKAGES_KEY, items);
}

function getLocalSubmissions(): TkaSubmission[] {
  const list = readJsonLocal<TkaSubmission[]>(LOCAL_SUBMISSIONS_KEY, []);
  return Array.isArray(list) ? list : [];
}

function saveLocalSubmissions(items: TkaSubmission[]): void {
  writeJsonLocal(LOCAL_SUBMISSIONS_KEY, items);
}

function mergeById<T extends { id: string; updatedAtMs?: number; submittedAtMs?: number }>(
  primary: T[],
  secondary: T[]
): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) {
    if (item && item.id) map.set(item.id, item);
  }
  for (const item of primary) {
    if (item && item.id) {
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, item);
      } else {
        const pTs = item.updatedAtMs ?? item.submittedAtMs ?? 0;
        const eTs = existing.updatedAtMs ?? existing.submittedAtMs ?? 0;
        map.set(item.id, pTs >= eTs ? item : existing);
      }
    }
  }
  return Array.from(map.values());
}

/**
 * Daftar paket TKA untuk Portal Guru Kelas 6 (semua status: Draft, Aktif, Arsip).
 */
export async function listTeacherTkaPackages(
  ownerUid: string,
  isInisiator: boolean
): Promise<TkaPackage[]> {
  const rawLocal = getLocalPackages();
  const localItems = rawLocal.map(hydrateTeacherPlainPins);
  let remoteItems: TkaPackage[] = [];
  let authoritativeFromServer = false;

  try {
    const colRef = collection(db, 'simulasiTkaPackages');
    const q = isInisiator
      ? query(colRef, limit(80))
      : query(colRef, where('ownerUid', '==', ownerUid), limit(60));
    const snap = await getDocs(q);
    remoteItems = snap.docs.map((d) => {
      const data = d.data() as Omit<TkaPackage, 'id'>;
      return hydrateTeacherPlainPins({
        ...data,
        id: d.id,
        studentPins: Array.isArray(data.studentPins) ? data.studentPins : [],
        questions: Array.isArray(data.questions) ? data.questions : [],
      });
    });
    authoritativeFromServer = !snap.metadata.fromCache;
  } catch {
    // Fallback bersih ke localStorage jika aturan Firestore belum dideploy / sedang offline
  }

  if (authoritativeFromServer) {
    const remoteIds = new Set(remoteItems.map((p) => p.id));
    const unsyncedIds = readUnsyncedIds(LOCAL_UNSYNCED_PKG_IDS_KEY);

    // ID yang sudah ada di server tidak lagi berstatus unsynced
    const newlySynced = Array.from(unsyncedIds).filter((id) => remoteIds.has(id));
    if (newlySynced.length > 0) {
      removeUnsyncedIds(LOCAL_UNSYNCED_PKG_IDS_KEY, newlySynced);
      for (const id of newlySynced) unsyncedIds.delete(id);
    }

    const inScope = (pkg: TkaPackage) =>
      isInisiator || !ownerUid || pkg.ownerUid === ownerUid;

    // Bersihkan paket hantu di localStorage yang sudah dihapus dari perangkat lain
    const staleLocalIds = rawLocal
      .filter((pkg) => inScope(pkg) && !remoteIds.has(pkg.id) && !unsyncedIds.has(pkg.id))
      .map((pkg) => pkg.id);
    if (staleLocalIds.length > 0) {
      cleanupPackageLocalTrash(staleLocalIds);
    }

    const keptLocalUnsynced = localItems.filter(
      (pkg) => inScope(pkg) && unsyncedIds.has(pkg.id) && !remoteIds.has(pkg.id)
    );
    const otherScopeLocal = rawLocal.filter((pkg) => !inScope(pkg));

    const result = [...remoteItems, ...keptLocalUnsynced];
    saveLocalPackages([...result, ...otherScopeLocal]);
    result.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
    return result;
  }

  const merged = mergeById(remoteItems, localItems).filter(
    (pkg) => isInisiator || !ownerUid || pkg.ownerUid === ownerUid
  );
  merged.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  return merged;
}

/**
 * Daftar paket TKA berstatus Aktif untuk Mode Siswa (dengan cache singkat 15 detik).
 */
export async function listActiveTkaPackages(options?: {
  force?: boolean;
}): Promise<TkaPackage[]> {
  const force = Boolean(options?.force);
  if (!force && activePackagesCache && activePackagesCache.expiresAt > Date.now()) {
    return activePackagesCache.data;
  }

  const rawLocal = getLocalPackages();
  const localActive = rawLocal.filter((p) => p.status === 'aktif');
  let remoteActive: TkaPackage[] = [];
  let authoritativeFromServer = false;

  try {
    const q = query(
      collection(db, 'simulasiTkaPackages'),
      where('status', '==', 'aktif'),
      limit(40)
    );
    const snap = await getDocs(q);
    remoteActive = snap.docs.map((d) => {
      const data = d.data() as Omit<TkaPackage, 'id'>;
      return {
        ...data,
        id: d.id,
        studentPins: Array.isArray(data.studentPins) ? data.studentPins : [],
        questions: Array.isArray(data.questions) ? data.questions : [],
      };
    });
    authoritativeFromServer = !snap.metadata.fromCache;
  } catch {
    // Gunakan cache lokal bila offline / rules belum aktif
  }

  let merged: TkaPackage[];
  if (authoritativeFromServer) {
    const remoteIds = new Set(remoteActive.map((p) => p.id));
    const unsyncedIds = readUnsyncedIds(LOCAL_UNSYNCED_PKG_IDS_KEY);
    // Hanya simpan paket aktif lokal jika memang belum pernah berhasil tersinkronisasi
    const staleActiveIds = localActive
      .filter((p) => !remoteIds.has(p.id) && !unsyncedIds.has(p.id))
      .map((p) => p.id);
    if (staleActiveIds.length > 0) {
      cleanupPackageLocalTrash(staleActiveIds);
    }
    const keptUnsyncedActive = localActive.filter(
      (p) => unsyncedIds.has(p.id) && !remoteIds.has(p.id)
    );
    const nonActiveLocal = rawLocal.filter((p) => p.status !== 'aktif' && !remoteIds.has(p.id));
    saveLocalPackages([...remoteActive, ...keptUnsyncedActive, ...nonActiveLocal]);
    merged = [...remoteActive, ...keptUnsyncedActive].filter(
      (p) => p.status === 'aktif' && !isTkaPackageExpired(p)
    );
  } else {
    merged = mergeById(remoteActive, localActive).filter(
      (p) => p.status === 'aktif' && !isTkaPackageExpired(p)
    );
  }

  merged.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  activePackagesCache = {
    data: merged,
    expiresAt: Date.now() + TKA_CACHE_TTL_MS,
  };
  return merged;
}

/**
 * Simpan paket Simulasi/TKA (tambah baru atau perbarui).
 * PIN selalu di-hash SHA-256 sebelum dikirim ke Firestore.
 */
export async function saveTkaPackage(
  raw: Omit<TkaPackage, 'classPinHash' | 'createdAtMs' | 'updatedAtMs'> & {
    classPinHash?: string;
    createdAtMs?: number;
  }
): Promise<{ pkg: TkaPackage; syncedToFirestore: boolean }> {
  const now = Date.now();
  const id = (raw.id || `tka-${now}-${Math.floor(Math.random() * 1000)}`)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-');

  const cleanClassPin = (raw.classPin || '').trim();
  const classPinHash = cleanClassPin
    ? await hashTkaPin(cleanClassPin, id)
    : raw.classPinHash || '';

  const preparedStudentPins = await Promise.all(
    (raw.studentPins || [])
      .filter((s) => s.studentName.trim().length >= 2)
      .map(async (s) => {
        const cleanPin = (s.pin || '').trim();
        const pinHash = cleanPin
          ? await hashTkaPin(cleanPin, id)
          : s.pinHash || '';
        return {
          studentName: normalizeTkaStudentName(s.studentName),
          pin: cleanPin,
          pinHash,
        };
      })
  );

  const savedPkg: TkaPackage = {
    ...raw,
    id,
    classPin: cleanClassPin,
    classPinHash,
    studentPins: preparedStudentPins,
    questions: Array.isArray(raw.questions) ? raw.questions : [],
    createdAtMs: raw.createdAtMs || now,
    updatedAtMs: now,
  };

  // Simpan selalu di cache lokal & brankas PIN guru lokal
  const local = getLocalPackages().filter((p) => p.id !== savedPkg.id);
  saveLocalPackages([savedPkg, ...local]);
  writeTeacherPinVault(savedPkg.id, cleanClassPin, preparedStudentPins);
  invalidateTkaPackagesCache();

  let syncedToFirestore = false;
  try {
    await setDoc(
      doc(db, 'simulasiTkaPackages', savedPkg.id),
      stripSensitivePinsForFirestore(savedPkg)
    );
    syncedToFirestore = true;
    removeUnsyncedIds(LOCAL_UNSYNCED_PKG_IDS_KEY, [savedPkg.id]);
  } catch {
    // Tandai agar tidak hilang sebelum berhasil disinkronkan ke Firestore
    addUnsyncedId(LOCAL_UNSYNCED_PKG_IDS_KEY, savedPkg.id);
  }

  return { pkg: savedPkg, syncedToFirestore };
}

export async function deleteTkaPackage(
  packageId: string
): Promise<{ syncedToFirestore: boolean }> {
  cleanupPackageLocalTrash([packageId]);
  try {
    await deleteDoc(doc(db, 'simulasiTkaPackages', packageId));
    return { syncedToFirestore: true };
  } catch {
    return { syncedToFirestore: false };
  }
}

export async function deleteTkaPackagesBulk(
  packageIds: string[]
): Promise<{ deletedCount: number; syncedCount: number }> {
  const uniqueIds = Array.from(new Set(packageIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { deletedCount: 0, syncedCount: 0 };
  cleanupPackageLocalTrash(uniqueIds);
  const results = await Promise.allSettled(
    uniqueIds.map((id) => deleteDoc(doc(db, 'simulasiTkaPackages', id)))
  );
  const syncedCount = results.filter((r) => r.status === 'fulfilled').length;
  return { deletedCount: uniqueIds.length, syncedCount };
}

function readCompletedMapLocal(): Record<string, { submissionId: string; completedAtMs: number }> {
  return readJsonLocal(LOCAL_COMPLETED_KEY, {});
}

function writeCompletedLocal(lockId: string, submissionId: string, completedAtMs: number): void {
  const map = readCompletedMapLocal();
  map[lockId] = { submissionId, completedAtMs };
  writeJsonLocal(LOCAL_COMPLETED_KEY, map);
}

function removeCompletedLocalBySubmissionIds(submissionIds: Set<string>): void {
  const map = readCompletedMapLocal();
  let changed = false;
  for (const [key, val] of Object.entries(map)) {
    if (submissionIds.has(key) || (val && submissionIds.has(val.submissionId))) {
      delete map[key];
      changed = true;
    }
  }
  if (changed) {
    writeJsonLocal(LOCAL_COMPLETED_KEY, map);
  }
}

function hasLocalLegacySubmission(packageId: string, studentName: string): boolean {
  const cleanName = normalizeTkaStudentName(studentName).toLowerCase();
  return getLocalSubmissions().some(
    (s) =>
      s.packageId === packageId &&
      normalizeTkaStudentName(s.studentName).toLowerCase() === cleanName
  );
}

/**
 * Mengecek apakah siswa sudah pernah menyelesaikan paket (batas 1× pengerjaan).
 * Memeriksa cache lokal, riwayat lokal, serta kunci privat tanpa PII di Firestore.
 */
export async function hasStudentCompletedTkaPackage(
  packageId: string,
  studentName: string
): Promise<boolean> {
  const lockId = await buildTkaSubmissionId(packageId, studentName);
  const completedMap = readCompletedMapLocal();
  if (completedMap[lockId]) return true;
  if (hasLocalLegacySubmission(packageId, studentName)) return true;

  try {
    const snap = await getDoc(doc(db, 'simulasiTkaLocks', lockId));
    if (snap.exists()) {
      const data = snap.data() as { completedAtMs?: number };
      writeCompletedLocal(lockId, lockId, data.completedAtMs || Date.now());
      return true;
    }
  } catch {
    // Jika offline, tetap mengandalkan pemeriksaan lokal di atas
  }
  return false;
}

/**
 * Validasi gerbang siswa: mengembalikan daftar paket aktif yang cocok
 * dengan kombinasi Nama Lengkap + PIN (4–6 digit) beserta daftar paket yang
 * sudah pernah dikerjakan siswa (batas 1 kali pengerjaan).
 */
export async function verifyStudentTkaAccess(
  studentName: string,
  pin: string
): Promise<{
  cleanName: string;
  matchedPackages: TkaPackage[];
  completedPackageIds: string[];
  totalActivePackages: number;
}> {
  const cleanName = normalizeTkaStudentName(studentName);
  const allActive = await listActiveTkaPackages({ force: true });
  const matchedPackages: TkaPackage[] = [];
  const completedPackageIds: string[] = [];

  for (const pkg of allActive) {
    const ok = await verifyStudentPinForPackage(pkg, cleanName, pin);
    if (ok) {
      matchedPackages.push(pkg);
    }
  }

  const completionChecks = await Promise.all(
    matchedPackages.map(async (pkg) => ({
      id: pkg.id,
      done: await hasStudentCompletedTkaPackage(pkg.id, cleanName),
    }))
  );
  for (const item of completionChecks) {
    if (item.done) completedPackageIds.push(item.id);
  }

  return {
    cleanName,
    matchedPackages,
    completedPackageIds,
    totalActivePackages: allActive.length,
  };
}

/**
 * Simpan hasil pengerjaan siswa ke Firestore & localStorage fallback dengan
 * ID deterministik + kunci 1× pengerjaan di `simulasiTkaLocks`.
 */
export async function submitTkaSubmission(
  submission: TkaSubmission
): Promise<{ syncedToFirestore: boolean; alreadySubmitted: boolean }> {
  const lockId = await buildTkaSubmissionId(
    submission.packageId,
    submission.studentName
  );
  const finalSubmission: TkaSubmission = {
    ...submission,
    id: lockId,
  };

  // Tandai di lokal terlebih dahulu agar offline pun tidak bisa mengerjakan 2×
  const alreadyLocal =
    Boolean(readCompletedMapLocal()[lockId]) ||
    hasLocalLegacySubmission(submission.packageId, submission.studentName);
  if (!alreadyLocal) {
    const local = getLocalSubmissions().filter((s) => s.id !== finalSubmission.id);
    saveLocalSubmissions([finalSubmission, ...local]);
  }
  writeCompletedLocal(lockId, finalSubmission.id, finalSubmission.submittedAtMs);

  let syncedToFirestore = false;
  let alreadySubmitted = false;
  try {
    await setDoc(doc(db, 'simulasiTkaSubmissions', finalSubmission.id), {
      id: finalSubmission.id,
      packageId: finalSubmission.packageId,
      packageTitle: finalSubmission.packageTitle.slice(0, 140),
      packageType: finalSubmission.packageType,
      ownerUid: finalSubmission.ownerUid || 'local',
      schoolName: (finalSubmission.schoolName || '').slice(0, 100),
      studentName: normalizeTkaStudentName(finalSubmission.studentName).slice(0, 80),
      totalScore: finalSubmission.totalScore,
      maxScore: finalSubmission.maxScore,
      percentage: finalSubmission.percentage,
      correctCount: finalSubmission.correctCount,
      totalQuestions: finalSubmission.totalQuestions,
      durationSeconds: finalSubmission.durationSeconds,
      status: finalSubmission.status,
      subjectBreakdown: finalSubmission.subjectBreakdown,
      competencyBreakdown: finalSubmission.competencyBreakdown,
      questionResults: finalSubmission.questionResults.slice(0, 60),
      submittedAtMs: finalSubmission.submittedAtMs,
    });
    await setDoc(doc(db, 'simulasiTkaLocks', lockId), {
      id: lockId,
      packageId: finalSubmission.packageId,
      ownerUid: finalSubmission.ownerUid || 'local',
      completedAtMs: finalSubmission.submittedAtMs,
    });
    syncedToFirestore = true;
    removeUnsyncedIds(LOCAL_UNSYNCED_SUB_IDS_KEY, [finalSubmission.id]);
  } catch (err) {
    addUnsyncedId(LOCAL_UNSYNCED_SUB_IDS_KEY, finalSubmission.id);
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'permission-denied') {
      try {
        const lockSnap = await getDoc(doc(db, 'simulasiTkaLocks', lockId));
        if (lockSnap.exists()) {
          alreadySubmitted = true;
        }
      } catch {
        // Tetap aman dengan fallback lokal
      }
    }
  }

  return { syncedToFirestore, alreadySubmitted };
}

export async function listTkaSubmissionsForTeacher(
  ownerUid: string,
  isInisiator: boolean,
  allowedPackageIds: string[]
): Promise<TkaSubmission[]> {
  const allowedSet = new Set(allowedPackageIds);
  const local = getLocalSubmissions();
  let remote: TkaSubmission[] = [];
  let authoritativeFromServer = false;

  try {
    const colRef = collection(db, 'simulasiTkaSubmissions');
    const q = isInisiator
      ? query(colRef, limit(200))
      : query(colRef, where('ownerUid', '==', ownerUid), limit(200));
    const snap = await getDocs(q);
    remote = snap.docs.map((d) => ({
      ...(d.data() as Omit<TkaSubmission, 'id'>),
      id: d.id,
    }));
    authoritativeFromServer = !snap.metadata.fromCache;
  } catch {
    // Fallback ke localStorage
  }

  const inScope = (sub: TkaSubmission) =>
    isInisiator || sub.ownerUid === ownerUid || allowedSet.has(sub.packageId);

  if (authoritativeFromServer) {
    const remoteIds = new Set(remote.map((s) => s.id));
    const unsyncedIds = readUnsyncedIds(LOCAL_UNSYNCED_SUB_IDS_KEY);
    const newlySynced = Array.from(unsyncedIds).filter((id) => remoteIds.has(id));
    if (newlySynced.length > 0) {
      removeUnsyncedIds(LOCAL_UNSYNCED_SUB_IDS_KEY, newlySynced);
      for (const id of newlySynced) unsyncedIds.delete(id);
    }

    const staleIds = local
      .filter((s) => inScope(s) && !remoteIds.has(s.id) && !unsyncedIds.has(s.id))
      .map((s) => s.id);
    if (staleIds.length > 0) {
      removeCompletedLocalBySubmissionIds(new Set(staleIds));
    }

    const keptLocalUnsynced = local.filter(
      (s) => inScope(s) && unsyncedIds.has(s.id) && !remoteIds.has(s.id)
    );
    const otherScopeLocal = local.filter((s) => !inScope(s));
    const result = [...remote, ...keptLocalUnsynced];
    saveLocalSubmissions([...result, ...otherScopeLocal]);
    result.sort((a, b) => (b.submittedAtMs || 0) - (a.submittedAtMs || 0));
    return result;
  }

  const merged = mergeById(remote, local).filter(inScope);
  merged.sort((a, b) => (b.submittedAtMs || 0) - (a.submittedAtMs || 0));
  return merged;
}

export async function deleteTkaSubmission(
  submissionId: string,
  meta?: { packageId?: string; studentName?: string }
): Promise<{ syncedToFirestore: boolean }> {
  const idSet = new Set<string>([submissionId]);
  let lockIdToDelete = submissionId;
  if (meta?.packageId && meta?.studentName) {
    lockIdToDelete = await buildTkaSubmissionId(meta.packageId, meta.studentName);
    idSet.add(lockIdToDelete);
  }

  const remaining = getLocalSubmissions().filter((s) => !idSet.has(s.id));
  saveLocalSubmissions(remaining);
  removeCompletedLocalBySubmissionIds(idSet);
  removeUnsyncedIds(LOCAL_UNSYNCED_SUB_IDS_KEY, Array.from(idSet));

  let syncedToFirestore = false;
  try {
    await deleteDoc(doc(db, 'simulasiTkaSubmissions', submissionId));
    syncedToFirestore = true;
  } catch {
    // Tetap terhapus dari cache lokal jika sedang offline
  }
  try {
    await deleteDoc(doc(db, 'simulasiTkaLocks', lockIdToDelete));
  } catch {
    // Abaikan jika kunci lama tidak ada
  }
  return { syncedToFirestore };
}

export async function deleteTkaSubmissionsBulk(
  items: Array<string | { id: string; packageId?: string; studentName?: string }>
): Promise<{ deletedCount: number; syncedCount: number }> {
  const normalized = items
    .map((item) => (typeof item === 'string' ? { id: item } : item))
    .filter((item) => Boolean(item.id));
  const uniqueMap = new Map<
    string,
    { id: string; packageId?: string; studentName?: string }
  >();
  for (const item of normalized) {
    uniqueMap.set(item.id, item);
  }
  const uniqueItems = Array.from(uniqueMap.values());
  if (uniqueItems.length === 0) {
    return { deletedCount: 0, syncedCount: 0 };
  }

  const idSet = new Set<string>();
  const lockIds: string[] = [];
  for (const item of uniqueItems) {
    idSet.add(item.id);
    if (item.packageId && item.studentName) {
      const lockId = await buildTkaSubmissionId(item.packageId, item.studentName);
      idSet.add(lockId);
      lockIds.push(lockId);
    } else {
      lockIds.push(item.id);
    }
  }

  const remaining = getLocalSubmissions().filter((s) => !idSet.has(s.id));
  saveLocalSubmissions(remaining);
  removeCompletedLocalBySubmissionIds(idSet);
  removeUnsyncedIds(LOCAL_UNSYNCED_SUB_IDS_KEY, Array.from(idSet));

  const results = await Promise.allSettled(
    uniqueItems.map((item) => deleteDoc(doc(db, 'simulasiTkaSubmissions', item.id)))
  );
  await Promise.allSettled(
    Array.from(new Set(lockIds)).map((lockId) =>
      deleteDoc(doc(db, 'simulasiTkaLocks', lockId))
    )
  );
  const syncedCount = results.filter((r) => r.status === 'fulfilled').length;
  return { deletedCount: uniqueItems.length, syncedCount };
}

// =========================================================
// Auto-save Draf Ujian Siswa (Timer Timestamp + Jawaban)
// =========================================================

function getDraftKey(packageId: string, studentName: string): string {
  return `${LOCAL_DRAFT_PREFIX}${packageId}:${normalizeTkaStudentName(
    studentName
  ).toLowerCase()}`;
}

export function loadTkaDraft(
  packageId: string,
  studentName: string
): TkaExamDraft | null {
  const parsed = readJsonLocal<TkaExamDraft | null>(
    getDraftKey(packageId, studentName),
    null
  );
  if (!parsed || typeof parsed.startTimeMs !== 'number' || typeof parsed.endTimeMs !== 'number') {
    return null;
  }
  return {
    ...parsed,
    answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
    flaggedIds: Array.isArray(parsed.flaggedIds) ? parsed.flaggedIds : [],
    questionOrder: Array.isArray(parsed.questionOrder) ? parsed.questionOrder : [],
  };
}

export function saveTkaDraft(draft: TkaExamDraft): void {
  writeJsonLocal(getDraftKey(draft.packageId, draft.studentName), {
    ...draft,
    updatedAtMs: Date.now(),
  });
}

export function clearTkaDraft(packageId: string, studentName: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getDraftKey(packageId, studentName));
  } catch {
    // Abaikan
  }
}

// =========================================================
// Analisis Miskonsepsi & Item Error Rate
// =========================================================

export interface TkaItemErrorInsight {
  questionId: string;
  packageTitle: string;
  mapel: string;
  kompetensi: string;
  pertanyaan: string;
  correctAnswer: string;
  attemptCount: number;
  wrongCount: number;
  errorRatePercent: number;
  topWrongAnswer: string;
  remedialNote: string;
}

export function buildTkaMisconceptionInsights(
  submissions: TkaSubmission[]
): TkaItemErrorInsight[] {
  const bucket = new Map<
    string,
    {
      questionId: string;
      packageTitle: string;
      mapel: string;
      kompetensi: string;
      pertanyaan: string;
      correctAnswer: string;
      attemptCount: number;
      wrongCount: number;
      wrongAnswers: Map<string, number>;
    }
  >();

  for (const sub of submissions) {
    for (const res of sub.questionResults || []) {
      const key = `${sub.packageId}:${res.questionId}`;
      const existing = bucket.get(key) || {
        questionId: res.questionId,
        packageTitle: sub.packageTitle,
        mapel: res.mapel,
        kompetensi: res.kompetensi,
        pertanyaan: res.pertanyaan,
        correctAnswer: res.correctAnswer,
        attemptCount: 0,
        wrongCount: 0,
        wrongAnswers: new Map<string, number>(),
      };
      existing.attemptCount += 1;
      if (!res.isCorrect) {
        existing.wrongCount += 1;
        const ansLabel = (res.userAnswer || '(Kosong)').trim();
        existing.wrongAnswers.set(
          ansLabel,
          (existing.wrongAnswers.get(ansLabel) || 0) + 1
        );
      }
      bucket.set(key, existing);
    }
  }

  return Array.from(bucket.values())
    .filter((item) => item.wrongCount > 0)
    .map((item) => {
      const errorRatePercent =
        item.attemptCount > 0
          ? Math.round((item.wrongCount / item.attemptCount) * 100)
          : 0;
      let topWrongAnswer = '(Kosong)';
      let topCount = 0;
      for (const [ans, count] of item.wrongAnswers.entries()) {
        if (count > topCount) {
          topCount = count;
          topWrongAnswer = ans;
        }
      }
      const remedialNote =
        errorRatePercent >= 60
          ? `Perlu pengulangan klasikal pada kompetensi "${item.kompetensi || item.mapel}". Banyak siswa memilih "${topWrongAnswer}".`
          : errorRatePercent >= 35
          ? `Lakukan pembahasan contoh soal serupa di kelompok kecil untuk meluruskan jawaban "${topWrongAnswer}".`
          : `Penguatan singkat individu bagi siswa yang masih keliru menjawab "${topWrongAnswer}".`;

      return {
        questionId: item.questionId,
        packageTitle: item.packageTitle,
        mapel: item.mapel,
        kompetensi: item.kompetensi,
        pertanyaan: item.pertanyaan,
        correctAnswer: item.correctAnswer,
        attemptCount: item.attemptCount,
        wrongCount: item.wrongCount,
        errorRatePercent,
        topWrongAnswer,
        remedialNote,
      };
    })
    .sort((a, b) => b.errorRatePercent - a.errorRatePercent || b.wrongCount - a.wrongCount)
    .slice(0, 12);
}

export function createSampleGrade6TkaQuestions(): TkaQuestion[] {
  return [
    {
      id: 'sample-tka-1',
      mapel: 'Matematika',
      kompetensi: 'Operasi hitung pecahan dan bilangan cacah dalam masalah sehari-hari',
      stimulus: 'Ibu membeli 2 1/2 kg tepung terigu. Sebanyak 3/4 kg digunakan untuk membuat kue bolu.',
      pertanyaan: 'Berapa kg sisa tepung terigu yang dimiliki Ibu sekarang?',
      tipe: 'pg',
      opsi: ['A. 1 1/4 kg', 'B. 1 1/2 kg', 'C. 1 3/4 kg', 'D. 2 1/4 kg'],
      kunci: 'C',
      bobot: 20,
      pembahasan: '2 1/2 = 2 2/4 = 10/4. Dikurangi 3/4 menjadi 7/4 = 1 3/4 kg.',
      tingkatKesulitan: 'Sedang',
    },
    {
      id: 'sample-tka-2',
      mapel: 'Bahasa Indonesia',
      kompetensi: 'Menemukan informasi tersurat dan ide pokok dari teks bacaan',
      stimulus:
        'Menanam pohon di halaman sekolah membantu menyerap karbon dioksida, menahan air hujan agar tidak menggenang, dan membuat udara siang hari terasa lebih sejuk.',
      pertanyaan: 'Pilih SEMUA pernyataan yang sesuai dengan manfaat menanam pohon pada bacaan di atas!',
      tipe: 'pg_kompleks',
      opsi: [
        'A. Membantu menyerap karbon dioksida',
        'B. Menyebabkan halaman sekolah tergenang air',
        'C. Membuat udara siang hari terasa lebih sejuk',
        'D. Menghilangkan semua kebutuhan air hujan',
      ],
      kunci: 'A,C',
      bobot: 25,
      pembahasan: 'Teks secara jelas menyebut manfaat menyerap karbon dioksida (A) dan menyejukkan udara (C).',
      tingkatKesulitan: 'Sedang',
    },
    {
      id: 'sample-tka-3',
      mapel: 'IPAS',
      kompetensi: 'Memahami perubahan wujud benda dan peristiwa sehari-hari',
      stimulus: 'Saat pagi hari, pada permukaan luar gelas berisi air es sering muncul titik-titik air.',
      pertanyaan: 'Peristiwa munculnya titik-titik air di luar gelas es tersebut disebut penguapan.',
      tipe: 'benar_salah',
      opsi: ['Benar', 'Salah'],
      kunci: 'Salah',
      bobot: 25,
      pembahasan: 'Titik air berasal dari uap air udara yang berubah menjadi cair saat menyentuh gelas dingin, disebut mengembun (kondensasi).',
      tingkatKesulitan: 'Mudah',
    },
    {
      id: 'sample-tka-4',
      mapel: 'Matematika',
      kompetensi: 'Menghitung keliling atau luas bangun datar sederhana',
      stimulus: 'Sebuah kebun berbentuk persegi panjang memiliki panjang 12 m dan lebar 8 m.',
      pertanyaan: 'Berapakah keliling kebun tersebut (dalam satuan meter, tulis angkanya saja)?',
      tipe: 'isian_singkat',
      opsi: [],
      kunci: '40|40 m|40 meter',
      bobot: 30,
      pembahasan: 'Keliling persegi panjang = 2 × (panjang + lebar) = 2 × (12 + 8) = 2 × 20 = 40 m.',
      tingkatKesulitan: 'Mudah',
    },
  ];
}

// =========================================================
// Daftar Peserta & PIN Mandiri Khusus Simulasi & TKA Kelas 6
// (Terpisah total dari menu Input Siswa / masterStudents)
// =========================================================

function getLocalRoster(): TkaRosterStudent[] {
  const list = readJsonLocal<TkaRosterStudent[]>(LOCAL_ROSTER_KEY, []);
  return Array.isArray(list) ? list : [];
}

function saveLocalRoster(items: TkaRosterStudent[]): void {
  writeJsonLocal(LOCAL_ROSTER_KEY, items);
}

function readRosterPinVault(): Record<string, string> {
  return readJsonLocal<Record<string, string>>(LOCAL_TEACHER_ROSTER_PINS_KEY, {});
}

function writeRosterPinVault(studentId: string, pin: string): void {
  const vault = readRosterPinVault();
  vault[studentId] = pin;
  writeJsonLocal(LOCAL_TEACHER_ROSTER_PINS_KEY, vault);
}

function removeRosterPinFromVault(studentId: string): void {
  const vault = readRosterPinVault();
  delete vault[studentId];
  writeJsonLocal(LOCAL_TEACHER_ROSTER_PINS_KEY, vault);
}

export function generateRandomPin6(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function listTeacherTkaRoster(
  ownerUid: string,
  isInisiator: boolean
): Promise<TkaRosterStudent[]> {
  const rawLocal = getLocalRoster();
  const inScope = (s: TkaRosterStudent) => isInisiator || s.ownerUid === ownerUid;
  const local = rawLocal.filter(inScope);
  let remote: TkaRosterStudent[] = [];
  let authoritativeFromServer = false;

  try {
    const colRef = collection(db, 'simulasiTkaRoster');
    const q = isInisiator
      ? query(colRef, limit(200))
      : query(colRef, where('ownerUid', '==', ownerUid), limit(200));
    const snap = await getDocs(q);
    remote = snap.docs.map((d) => {
      const data = d.data() as Omit<TkaRosterStudent, 'id'>;
      return {
        ...data,
        id: d.id,
        pin: typeof data.pin === 'string' ? data.pin : '',
      };
    });
    authoritativeFromServer = !snap.metadata.fromCache;
  } catch {
    // Fallback lokal saat offline atau rules belum aktif
  }

  const vault = readRosterPinVault();
  if (authoritativeFromServer) {
    const remoteIds = new Set(remote.map((s) => s.id));
    const unsyncedIds = readUnsyncedIds(LOCAL_UNSYNCED_ROSTER_IDS_KEY);
    const newlySynced = Array.from(unsyncedIds).filter((id) => remoteIds.has(id));
    if (newlySynced.length > 0) {
      removeUnsyncedIds(LOCAL_UNSYNCED_ROSTER_IDS_KEY, newlySynced);
      for (const id of newlySynced) unsyncedIds.delete(id);
    }

    // Bersihkan peserta hantu dari perangkat lain
    const staleIds = local
      .filter((s) => !remoteIds.has(s.id) && !unsyncedIds.has(s.id))
      .map((s) => s.id);
    if (staleIds.length > 0) {
      for (const id of staleIds) removeRosterPinFromVault(id);
    }

    const keptLocalUnsynced = local.filter(
      (s) => unsyncedIds.has(s.id) && !remoteIds.has(s.id)
    );
    const otherScopeLocal = rawLocal.filter((s) => !inScope(s));
    const reconciled = [...remote, ...keptLocalUnsynced];
    saveLocalRoster([...reconciled, ...otherScopeLocal]);

    const result = reconciled.map((s) => ({
      ...s,
      pin: s.pin || vault[s.id] || '',
    }));
    result.sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
    return result;
  }

  const merged = mergeById(remote, local).map((s) => ({
    ...s,
    pin: s.pin || vault[s.id] || '',
  }));
  merged.sort((a, b) => a.studentName.localeCompare(b.studentName, 'id'));
  return merged;
}

export async function saveTkaRosterStudent(raw: {
  id?: string;
  ownerUid: string;
  schoolName?: string;
  studentName: string;
  pin: string;
  pinHash?: string;
  createdAtMs?: number;
}): Promise<{ student: TkaRosterStudent; syncedToFirestore: boolean }> {
  const now = Date.now();
  const cleanName = normalizeTkaStudentName(raw.studentName).slice(0, 80);
  const cleanPin = raw.pin.replace(/\D/g, '').slice(0, 6);
  const id = (
    raw.id ||
    `tkar-${now}-${Math.floor(Math.random() * 10000)}`
  )
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-');
  const pinHash = cleanPin
    ? await hashTkaPin(cleanPin, id)
    : raw.pinHash || '';

  const student: TkaRosterStudent = {
    id,
    ownerUid: raw.ownerUid || 'local-guru',
    schoolName: (raw.schoolName || '').trim().slice(0, 100),
    studentName: cleanName,
    pin: cleanPin,
    pinHash,
    createdAtMs: raw.createdAtMs || now,
    updatedAtMs: now,
  };

  const local = getLocalRoster().filter((s) => s.id !== student.id);
  saveLocalRoster([student, ...local]);
  if (cleanPin) writeRosterPinVault(student.id, cleanPin);

  let syncedToFirestore = false;
  try {
    await setDoc(doc(db, 'simulasiTkaRoster', student.id), {
      id: student.id,
      ownerUid: student.ownerUid,
      schoolName: student.schoolName || '',
      studentName: student.studentName,
      pin: student.pin || '',
      pinHash: student.pinHash || '',
      createdAtMs: student.createdAtMs,
      updatedAtMs: student.updatedAtMs,
    });
    syncedToFirestore = true;
    removeUnsyncedIds(LOCAL_UNSYNCED_ROSTER_IDS_KEY, [student.id]);
  } catch {
    addUnsyncedId(LOCAL_UNSYNCED_ROSTER_IDS_KEY, student.id);
  }

  return { student, syncedToFirestore };
}

export async function bulkSaveTkaRosterStudents(
  ownerUid: string,
  schoolName: string,
  entries: Array<{ studentName: string; pin: string }>,
  existingRoster: TkaRosterStudent[]
): Promise<{ savedCount: number; syncedCount: number }> {
  const existingByName = new Map<string, TkaRosterStudent>();
  for (const item of existingRoster) {
    existingByName.set(
      normalizeTkaStudentName(item.studentName).toLowerCase(),
      item
    );
  }

  let savedCount = 0;
  let syncedCount = 0;
  for (const entry of entries) {
    const cleanName = normalizeTkaStudentName(entry.studentName);
    const cleanPin = entry.pin.replace(/\D/g, '').slice(0, 6);
    if (cleanName.length < 2 || cleanPin.length < 4) continue;
    const prev = existingByName.get(cleanName.toLowerCase());
    const { syncedToFirestore } = await saveTkaRosterStudent({
      id: prev?.id,
      ownerUid,
      schoolName,
      studentName: cleanName,
      pin: cleanPin,
      createdAtMs: prev?.createdAtMs,
    });
    savedCount += 1;
    if (syncedToFirestore) syncedCount += 1;
  }

  return { savedCount, syncedCount };
}

export async function deleteTkaRosterStudent(studentId: string): Promise<void> {
  const remaining = getLocalRoster().filter((s) => s.id !== studentId);
  saveLocalRoster(remaining);
  removeRosterPinFromVault(studentId);
  removeUnsyncedIds(LOCAL_UNSYNCED_ROSTER_IDS_KEY, [studentId]);
  try {
    await deleteDoc(doc(db, 'simulasiTkaRoster', studentId));
  } catch {
    // Abaikan jika offline
  }
}

export interface TkaDomainInsight {
  domain: 'Literasi Membaca' | 'Numerasi' | 'Penalaran';
  correctCount: number;
  totalQuestions: number;
  accuracyPercent: number;
  weakTopics: string[];
}

function classifyTkaDomain(
  mapel: string,
  kompetensi: string
): 'Literasi Membaca' | 'Numerasi' | 'Penalaran' {
  const hay = `${mapel} ${kompetensi}`.toLowerCase();
  if (
    hay.includes('literasi') ||
    hay.includes('bahasa indonesia') ||
    hay.includes('bahasa inggris') ||
    hay.includes('membaca') ||
    hay.includes('ide pokok') ||
    hay.includes('teks') ||
    hay.includes('paragraf')
  ) {
    return 'Literasi Membaca';
  }
  if (
    hay.includes('numerasi') ||
    hay.includes('matematika') ||
    hay.includes('bilangan') ||
    hay.includes('pecahan') ||
    hay.includes('bangun') ||
    hay.includes('luas') ||
    hay.includes('keliling') ||
    hay.includes('volume') ||
    hay.includes('hitung') ||
    hay.includes('statistik') ||
    hay.includes('data')
  ) {
    return 'Numerasi';
  }
  return 'Penalaran';
}

export function buildTkaDomainBreakdown(
  submissions: TkaSubmission[]
): TkaDomainInsight[] {
  const domains: Array<'Literasi Membaca' | 'Numerasi' | 'Penalaran'> = [
    'Literasi Membaca',
    'Numerasi',
    'Penalaran',
  ];
  const map = new Map<
    'Literasi Membaca' | 'Numerasi' | 'Penalaran',
    { correct: number; total: number; wrongTopics: Map<string, number> }
  >();
  for (const d of domains) {
    map.set(d, { correct: 0, total: 0, wrongTopics: new Map() });
  }

  for (const sub of submissions) {
    for (const q of sub.questionResults || []) {
      const domain = classifyTkaDomain(q.mapel || '', q.kompetensi || '');
      const bucket = map.get(domain)!;
      bucket.total += 1;
      if (q.isCorrect) {
        bucket.correct += 1;
      } else {
        const topic = (q.kompetensi || q.mapel || 'Umum').trim();
        bucket.wrongTopics.set(topic, (bucket.wrongTopics.get(topic) || 0) + 1);
      }
    }
  }

  return domains.map((domain) => {
    const bucket = map.get(domain)!;
    const accuracyPercent =
      bucket.total > 0 ? Math.round((bucket.correct / bucket.total) * 100) : 0;
    const weakTopics = Array.from(bucket.wrongTopics.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([topic]) => topic);
    return {
      domain,
      correctCount: bucket.correct,
      totalQuestions: bucket.total,
      accuracyPercent,
      weakTopics,
    };
  });
}

export interface TkaSubjectInsight {
  subject: string;
  correctCount: number;
  totalQuestions: number;
  accuracyPercent: number;
  weakTopics: string[];
}

export function buildSimulasiSubjectBreakdown(
  submissions: TkaSubmission[]
): TkaSubjectInsight[] {
  const map = new Map<
    string,
    { correct: number; total: number; wrongTopics: Map<string, number> }
  >();

  for (const sub of submissions) {
    for (const q of sub.questionResults || []) {
      const subject = (q.mapel || 'Umum').trim() || 'Umum';
      const bucket = map.get(subject) || {
        correct: 0,
        total: 0,
        wrongTopics: new Map(),
      };
      bucket.total += 1;
      if (q.isCorrect) {
        bucket.correct += 1;
      } else {
        const topic = (q.kompetensi || subject).trim();
        bucket.wrongTopics.set(topic, (bucket.wrongTopics.get(topic) || 0) + 1);
      }
      map.set(subject, bucket);
    }
  }

  return Array.from(map.entries())
    .map(([subject, bucket]) => {
      const accuracyPercent =
        bucket.total > 0 ? Math.round((bucket.correct / bucket.total) * 100) : 0;
      const weakTopics = Array.from(bucket.wrongTopics.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([topic]) => topic);
      return {
        subject,
        correctCount: bucket.correct,
        totalQuestions: bucket.total,
        accuracyPercent,
        weakTopics,
      };
    })
    .sort((a, b) => b.totalQuestions - a.totalQuestions || a.subject.localeCompare(b.subject, 'id'));
}
