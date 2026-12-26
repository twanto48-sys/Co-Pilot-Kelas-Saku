import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  db,
  ensureFirestoreOnline,
  googleProvider,
  isFirestoreOfflineError,
} from '../firebase';
import type {
  ExamAssignmentRecord,
  ExamSubmissionRecord,
  InitiatorProfileInfo,
  MateriGuru,
  MisconceptionAnalysisResult,
  Rombel,
  RombelMaterialEntry,
  RombelStudent,
  SavedMisconceptionAnalysis,
  SavedQuiz,
  SavedQuizQuestion,
  StudentErrorLog,
  TeacherAccessRecord,
  TeacherMasterStudent,
  TeacherRole,
  TeacherSavedMaterial,
} from '../types/kelasSaku';

export const MATERIAL_HARI_INI_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
export const MATERIAL_TERDAHULU_WINDOW_MS = 1 * 24 * 60 * 60 * 1000;
export const MATERIAL_TOTAL_RETENTION_MS =
  MATERIAL_HARI_INI_WINDOW_MS + MATERIAL_TERDAHULU_WINDOW_MS;
export const MATERIAL_ACTIVE_WINDOW_MS = MATERIAL_HARI_INI_WINDOW_MS;
export const PUBLISHED_ITEM_RETENTION_MS = MATERIAL_TOTAL_RETENTION_MS;

export type MaterialLifecycleStage = 'hari_ini' | 'terdahulu' | 'expired';

export function getMaterialLifecycleStage(
  createdAtMs: number,
  nowMs = Date.now()
): MaterialLifecycleStage {
  if (!createdAtMs) return 'hari_ini';
  const ageMs = nowMs - createdAtMs;
  if (ageMs > MATERIAL_TOTAL_RETENTION_MS) return 'expired';
  if (ageMs > MATERIAL_HARI_INI_WINDOW_MS) return 'terdahulu';
  return 'hari_ini';
}

export function isMaterialInTerdahulu(
  createdAtMs: number,
  nowMs = Date.now()
): boolean {
  return getMaterialLifecycleStage(createdAtMs, nowMs) === 'terdahulu';
}

export function isMaterialPermanentlyExpired(
  createdAtMs: number,
  nowMs = Date.now()
): boolean {
  return getMaterialLifecycleStage(createdAtMs, nowMs) === 'expired';
}

export function isPublishedItemExpired(
  timestamp: unknown,
  nowMs = Date.now()
): boolean {
  const ms = typeof timestamp === 'number' ? timestamp : getTimestampMillis(timestamp);
  if (!ms) return false;
  return nowMs - ms > PUBLISHED_ITEM_RETENTION_MS;
}

export function isMaterialOlderThanThreeDays(
  createdAtMs: number,
  nowMs = Date.now()
): boolean {
  return isMaterialInTerdahulu(createdAtMs, nowMs);
}

export function formatMaterialDate(ms: number): string {
  if (!ms) return '-';
  const parts = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  return `${get('day')} ${get('month')} ${get('year')}`;
}

