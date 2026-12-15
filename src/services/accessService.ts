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
} from 'firebase/firestore';
import { GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, db, googleProvider } from '../firebase';
import type {
  ExamAssignmentRecord,
  ExamSubmissionRecord,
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
  TeacherRole,
} from '../types/kelasSaku';

export const MATERIAL_ACTIVE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export function isMaterialOlderThanThreeDays(
  createdAtMs: number,
  nowMs = Date.now()
): boolean {
  if (!createdAtMs) return false;
  return nowMs - createdAtMs > MATERIAL_ACTIVE_WINDOW_MS;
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

export async function signInWithGoogle(selectAccount = false): Promise<User> {
  const provider = selectAccount
    ? (() => {
        const p = new GoogleAuthProvider();
        p.setCustomParameters({ prompt: 'select_account' });
        return p;
      })()
    : googleProvider;
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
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
    const snap = await getDoc(doc(db, 'teacherAccess', normalizedEmail));
    if (snap.exists()) {
      const data = snap.data() as Omit<TeacherAccessRecord, 'id'>;
      const record: TeacherAccessRecord = { id: snap.id, ...data };
      const active = record.active === true;
      const inisiator = isBootstrapped || (active && record.role === 'inisiator');
      const teacher =
        isBootstrapped ||
        (active && (record.role === 'guru' || record.role === 'inisiator'));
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
  schoolClass: string;
  role: TeacherRole;
  addedByUid: string;
  addedByEmail: string;
}): Promise<void> {
  const normalizedEmail = payload.email.trim().toLowerCase().slice(0, 128);
  const path = `teacherAccess/${normalizedEmail}`;
  const docRef = doc(db, 'teacherAccess', normalizedEmail);
  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        displayName: payload.displayName.trim().slice(0, 80),
        schoolClass: payload.schoolClass.trim().slice(0, 80),
        role: payload.role,
        active: true,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    await setDoc(docRef, {
      email: normalizedEmail,
      displayName: payload.displayName.trim().slice(0, 80),
      schoolClass: payload.schoolClass.trim().slice(0, 80),
      role: payload.role,
      active: true,
      addedByUid: payload.addedByUid,
      addedByEmail: payload.addedByEmail.trim().toLowerCase().slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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
  schoolClass: string;
  role: TeacherRole;
}): Promise<void> {
  const path = `teacherAccess/${payload.emailId}`;
  try {
    await updateDoc(doc(db, 'teacherAccess', payload.emailId), {
      displayName: payload.displayName.trim().slice(0, 80),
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
    const snap = await getDoc(doc(db, 'classMaterials', ACTIVE_MATERIAL_DOC_ID));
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
  let materi: MateriGuru | null = null;
  try {
    const wsSnap = await getDoc(doc(db, 'teacherWorkspaces', uid));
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
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, workspacePath);
  }

  const logsPath = `teacherWorkspaces/${uid}/studentLogs`;
  try {
    const q = query(
      collection(db, logsPath),
      where('ownerUid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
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
    handleFirestoreError(error, OperationType.LIST, logsPath);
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

export async function listRombelsWithStudents(): Promise<Rombel[]> {
  const rombelPath = 'rombels';
  try {
    const q = query(
      collection(db, rombelPath),
      orderBy('createdAt', 'asc'),
      limit(30)
    );
    const snap = await getDocs(q);

    const rombels = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data() as {
          name: string;
          gradeLevel: string;
          subject: string;
          teacherName: string;
          ownerUid: string;
          materialTitle: string;
          materialContent: string;
          createdAt?: unknown;
          updatedAt?: unknown;
        };

        const materialUpdatedAtMs =
          getTimestampMillis(data.updatedAt) ||
          getTimestampMillis(data.createdAt) ||
          Date.now();

        const stuPath = `rombels/${d.id}/students`;
        let students: RombelStudent[] = [];
        try {
          const stuSnap = await getDocs(
            query(
              collection(db, stuPath),
              orderBy('studentName', 'asc'),
              limit(60)
            )
          );
          students = stuSnap.docs.map((s) => {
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
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, stuPath);
        }

        const matPath = `rombels/${d.id}/materials`;
        let materials: RombelMaterialEntry[] = [];
        try {
          const matSnap = await getDocs(
            query(
              collection(db, matPath),
              orderBy('createdAt', 'desc'),
              limit(40)
            )
          );
          materials = matSnap.docs.map((m) => {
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
          });
        } catch {
          materials = [];
        }

        if (materials.length === 0) {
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
        } else {
          materials.sort((a, b) => b.createdAtMs - a.createdAtMs);
        }

        return {
          id: d.id,
          name: data.name,
          gradeLevel: data.gradeLevel,
          subject: data.subject,
          teacherName: data.teacherName,
          ownerUid: data.ownerUid,
          materialTitle: materials[0]?.title || data.materialTitle,
          materialContent: materials[0]?.content || data.materialContent,
          materialUpdatedAtMs: materials[0]?.createdAtMs || materialUpdatedAtMs,
          materials,
          students,
        };
      })
    );

    return rombels;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, rombelPath);
  }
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

export async function createRombel(payload: {
  name: string;
  gradeLevel: string;
  subject: string;
  teacherName: string;
  ownerUid: string;
  materialTitle: string;
  materialContent: string;
}): Promise<string> {
  const rombelId = `rombel-${Date.now()}`;
  const path = `rombels/${rombelId}`;
  try {
    await setDoc(doc(db, 'rombels', rombelId), {
      name: payload.name.trim().slice(0, 60),
      gradeLevel: payload.gradeLevel.trim().slice(0, 40),
      subject: payload.subject.trim().slice(0, 60),
      teacherName: payload.teacherName.trim().slice(0, 80),
      ownerUid: payload.ownerUid,
      materialTitle: payload.materialTitle.trim().slice(0, 140),
      materialContent: payload.materialContent.trim().slice(0, 8000),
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
    gradeLevel: string;
    subject: string;
    materialTitle: string;
    materialContent: string;
    ownerUid?: string;
    authorName?: string;
  }
): Promise<void> {
  const path = `rombels/${rombelId}`;
  try {
    const updateBody: Record<string, unknown> = {
      gradeLevel: payload.gradeLevel.trim().slice(0, 40),
      subject: payload.subject.trim().slice(0, 60),
      materialTitle: payload.materialTitle.trim().slice(0, 140),
      materialContent: payload.materialContent.trim().slice(0, 8000),
      updatedAt: serverTimestamp(),
    };
    if (payload.name) {
      updateBody.name = payload.name.trim().slice(0, 60);
    }
    await updateDoc(doc(db, 'rombels', rombelId), updateBody);

    const entryOwnerUid = payload.ownerUid || auth.currentUser?.uid;
    if (entryOwnerUid) {
      await addRombelMaterialEntry({
        rombelId,
        ownerUid: entryOwnerUid,
        authorName:
          payload.authorName ||
          auth.currentUser?.displayName ||
          auth.currentUser?.email ||
          'Guru SD',
        title: payload.materialTitle,
        subject: payload.subject,
        gradeLevel: payload.gradeLevel,
        content: payload.materialContent,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRombelDetails(
  rombelId: string,
  payload: {
    name: string;
    gradeLevel: string;
    subject: string;
    teacherName: string;
  }
): Promise<void> {
  const path = `rombels/${rombelId}`;
  try {
    await updateDoc(doc(db, 'rombels', rombelId), {
      name: payload.name.trim().slice(0, 60),
      gradeLevel: payload.gradeLevel.trim().slice(0, 40),
      subject: payload.subject.trim().slice(0, 60),
      teacherName: payload.teacherName.trim().slice(0, 80),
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
): Promise<void> {
  const cleanNames = studentNames
    .map((n) => n.trim())
    .filter((n) => n.length >= 2 && n.length <= 80);

  if (cleanNames.length === 0) return;

  const baseTs = Date.now();
  await Promise.all(
    cleanNames.map(async (studentName, idx) => {
      const studentId = `stu-${baseTs}-${idx}`;
      const path = `rombels/${rombelId}/students/${studentId}`;
      try {
        await setDoc(doc(db, 'rombels', rombelId, 'students', studentId), {
          rombelId,
          studentName,
          ownerUid,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    })
  );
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

export async function listRombelStudentLogs(
  rombelId: string
): Promise<StudentErrorLog[]> {
  const path = `rombels/${rombelId}/studentLogs`;
  try {
    const q = query(
      collection(db, path),
      where('rombelId', '==', rombelId),
      limit(60)
    );
    const snap = await getDocs(q);
    const items: StudentErrorLog[] = snap.docs.map((d) => {
      const data = d.data() as {
        rombelId: string;
        rombelName: string;
        studentId: string;
        studentName: string;
        question: string;
        studentAttempt: string;
        errorNote: string;
        recordedAt: string;
        source: 'Sesi Siswa' | 'Catatan Kelas';
        createdAt?: unknown;
      };
      return {
        id: d.id,
        rombelId: data.rombelId,
        rombelName: data.rombelName,
        studentId: data.studentId,
        studentName: data.studentName,
        question: data.question,
        studentAttempt: data.studentAttempt,
        errorNote: data.errorNote,
        recordedAt: data.recordedAt,
        source: data.source,
        createdAt: data.createdAt,
      };
    });
    items.sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
    return items;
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

  const cleanRombelName =
    (payload.rombelName || 'Kelas SD').trim().slice(0, 60) || 'Kelas SD';
  const cleanStudentId = (payload.studentId || '').trim().slice(0, 128);
  const cleanStudentName =
    (payload.studentName || 'Siswa SD').trim().slice(0, 80) || 'Siswa SD';
  const cleanQuestion =
    (payload.question || 'Pertanyaan siswa').trim().slice(0, 500) ||
    'Pertanyaan siswa';
  const cleanAttempt = (payload.studentAttempt || '-').trim().slice(0, 500);
  const cleanNote = (payload.errorNote || '-').trim().slice(0, 300);
  const cleanRecordedAt =
    (payload.recordedAt || 'Baru saja').trim().slice(0, 40) || 'Baru saja';

  try {
    await setDoc(doc(db, 'rombels', payload.rombelId, 'studentLogs', logId), {
      rombelId: payload.rombelId,
      rombelName: cleanRombelName,
      studentId: cleanStudentId,
      studentName: cleanStudentName,
      question: cleanQuestion,
      studentAttempt: cleanAttempt,
      errorNote: cleanNote,
      recordedAt: cleanRecordedAt,
      source: payload.source,
      createdAt: serverTimestamp(),
    });

    return {
      id: logId,
      rombelId: payload.rombelId,
      rombelName: cleanRombelName,
      studentId: cleanStudentId,
      studentName: cleanStudentName,
      question: cleanQuestion,
      studentAttempt: cleanAttempt,
      errorNote: cleanNote,
      recordedAt: cleanRecordedAt,
      source: payload.source,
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

function inferGradeLevelFromClassName(className: string, fallbackGrade: string): string {
  const upper = className.toUpperCase();
  const romanMatch = upper.match(/\b(VI|IV|V|III|II|I)\b/);
  if (romanMatch) {
    return `Kelas ${romanMatch[1]} SD`;
  }
  const digitMatch = upper.match(/\b([1-6])\b/);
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
  teacherName: string;
  ownerUid: string;
  defaultMateri: MateriGuru;
}): Promise<string | null> {
  const cleanName = payload.name.trim().slice(0, 60);
  if (cleanName.length < 2) return null;

  const existingRombels = await listRombelsWithStudents();
  const existing = existingRombels.find(
    (r) => r.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (existing) {
    return existing.id;
  }

  const inferredGrade = inferGradeLevelFromClassName(
    cleanName,
    payload.defaultMateri.gradeLevel
  );

  return createRombel({
    name: cleanName,
    gradeLevel: inferredGrade,
    subject: payload.defaultMateri.subject || 'Tematik SD',
    teacherName: (payload.teacherName || 'Guru SD').trim().slice(0, 80),
    ownerUid: payload.ownerUid,
    materialTitle: payload.defaultMateri.title,
    materialContent: payload.defaultMateri.content,
  });
}

export async function syncRombelFromTeacherEdit(payload: {
  previousClassName: string;
  nextClassName: string;
  teacherName: string;
  ownerUid: string;
  defaultMateri: MateriGuru;
}): Promise<void> {
  const cleanNext = payload.nextClassName.trim().slice(0, 60);
  const cleanPrev = payload.previousClassName.trim().toLowerCase();
  const cleanTeacher = (payload.teacherName || 'Guru SD').trim().slice(0, 80);
  if (cleanNext.length < 2) return;

  const existingRombels = await listRombelsWithStudents();
  const matchPrev = cleanPrev
    ? existingRombels.find((r) => r.name.trim().toLowerCase() === cleanPrev)
    : undefined;
  const matchNext = existingRombels.find(
    (r) => r.name.trim().toLowerCase() === cleanNext.toLowerCase()
  );

  const target = matchPrev || matchNext;
  if (target) {
    const nextGrade = inferGradeLevelFromClassName(cleanNext, target.gradeLevel);
    await updateRombelDetails(target.id, {
      name: cleanNext,
      gradeLevel: nextGrade,
      subject: target.subject,
      teacherName: cleanTeacher,
    });
    return;
  }

  await ensureRombelForTeacherAccess({
    name: cleanNext,
    teacherName: cleanTeacher,
    ownerUid: payload.ownerUid,
    defaultMateri: payload.defaultMateri,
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
    const existing = payload.quizId ? await getDoc(docRef) : null;

    if (existing && existing.exists()) {
      await updateDoc(docRef, {
        title: payload.title.trim().slice(0, 140),
        subject: payload.subject.trim().slice(0, 60),
        gradeLevel: payload.gradeLevel.trim().slice(0, 40),
        sourceType: payload.sourceType,
        questions: sanitized,
        totalMaxScore,
        updatedAt: serverTimestamp(),
      });
      return quizId;
    }

    await setDoc(docRef, {
      ownerUid: payload.ownerUid,
      ownerName: payload.ownerName.trim().slice(0, 80) || 'Guru SD',
      title: payload.title.trim().slice(0, 140),
      subject: payload.subject.trim().slice(0, 60),
      gradeLevel: payload.gradeLevel.trim().slice(0, 40),
      sourceType: payload.sourceType,
      questions: sanitized,
      totalMaxScore,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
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

export async function listActiveExamAssignments(): Promise<
  ExamAssignmentRecord[]
> {
  const path = 'examAssignments';
  try {
    const q = query(
      collection(db, path),
      where('active', '==', true),
      limit(60)
    );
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