export function formatMaterialDateTime(ms: number): string {
  if (!ms) return '-';
  const parts = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}.${get('minute')} WIB`;
}

export const BOOTSTRAPPED_INISIATOR_EMAIL = 'twanto48@gmail.com';
const ACTIVE_MATERIAL_DOC_ID = 'active-sd-materi';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function retryOnOffline<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isFirestoreOfflineError(error)) {
      throw error;
    }
    await ensureFirestoreOnline();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return await operation();
  }
}

export async function signInWithGoogle(selectAccount = false): Promise<User> {
  if (selectAccount) {
    const switchProvider = new GoogleAuthProvider();
    switchProvider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, switchProvider);
    return result.user;
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export function isAllClassesSubjectRole(role?: TeacherRole | null): boolean {
  return role === 'guru_pabp' || role === 'guru_pjok';
}

export function getTeacherRoleLabel(role?: TeacherRole | null): string {
  if (role === 'inisiator') return 'Inisiator';
  if (role === 'guru_pabp') return 'Guru PABP (Kelas 1–6)';
  if (role === 'guru_pjok') return 'Guru PJOK (Kelas 1–6)';
  return 'Guru SD';
}

export async function resolveUserRole(user: User | null): Promise<{
  isAuthorizedTeacher: boolean;
  isInisiator: boolean;
  record: TeacherAccessRecord | null;
}> {
  if (!user || !user.email || !user.emailVerified) {
    return { isAuthorizedTeacher: false, isInisiator: false, record: null };
  }

  const normalizedEmail = user.email.trim().toLowerCase();
  const isBootstrapped = normalizedEmail === BOOTSTRAPPED_INISIATOR_EMAIL;

  const path = `teacherAccess/${normalizedEmail}`;
  try {
    const snap = await retryOnOffline(() =>
      getDoc(doc(db, 'teacherAccess', normalizedEmail))
    );
    if (snap.exists()) {
      const data = snap.data() as Omit<TeacherAccessRecord, 'id'>;
      const record: TeacherAccessRecord = { id: snap.id, ...data };
      const active = record.active === true;
      const inisiator = isBootstrapped || (active && record.role === 'inisiator');
      const teacher =
        isBootstrapped ||
        (active &&
          (record.role === 'guru' ||
            record.role === 'guru_pabp' ||
            record.role === 'guru_pjok' ||
            record.role === 'inisiator'));
      return {
        isAuthorizedTeacher: teacher,
        isInisiator: inisiator,
        record,
      };
    }

    return {
      isAuthorizedTeacher: isBootstrapped,
      isInisiator: isBootstrapped,
      record: null,
    };
  } catch (error) {
    if (isBootstrapped) {
      return { isAuthorizedTeacher: true, isInisiator: true, record: null };
    }
    if (isFirestoreOfflineError(error)) {
      console.warn('Koneksi Firestore sedang offline saat memeriksa akses guru.');
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listTeacherAccessRecords(): Promise<TeacherAccessRecord[]> {
  const path = 'teacherAccess';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TeacherAccessRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addTeacherAccess(payload: {
  email: string;
  displayName: string;
  schoolName?: string;
  schoolClass: string;
  role: TeacherRole;
  addedByUid: string;
  addedByEmail: string;
  knownExisting?: boolean;
}): Promise<TeacherAccessRecord> {
  const normalizedEmail = payload.email.trim().toLowerCase().slice(0, 128);
  const cleanDisplayName = payload.displayName.trim().slice(0, 80);
  const cleanSchoolName = (payload.schoolName || '').trim().slice(0, 100);
  const cleanSchoolClass = payload.schoolClass.trim().slice(0, 80);
  const cleanAddedByEmail = payload.addedByEmail.trim().toLowerCase().slice(0, 128);
  const path = `teacherAccess/${normalizedEmail}`;
  const docRef = doc(db, 'teacherAccess', normalizedEmail);
  try {
    let shouldUpdate = payload.knownExisting;
    if (typeof shouldUpdate !== 'boolean') {
      const existingSnap = await getDoc(docRef);
      shouldUpdate = existingSnap.exists();
    }

    if (shouldUpdate) {
      await updateDoc(docRef, {
        displayName: cleanDisplayName,
        schoolName: cleanSchoolName,
        schoolClass: cleanSchoolClass,
        role: payload.role,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        email: normalizedEmail,
        displayName: cleanDisplayName,
        schoolName: cleanSchoolName,
        schoolClass: cleanSchoolClass,
        role: payload.role,
        active: true,
        addedByUid: payload.addedByUid,
        addedByEmail: cleanAddedByEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      id: normalizedEmail,
      email: normalizedEmail,
      displayName: cleanDisplayName,
      schoolName: cleanSchoolName,
      schoolClass: cleanSchoolClass,
      role: payload.role,
      active: true,
      addedByUid: payload.addedByUid,
      addedByEmail: cleanAddedByEmail,
      createdAt: { seconds: Math.floor(Date.now() / 1000) },
      updatedAt: { seconds: Math.floor(Date.now() / 1000) },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleTeacherAccessActive(
  emailId: string,
  nextActive: boolean
): Promise<void> {
  const path = `teacherAccess/${emailId}`;
  try {
    await updateDoc(doc(db, 'teacherAccess', emailId), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTeacherAccess(payload: {
  emailId: string;
  displayName: string;
  schoolName?: string;
  schoolClass: string;
  role: TeacherRole;
}): Promise<void> {
  const path = `teacherAccess/${payload.emailId}`;
  try {
    await updateDoc(doc(db, 'teacherAccess', payload.emailId), {
      displayName: payload.displayName.trim().slice(0, 80),
      schoolName: (payload.schoolName || '').trim().slice(0, 100),
      schoolClass: payload.schoolClass.trim().slice(0, 80),
      role: payload.role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeTeacherAccess(emailId: string): Promise<void> {
  const path = `teacherAccess/${emailId}`;
  try {
    await deleteDoc(doc(db, 'teacherAccess', emailId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadActiveSdMaterial(): Promise<MateriGuru | null> {
  const path = `classMaterials/${ACTIVE_MATERIAL_DOC_ID}`;
  try {
    const snap = await retryOnOffline(() =>
      getDoc(doc(db, 'classMaterials', ACTIVE_MATERIAL_DOC_ID))
    );
    if (!snap.exists()) return null;
    const data = snap.data() as {
      title: string;
      subject: string;
      gradeLevel: string;
      content: string;
    };
    return {
      id: snap.id,
      title: data.title,
      subject: data.subject,
      gradeLevel: data.gradeLevel,
      content: data.content,
    };
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      console.warn('Koneksi Firestore sedang offline saat memuat materi aktif.');
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function publishActiveSdMaterial(
  materi: MateriGuru,
  user: User
): Promise<void> {
  const path = `classMaterials/${ACTIVE_MATERIAL_DOC_ID}`;
  try {
    await setDoc(doc(db, 'classMaterials', ACTIVE_MATERIAL_DOC_ID), {
      title: materi.title.trim().slice(0, 140),
      subject: materi.subject.trim().slice(0, 60),
      gradeLevel: materi.gradeLevel.trim().slice(0, 40),
      content: materi.content.trim().slice(0, 8000),
      updatedByName: (user.displayName || user.email || 'Guru SD').slice(0, 80),
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadTeacherWorkspace(uid: string): Promise<{
  materi: MateriGuru | null;
  logs: StudentErrorLog[];
}> {
  const workspacePath = `teacherWorkspaces/${uid}`;
  const logsPath = `teacherWorkspaces/${uid}/studentLogs`;
  try {
    const [wsSnap, snap] = await Promise.all([
      getDoc(doc(db, 'teacherWorkspaces', uid)),
      getDocs(
        query(
          collection(db, logsPath),
          where('ownerUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        )
      ),
    ]);

    let materi: MateriGuru | null = null;
    if (wsSnap.exists()) {
      const data = wsSnap.data() as {
        title: string;
        subject: string;
        gradeLevel: string;
        content: string;
      };
      materi = {
        id: `ws-${uid}`,
        title: data.title,
        subject: data.subject,
        gradeLevel: data.gradeLevel,
        content: data.content,
      };
    }

    const logs: StudentErrorLog[] = snap.docs.map((d) => {
      const data = d.data() as Omit<StudentErrorLog, 'id'>;
      return {
        id: d.id,
        studentName: data.studentName,
        question: data.question,
        studentAttempt: data.studentAttempt,
        errorNote: data.errorNote,
        recordedAt: data.recordedAt,
        source: data.source,
      };
    });
    return { materi, logs };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, workspacePath);
  }
}

export async function saveTeacherWorkspaceMateri(
  uid: string,
  materi: MateriGuru
): Promise<void> {
  const path = `teacherWorkspaces/${uid}`;
  try {
    await setDoc(doc(db, 'teacherWorkspaces', uid), {
      ownerUid: uid,
      title: materi.title.trim().slice(0, 140),
      subject: materi.subject.trim().slice(0, 60),
      gradeLevel: materi.gradeLevel.trim().slice(0, 40),
      content: materi.content.trim().slice(0, 8000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function normalizeMaterialCompare(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export async function listTeacherSavedMaterials(
  uid: string
): Promise<TeacherSavedMaterial[]> {
  const path = `teacherWorkspaces/${uid}/materials`;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Omit<TeacherSavedMaterial, 'id'>;
      return {
        id: d.id,
        ownerUid: data.ownerUid,
        title: data.title,
        subject: data.subject,
        gradeLevel: data.gradeLevel,
        content: data.content,
        isActive: data.isActive === true,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      console.warn('Koneksi Firestore sedang offline saat memuat daftar materi tersimpan.');
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTeacherSavedMaterial(
  uid: string,
  materi: MateriGuru,
  options: {
    existingId?: string;
    activate?: boolean;
    allExisting?: TeacherSavedMaterial[];
  } = {}
): Promise<{ saved: TeacherSavedMaterial; deduplicated: boolean }> {
  const cleanTitle = materi.title.trim().slice(0, 140);
  const cleanSubject = materi.subject.trim().slice(0, 60);
  const cleanGrade = materi.gradeLevel.trim().slice(0, 40);
  const cleanContent = materi.content.trim().slice(0, 8000);
  const existingList = options.allExisting || [];
  const shouldActivate = options.activate === true;

  // Cegah duplikat: jika ada materi tersimpan identik, perbarui dokumen yang sama
  const explicitMatch = options.existingId
    ? existingList.find((m) => m.id === options.existingId) || null
    : null;
  const exactDuplicate =
    explicitMatch ||
    existingList.find(
      (m) =>
        normalizeMaterialCompare(m.title) === normalizeMaterialCompare(cleanTitle) &&
        normalizeMaterialCompare(m.subject) === normalizeMaterialCompare(cleanSubject) &&
        normalizeMaterialCompare(m.gradeLevel) === normalizeMaterialCompare(cleanGrade) &&
        normalizeMaterialCompare(m.content) === normalizeMaterialCompare(cleanContent)
    ) ||
    null;

  const targetId = exactDuplicate?.id || `mat-${Date.now()}`;
  const path = `teacherWorkspaces/${uid}/materials/${targetId}`;
  const nextActive = shouldActivate ? true : exactDuplicate?.isActive === true;

  try {
    const batch = writeBatch(db);
    if (shouldActivate) {
      for (const item of existingList) {
        if (item.id !== targetId && item.isActive) {
          batch.update(doc(db, 'teacherWorkspaces', uid, 'materials', item.id), {
            isActive: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    const targetRef = doc(db, 'teacherWorkspaces', uid, 'materials', targetId);
    if (exactDuplicate) {
      batch.update(targetRef, {
        title: cleanTitle,
        subject: cleanSubject,
        gradeLevel: cleanGrade,
        content: cleanContent,
        isActive: nextActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(targetRef, {
        ownerUid: uid,
        title: cleanTitle,
        subject: cleanSubject,
        gradeLevel: cleanGrade,
        content: cleanContent,
        isActive: nextActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    return {
      saved: {
        id: targetId,
        ownerUid: uid,
        title: cleanTitle,
        subject: cleanSubject,
        gradeLevel: cleanGrade,
        content: cleanContent,
        isActive: nextActive,
        updatedAt: { seconds: Math.floor(Date.now() / 1000) },
      },
      deduplicated: Boolean(exactDuplicate && !explicitMatch),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function activateTeacherSavedMaterial(
  uid: string,
  materialId: string,
  allExisting: TeacherSavedMaterial[]
): Promise<void> {
  const path = `teacherWorkspaces/${uid}/materials/${materialId}`;
  try {
    const batch = writeBatch(db);
    for (const item of allExisting) {
      const nextState = item.id === materialId;
      if (item.isActive !== nextState) {
        batch.update(doc(db, 'teacherWorkspaces', uid, 'materials', item.id), {
          isActive: nextState,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherSavedMaterial(
  uid: string,
  materialId: string
): Promise<void> {
  const path = `teacherWorkspaces/${uid}/materials/${materialId}`;
  try {
    await deleteDoc(doc(db, 'teacherWorkspaces', uid, 'materials', materialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listTeacherMasterStudents(
  uid: string
): Promise<TeacherMasterStudent[]> {
  const path = `teacherWorkspaces/${uid}/masterStudents`;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      limit(500)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data() as Partial<TeacherMasterStudent>;
      return {
        id: d.id,
        ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : uid,
        studentName: typeof data.studentName === 'string' ? data.studentName : '',
        classLabel: typeof data.classLabel === 'string' ? data.classLabel : '',
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });
    items.sort((a, b) => {
      const classCmp = (a.classLabel || '').localeCompare(b.classLabel || '', 'id');
      if (classCmp !== 0) return classCmp;
      return a.studentName.localeCompare(b.studentName, 'id');
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTeacherMasterStudentsBatch(
  uid: string,
  entries: Array<{ studentName: string; classLabel?: string }>
): Promise<TeacherMasterStudent[]> {
  const path = `teacherWorkspaces/${uid}/masterStudents`;
  const cleanEntries = entries
    .map((entry) => ({
      studentName: entry.studentName.replace(/\s+/g, ' ').trim().slice(0, 80),
      classLabel: (entry.classLabel || '').replace(/\s+/g, ' ').trim().slice(0, 40),
    }))
    .filter((entry) => entry.studentName.length >= 2);

  if (cleanEntries.length === 0) return [];

  const baseTs = Date.now();
  const created: TeacherMasterStudent[] = [];
  const CHUNK_SIZE = 400;

  try {
    for (let offset = 0; offset < cleanEntries.length; offset += CHUNK_SIZE) {
      const chunk = cleanEntries.slice(offset, offset + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((entry, idx) => {
        const globalIdx = offset + idx;
        const randSuffix = Math.random().toString(36).slice(2, 6);
        const studentId = `ms-${baseTs}-${globalIdx}-${randSuffix}`;
        const ref = doc(db, 'teacherWorkspaces', uid, 'masterStudents', studentId);
        batch.set(ref, {
          ownerUid: uid,
          studentName: entry.studentName,
          classLabel: entry.classLabel,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created.push({
          id: studentId,
          ownerUid: uid,
          studentName: entry.studentName,
          classLabel: entry.classLabel,
        });
      });
      await batch.commit();
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTeacherMasterStudent(
  uid: string,
  studentId: string,
  payload: { studentName: string; classLabel?: string }
): Promise<void> {
  const path = `teacherWorkspaces/${uid}/masterStudents/${studentId}`;
  const cleanName = payload.studentName.replace(/\s+/g, ' ').trim().slice(0, 80);
  const cleanClass = (payload.classLabel || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (cleanName.length < 2) {
    throw new Error('Nama siswa minimal 2 huruf.');
  }
  try {
    await updateDoc(doc(db, 'teacherWorkspaces', uid, 'masterStudents', studentId), {
      studentName: cleanName,
      classLabel: cleanClass,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherMasterStudent(
  uid: string,
  studentId: string
): Promise<void> {
  const path = `teacherWorkspaces/${uid}/masterStudents/${studentId}`;
  try {
    await deleteDoc(doc(db, 'teacherWorkspaces', uid, 'masterStudents', studentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteTeacherMasterStudentsBatch(
  uid: string,
  studentIds: string[]
): Promise<void> {
  const path = `teacherWorkspaces/${uid}/masterStudents`;
  const uniqueIds = Array.from(new Set(studentIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const CHUNK_SIZE = 400;
  try {
    for (let offset = 0; offset < uniqueIds.length; offset += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(offset, offset + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const studentId of chunk) {
        batch.delete(doc(db, 'teacherWorkspaces', uid, 'masterStudents', studentId));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addTeacherWorkspaceLog(
  uid: string,
  log: StudentErrorLog
): Promise<void> {
  const path = `teacherWorkspaces/${uid}/studentLogs/${log.id}`;
  try {
    await setDoc(doc(db, 'teacherWorkspaces', uid, 'studentLogs', log.id), {
      ownerUid: uid,
      studentName: log.studentName.slice(0, 80),
      question: log.question.slice(0, 500),
      studentAttempt: (log.studentAttempt || '-').slice(0, 500),
      errorNote: (log.errorNote || '-').slice(0, 300),
      recordedAt: log.recordedAt.slice(0, 40),
      source: log.source,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteTeacherWorkspaceLog(
  uid: string,
  logId: string
): Promise<void> {
  const path = `teacherWorkspaces/${uid}/studentLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'teacherWorkspaces', uid, 'studentLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listSavedMisconceptionAnalyses(
  uid: string
): Promise<SavedMisconceptionAnalysis[]> {
  const path = `teacherWorkspaces/${uid}/misconceptionAnalyses`;
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SavedMisconceptionAnalysis, 'id'>),
    }));
    items.sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMisconceptionAnalysis(
  uid: string,
  payload: {
    rombelName: string;
    materiTitle: string;
    subject: string;
    gradeLevel: string;
    logCount: number;
    result: MisconceptionAnalysisResult;
  }
): Promise<SavedMisconceptionAnalysis> {
  const analysisId = `analysis-${Date.now()}`;
  const path = `teacherWorkspaces/${uid}/misconceptionAnalyses/${analysisId}`;

  const cleanRombelName =
    (payload.rombelName || 'Umum / Semua Kelas').trim().slice(0, 80) ||
    'Umum / Semua Kelas';
  const cleanMateriTitle =
    (payload.materiTitle || 'Materi Kelas SD').trim().slice(0, 140) ||
    'Materi Kelas SD';
  const cleanSubject =
    (payload.subject || 'Tematik SD').trim().slice(0, 60) || 'Tematik SD';
  const cleanGradeLevel =
    (payload.gradeLevel || 'Kelas SD').trim().slice(0, 40) || 'Kelas SD';
  const cleanSummary =
    (payload.result.summaryOverview || 'Ringkasan analisis kelas.')
      .trim()
      .slice(0, 2000) || 'Ringkasan analisis kelas.';

  const cleanPatterns = (payload.result.patterns || [])
    .slice(0, 3)
    .map((p) => ({
      title: String(p.title || 'Pola Miskonsepsi').trim().slice(0, 160),
      frequencyNote: String(p.frequencyNote || '').trim().slice(0, 120),
      description: String(p.description || '').trim().slice(0, 800),
      exampleError: String(p.exampleError || '').trim().slice(0, 500),
    }));

  const cleanAnalogy = {
    title: String(payload.result.classAnalogy?.title || 'Analogi Kelas')
      .trim()
      .slice(0, 200),
    explanation: String(payload.result.classAnalogy?.explanation || '-')
      .trim()
      .slice(0, 1500),
    classroomTip: String(payload.result.classAnalogy?.classroomTip || '-')
      .trim()
      .slice(0, 600),
  };

  const cleanLogCount = Math.max(
    1,
    Math.min(500, Math.round(Number(payload.logCount) || 1))
  );
  const recordedAt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(new Date())
    .concat(' WIB')
    .slice(0, 60);

  const docData = {
    ownerUid: uid,
    rombelName: cleanRombelName,
    materiTitle: cleanMateriTitle,
    subject: cleanSubject,
    gradeLevel: cleanGradeLevel,
    summaryOverview: cleanSummary,
    patterns: cleanPatterns,
    classAnalogy: cleanAnalogy,
    logCount: cleanLogCount,
    recordedAt,
  };

  try {
    await setDoc(
      doc(db, 'teacherWorkspaces', uid, 'misconceptionAnalyses', analysisId),
      {
        ...docData,
        createdAt: serverTimestamp(),
      }
    );
    return {
      id: analysisId,
      ...docData,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMisconceptionAnalysis(
  uid: string,
  analysisId: string
): Promise<void> {
  const path = `teacherWorkspaces/${uid}/misconceptionAnalyses/${analysisId}`;
  try {
    await deleteDoc(
      doc(db, 'teacherWorkspaces', uid, 'misconceptionAnalyses', analysisId)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

interface PendingExpiredMaterialCleanup {
  rombelId: string;
  ownerUid: string;
  name: string;
  schoolName: string;
  expiredMaterialIds: string[];
  shouldSyncSummary: boolean;
  shouldDeletePublishedRombel: boolean;
  nextActiveMaterial: RombelMaterialEntry | null;
}

let pendingExpiredMaterialCleanups: PendingExpiredMaterialCleanup[] = [];

export async function flushExpiredMaterialsCleanup(options: {
  uid?: string | null;
  isInisiator?: boolean;
  role?: TeacherRole | null;
  assignedSchoolName?: string;
  assignedClassName?: string;
  deleteAssignmentFn?: (assignmentId: string) => Promise<void>;
}): Promise<number> {
  const {
    uid,
    isInisiator,
    role,
    assignedSchoolName = '',
    assignedClassName = '',
    deleteAssignmentFn,
  } = options;
  if (!uid || (!isInisiator && !role)) return 0;

  const queue = [...pendingExpiredMaterialCleanups];
  const remainingQueue: PendingExpiredMaterialCleanup[] = [];
  const normalizeText = (v: string) => v.trim().toLowerCase();

  let deletedCount = 0;

  for (const item of queue) {
    const canManage = Boolean(
      isInisiator ||
        item.ownerUid === uid ||
        ((role === 'guru_pabp' || role === 'guru_pjok') &&
          (!assignedSchoolName ||
            !item.schoolName ||
            normalizeText(item.schoolName) === normalizeText(assignedSchoolName))) ||
        (role === 'guru' &&
          normalizeText(item.name) === normalizeText(assignedClassName) &&
          (!assignedSchoolName ||
            !item.schoolName ||
            normalizeText(item.schoolName) === normalizeText(assignedSchoolName)))
    );

    if (!canManage) {
      remainingQueue.push(item);
      continue;
    }

    try {
      if (item.shouldDeletePublishedRombel) {
        const [stuSnap, logSnap, matSnap] = await Promise.all([
          getDocs(query(collection(db, 'rombels', item.rombelId, 'students'), limit(100))).catch(() => null),
          getDocs(query(collection(db, 'rombels', item.rombelId, 'studentLogs'), limit(150))).catch(() => null),
          getDocs(query(collection(db, 'rombels', item.rombelId, 'materials'), limit(60))).catch(() => null),
        ]);

        const subDeletes: Array<Promise<unknown>> = [];
        if (stuSnap) {
          stuSnap.docs.forEach((d) =>
            subDeletes.push(deleteDoc(doc(db, 'rombels', item.rombelId, 'students', d.id)).catch(() => {}))
          );
        }
        if (logSnap) {
          logSnap.docs.forEach((d) =>
            subDeletes.push(deleteDoc(doc(db, 'rombels', item.rombelId, 'studentLogs', d.id)).catch(() => {}))
          );
        }
        if (matSnap) {
          matSnap.docs.forEach((d) =>
            subDeletes.push(deleteDoc(doc(db, 'rombels', item.rombelId, 'materials', d.id)).catch(() => {}))
          );
        } else if (item.expiredMaterialIds.length > 0) {
          item.expiredMaterialIds.forEach((matId) =>
            subDeletes.push(deleteDoc(doc(db, 'rombels', item.rombelId, 'materials', matId)).catch(() => {}))
          );
        }

        await Promise.all(subDeletes);
        await deleteExamRecordsForFilter({
          ownerUid: uid,
          isInisiator: Boolean(isInisiator),
          filter: { rombelId: item.rombelId },
          deleteAssignmentFn,
        }).catch(() => {});
        await deleteDoc(doc(db, 'rombels', item.rombelId));
        deletedCount += 1 + item.expiredMaterialIds.length;
        continue;
      }

      if (item.expiredMaterialIds.length > 0) {
        const batch = writeBatch(db);
        for (const matId of item.expiredMaterialIds) {
          batch.delete(doc(db, 'rombels', item.rombelId, 'materials', matId));
        }
        await batch.commit();
        deletedCount += item.expiredMaterialIds.length;
      }
      if (item.shouldSyncSummary) {
        await syncRombelSummaryAfterMaterialDelete(
          item.rombelId,
          item.nextActiveMaterial
        );
      }
      if (!item.nextActiveMaterial) {
        await deleteExamRecordsForFilter({
          ownerUid: uid,
          isInisiator: Boolean(isInisiator),
          filter: { rombelId: item.rombelId },
          deleteAssignmentFn,
        }).catch(() => {});
      }
    } catch {
      // Abaikan jika gagal menghapus agar tidak mengganggu UI siswa/guru
    }
  }

  pendingExpiredMaterialCleanups = remainingQueue;

  // Ikut bersihkan kuis terbit > 3 hari dan rekap nilai siswa yang sudah yatim/kedaluwarsa
  try {
    const examCleanup = await cleanupOrphanedAndExpiredExamData({
      ownerUid: uid,
      isInisiator: Boolean(isInisiator),
      deleteAssignmentFn,
    });
    deletedCount +=
      examCleanup.deletedAssignments +
      examCleanup.deletedQuizzes +
      examCleanup.deletedSubmissions;
  } catch {
    // Abaikan agar tidak mengganggu UI saat offline atau izin terbatas
  }

  return deletedCount;
}

const PUBLIC_LIST_CACHE_TTL_MS = 12_000;
let rombelsCache: { data: Rombel[]; expiresAt: number } | null = null;
let rombelsInFlightPromise: Promise<Rombel[]> | null = null;
let activeAssignmentsCache: { data: ExamAssignmentRecord[]; expiresAt: number } | null = null;
let activeAssignmentsInFlightPromise: Promise<ExamAssignmentRecord[]> | null = null;

export async function listRombelsWithStudents(options?: {
  force?: boolean;
}): Promise<Rombel[]> {
  const force = Boolean(options?.force);
  if (!force && rombelsCache && rombelsCache.expiresAt > Date.now()) {
    return rombelsCache.data;
  }
  if (!force && rombelsInFlightPromise) {
    return rombelsInFlightPromise;
  }

  const task = (async (): Promise<Rombel[]> => {
  const rombelPath = 'rombels';
  try {
    const q = query(
      collection(db, rombelPath),
      orderBy('createdAt', 'asc'),
      limit(30)
    );
    const snap = await getDocs(q);
    const nowMs = Date.now();
    const collectedCleanups: PendingExpiredMaterialCleanup[] = [];

    const rombels = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data() as {
          name: string;
          schoolName?: string;
          gradeLevel: string;
          subject: string;
          teacherName: string;
          ownerUid: string;
          materialTitle: string;
          materialContent: string;
          isPublished?: boolean;
          createdAt?: unknown;
          updatedAt?: unknown;
        };

        const materialUpdatedAtMs =
          getTimestampMillis(data.updatedAt) ||
          getTimestampMillis(data.createdAt) ||
          nowMs;

        const stuPath = `rombels/${d.id}/students`;
        const matPath = `rombels/${d.id}/materials`;
        const [stuSnap, matSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, stuPath),
              orderBy('studentName', 'asc'),
              limit(60)
            )
          ).catch((err) => handleFirestoreError(err, OperationType.LIST, stuPath)),
          getDocs(
            query(
              collection(db, matPath),
              orderBy('createdAt', 'desc'),
              limit(40)
            )
          ).catch(() => null),
        ]);

        const students: RombelStudent[] = stuSnap.docs.map((s) => {
          const sData = s.data() as {
            rombelId: string;
            studentName: string;
            ownerUid: string;
          };
          return {
            id: s.id,
            rombelId: sData.rombelId,
            studentName: sData.studentName,
            ownerUid: sData.ownerUid,
          };
        });

        const rawMaterials: RombelMaterialEntry[] = matSnap
          ? matSnap.docs.map((m) => {
              const mData = m.data() as {
                rombelId: string;
                ownerUid: string;
                authorName: string;
                title: string;
                subject: string;
                gradeLevel: string;
                content: string;
                createdAt?: unknown;
              };
              return {
                id: m.id,
                rombelId: mData.rombelId || d.id,
                ownerUid: mData.ownerUid,
                authorName: mData.authorName || data.teacherName || 'Guru SD',
                title: mData.title,
                subject: mData.subject,
                gradeLevel: mData.gradeLevel,
                content: mData.content,
                createdAtMs:
                  getTimestampMillis(mData.createdAt) || materialUpdatedAtMs,
              };
            })
          : [];

        const expiredMaterialIds: string[] = [];
        let materials: RombelMaterialEntry[] = [];

        if (rawMaterials.length > 0) {
          for (const mat of rawMaterials) {
            if (isMaterialPermanentlyExpired(mat.createdAtMs, nowMs)) {
              expiredMaterialIds.push(mat.id);
            } else {
              materials.push(mat);
            }
          }
          materials.sort((a, b) => b.createdAtMs - a.createdAtMs);
        } else if (
          data.materialTitle &&
          data.materialTitle !== EMPTY_ROMBEL_MATERIAL_TITLE &&
          !isMaterialPermanentlyExpired(materialUpdatedAtMs, nowMs)
        ) {
          materials = [
            {
              id: `legacy-${d.id}`,
              rombelId: d.id,
              ownerUid: data.ownerUid,
              authorName: data.teacherName || 'Guru SD',
              title: data.materialTitle,
              subject: data.subject,
              gradeLevel: data.gradeLevel,
              content: data.materialContent,
              createdAtMs: materialUpdatedAtMs,
              isLegacyFallback: true,
            },
          ];
        }

        const hasEmptyParentSummary =
          data.materialTitle === EMPTY_ROMBEL_MATERIAL_TITLE;
        const legacyExpired =
          rawMaterials.length === 0 &&
          Boolean(data.materialTitle) &&
          !hasEmptyParentSummary &&
          isMaterialPermanentlyExpired(materialUpdatedAtMs, nowMs);

        const nextActive = materials[0] || null;
        const summaryNeedsSync =
          legacyExpired ||
          (expiredMaterialIds.length > 0 &&
            (!nextActive ? !hasEmptyParentSummary : nextActive.title !== data.materialTitle));

        const hasActiveMaterial = materials.length > 0;
        const wasPublishedInDb =
          typeof data.isPublished === 'boolean' ? data.isPublished : true;
        const publishedExpired =
          wasPublishedInDb &&
          !hasActiveMaterial &&
          (expiredMaterialIds.length > 0 ||
            legacyExpired ||
            isMaterialPermanentlyExpired(materialUpdatedAtMs, nowMs));

        if (expiredMaterialIds.length > 0 || summaryNeedsSync || publishedExpired) {
          collectedCleanups.push({
            rombelId: d.id,
            ownerUid: data.ownerUid,
            name: data.name,
            schoolName: (data.schoolName || '').trim(),
            expiredMaterialIds,
            shouldSyncSummary: summaryNeedsSync && !publishedExpired,
            shouldDeletePublishedRombel: publishedExpired,
            nextActiveMaterial: nextActive,
          });
        }

        if (publishedExpired) {
          return null;
        }

        const isPublished = hasActiveMaterial && wasPublishedInDb;

        return {
          id: d.id,
          name: data.name,
          schoolName: (data.schoolName || '').trim(),
          gradeLevel: nextActive?.gradeLevel || data.gradeLevel,
          subject: nextActive?.subject || data.subject,
          teacherName: data.teacherName,
          ownerUid: data.ownerUid,
          materialTitle: nextActive?.title || EMPTY_ROMBEL_MATERIAL_TITLE,
          materialContent: nextActive?.content || EMPTY_ROMBEL_MATERIAL_CONTENT,
          materialUpdatedAtMs: nextActive?.createdAtMs || materialUpdatedAtMs,
          isPublished,
          materials,
          students,
        };
      })
    );

    pendingExpiredMaterialCleanups = collectedCleanups;
    const filtered = rombels.filter(
      (item): item is NonNullable<typeof item> => item !== null
    );
    rombelsCache = {
      data: filtered,
      expiresAt: Date.now() + PUBLIC_LIST_CACHE_TTL_MS,
    };
    return filtered;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, rombelPath);
  }
  })().finally(() => {
    rombelsInFlightPromise = null;
  });

  rombelsInFlightPromise = task;
  return task;
}

export async function addRombelMaterialEntry(payload: {
  rombelId: string;
  ownerUid: string;
  authorName: string;
  title: string;
  subject: string;
  gradeLevel: string;
  content: string;
}): Promise<string> {
  const materialId = `mat-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const path = `rombels/${payload.rombelId}/materials/${materialId}`;
  const cleanAuthor =
    (payload.authorName || 'Guru SD').trim().slice(0, 80) || 'Guru SD';
  try {
    await setDoc(
      doc(db, 'rombels', payload.rombelId, 'materials', materialId),
      {
        rombelId: payload.rombelId,
        ownerUid: payload.ownerUid,
        authorName: cleanAuthor.length >= 2 ? cleanAuthor : 'Guru SD',
        title: payload.title.trim().slice(0, 140),
        subject: payload.subject.trim().slice(0, 60),
        gradeLevel: payload.gradeLevel.trim().slice(0, 40),
        content: payload.content.trim().slice(0, 8000),
        createdAt: serverTimestamp(),
      }
    );
    return materialId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export const EMPTY_ROMBEL_MATERIAL_TITLE = 'Belum ada materi aktif';
export const EMPTY_ROMBEL_MATERIAL_CONTENT =
  'Materi belum tersedia. Guru dapat menerapkan materi baru ke kelas ini.';

export async function deleteRombelMaterialEntry(
  rombelId: string,
  materialId: string
): Promise<void> {
  const path = `rombels/${rombelId}/materials/${materialId}`;
  try {
    await deleteDoc(doc(db, 'rombels', rombelId, 'materials', materialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncRombelSummaryAfterMaterialDelete(
  rombelId: string,
  nextMaterial: RombelMaterialEntry | null
): Promise<void> {
  const path = `rombels/${rombelId}`;
  try {
    if (nextMaterial) {
      await updateDoc(doc(db, 'rombels', rombelId), {
        gradeLevel: nextMaterial.gradeLevel.trim().slice(0, 40),
        subject: nextMaterial.subject.trim().slice(0, 60),
        materialTitle: nextMaterial.title.trim().slice(0, 140),
        materialContent: nextMaterial.content.trim().slice(0, 8000),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'rombels', rombelId), {
        materialTitle: EMPTY_ROMBEL_MATERIAL_TITLE,
        materialContent: EMPTY_ROMBEL_MATERIAL_CONTENT,
        isPublished: false,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listRombelStudentLogs(
  rombelId: string
): Promise<StudentErrorLog[]> {
  const path = `rombels/${rombelId}/studentLogs`;
  try {
    const q = query(
      collection(db, path),
      where('rombelId', '==', rombelId),
      limit(100)
    );
    const snap = await getDocs(q);
    const logs: StudentErrorLog[] = snap.docs.map((d) => {
      const data = d.data() as Omit<StudentErrorLog, 'id'>;
      return { id: d.id, ...data };
    });
    logs.sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
    return logs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addRombelStudentLog(payload: {
  rombelId: string;
  rombelName: string;
  studentId?: string;
  studentName: string;
  question: string;
  studentAttempt: string;
  errorNote: string;
  recordedAt: string;
  source: 'Sesi Siswa' | 'Catatan Kelas';
}): Promise<StudentErrorLog> {
  const logId = `rlog-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const path = `rombels/${payload.rombelId}/studentLogs/${logId}`;
  const cleanQuestion = payload.question.trim().slice(0, 500);
  const record = {
    rombelId: payload.rombelId,
    rombelName: payload.rombelName.trim().slice(0, 60),
    studentId: (payload.studentId || '').trim().slice(0, 128),
    studentName: (payload.studentName.trim() || 'Siswa SD').slice(0, 80),
    question: cleanQuestion.length >= 2 ? cleanQuestion : 'Pertanyaan siswa',
    studentAttempt: (payload.studentAttempt.trim() || '-').slice(0, 500),
    errorNote: (payload.errorNote.trim() || 'Tercatat dari sesi belajar').slice(0, 300),
    recordedAt: payload.recordedAt.trim().slice(0, 40),
    source: payload.source,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(
      doc(db, 'rombels', payload.rombelId, 'studentLogs', logId),
      record
    );
    return {
      id: logId,
      rombelId: record.rombelId,
      rombelName: record.rombelName,
      studentId: record.studentId,
      studentName: record.studentName,
      question: record.question,
      studentAttempt: record.studentAttempt,
      errorNote: record.errorNote,
      recordedAt: record.recordedAt,
      source: record.source,
      createdAt: { seconds: Math.floor(Date.now() / 1000) },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteRombelStudentLog(
  rombelId: string,
  logId: string
): Promise<void> {
  const path = `rombels/${rombelId}/studentLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'rombels', rombelId, 'studentLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createRombel(payload: {
  name: string;
  schoolName?: string;
  gradeLevel: string;
  subject: string;
  teacherName: string;
  ownerUid: string;
  materialTitle: string;
  materialContent: string;
}): Promise<string> {
  const rombelId = `rombel-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const path = `rombels/${rombelId}`;
  try {
    await setDoc(doc(db, 'rombels', rombelId), {
      name: payload.name.trim().slice(0, 60),
      schoolName: (payload.schoolName || '').trim().slice(0, 100),
      gradeLevel: payload.gradeLevel.trim().slice(0, 40),
      subject: payload.subject.trim().slice(0, 60),
      teacherName: payload.teacherName.trim().slice(0, 80),
      ownerUid: payload.ownerUid,
      materialTitle: payload.materialTitle.trim().slice(0, 140),
      materialContent: payload.materialContent.trim().slice(0, 8000),
      isPublished: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await addRombelMaterialEntry({
      rombelId,
      ownerUid: payload.ownerUid,
      authorName: payload.teacherName,
      title: payload.materialTitle,
      subject: payload.subject,
      gradeLevel: payload.gradeLevel,
      content: payload.materialContent,
    });
    return rombelId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRombelMaterial(
  rombelId: string,
  payload: {
    name?: string;
    schoolName?: string;
    gradeLevel: string;
    subject: string;
    materialTitle: string;
    materialContent: string;
    ownerUid?: string;
    authorName?: string;
    knownMaterials?: RombelMaterialEntry[];
    replaceMaterialId?: string;
    isInisiator?: boolean;
  }
): Promise<{
  addedNewEntry: boolean;
  replacedExisting: boolean;
  replacedMaterialId?: string;
  newMaterialId?: string;
}> {
  const path = `rombels/${rombelId}`;
  const norm = (v?: string) => (v || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const cleanTitle = payload.materialTitle.trim().slice(0, 140);
  const cleanContent = payload.materialContent.trim().slice(0, 8000);
  const cleanSubject = payload.subject.trim().slice(0, 60);
  const cleanGrade = payload.gradeLevel.trim().slice(0, 40);

  try {
    const entryOwnerUid = payload.ownerUid || auth.currentUser?.uid;
    let sourceMaterials: Array<{
      id: string;
      ownerUid?: string;
      title?: string;
      content?: string;
      subject?: string;
      gradeLevel?: string;
      isLegacyFallback?: boolean;
    }> = [];

    if (Array.isArray(payload.knownMaterials)) {
      sourceMaterials = payload.knownMaterials;
    } else {
      const matPath = `rombels/${rombelId}/materials`;
      const existingSnap = await getDocs(query(collection(db, matPath), limit(40)));
      sourceMaterials = existingSnap.docs.map((d) => {
        const m = d.data() as {
          ownerUid?: string;
          title?: string;
          content?: string;
          subject?: string;
          gradeLevel?: string;
        };
        return { id: d.id, ...m };
      });
    }

    const exactDuplicate = sourceMaterials.find(
      (m) =>
        !m.isLegacyFallback &&
        norm(m.title) === norm(cleanTitle) &&
        norm(m.content) === norm(cleanContent) &&
        norm(m.subject) === norm(cleanSubject) &&
        norm(m.gradeLevel) === norm(cleanGrade)
    );

    const updateBody: Record<string, unknown> = {
      gradeLevel: cleanGrade,
      subject: cleanSubject,
      materialTitle: cleanTitle,
      materialContent: cleanContent,
      updatedAt: serverTimestamp(),
    };
    if (payload.name) {
      updateBody.name = payload.name.trim().slice(0, 60);
    }
    if (typeof payload.schoolName === 'string') {
      updateBody.schoolName = payload.schoolName.trim().slice(0, 100);
    }

    if (exactDuplicate) {
      await updateDoc(doc(db, 'rombels', rombelId), updateBody);
      return { addedNewEntry: false, replacedExisting: false };
    }

    // Cari materi lama yang sedang diedit (dari "Pakai ke Editor" atau judul+mapel+kelas sama milik guru yang sama)
    const explicitTarget = payload.replaceMaterialId
      ? sourceMaterials.find(
          (m) =>
            m.id === payload.replaceMaterialId &&
            !m.isLegacyFallback &&
            (payload.isInisiator || !m.ownerUid || m.ownerUid === entryOwnerUid)
        )
      : undefined;

    const sameKeyTarget = sourceMaterials.find(
      (m) =>
        !m.isLegacyFallback &&
        norm(m.title) === norm(cleanTitle) &&
        norm(m.subject) === norm(cleanSubject) &&
        norm(m.gradeLevel) === norm(cleanGrade) &&
        (payload.isInisiator || (entryOwnerUid && m.ownerUid === entryOwnerUid))
    );

    const targetToReplace = explicitTarget || sameKeyTarget;

    if (targetToReplace && entryOwnerUid) {
      const [, newMaterialId] = await Promise.all([
        updateDoc(doc(db, 'rombels', rombelId), updateBody),
        addRombelMaterialEntry({
          rombelId,
          ownerUid: entryOwnerUid,
          authorName:
            payload.authorName ||
            auth.currentUser?.displayName ||
            auth.currentUser?.email ||
            'Guru SD',
          title: cleanTitle,
          subject: cleanSubject,
          gradeLevel: cleanGrade,
          content: cleanContent,
        }),
      ]);
      // Hapus entri lama setelah versi baru tersimpan agar tidak ada dobel materi pada siswa
      try {
        await deleteRombelMaterialEntry(rombelId, targetToReplace.id);
      } catch {
        // Jika penghapusan entri lama gagal karena izin, jangan menggagalkan penyimpanan materi baru
      }
      return {
        addedNewEntry: false,
        replacedExisting: true,
        replacedMaterialId: targetToReplace.id,
        newMaterialId,
      };
    }

    if (entryOwnerUid) {
      const [, newMaterialId] = await Promise.all([
        updateDoc(doc(db, 'rombels', rombelId), updateBody),
        addRombelMaterialEntry({
          rombelId,
          ownerUid: entryOwnerUid,
          authorName:
            payload.authorName ||
            auth.currentUser?.displayName ||
            auth.currentUser?.email ||
            'Guru SD',
          title: cleanTitle,
          subject: cleanSubject,
          gradeLevel: cleanGrade,
          content: cleanContent,
        }),
      ]);
      return { addedNewEntry: true, replacedExisting: false, newMaterialId };
    }

    await updateDoc(doc(db, 'rombels', rombelId), updateBody);
    return { addedNewEntry: false, replacedExisting: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRombelDetails(
  rombelId: string,
  payload: {
    name: string;
    schoolName?: string;
    gradeLevel: string;
    subject: string;
    teacherName: string;
  }
): Promise<void> {
  const path = `rombels/${rombelId}`;
  try {
    const body: Record<string, unknown> = {
      name: payload.name.trim().slice(0, 60),
      gradeLevel: payload.gradeLevel.trim().slice(0, 40),
      subject: payload.subject.trim().slice(0, 60),
      teacherName: payload.teacherName.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (typeof payload.schoolName === 'string') {
      body.schoolName = payload.schoolName.trim().slice(0, 100);
    }
    await updateDoc(doc(db, 'rombels', rombelId), body);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRombelPublishStatus(
  rombelId: string,
  isPublished: boolean
): Promise<void> {
  const path = `rombels/${rombelId}`;
  try {
    await updateDoc(doc(db, 'rombels', rombelId), {
      isPublished,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRombel(rombelId: string): Promise<void> {
  const path = `rombels/${rombelId}`;
  try {
    await deleteDoc(doc(db, 'rombels', rombelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addRombelStudents(
  rombelId: string,
  studentNames: string[],
  ownerUid: string
): Promise<RombelStudent[]> {
  const cleanNames = studentNames
    .map((n) => n.trim())
    .filter((n) => n.length >= 2 && n.length <= 80);

  if (cleanNames.length === 0) return [];

  const baseTs = Date.now();
  const createdList: RombelStudent[] = [];
  const batch = writeBatch(db);

  cleanNames.forEach((studentName, idx) => {
    const studentId = `stu-${baseTs}-${idx}`;
    const docRef = doc(db, 'rombels', rombelId, 'students', studentId);
    batch.set(docRef, {
      rombelId,
      studentName,
      ownerUid,
      createdAt: serverTimestamp(),
    });
    createdList.push({
      id: studentId,
      rombelId,
      studentName,
      ownerUid,
    });
  });

  try {
    await batch.commit();
    return createdList;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rombels/${rombelId}/students`);
  }
}

export async function removeRombelStudent(
  rombelId: string,
  studentId: string
): Promise<void> {
  const path = `rombels/${rombelId}/students/${studentId}`;
  try {
    await deleteDoc(doc(db, 'rombels', rombelId, 'students', studentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface RombelSummaryRecord {
  id: string;
  name: string;
  schoolName: string;
  gradeLevel: string;
  subject: string;
  teacherName: string;
  ownerUid: string;
}

export async function listRombelSummariesOnly(): Promise<RombelSummaryRecord[]> {
  const rombelPath = 'rombels';
  try {
    const snap = await getDocs(query(collection(db, rombelPath), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data() as {
        name?: string;
        schoolName?: string;
        gradeLevel?: string;
        subject?: string;
        teacherName?: string;
        ownerUid?: string;
      };
      return {
        id: d.id,
        name: (data.name || '').trim(),
        schoolName: (data.schoolName || '').trim(),
        gradeLevel: (data.gradeLevel || 'Kelas SD').trim(),
        subject: (data.subject || 'Tematik SD').trim(),
        teacherName: (data.teacherName || 'Guru SD').trim(),
        ownerUid: data.ownerUid || '',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, rombelPath);
  }
}

function inferGradeLevelFromClassName(className: string, fallbackGrade: string): string {
  const upper = className.toUpperCase();
  const romanMatch = upper.match(
    /(?:^|\bKELAS\s*|\s)(VI|IV|V|III|II|I)(?=$|[\s\-_./]|[A-Z](?=$|[\s\-_./]))/
  );
  if (romanMatch) {
    return `Kelas ${romanMatch[1]} SD`;
  }
  const digitMatch = upper.match(
    /(?:^|\bKELAS\s*|\s)([1-6])(?=$|[\s\-_./]|[A-Z](?=$|[\s\-_./]))/
  );
  if (digitMatch) {
    const romanMap: Record<string, string> = {
      '1': 'I',
      '2': 'II',
      '3': 'III',
      '4': 'IV',
      '5': 'V',
      '6': 'VI',
    };
    return `Kelas ${romanMap[digitMatch[1]] || digitMatch[1]} SD`;
  }
  return (fallbackGrade || 'Kelas SD').slice(0, 40);
}

export async function ensureRombelForTeacherAccess(payload: {
  name: string;
  schoolName?: string;
  teacherName: string;
  ownerUid: string;
  defaultMateri: MateriGuru;
  preloadedSummaries?: RombelSummaryRecord[];
}): Promise<string | null> {
  const cleanName = payload.name.trim().slice(0, 60);
  const cleanSchool = (payload.schoolName || '').trim().slice(0, 100);
  const cleanTeacher = (payload.teacherName || 'Guru SD').trim().slice(0, 80);
  if (cleanName.length < 2) return null;

  const norm = (val?: string) => (val || '').trim().toLowerCase();
  const existingRombels =
    payload.preloadedSummaries || (await listRombelSummariesOnly());
  const exactMatch = existingRombels.find(
    (r) =>
      norm(r.name) === norm(cleanName) &&
      norm(r.schoolName) === norm(cleanSchool)
  );
  if (exactMatch) {
    return exactMatch.id;
  }

  if (cleanSchool) {
    const legacyMatch = existingRombels.find(
      (r) =>
        norm(r.name) === norm(cleanName) &&
        !norm(r.schoolName) &&
        (norm(r.teacherName) === norm(cleanTeacher) ||
          r.ownerUid === payload.ownerUid)
    );
    if (legacyMatch) {
      await updateRombelDetails(legacyMatch.id, {
        name: legacyMatch.name,
        schoolName: cleanSchool,
        gradeLevel: legacyMatch.gradeLevel,
        subject: legacyMatch.subject,
        teacherName: cleanTeacher || legacyMatch.teacherName,
      });
      return legacyMatch.id;
    }
  }

  const inferredGrade = inferGradeLevelFromClassName(
    cleanName,
    payload.defaultMateri.gradeLevel
  );

  return createRombel({
    name: cleanName,
    schoolName: cleanSchool,
    gradeLevel: inferredGrade,
    subject: payload.defaultMateri.subject || 'Tematik SD',
    teacherName: cleanTeacher,
    ownerUid: payload.ownerUid,
    materialTitle: payload.defaultMateri.title,
    materialContent: payload.defaultMateri.content,
  });
}

export async function syncRombelFromTeacherEdit(payload: {
  previousClassName: string;
  previousSchoolName?: string;
  nextClassName: string;
  nextSchoolName?: string;
  teacherName: string;
  ownerUid: string;
  defaultMateri: MateriGuru;
}): Promise<void> {
  const cleanNext = payload.nextClassName.trim().slice(0, 60);
  const cleanPrev = payload.previousClassName.trim().toLowerCase();
  const cleanPrevSchool = (payload.previousSchoolName || '').trim().toLowerCase();
  const cleanNextSchool = (payload.nextSchoolName || '').trim().slice(0, 100);
  const cleanTeacher = (payload.teacherName || 'Guru SD').trim().slice(0, 80);
  if (cleanNext.length < 2) return;

  const norm = (val?: string) => (val || '').trim().toLowerCase();
  const existingRombels = await listRombelSummariesOnly();
  const matchPrev = cleanPrev
    ? existingRombels.find(
        (r) =>
          norm(r.name) === cleanPrev &&
          (norm(r.schoolName) === cleanPrevSchool || !norm(r.schoolName))
      )
    : undefined;
  const matchNext = existingRombels.find(
    (r) =>
      norm(r.name) === cleanNext.toLowerCase() &&
      norm(r.schoolName) === cleanNextSchool.toLowerCase()
  );

  const target = matchPrev || matchNext;
  if (target) {
    const nextGrade = inferGradeLevelFromClassName(cleanNext, target.gradeLevel);
    await updateRombelDetails(target.id, {
      name: cleanNext,
      schoolName: cleanNextSchool,
      gradeLevel: nextGrade,
      subject: target.subject,
      teacherName: cleanTeacher,
    });
    return;
  }

  await ensureRombelForTeacherAccess({
    name: cleanNext,
    schoolName: cleanNextSchool,
    teacherName: cleanTeacher,
    ownerUid: payload.ownerUid,
    defaultMateri: payload.defaultMateri,
    preloadedSummaries: existingRombels,
  });
}

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis?: unknown }).toMillis === 'function') {
    return Number((ts as { toMillis: () => number }).toMillis()) || 0;
  }
  if (typeof ts === 'object' && 'seconds' in ts) {
    return Number((ts as { seconds?: unknown }).seconds || 0) * 1000;
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function normalizeQuizQuestionsForSave(
  questions: SavedQuizQuestion[]
): { sanitized: SavedQuizQuestion[]; totalMaxScore: number } {
  let totalMaxScore = 0;
  const sanitized = questions.slice(0, 30).map((q, idx) => {
    const number = idx + 1;
    const weight =
      Number.isFinite(q.scoreWeight) && q.scoreWeight >= 1 && q.scoreWeight <= 100
        ? Math.round(q.scoreWeight)
        : 10;
    totalMaxScore += weight;

    const cleanOptions =
      q.type === 'Pilihan Ganda'
        ? (q.options || [])
            .map((opt) => opt.trim())
            .filter(Boolean)
            .slice(0, 6)
        : [];

    return {
      id: (q.id || `q-${number}-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `q-${number}`,
      number,
      difficulty: (q.difficulty || 'Sedang').trim().slice(0, 30),
      type: q.type === 'Isian Singkat' ? ('Isian Singkat' as const) : ('Pilihan Ganda' as const),
      question: q.question.trim().slice(0, 1000),
      options: cleanOptions,
      answerKey: q.answerKey.trim().slice(0, 300),
      explanation: (q.explanation || 'Sesuai materi guru.').trim().slice(0, 500),
      scoreWeight: weight,
    };
  });

  return { sanitized, totalMaxScore };
}

export async function listQuizzes(
  ownerUid: string,
  isInisiator: boolean
): Promise<SavedQuiz[]> {
  const path = 'quizzes';
  try {
    const q = isInisiator
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('ownerUid', '==', ownerUid), limit(60));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SavedQuiz, 'id'>),
    }));
    items.sort(
      (a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt)
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveQuizToBank(payload: {
  quizId?: string;
  ownerUid: string;
  ownerName: string;
  title: string;
  subject: string;
  gradeLevel: string;
  sourceType: 'manual' | 'materi_ai';
  questions: SavedQuizQuestion[];
}): Promise<string> {
  const quizId = payload.quizId?.trim() || `quiz-${Date.now()}`;
  const path = `quizzes/${quizId}`;
  const { sanitized, totalMaxScore } = normalizeQuizQuestionsForSave(
    payload.questions
  );

  if (sanitized.length === 0) {
    throw new Error('Tambahkan minimal 1 butir soal sebelum menyimpan ke bank soal.');
  }

  try {
    const docRef = doc(db, 'quizzes', quizId);
    const updatePayload = {
      title: payload.title.trim().slice(0, 140),
      subject: payload.subject.trim().slice(0, 60),
      gradeLevel: payload.gradeLevel.trim().slice(0, 40),
      sourceType: payload.sourceType,
      questions: sanitized,
      totalMaxScore,
      updatedAt: serverTimestamp(),
    };

    if (payload.quizId?.trim()) {
      try {
        await updateDoc(docRef, updatePayload);
        return quizId;
      } catch {
        // Jika dokumen belum ada, lanjutkan dengan setDoc
      }
    }

    await setDoc(docRef, {
      ownerUid: payload.ownerUid,
      ownerName: payload.ownerName.trim().slice(0, 80) || 'Guru SD',
      ...updatePayload,
      createdAt: serverTimestamp(),
    });
    return quizId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteQuizFromBank(quizId: string): Promise<void> {
  const path = `quizzes/${quizId}`;
  try {
    await deleteDoc(doc(db, 'quizzes', quizId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listExamAssignments(
  ownerUid: string,
  isInisiator: boolean
): Promise<ExamAssignmentRecord[]> {
  const path = 'examAssignments';
  try {
    const q = isInisiator
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('ownerUid', '==', ownerUid), limit(60));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ExamAssignmentRecord, 'id'>),
    }));
    items.sort(
      (a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt)
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listActiveExamAssignments(options?: {
  force?: boolean;
}): Promise<ExamAssignmentRecord[]> {
  const force = Boolean(options?.force);
  if (
    !force &&
    activeAssignmentsCache &&
    activeAssignmentsCache.expiresAt > Date.now()
  ) {
    return activeAssignmentsCache.data;
  }
  if (!force && activeAssignmentsInFlightPromise) {
    return activeAssignmentsInFlightPromise;
  }

  const task = (async (): Promise<ExamAssignmentRecord[]> => {
    const path = 'examAssignments';
    try {
      const q = query(
        collection(db, path),
        where('active', '==', true),
        limit(60)
      );
      const snap = await getDocs(q);
      const nowMs = Date.now();
      const items = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ExamAssignmentRecord, 'id'>),
        }))
        .filter((item) => {
          const ts =
            getTimestampMillis(item.updatedAt) || getTimestampMillis(item.createdAt);
          return !isPublishedItemExpired(ts, nowMs);
        });
      items.sort(
        (a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt)
      );
      activeAssignmentsCache = {
        data: items,
        expiresAt: Date.now() + PUBLIC_LIST_CACHE_TTL_MS,
      };
      return items;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  })().finally(() => {
    activeAssignmentsInFlightPromise = null;
  });

  activeAssignmentsInFlightPromise = task;
  return task;
}

export async function listExamSubmissions(
  ownerUid: string,
  isInisiator: boolean
): Promise<ExamSubmissionRecord[]> {
  const path = 'examSubmissions';
  try {
    const q = isInisiator
      ? query(collection(db, path), limit(200))
      : query(collection(db, path), where('ownerUid', '==', ownerUid), limit(200));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ExamSubmissionRecord, 'id'>),
    }));
    items.sort(
      (a, b) => getTimestampMillis(b.submittedAt) - getTimestampMillis(a.submittedAt)
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteExamSubmission(submissionId: string): Promise<void> {
  const path = `examSubmissions/${submissionId}`;
  try {
    await deleteDoc(doc(db, 'examSubmissions', submissionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function deleteDocIdsInBatches(
  collectionName: string,
  ids: string[]
): Promise<number> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  let deleted = 0;
  for (let i = 0; i < uniqueIds.length; i += 400) {
    const chunk = uniqueIds.slice(i, i + 400);
    const batch = writeBatch(db);
    chunk.forEach((id) => batch.delete(doc(db, collectionName, id)));
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

/**
 * Menghapus penerbitan kuis & rekap nilai siswa yang terikat pada
 * assignmentId, quizId, atau rombelId tertentu (cascading delete).
 */
export async function deleteExamRecordsForFilter(params: {
  ownerUid: string;
  isInisiator: boolean;
  filter: {
    assignmentId?: string;
    quizId?: string;
    rombelId?: string;
  };
  deleteAssignmentFn?: (assignmentId: string) => Promise<void>;
}): Promise<{ deletedAssignments: number; deletedSubmissions: number }> {
  const { ownerUid, isInisiator, filter, deleteAssignmentFn } = params;
  if (!filter.assignmentId && !filter.quizId && !filter.rombelId) {
    return { deletedAssignments: 0, deletedSubmissions: 0 };
  }

  let deletedAssignments = 0;
  let deletedSubmissions = 0;

  try {
    const [allAssignments, allSubmissions] = await Promise.all([
      listExamAssignments(ownerUid, isInisiator).catch(() => [] as ExamAssignmentRecord[]),
      listExamSubmissions(ownerUid, isInisiator).catch(() => [] as ExamSubmissionRecord[]),
    ]);

    const matchedAssignmentIds = new Set<string>();
    if (filter.assignmentId) matchedAssignmentIds.add(filter.assignmentId);

    const assignmentsToDelete =
      filter.quizId || filter.rombelId
        ? allAssignments.filter((a) => {
            const matchQuiz = filter.quizId ? a.quizId === filter.quizId : false;
            const matchRombel = filter.rombelId ? a.rombelId === filter.rombelId : false;
            return matchQuiz || matchRombel;
          })
        : [];

    assignmentsToDelete.forEach((a) => matchedAssignmentIds.add(a.assignmentId));

    for (const a of assignmentsToDelete) {
      try {
        if (deleteAssignmentFn) {
          await deleteAssignmentFn(a.assignmentId);
        } else {
          await deleteDoc(doc(db, 'examAssignments', a.assignmentId));
        }
        deletedAssignments += 1;
      } catch {
        try {
          await deleteDoc(doc(db, 'examAssignments', a.assignmentId));
          deletedAssignments += 1;
        } catch {
          // Abaikan bila dokumen sudah tidak ada atau tidak punya izin
        }
      }
    }

    const submissionIdsToDelete = allSubmissions
      .filter((s) => {
        if (matchedAssignmentIds.has(s.assignmentId)) return true;
        if (filter.quizId && s.quizId === filter.quizId) return true;
        if (filter.rombelId && s.rombelId === filter.rombelId) return true;
        return false;
      })
      .map((s) => s.id);

    if (submissionIdsToDelete.length > 0) {
      deletedSubmissions = await deleteDocIdsInBatches(
        'examSubmissions',
        submissionIdsToDelete
      ).catch(() => 0);
    }
  } catch {
    // Abaikan kegagalan cleanup sementara
  }

  return { deletedAssignments, deletedSubmissions };
}

/**
 * Membersihkan otomatis kuis terbit > 3 hari, kuis yang kelas/materinya sudah
 * tidak ada, dan rekap nilai siswa yang sudah tidak memiliki materi/kuis aktif
 * atau berumur > 3 hari.
 */
export async function cleanupOrphanedAndExpiredExamData(params: {
  ownerUid: string;
  isInisiator: boolean;
  deleteAssignmentFn?: (assignmentId: string) => Promise<void>;
}): Promise<{
  activeQuizzes: SavedQuiz[];
  activeAssignments: ExamAssignmentRecord[];
  activeSubmissions: ExamSubmissionRecord[];
  deletedAssignments: number;
  deletedQuizzes: number;
  deletedSubmissions: number;
}> {
  const { ownerUid, isInisiator, deleteAssignmentFn } = params;
  const nowMs = Date.now();

  const [quizzes, assignments, submissions, rombelSnap] = await Promise.all([
    listQuizzes(ownerUid, isInisiator),
    listExamAssignments(ownerUid, isInisiator),
    listExamSubmissions(ownerUid, isInisiator),
    getDocs(query(collection(db, 'rombels'), limit(60))).catch(() => null),
  ]);

  // Kumpulkan rombel yang masih memiliki materi aktif (tidak kosong & tidak kedaluwarsa > 3 hari)
  const rombelsWithActiveMaterial = new Set<string>();
  const allExistingRombelIds = new Set<string>();
  const rombelCheckSucceeded = Boolean(rombelSnap);

  if (rombelSnap) {
    await Promise.all(
      rombelSnap.docs.map(async (d) => {
        allExistingRombelIds.add(d.id);
        const rData = d.data() as {
          materialTitle?: string;
          createdAt?: unknown;
          updatedAt?: unknown;
        };
        const parentTs =
          getTimestampMillis(rData.updatedAt) ||
          getTimestampMillis(rData.createdAt) ||
          0;
        const matSnap = await getDocs(
          query(collection(db, 'rombels', d.id, 'materials'), limit(40))
        ).catch(() => null);

        if (matSnap && matSnap.docs.length > 0) {
          const hasNonExpired = matSnap.docs.some((m) => {
            const mData = m.data() as { createdAt?: unknown };
            const mTs = getTimestampMillis(mData.createdAt) || parentTs;
            return !isMaterialPermanentlyExpired(mTs, nowMs);
          });
          if (hasNonExpired) rombelsWithActiveMaterial.add(d.id);
        } else if (
          rData.materialTitle &&
          rData.materialTitle !== EMPTY_ROMBEL_MATERIAL_TITLE &&
          !isMaterialPermanentlyExpired(parentTs, nowMs)
        ) {
          rombelsWithActiveMaterial.add(d.id);
        }
      })
    );
  }

  const quizIdSet = new Set(quizzes.map((q) => q.id));
  const missingQuizCheckCache = new Map<string, boolean>();
  const isSourceQuizConfirmedMissing = async (quizId: string): Promise<boolean> => {
    if (!quizId || quizIdSet.has(quizId)) return false;
    const cached = missingQuizCheckCache.get(quizId);
    if (typeof cached === 'boolean') return cached;
    try {
      const snap = await getDoc(doc(db, 'quizzes', quizId));
      const missing = !snap.exists();
      missingQuizCheckCache.set(quizId, missing);
      return missing;
    } catch {
      missingQuizCheckCache.set(quizId, false);
      return false;
    }
  };

  const expiredOrOrphanedAssignments: ExamAssignmentRecord[] = [];
  const activeAssignments: ExamAssignmentRecord[] = [];
  const expiredQuizIdCandidates = new Set<string>();

  for (const a of assignments) {
    const assignTs = getTimestampMillis(a.updatedAt) || getTimestampMillis(a.createdAt);
    const isExpired = isPublishedItemExpired(assignTs, nowMs);
    const rombelMissing =
      rombelCheckSucceeded && !allExistingRombelIds.has(a.rombelId);
    const rombelHasNoActiveMaterial =
      rombelCheckSucceeded &&
      allExistingRombelIds.has(a.rombelId) &&
      !rombelsWithActiveMaterial.has(a.rombelId);
    const quizConfirmedMissing =
      !isExpired &&
      !rombelMissing &&
      !rombelHasNoActiveMaterial &&
      (await isSourceQuizConfirmedMissing(a.quizId));

    if (isExpired || rombelMissing || rombelHasNoActiveMaterial || quizConfirmedMissing) {
      expiredOrOrphanedAssignments.push(a);
      if (isExpired) {
        expiredQuizIdCandidates.add(a.quizId);
      }
    } else {
      activeAssignments.push(a);
    }
  }

  const activeAssignmentIdSet = new Set(
    activeAssignments.map((a) => a.assignmentId)
  );
  const activeAssignmentQuizIdSet = new Set(
    activeAssignments.map((a) => a.quizId)
  );

  // Hapus kuis yang seluruh penerbitannya sudah melewati 3 hari
  const quizzesToDelete = quizzes.filter(
    (q) =>
      expiredQuizIdCandidates.has(q.id) &&
      !activeAssignmentQuizIdSet.has(q.id) &&
      isPublishedItemExpired(q.updatedAt || q.createdAt, nowMs)
  );
  const deletedQuizIdSet = new Set(quizzesToDelete.map((q) => q.id));
  const activeQuizzes = quizzes.filter((q) => !deletedQuizIdSet.has(q.id));
  const activeQuizIdSet = new Set(activeQuizzes.map((q) => q.id));

  // Hapus rekap nilai siswa jika > 3 hari, kuis/assignment dihapus, atau materi/kelas sudah tidak ada
  const submissionsToDelete: ExamSubmissionRecord[] = [];
  const activeSubmissions: ExamSubmissionRecord[] = [];

  for (const s of submissions) {
    const isExpired = isPublishedItemExpired(s.submittedAt, nowMs);
    const assignmentMissing = !activeAssignmentIdSet.has(s.assignmentId);
    const quizMissing = !activeQuizIdSet.has(s.quizId);
    const rombelWithoutMaterial =
      rombelCheckSucceeded && !rombelsWithActiveMaterial.has(s.rombelId);

    if (isExpired || assignmentMissing || quizMissing || rombelWithoutMaterial) {
      submissionsToDelete.push(s);
    } else {
      activeSubmissions.push(s);
    }
  }

  let deletedAssignments = 0;
  let deletedQuizzes = 0;
  let deletedSubmissions = 0;

  // Eksekusi penghapusan assignment yang kedaluwarsa/yatim
  for (const a of expiredOrOrphanedAssignments) {
    try {
      if (deleteAssignmentFn) {
        await deleteAssignmentFn(a.assignmentId);
      } else {
        await deleteDoc(doc(db, 'examAssignments', a.assignmentId));
      }
      deletedAssignments += 1;
    } catch {
      try {
        await deleteDoc(doc(db, 'examAssignments', a.assignmentId));
        deletedAssignments += 1;
      } catch {
        // Abaikan bila dokumen sudah terhapus atau tanpa izin
      }
    }
  }

  // Eksekusi penghapusan rekap nilai siswa yang kedaluwarsa/yatim
  if (submissionsToDelete.length > 0) {
    deletedSubmissions = await deleteDocIdsInBatches(
      'examSubmissions',
      submissionsToDelete.map((s) => s.id)
    ).catch(() => 0);
  }

  // Eksekusi penghapusan bank soal terbit yang sudah lewat 3 hari
  if (quizzesToDelete.length > 0) {
    deletedQuizzes = await deleteDocIdsInBatches(
      'quizzes',
      quizzesToDelete.map((q) => q.id)
    ).catch(() => 0);
  }

  return {
    activeQuizzes,
    activeAssignments,
    activeSubmissions,
    deletedAssignments,
    deletedQuizzes,
    deletedSubmissions,
  };
}

const INITIATOR_INFO_DOC_ID = 'initiatorInfo';

export const DEFAULT_INITIATOR_PROFILE_INFO: InitiatorProfileInfo = {
  appName: 'Co-Pilot Kelas Saku SD',
  appDescription:
    'Pendamping belajar siswa SD berbasis materi guru dengan pendekatan Socratic (membimbing langkah demi langkah tanpa memberi jawaban instan), analisis miskonsepsi kelas, dan pembuat kuis terstruktur.',
  appUsageNote:
    'Materi yang ditampilkan kepada siswa bersumber langsung dari guru kelas masing-masing sesuai Kurikulum Merdeka SD.',
  initiatorName: 'Inisiator Co-Pilot Kelas Saku',
  initiatorRole: 'Inisiator & Pengelola Portal Guru SD',
  institution: 'Sekolah Dasar · Kurikulum Merdeka',
  city: 'Indonesia',
  bio: 'Aplikasi ini dihadirkan untuk membantu guru SD mendampingi siswa belajar secara jujur, terarah, dan mandiri di kelas maupun di rumah.',
  contactInfo: '',
  photoDataUrl: '',
};

export async function loadInitiatorInfo(): Promise<InitiatorProfileInfo | null> {
  const path = `appMetadata/${INITIATOR_INFO_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, 'appMetadata', INITIATOR_INFO_DOC_ID));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<InitiatorProfileInfo>;
    return {
      appName: data.appName || DEFAULT_INITIATOR_PROFILE_INFO.appName,
      appDescription:
        data.appDescription || DEFAULT_INITIATOR_PROFILE_INFO.appDescription,
      appUsageNote:
        data.appUsageNote ?? DEFAULT_INITIATOR_PROFILE_INFO.appUsageNote,
      initiatorName:
        data.initiatorName || DEFAULT_INITIATOR_PROFILE_INFO.initiatorName,
      initiatorRole:
        data.initiatorRole || DEFAULT_INITIATOR_PROFILE_INFO.initiatorRole,
      institution: data.institution ?? DEFAULT_INITIATOR_PROFILE_INFO.institution,
      city: data.city ?? DEFAULT_INITIATOR_PROFILE_INFO.city,
      bio: data.bio ?? DEFAULT_INITIATOR_PROFILE_INFO.bio,
      contactInfo: data.contactInfo ?? '',
      photoDataUrl: data.photoDataUrl ?? '',
      updatedByUid: data.updatedByUid,
      updatedByName: data.updatedByName,
      updatedAt: data.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveInitiatorInfo(
  payload: InitiatorProfileInfo,
  user: User
): Promise<InitiatorProfileInfo> {
  const path = `appMetadata/${INITIATOR_INFO_DOC_ID}`;
  const cleanPhoto = (payload.photoDataUrl || '').trim();
  const isSafePhoto =
    cleanPhoto === '' ||
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(cleanPhoto) ||
    cleanPhoto.startsWith('https://');

  if (!isSafePhoto || cleanPhoto.length > 120000) {
    throw new Error(
      'Format atau ukuran foto tidak valid. Gunakan foto maksimal ~90 KB atau tautan HTTPS.'
    );
  }

  const sanitized: Omit<InitiatorProfileInfo, 'updatedAt'> & {
    updatedByUid: string;
    updatedByName: string;
  } = {
    appName:
      payload.appName.trim().slice(0, 100) ||
      DEFAULT_INITIATOR_PROFILE_INFO.appName,
    appDescription:
      payload.appDescription.trim().slice(0, 1200) ||
      DEFAULT_INITIATOR_PROFILE_INFO.appDescription,
    appUsageNote: payload.appUsageNote.trim().slice(0, 800),
    initiatorName:
      payload.initiatorName.trim().slice(0, 100) ||
      DEFAULT_INITIATOR_PROFILE_INFO.initiatorName,
    initiatorRole:
      payload.initiatorRole.trim().slice(0, 120) ||
      DEFAULT_INITIATOR_PROFILE_INFO.initiatorRole,
    institution: payload.institution.trim().slice(0, 140),
    city: payload.city.trim().slice(0, 80),
    bio: payload.bio.trim().slice(0, 1500),
    contactInfo: payload.contactInfo.trim().slice(0, 140),
    photoDataUrl: cleanPhoto,
    updatedByUid: user.uid,
    updatedByName: (user.displayName || user.email || 'Inisiator')
      .trim()
      .slice(0, 80),
  };

  try {
    await setDoc(doc(db, 'appMetadata', INITIATOR_INFO_DOC_ID), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
    return {
      ...sanitized,
      updatedAt: { seconds: Math.floor(Date.now() / 1000) },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}


