import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  Check,
  Code2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FilePlus2,
  GraduationCap,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  getQuizDurationFromQuestions,
  getQuizDurationMinutes,
  isLowerGradeNoTimeLimit,
} from '../../utils/quizDuration';
import { auth } from '../../firebase';
import {
  cleanupOrphanedAndExpiredExamData,
  deleteExamRecordsForFilter,
  deleteExamSubmission,
  deleteQuizFromBank,
  EMPTY_ROMBEL_MATERIAL_TITLE,
  isMaterialPermanentlyExpired,
  saveQuizToBank,
} from '../../services/accessService';
import {
  createExamAssignmentApi,
  deleteExamAssignmentApi,
  generateStructuredQuiz,
  KelasSakuApiError,
  syncAllExamAssignmentsApi,
  updateExamAssignmentApi,
} from '../../services/kelasSakuApi';
import type {
  ExamAssignmentRecord,
  ExamSubmissionRecord,
  MateriGuru,
  QuizDifficulty,
  QuizQuestionType,
  Rombel,
  SavedQuiz,
  SavedQuizQuestion,
} from '../../types/kelasSaku';

interface QuizTokenManagerProps {
  materi: MateriGuru;
  activeUserUid?: string;
  activeTeacherName?: string;
  isInisiator: boolean;
  visibleRombels: Rombel[];
  viewScope?: 'all' | 'create' | 'archive';
  pendingEditQuiz?: SavedQuiz | null;
  onConsumePendingEditQuiz?: () => void;
  onRequestEditQuiz?: (quiz: SavedQuiz) => void;
  onGoToArchive?: () => void;
  onGoToCreateQuiz?: () => void;
}

type QuizSubTab = 'editor' | 'bank' | 'assignments' | 'grades';

function createEmptyManualQuestion(number: number): SavedQuizQuestion {
  return {
    id: `q-${Date.now()}-${number}`,
    number,
    difficulty: 'Mudah',
    type: 'Pilihan Ganda',
    question: '',
    options: ['A. ', 'B. ', 'C. ', 'D. '],
    answerKey: 'A',
    explanation: '',
    scoreWeight: 10,
  };
}

function formatDateTimeLabel(val: unknown): string {
  if (!val) return 'Baru saja';
  let date: Date | null = null;
  if (
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate?: unknown }).toDate === 'function'
  ) {
    date = (val as { toDate: () => Date }).toDate();
  } else if (typeof val === 'object' && 'seconds' in val) {
    date = new Date(Number((val as { seconds?: unknown }).seconds || 0) * 1000);
  } else if (typeof val === 'string') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return 'Baru saja';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function extractPgLetter(text: string): string {
  const m = text.trim().match(/^([A-D])(?:\s*[.):\-]|\s*$)/i);
  return m ? m[1].toUpperCase() : 'A';
}

function getTsMillis(val: unknown): number {
  if (!val) return 0;
  if (
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return Number((val as { toMillis: () => number }).toMillis()) || 0;
  }
  if (
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate?: unknown }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().getTime() || 0;
  }
  if (typeof val === 'object' && 'seconds' in val) {
    return Number((val as { seconds?: unknown }).seconds || 0) * 1000;
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

export function QuizTokenManager({
  materi,
  activeUserUid,
  activeTeacherName,
  isInisiator,
  visibleRombels,
  viewScope = 'all',
  pendingEditQuiz,
  onConsumePendingEditQuiz,
  onRequestEditQuiz,
  onGoToArchive,
  onGoToCreateQuiz,
}: QuizTokenManagerProps) {
  const [subTab, setSubTab] = useState<QuizSubTab>(
    viewScope === 'archive' ? 'bank' : 'editor'
  );

  // AI generator controls
  const [quizType, setQuizType] = useState<QuizQuestionType>('Pilihan Ganda');
  const [totalQuestions, setTotalQuestions] = useState<number>(3);
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState(false);
  const [genElapsedSec, setGenElapsedSec] = useState(0);
  const quizAbortRef = useRef<AbortController | null>(null);
  const assignFormRef = useRef<HTMLFormElement | null>(null);

  // Editable quiz draft / bank state
  const [editingQuizId, setEditingQuizId] = useState<string | undefined>(undefined);
  const [quizTitle, setQuizTitle] = useState<string>('');
  const [quizSourceType, setQuizSourceType] = useState<'manual' | 'materi_ai'>('manual');
  const [draftQuestions, setDraftQuestions] = useState<SavedQuizQuestion[]>([]);
  const [showQuizAnswers, setShowQuizAnswers] = useState(true);
  const [showQuizJson, setShowQuizJson] = useState(false);
  const [copiedQuiz, setCopiedQuiz] = useState(false);

  // Firestore persisted lists
  const [savedQuizzes, setSavedQuizzes] = useState<SavedQuiz[]>([]);
  const [assignments, setAssignments] = useState<ExamAssignmentRecord[]>([]);
  const [submissions, setSubmissions] = useState<ExamSubmissionRecord[]>([]);
  const [isLoadingBank, setIsLoadingBank] = useState(false);
  const [isSavingQuiz, setIsSavingQuiz] = useState(false);

  // Class quiz publishing form state (tanpa kode token)
  const [selectedQuizIdForAssign, setSelectedQuizIdForAssign] = useState('');
  const [selectedRombelIdForAssign, setSelectedRombelIdForAssign] = useState('');
  const [singleAttempt, setSingleAttempt] = useState(true);
  const [activeOnCreate, setActiveOnCreate] = useState(true);
  const [assignBusy, setAssignBusy] = useState(false);
  const [filterAssignmentRecap, setFilterAssignmentRecap] = useState<string>('ALL');
  const [copiedRecap, setCopiedRecap] = useState(false);

  // Track quiz Bank Soal yang sudah diedit/disimpan ulang setelah diterbitkan
  const [dirtyQuizIds, setDirtyQuizIds] = useState<string[]>([]);
  const [deletingQuizId, setDeletingQuizId] = useState<string | null>(null);
  const [deletingAssignmentId, setDeletingAssignmentId] = useState<string | null>(null);

  // Feedback alerts
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizNotice, setQuizNotice] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignNotice, setAssignNotice] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  const loadTeacherExamData = async () => {
    if (!activeUserUid) return;
    setIsLoadingBank(true);
    try {
      const currentUser = auth.currentUser;
      const { activeQuizzes, activeAssignments, activeSubmissions } =
        await cleanupOrphanedAndExpiredExamData({
          ownerUid: activeUserUid,
          isInisiator,
          deleteAssignmentFn: currentUser
            ? async (assignmentId) => {
                const idToken = await currentUser.getIdToken();
                await deleteExamAssignmentApi(idToken, assignmentId);
              }
            : undefined,
        });
      setSavedQuizzes(activeQuizzes);
      setAssignments(activeAssignments);
      setSubmissions(activeSubmissions);

      if (currentUser && activeAssignments.length > 0) {
        setSyncWarning(null);
        void currentUser
          .getIdToken()
          .then(async (idToken) => {
            const syncRes = await syncAllExamAssignmentsApi(idToken, {
              force: true,
            });
            return { idToken, syncRes };
          })
          .then(async ({ idToken, syncRes }) => {
            if (syncRes.syncedAssignments.length > 0) {
              const syncMap = new Map(
                syncRes.syncedAssignments.map((s) => [s.assignmentId, s])
              );
              const nowSec = Math.floor(Date.now() / 1000);
              setAssignments((prev) =>
                prev.map((a) => {
                  const patched = syncMap.get(a.assignmentId);
                  return patched
                    ? {
                        ...a,
                        quizTitle: patched.quizTitle,
                        subject: patched.subject,
                        gradeLevel: patched.gradeLevel,
                        questionCount: patched.questionCount,
                        totalMaxScore: patched.totalMaxScore,
                        updatedAt: { seconds: nowSec },
                      }
                    : a;
                })
              );
              setDirtyQuizIds((prev) =>
                prev.filter(
                  (id) =>
                    !activeAssignments.some(
                      (a) => a.quizId === id && syncMap.has(a.assignmentId)
                    )
                )
              );
            }

            const skipped = syncRes.skippedDetails || [];
            if (skipped.length > 0) {
              const orphaned = skipped.filter(
                (item) => item.reason === 'QUIZ_NOT_FOUND'
              );
              if (orphaned.length > 0) {
                const removedIds = new Set<string>();
                for (const item of orphaned) {
                  try {
                    await deleteExamAssignmentApi(idToken, item.assignmentId);
                    removedIds.add(item.assignmentId);
                  } catch {
                    // Tetap laporkan jika penghapusan gagal
                  }
                }
                if (removedIds.size > 0) {
                  setAssignments((prev) =>
                    prev.filter((a) => !removedIds.has(a.assignmentId))
                  );
                }
              }

              const unresolved = skipped.filter(
                (item) => item.reason !== 'QUIZ_NOT_FOUND'
              );
              if (unresolved.length > 0) {
                const reasonLabel = (reason: string) => {
                  if (reason === 'QUIZ_READ_FORBIDDEN') return 'izin baca bank soal ditolak';
                  if (reason === 'QUIZ_EMPTY') return 'soal di bank soal kosong';
                  if (reason === 'COMMIT_FAILED') return 'gagal menyimpan ke database';
                  if (reason === 'QUIZ_READ_FAILED') return 'gagal membaca bank soal';
                  return 'data kuis tidak valid';
                };
                const detailsText = unresolved
                  .slice(0, 3)
                  .map(
                    (u) =>
                      `"${u.quizTitle}" (${u.rombelName}): ${reasonLabel(u.reason)}`
                  )
                  .join('; ');
                setSyncWarning(
                  `Sebagian kuis belum tersinkron otomatis — ${detailsText}.`
                );
              }
            }
          })
          .catch(() => {
            // Abaikan error sinkron latar belakang agar tampilan Arsip tetap terbuka lancar
          });
      }

      if (activeQuizzes.length > 0 && !selectedQuizIdForAssign) {
        if (viewScope === 'create') {
          const firstDraft = activeQuizzes.find(
            (q) => !activeAssignments.some((a) => a.quizId === q.id)
          );
          setSelectedQuizIdForAssign(firstDraft?.id || '');
        } else {
          setSelectedQuizIdForAssign(activeQuizzes[0].id);
        }
      }
    } catch {
      // Abaikan jika koleksi belum memiliki data
    } finally {
      setIsLoadingBank(false);
    }
  };

  useEffect(() => {
    void loadTeacherExamData();
  }, [activeUserUid, isInisiator]);

  useEffect(() => {
    if (viewScope === 'create' && pendingEditQuiz) {
      handleLoadQuizToEditor(pendingEditQuiz);
      onConsumePendingEditQuiz?.();
    }
  }, [viewScope, pendingEditQuiz]);

  useEffect(() => {
    if (visibleRombels.length > 0 && !selectedRombelIdForAssign) {
      setSelectedRombelIdForAssign(visibleRombels[0].id);
    }
  }, [visibleRombels, selectedRombelIdForAssign]);

  const draftQuizzes = savedQuizzes.filter(
    (q) => !assignments.some((a) => a.quizId === q.id)
  );
  const publishedQuizzes = savedQuizzes.filter((q) =>
    assignments.some((a) => a.quizId === q.id)
  );
  const displayedQuizzes =
    viewScope === 'create'
      ? draftQuizzes
      : viewScope === 'archive'
      ? publishedQuizzes
      : savedQuizzes;

  const editingPublishedQuizForAssign =
    viewScope === 'create' &&
    editingQuizId &&
    publishedQuizzes.some((q) => q.id === editingQuizId)
      ? publishedQuizzes.find((q) => q.id === editingQuizId) || null
      : null;

  const selectableQuizzesForAssign =
    viewScope === 'create'
      ? editingPublishedQuizForAssign
        ? [editingPublishedQuizForAssign, ...draftQuizzes]
        : draftQuizzes
      : savedQuizzes;

  const existingAssignmentForSelection =
    selectedQuizIdForAssign && selectedRombelIdForAssign
      ? assignments.find(
          (a) =>
            a.quizId === selectedQuizIdForAssign &&
            a.rombelId === selectedRombelIdForAssign
        ) || null
      : null;

  const selectedQuizForAssign =
    savedQuizzes.find((q) => q.id === selectedQuizIdForAssign) || null;

  // Sinkronkan pilihan checkbox saat berpindah kuis/rombel yang sudah terbit agar awalnya terkunci
  useEffect(() => {
    if (existingAssignmentForSelection) {
      setSingleAttempt(existingAssignmentForSelection.singleAttempt);
      setActiveOnCreate(existingAssignmentForSelection.active);
    }
  }, [
    existingAssignmentForSelection?.assignmentId,
    selectedQuizIdForAssign,
    selectedRombelIdForAssign,
  ]);

  const isQuizContentModifiedSincePublish = (
    quiz: SavedQuiz | null,
    assignment: ExamAssignmentRecord | null
  ): boolean => {
    if (!quiz || !assignment) return false;
    if (dirtyQuizIds.includes(quiz.id)) return true;
    const quizUpdatedMs = getTsMillis(quiz.updatedAt);
    const assignUpdatedMs = getTsMillis(assignment.updatedAt);
    if (quizUpdatedMs > 0 && assignUpdatedMs > 0 && quizUpdatedMs > assignUpdatedMs + 2000) {
      return true;
    }
    return (
      quiz.title.trim() !== assignment.quizTitle.trim() ||
      quiz.subject.trim() !== assignment.subject.trim() ||
      quiz.gradeLevel.trim() !== assignment.gradeLevel.trim() ||
      quiz.questions.length !== assignment.questionCount ||
      quiz.totalMaxScore !== assignment.totalMaxScore
    );
  };

  const hasUnpublishedQuizChanges = existingAssignmentForSelection
    ? isQuizContentModifiedSincePublish(
        selectedQuizForAssign,
        existingAssignmentForSelection
      ) ||
      singleAttempt !== existingAssignmentForSelection.singleAttempt ||
      activeOnCreate !== existingAssignmentForSelection.active
    : false;

  const isSelectedQuizLocked =
    Boolean(existingAssignmentForSelection) && !hasUnpublishedQuizChanges;

  const totalDraftMaxScore = draftQuestions.reduce(
    (sum, q) => sum + (Number.isFinite(q.scoreWeight) ? q.scoreWeight : 0),
    0
  );

  useEffect(() => {
    if (!isGeneratingQuiz) {
      setGenElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setGenElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isGeneratingQuiz]);

  useEffect(() => {
    return () => {
      quizAbortRef.current?.abort();
    };
  }, []);

  const handleCancelQuizGeneration = () => {
    quizAbortRef.current?.abort();
    quizAbortRef.current = null;
  };

  const handleRunQuizGeneration = async () => {
    if (isGeneratingQuiz) return;
    if (materi.content.trim().length < 10 && !materi.attachment) {
      setQuizError(
        'Isi materi di menu 1. Sumber Materi minimal 10 karakter terlebih dahulu sebelum membuat kuis.'
      );
      return;
    }

    quizAbortRef.current?.abort();
    const controller = new AbortController();
    quizAbortRef.current = controller;

    setIsGeneratingQuiz(true);
    setGenElapsedSec(0);
    setQuizError(null);
    setQuizNotice(null);
    setCopiedQuiz(false);
    try {
      const result = await generateStructuredQuiz({
        materiGuru: materi.content,
        materiTitle: materi.title,
        materiAttachment: materi.attachment,
        questionType: quizType,
        totalQuestions,
        signal: controller.signal,
      });

      const defaultWeight =
        result.questions.length === 15
          ? 10
          : result.questions.length === 10
          ? 10
          : result.questions.length === 5
          ? 20
          : 20;
      const mapped: SavedQuizQuestion[] = result.questions.map((q, idx) => ({
        id: q.id || `q-${Date.now()}-${idx + 1}`,
        number: idx + 1,
        difficulty: q.difficulty || 'Sedang',
        type: q.type === 'Isian Singkat' ? 'Isian Singkat' : 'Pilihan Ganda',
        question: q.question || '',
        options:
          q.type === 'Isian Singkat'
            ? []
            : q.options && q.options.length > 0
            ? q.options
            : ['A. ', 'B. ', 'C. ', 'D. '],
        answerKey: q.answerKey || '',
        explanation: q.explanation || '',
        scoreWeight: q.scoreWeight || defaultWeight,
      }));

      setEditingQuizId(undefined);
      setQuizTitle(result.quizTitle || `Kuis ${materi.title}`);
      setQuizSourceType('materi_ai');
      setDraftQuestions(mapped);
      setQuizNotice(
        'Soal AI berhasil dibuat! Anda dapat mengatur bobot skor atau menyimpannya ke Bank Soal.'
      );
    } catch (err) {
      if (err instanceof KelasSakuApiError && err.code === 'REQUEST_ABORTED') {
        setQuizNotice('Pembuatan kuis dibatalkan.');
      } else {
        setQuizError(
          err instanceof KelasSakuApiError
            ? err.message
            : 'Gagal menghasilkan kuis terstruktur.'
        );
      }
    } finally {
      if (quizAbortRef.current === controller) {
        quizAbortRef.current = null;
      }
      setIsGeneratingQuiz(false);
    }
  };

  const handleStartManualQuiz = () => {
    setQuizError(null);
    setQuizNotice(null);
    setEditingQuizId(undefined);
    setQuizTitle(materi.title ? `Kuis ${materi.title}` : 'Kuis Kelas SD');
    setQuizSourceType('manual');
    setDraftQuestions([createEmptyManualQuestion(1)]);
  };

  const handleAddManualQuestion = () => {
    if (draftQuestions.length >= 30) {
      setQuizError('Maksimal 30 butir soal per paket kuis.');
      return;
    }
    setQuizError(null);
    if (!quizTitle.trim()) {
      setQuizTitle(materi.title ? `Kuis ${materi.title}` : 'Kuis Kelas SD');
    }
    setDraftQuestions((prev) => [
      ...prev,
      createEmptyManualQuestion(prev.length + 1),
    ]);
  };

  const handleUpdateQuestion = (
    idx: number,
    patch: Partial<SavedQuizQuestion>
  ) => {
    setDraftQuestions((prev) =>
      prev.map((q, i) => (i === idx ? { ...q, ...patch } : q))
    );
  };

  const handleUpdateOption = (qIdx: number, optIdx: number, value: string) => {
    setDraftQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const letters = ['A', 'B', 'C', 'D'];
        const nextOpts = [...(q.options || ['A. ', 'B. ', 'C. ', 'D. '])];
        const prefix = `${letters[optIdx]}. `;
        const cleanVal = value.startsWith(prefix) ? value : `${prefix}${value.replace(/^[A-D]\.\s*/i, '')}`;
        nextOpts[optIdx] = cleanVal;
        return { ...q, options: nextOpts };
      })
    );
  };

  const handleRemoveQuestion = (idx: number) => {
    setDraftQuestions((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((q, i) => ({ ...q, number: i + 1 }))
    );
  };

  const handleSaveQuizToBank = async () => {
    if (!activeUserUid) return;
    setQuizError(null);
    setQuizNotice(null);

    const cleanTitle = quizTitle.trim();
    if (cleanTitle.length < 2) {
      setQuizError('Judul kuis minimal 2 karakter.');
      return;
    }
    if (draftQuestions.length === 0) {
      setQuizError('Tambahkan minimal 1 butir soal terlebih dahulu.');
      return;
    }

    for (let i = 0; i < draftQuestions.length; i += 1) {
      const q = draftQuestions[i];
      if (!q.question.trim()) {
        setQuizError(`Teks pertanyaan pada Soal #${i + 1} belum diisi.`);
        return;
      }
      if (q.type === 'Pilihan Ganda') {
        const filledOpts = (q.options || []).filter(
          (o) => o.replace(/^[A-D]\.\s*/i, '').trim().length > 0
        );
        if (filledOpts.length < 2) {
          setQuizError(`Isi minimal 2 pilihan jawaban pada Soal #${i + 1}.`);
          return;
        }
      }
      if (!q.answerKey.trim()) {
        setQuizError(`Kunci jawaban pada Soal #${i + 1} belum diisi.`);
        return;
      }
      if (!Number.isFinite(q.scoreWeight) || q.scoreWeight < 1 || q.scoreWeight > 100) {
        setQuizError(`Bobot skor Soal #${i + 1} harus antara 1 sampai 100.`);
        return;
      }
    }

    setIsSavingQuiz(true);
    try {
      const cleanSubject = materi.subject || 'Tematik SD';
      const cleanGrade = materi.gradeLevel || 'Kelas SD';
      const savedId = await saveQuizToBank({
        quizId: editingQuizId,
        ownerUid: activeUserUid,
        ownerName: activeTeacherName || 'Guru SD',
        title: cleanTitle,
        subject: cleanSubject,
        gradeLevel: cleanGrade,
        sourceType: quizSourceType,
        questions: draftQuestions,
      });

      const optimisticQuiz: SavedQuiz = {
        id: savedId,
        ownerUid: activeUserUid,
        ownerName: activeTeacherName || 'Guru SD',
        title: cleanTitle,
        subject: cleanSubject,
        gradeLevel: cleanGrade,
        sourceType: quizSourceType,
        questions: draftQuestions.map((q, idx) => ({ ...q, number: idx + 1 })),
        totalMaxScore: totalDraftMaxScore,
        updatedAt: { seconds: Math.floor(Date.now() / 1000) },
      };

      setSavedQuizzes((prev) => [
        optimisticQuiz,
        ...prev.filter((item) => item.id !== savedId),
      ]);
      setEditingQuizId(savedId);
      setSelectedQuizIdForAssign(savedId);
      const matchingAssignments = assignments.filter((a) => a.quizId === savedId);
      if (matchingAssignments.length > 0) {
        const currentUser = auth.currentUser;
        if (currentUser) {
          const idToken = await currentUser.getIdToken();
          const syncResults = await Promise.allSettled(
            matchingAssignments.map((a) =>
              updateExamAssignmentApi(idToken, a.assignmentId, {
                syncFromQuiz: true,
              })
            )
          );
          const succeededIds = new Set<string>();
          syncResults.forEach((res, idx) => {
            if (res.status === 'fulfilled') {
              succeededIds.add(matchingAssignments[idx].assignmentId);
            }
          });
          if (succeededIds.size > 0) {
            const nowSec = Math.floor(Date.now() / 1000);
            setAssignments((prev) =>
              prev.map((a) =>
                succeededIds.has(a.assignmentId)
                  ? {
                      ...a,
                      quizTitle: cleanTitle,
                      subject: cleanSubject,
                      gradeLevel: cleanGrade,
                      questionCount: draftQuestions.length,
                      totalMaxScore: totalDraftMaxScore,
                      updatedAt: { seconds: nowSec },
                    }
                  : a
              )
            );
          }
          if (succeededIds.size === matchingAssignments.length) {
            setDirtyQuizIds((prev) => prev.filter((id) => id !== savedId));
            setQuizNotice(
              `Perubahan "${cleanTitle}" tersimpan (${draftQuestions.length} soal · Skor Maks ${totalDraftMaxScore}) dan otomatis tersinkron ke ${succeededIds.size} kelas di 4. Arsip.`
            );
          } else {
            setDirtyQuizIds((prev) =>
              prev.includes(savedId) ? prev : [...prev, savedId]
            );
            setQuizNotice(
              `Perubahan "${cleanTitle}" tersimpan (${draftQuestions.length} soal · Skor Maks ${totalDraftMaxScore}). Sebagian kelas sedang disinkronkan otomatis saat 4. Arsip dibuka.`
            );
          }
        } else {
          setQuizNotice(
            `Perubahan "${cleanTitle}" tersimpan (${draftQuestions.length} soal · Skor Maks ${totalDraftMaxScore}).`
          );
        }
      } else {
        setQuizNotice(
          `Draf kuis "${cleanTitle}" berhasil disimpan (${draftQuestions.length} soal · Skor Maks ${totalDraftMaxScore}). Pilih kelas & klik "Terbitkan Kuis ke Kelas" di bawah agar masuk ke 4. Arsip.`
        );
      }
    } catch (err) {
      setQuizError(
        err instanceof Error ? err.message : 'Gagal menyimpan bank soal ke Firestore.'
      );
    } finally {
      setIsSavingQuiz(false);
    }
  };

  const handleLoadQuizToEditor = (quiz: SavedQuiz) => {
    setEditingQuizId(quiz.id);
    setSelectedQuizIdForAssign(quiz.id);
    setQuizTitle(quiz.title);
    setQuizSourceType(quiz.sourceType);
    setDraftQuestions(
      quiz.questions.map((q, idx) => ({
        ...q,
        id: q.id || `q-${idx + 1}`,
        number: idx + 1,
        options:
          q.type === 'Pilihan Ganda' && (!q.options || q.options.length === 0)
            ? ['A. ', 'B. ', 'C. ', 'D. ']
            : q.options || [],
        scoreWeight: q.scoreWeight || 10,
      }))
    );
    setQuizError(null);
    setQuizNotice(`Memuat "${quiz.title}" ke editor.`);
  };

  const handleDeleteSavedQuiz = async (quiz: SavedQuiz) => {
    if (deletingQuizId) return;
    const canDelete =
      isInisiator || !quiz.ownerUid || quiz.ownerUid === activeUserUid;
    if (!canDelete) {
      setQuizError(
        'Anda hanya dapat menghapus bank soal milik akun Anda sendiri.'
      );
      return;
    }

    setQuizError(null);
    setQuizNotice(null);
    setDeletingQuizId(quiz.id);
    try {
      await deleteQuizFromBank(quiz.id);
      if (activeUserUid) {
        const currentUser = auth.currentUser;
        await deleteExamRecordsForFilter({
          ownerUid: activeUserUid,
          isInisiator,
          filter: { quizId: quiz.id },
          deleteAssignmentFn: currentUser
            ? async (assignmentId) => {
                const idToken = await currentUser.getIdToken();
                await deleteExamAssignmentApi(idToken, assignmentId);
              }
            : undefined,
        }).catch(() => {});
      }
      if (editingQuizId === quiz.id) {
        setEditingQuizId(undefined);
      }
      const nextAssignments = assignments.filter((a) => a.quizId !== quiz.id);
      const removedAssignmentIds = new Set(
        assignments.filter((a) => a.quizId === quiz.id).map((a) => a.assignmentId)
      );
      setAssignments(nextAssignments);
      setSubmissions((prev) =>
        prev.filter(
          (s) => s.quizId !== quiz.id && !removedAssignmentIds.has(s.assignmentId)
        )
      );
      setDirtyQuizIds((prev) => prev.filter((id) => id !== quiz.id));
      setSavedQuizzes((prev) => {
        const remaining = prev.filter((item) => item.id !== quiz.id);
        if (selectedQuizIdForAssign === quiz.id) {
          if (viewScope === 'create') {
            const nextDraft = remaining.find(
              (item) => !nextAssignments.some((a) => a.quizId === item.id)
            );
            setSelectedQuizIdForAssign(nextDraft?.id || '');
          } else {
            setSelectedQuizIdForAssign(remaining[0]?.id || '');
          }
        }
        return remaining;
      });
      setQuizNotice(`Bank soal "${quiz.title}" beserta kuis terbit dan rekap nilainya dihapus.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('Missing or insufficient permissions')) {
        setQuizError(
          'Tidak memiliki izin menghapus bank soal ini. Pastikan akun Anda aktif sebagai Guru SD atau muat ulang halaman.'
        );
        void loadTeacherExamData();
      } else {
        setQuizError('Gagal menghapus bank soal.');
      }
    } finally {
      setDeletingQuizId(null);
    }
  };

  const handleCopyQuiz = async () => {
    if (draftQuestions.length === 0) return;
    const text = [
      quizTitle || 'Kuis Kelas Saku',
      `Total Bobot Maksimal: ${totalDraftMaxScore} poin`,
      '',
      ...draftQuestions.map((q) => {
        const lines = [
          `${q.number}. [${q.difficulty} · ${q.type} · Bobot ${q.scoreWeight}] ${q.question}`,
        ];
        if (q.options?.length) lines.push(...q.options);
        if (showQuizAnswers) {
          lines.push(`Kunci: ${q.answerKey}`);
          if (q.explanation) lines.push(`Pembahasan: ${q.explanation}`);
        }
        return lines.join('\n');
      }),
    ].join('\n\n');

    await navigator.clipboard.writeText(text);
    setCopiedQuiz(true);
    setTimeout(() => setCopiedQuiz(false), 2000);
  };

  const getIdTokenOrError = async (): Promise<string | null> => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setAssignError('Silakan login ulang sebagai guru untuk menerbitkan kuis.');
      return null;
    }
    return currentUser.getIdToken();
  };

  const handlePublishAssignment = async (e: FormEvent) => {
    e.preventDefault();
    setAssignError(null);
    setAssignNotice(null);

    if (!selectedQuizIdForAssign) {
      setAssignError('Pilih atau simpan Bank Soal terlebih dahulu sebelum menerbitkan kuis.');
      return;
    }
    if (!selectedRombelIdForAssign) {
      setAssignError('Pilih Kelas / Rombel terlebih dahulu.');
      return;
    }

    // Jika sudah pernah diterbitkan dan tidak ada perubahan, cegah penerbitan ulang/dobel
    if (existingAssignmentForSelection && !hasUnpublishedQuizChanges) {
      setAssignNotice(
        `Kuis "${existingAssignmentForSelection.quizTitle}" sudah diterbitkan di ${existingAssignmentForSelection.rombelName}. Edit soal di Bank Soal atau ubah pengaturannya jika ingin memperbarui.`
      );
      return;
    }

    const idToken = await getIdTokenOrError();
    if (!idToken) return;

    setAssignBusy(true);
    try {
      const nowSec = Math.floor(Date.now() / 1000);

      if (existingAssignmentForSelection) {
        await updateExamAssignmentApi(
          idToken,
          existingAssignmentForSelection.assignmentId,
          {
            active: activeOnCreate,
            singleAttempt,
            syncFromQuiz: true,
          }
        );
        const matchedQuiz = savedQuizzes.find((q) => q.id === selectedQuizIdForAssign);
        setAssignments((prev) =>
          prev.map((a) =>
            a.assignmentId === existingAssignmentForSelection.assignmentId
              ? {
                  ...a,
                  quizTitle: matchedQuiz?.title || a.quizTitle,
                  subject: matchedQuiz?.subject || a.subject,
                  gradeLevel: matchedQuiz?.gradeLevel || a.gradeLevel,
                  questionCount: matchedQuiz?.questions.length ?? a.questionCount,
                  totalMaxScore: matchedQuiz?.totalMaxScore ?? a.totalMaxScore,
                  active: activeOnCreate,
                  singleAttempt,
                  updatedAt: { seconds: nowSec },
                }
              : a
          )
        );
        // Hapus penanda dirty bila tidak ada lagi assignment lain untuk kuis ini yang belum diperbarui
        const remainingOutOfSync = assignments.some(
          (a) =>
            a.quizId === selectedQuizIdForAssign &&
            a.assignmentId !== existingAssignmentForSelection.assignmentId &&
            isQuizContentModifiedSincePublish(matchedQuiz || null, a)
        );
        if (!remainingOutOfSync) {
          setDirtyQuizIds((prev) => prev.filter((id) => id !== selectedQuizIdForAssign));
        }
        setAssignNotice(
          `Pembaruan kuis "${matchedQuiz?.title || existingAssignmentForSelection.quizTitle}" berhasil diterapkan ke ${existingAssignmentForSelection.rombelName} (tidak terjadi dobel kuis di Mode Siswa).`
        );
        return;
      }

      const res = await createExamAssignmentApi(idToken, {
        quizId: selectedQuizIdForAssign,
        rombelId: selectedRombelIdForAssign,
        singleAttempt,
        active: activeOnCreate,
      });
      const rawAssign = res.assignment || {};
      const rombelLabel = String(rawAssign.rombelName || 'kelas terpilih');
      const createdAssignment: ExamAssignmentRecord = {
        id: String(rawAssign.id || rawAssign.assignmentId || ''),
        assignmentId: String(rawAssign.assignmentId || rawAssign.id || ''),
        ownerUid: String(rawAssign.ownerUid || activeUserUid || ''),
        ownerName: activeTeacherName || 'Guru SD',
        rombelId: String(rawAssign.rombelId || selectedRombelIdForAssign),
        rombelName: rombelLabel,
        quizId: String(rawAssign.quizId || selectedQuizIdForAssign),
        quizTitle: String(rawAssign.quizTitle || 'Kuis Kelas'),
        subject: String(rawAssign.subject || 'Tematik SD'),
        gradeLevel: String(rawAssign.gradeLevel || 'Kelas SD'),
        active: typeof rawAssign.active === 'boolean' ? rawAssign.active : activeOnCreate,
        singleAttempt:
          typeof rawAssign.singleAttempt === 'boolean'
            ? rawAssign.singleAttempt
            : singleAttempt,
        questionCount: Number(rawAssign.questionCount || 0),
        totalMaxScore: Number(rawAssign.totalMaxScore || 0),
        updatedAt: { seconds: nowSec },
      };
      setAssignments((prev) => [
        createdAssignment,
        ...prev.filter((a) => a.assignmentId !== createdAssignment.assignmentId),
      ]);
      setDirtyQuizIds((prev) => prev.filter((id) => id !== selectedQuizIdForAssign));
      if (viewScope === 'create') {
        const nextDraft = savedQuizzes.find(
          (q) =>
            q.id !== selectedQuizIdForAssign &&
            !assignments.some((a) => a.quizId === q.id)
        );
        setSelectedQuizIdForAssign(nextDraft?.id || '');
        if (editingQuizId === selectedQuizIdForAssign) {
          setEditingQuizId(undefined);
        }
      }
      setAssignNotice(
        res.updatedExisting
          ? `Pembaruan kuis berhasil disinkronkan ke ${rombelLabel} (tidak terjadi dobel kuis di Mode Siswa).`
          : `Kuis berhasil diterbitkan untuk ${rombelLabel} dan kini masuk ke menu 4. Arsip.`
      );
    } catch (err) {
      setAssignError(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal menerbitkan kuis ke kelas.'
      );
    } finally {
      setAssignBusy(false);
    }
  };

  const handleToggleAssignmentActive = async (item: ExamAssignmentRecord) => {
    const idToken = await getIdTokenOrError();
    if (!idToken) return;
    const nextActive = !item.active;
    setAssignBusy(true);
    setAssignError(null);
    setAssignNotice(null);
    try {
      await updateExamAssignmentApi(idToken, item.assignmentId, {
        active: nextActive,
      });
      setAssignments((prev) =>
        prev.map((a) =>
          a.assignmentId === item.assignmentId ? { ...a, active: nextActive } : a
        )
      );
      setAssignNotice(
        `Kuis "${item.quizTitle}" untuk ${item.rombelName} sekarang ${
          nextActive ? 'AKTIF' : 'NONAKTIF'
        }.`
      );
    } catch (err) {
      setAssignError(
        err instanceof KelasSakuApiError ? err.message : 'Gagal mengubah status kuis.'
      );
    } finally {
      setAssignBusy(false);
    }
  };

  const handleToggleSingleAttempt = async (item: ExamAssignmentRecord) => {
    const idToken = await getIdTokenOrError();
    if (!idToken) return;
    const nextSingle = !item.singleAttempt;
    setAssignBusy(true);
    setAssignError(null);
    setAssignNotice(null);
    try {
      await updateExamAssignmentApi(idToken, item.assignmentId, {
        singleAttempt: nextSingle,
      });
      setAssignments((prev) =>
        prev.map((a) =>
          a.assignmentId === item.assignmentId
            ? { ...a, singleAttempt: nextSingle }
            : a
        )
      );
      setAssignNotice(
        `Mode pengerjaan "${item.quizTitle}" diubah menjadi ${
          nextSingle ? '1x Pengerjaan' : 'Bisa Diulang'
        }.`
      );
    } catch (err) {
      setAssignError(
        err instanceof KelasSakuApiError ? err.message : 'Gagal mengubah aturan pengerjaan.'
      );
    } finally {
      setAssignBusy(false);
    }
  };

  const handleDeleteAssignment = async (item: ExamAssignmentRecord) => {
    if (deletingAssignmentId) return;
    const idToken = await getIdTokenOrError();
    if (!idToken) return;
    setDeletingAssignmentId(item.assignmentId);
    setAssignError(null);
    setAssignNotice(null);
    try {
      await deleteExamAssignmentApi(idToken, item.assignmentId);
      if (activeUserUid) {
        await deleteExamRecordsForFilter({
          ownerUid: activeUserUid,
          isInisiator,
          filter: { assignmentId: item.assignmentId },
        }).catch(() => {});
      }
      setAssignments((prev) =>
        prev.filter((a) => a.assignmentId !== item.assignmentId)
      );
      setSubmissions((prev) =>
        prev.filter((s) => s.assignmentId !== item.assignmentId)
      );
      setAssignNotice(
        `Kuis "${item.quizTitle}" untuk ${item.rombelName} beserta rekap nilainya berhasil dihapus.`
      );
    } catch (err) {
      setAssignError(
        err instanceof KelasSakuApiError ? err.message : 'Gagal menghapus kuis kelas.'
      );
    } finally {
      setDeletingAssignmentId(null);
    }
  };

  const handleDeleteSubmission = async (subId: string) => {
    setAssignError(null);
    try {
      await deleteExamSubmission(subId);
      setSubmissions((prev) => prev.filter((s) => s.id !== subId));
    } catch {
      setAssignError('Gagal menghapus data nilai siswa.');
    }
  };

  const filteredSubmissions =
    filterAssignmentRecap === 'ALL'
      ? submissions
      : submissions.filter((s) => s.assignmentId === filterAssignmentRecap);

  const avgScorePct =
    filteredSubmissions.length > 0
      ? Math.round(
          filteredSubmissions.reduce((acc, s) => acc + s.percentage, 0) /
            filteredSubmissions.length
        )
      : 0;

  const topScorePct =
    filteredSubmissions.length > 0
      ? Math.max(...filteredSubmissions.map((s) => s.percentage))
      : 0;

  const handleCopyRecapCsv = async () => {
    if (filteredSubmissions.length === 0) return;
    const header =
      'Nama Siswa,Kelas,Judul Kuis,Mencoba Keluar (x),Benar,Total Soal,Skor,Skor Maks,Nilai (0-100)';
    const rows = filteredSubmissions.map((s) =>
      [
        `"${s.studentName.replace(/"/g, '""')}"`,
        `"${s.rombelName.replace(/"/g, '""')}"`,
        `"${s.quizTitle.replace(/"/g, '""')}"`,
        typeof s.exitAttemptCount === 'number' ? s.exitAttemptCount : '-',
        s.correctCount,
        s.totalQuestions,
        s.totalScore,
        s.maxScore,
        s.percentage,
      ].join(',')
    );
    await navigator.clipboard.writeText([header, ...rows].join('\n'));
    setCopiedRecap(true);
    setTimeout(() => setCopiedRecap(false), 2000);
  };

  const selectedRombelForAssign = visibleRombels.find(
    (r) => r.id === selectedRombelIdForAssign
  );

  return (
    <div className="p-3.5 sm:p-5 space-y-4 sm:space-y-5">
      {/* Sub-Navigasi khusus Arsip (Bank Soal, Kuis Kelas & Nilai Kuis) atau Mode Gabungan */}
      {viewScope !== 'create' && (
        <div className="flex flex-col gap-2 rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] p-1.5 sm:p-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto">
            <button
              type="button"
              onClick={() => setSubTab(viewScope === 'archive' ? 'bank' : 'editor')}
              className={`inline-flex min-w-0 min-h-[44px] items-center justify-center gap-1 rounded-lg px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                subTab === 'editor' || subTab === 'bank'
                  ? 'bg-[#4338CA] text-white'
                  : 'text-[#4B647D] hover:bg-white hover:text-[#0F2942]'
              }`}
            >
              <FilePlus2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate sm:hidden">Bank ({displayedQuizzes.length})</span>
              <span className="hidden sm:inline">
                {viewScope === 'archive'
                  ? `Bank Soal Terbit (${publishedQuizzes.length})`
                  : `Susun & Bank Soal (${savedQuizzes.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('assignments')}
              className={`inline-flex min-w-0 min-h-[44px] items-center justify-center gap-1 rounded-lg px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                subTab === 'assignments'
                  ? 'bg-[#0D9488] text-white'
                  : 'text-[#4B647D] hover:bg-white hover:text-[#0F2942]'
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Kuis ({assignments.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('grades')}
              className={`inline-flex min-w-0 min-h-[44px] items-center justify-center gap-1 rounded-lg px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                subTab === 'grades'
                  ? 'bg-[#1B4D8E] text-white'
                  : 'text-[#4B647D] hover:bg-white hover:text-[#0F2942]'
              }`}
            >
              <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate sm:hidden">Nilai ({submissions.length})</span>
              <span className="hidden sm:inline">Nilai Kuis ({submissions.length})</span>
            </button>
          </div>

          {isLoadingBank && (
            <span className="inline-flex items-center gap-1.5 px-2 text-xs text-[#4B647D]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4338CA]" aria-hidden="true" />
              <span>Menyinkronkan bank soal...</span>
            </span>
          )}
        </div>
      )}

      {syncWarning && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-medium text-[#92400E]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
          <span>{syncWarning}</span>
        </div>
      )}

      {viewScope === 'create' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/70 px-3.5 py-2.5 text-xs text-[#312E81]">
          <span>
            Susun soal, simpan draf, dan terbitkan kuis ke kelas di sini. Kuis yang sudah <strong>diterbitkan ({assignments.length})</strong> &amp; nilai siswa otomatis pindah ke <strong>4. Arsip</strong>.
          </span>
          {onGoToArchive && (
            <button
              type="button"
              onClick={onGoToArchive}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#A5B4FC] bg-white px-2.5 py-1 text-[11px] font-bold text-[#3730A3] hover:bg-[#E0E7FF] cursor-pointer"
            >
              <span>Buka Arsip Kuis ({assignments.length})</span>
            </button>
          )}
        </div>
      )}

      {(viewScope === 'create' || (viewScope === 'all' && subTab === 'editor')) && (
        <div className="space-y-5">
          {/* Generator AI dari [MATERI_GURU] + Tombol Soal Manual */}
          <div className="rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] p-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="quiz-type-select"
                  className="block text-xs font-medium text-[#4B647D]"
                >
                  Bentuk Soal
                </label>
                <select
                  id="quiz-type-select"
                  value={quizType}
                  disabled={isGeneratingQuiz}
                  onChange={(e) => setQuizType(e.target.value as QuizQuestionType)}
                  className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2.5 text-sm font-semibold text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none disabled:opacity-60"
                >
                  <option value="Pilihan Ganda">Pilihan Ganda</option>
                  <option value="Isian Singkat">Isian Singkat</option>
                  <option value="Campuran">Campuran (PG &amp; Isian)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="quiz-count-select"
                  className="block text-xs font-medium text-[#4B647D]"
                >
                  Jumlah Soal Bertahap
                </label>
                <select
                  id="quiz-count-select"
                  value={totalQuestions}
                  disabled={isGeneratingQuiz}
                  onChange={(e) => setTotalQuestions(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2.5 text-sm font-semibold text-[#0F2942] tabular-nums focus:border-[#1B4D8E] focus:outline-none disabled:opacity-60"
                >
                  <option value={3}>
                    3 soal (1 Mudah · 1 Sedang · 1 Tantangan) —{' '}
                    {isLowerGradeNoTimeLimit(materi.gradeLevel)
                      ? 'Tanpa batas waktu'
                      : `${getQuizDurationMinutes(quizType, 3)} menit`}
                  </option>
                  <option value={5}>
                    5 soal (2 Mudah · 2 Sedang · 1 Tantangan) —{' '}
                    {isLowerGradeNoTimeLimit(materi.gradeLevel)
                      ? 'Tanpa batas waktu'
                      : `${getQuizDurationMinutes(quizType, 5)} menit`}
                  </option>
                  <option value={10}>
                    10 soal (3 Mudah · 4 Sedang · 3 Tantangan) —{' '}
                    {isLowerGradeNoTimeLimit(materi.gradeLevel)
                      ? 'Tanpa batas waktu'
                      : `${getQuizDurationMinutes(quizType, 10)} menit`}
                  </option>
                  <option value={15}>
                    15 soal (5 Mudah · 5 Sedang · 5 Tantangan) —{' '}
                    {isLowerGradeNoTimeLimit(materi.gradeLevel)
                      ? 'Tanpa batas waktu'
                      : `${getQuizDurationMinutes(quizType, 15)} menit`}
                  </option>
                </select>
              </div>
            </div>

            <p className="rounded-lg border border-[#D8E6F3] bg-white px-3 py-2 text-[11px] sm:text-xs font-medium text-[#334155]">
              {isLowerGradeNoTimeLimit(materi.gradeLevel) ? (
                <>
                  Waktu pengerjaan siswa untuk{' '}
                  <strong className="text-[#0F2942]">{materi.gradeLevel}</strong>:{' '}
                  <strong className="text-[#0F766E]">Tanpa batas waktu</strong>.
                  Untuk <strong>Kelas 1, 2, dan 3 beserta rombelnya</strong> tidak
                  ada batasan waktu pengerjaan kuis, kecuali masa aktif 3 hari
                  materi &amp; kuis sudah berakhir (otomatis berlaku untuk kuis
                  baru &amp; kuis yang sudah terbit).
                </>
              ) : (
                <>
                  Waktu pengerjaan siswa untuk{' '}
                  <strong className="text-[#0F2942]">
                    {quizType === 'Campuran' ? 'Campuran (PG & Isian)' : quizType} ({totalQuestions} soal)
                  </strong>
                  :{' '}
                  <strong className="text-[#0F766E] tabular-nums">
                    {getQuizDurationMinutes(quizType, totalQuestions)} menit
                  </strong>{' '}
                  (berlaku untuk Kelas 4–6;{' '}
                  <strong>Kelas 1, 2, dan 3 beserta rombelnya tanpa batas waktu</strong>{' '}
                  kecuali masa aktif 3 hari berakhir — otomatis berlaku untuk kuis
                  baru &amp; kuis yang sudah terbit).
                </>
              )}
            </p>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isGeneratingQuiz}
                onClick={handleRunQuizGeneration}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1B4D8E] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#163E73] disabled:opacity-70 cursor-pointer transition-colors"
              >
                {isGeneratingQuiz ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Mohon tunggu...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Buat Kuis dari [MATERI_GURU]</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isGeneratingQuiz}
                onClick={handleStartManualQuiz}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#0D9488] bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#0F766E] hover:bg-[#F0FDFA] disabled:opacity-50 cursor-pointer transition-colors"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Susun Soal Manual Baru</span>
              </button>
            </div>

            {isGeneratingQuiz && (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col gap-2.5 rounded-xl border border-[#BAE6FD] bg-[#EFF6FF] p-3.5 text-xs text-[#0F2942] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Loader2
                    className="h-4 w-4 shrink-0 mt-0.5 animate-spin text-[#1B4D8E]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold text-[#1B4D8E]">
                      Mohon tunggu, sedang menyusun kuis dari [MATERI_GURU]...
                      <span className="ml-1.5 font-mono text-[11px] font-semibold text-[#0D9488] tabular-nums">
                        ({genElapsedSec} dtk)
                      </span>
                    </p>
                    <p className="text-[11px] text-[#4B647D]">
                      Jangan tutup halaman ini. Soal sedang dibuat otomatis menggunakan model Gemini cepat versi gratis.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCancelQuizGeneration}
                  className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg border border-[#CFE2F3] bg-white px-3 py-1 text-xs font-semibold text-[#4B647D] hover:bg-[#F8FBFE] hover:text-[#DC2626] cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}
          </div>

          {quizError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]"
            >
              {quizError}
            </div>
          )}

          {quizNotice && (
            <div className="flex flex-col gap-2 rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-3.5 text-xs font-medium text-[#0F766E] sm:flex-row sm:items-center sm:justify-between">
              <span>{quizNotice}</span>
            </div>
          )}

          {/* Editor Kuis, Kunci Jawaban & Bobot Skor */}
          {draftQuestions.length > 0 && (
            <div className="space-y-4 rounded-xl border border-[#CFE2F3] bg-white p-4">
              <div className="flex flex-col gap-3 border-b border-[#E5EFF8] pb-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex-1">
                  <label
                    htmlFor="quiz-editor-title"
                    className="block text-[11px] font-semibold text-[#4B647D]"
                  >
                    Judul Paket Kuis ({editingQuizId ? 'Mode Edit Bank Soal' : 'Draf Baru'})
                  </label>
                  <input
                    id="quiz-editor-title"
                    type="text"
                    value={quizTitle}
                    onChange={(e) => setQuizTitle(e.target.value)}
                    placeholder="Contoh: Kuis Pecahan Senilai Kelas 5"
                    className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-sm font-bold text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-xs text-[#4B647D] tabular-nums">
                    {draftQuestions.length} soal · Total Bobot Maksimal:{' '}
                    <strong className="text-[#0D9488]">{totalDraftMaxScore} poin</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowQuizAnswers((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer"
                  >
                    {showQuizAnswers ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tutup Kunci</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Lihat Kunci</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowQuizJson((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#4B647D] hover:bg-[#F8FBFE] cursor-pointer"
                  >
                    <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{showQuizJson ? 'Tampilan Kartu' : 'Lihat JSON'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyQuiz}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#F0F7FC] cursor-pointer"
                  >
                    {copiedQuiz ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#0D9488]" aria-hidden="true" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {showQuizJson ? (
                <pre className="max-h-96 overflow-auto rounded-xl bg-[#0F2942] p-4 font-mono text-xs text-[#BAE6FD]">
                  {JSON.stringify(
                    { quizTitle, totalMaxScore: totalDraftMaxScore, questions: draftQuestions },
                    null,
                    2
                  )}
                </pre>
              ) : (
                <div className="space-y-3">
                  {draftQuestions.map((q, idx) => {
                    const selectedLetter = extractPgLetter(q.answerKey);
                    return (
                      <article
                        key={q.id}
                        className="rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#1B4D8E] tabular-nums">
                              Soal #{q.number}
                            </span>

                            <select
                              aria-label={`Tipe soal ${q.number}`}
                              value={q.type}
                              onChange={(e) => {
                                const nextType =
                                  e.target.value === 'Isian Singkat'
                                    ? 'Isian Singkat'
                                    : 'Pilihan Ganda';
                                handleUpdateQuestion(idx, {
                                  type: nextType,
                                  options:
                                    nextType === 'Pilihan Ganda'
                                      ? q.options?.length
                                        ? q.options
                                        : ['A. ', 'B. ', 'C. ', 'D. ']
                                      : [],
                                  answerKey:
                                    nextType === 'Pilihan Ganda'
                                      ? extractPgLetter(q.answerKey)
                                      : '',
                                });
                              }}
                              className="rounded-lg border border-[#CFE2F3] bg-white px-2 py-1 text-xs font-semibold text-[#0F2942]"
                            >
                              <option value="Pilihan Ganda">Pilihan Ganda</option>
                              <option value="Isian Singkat">Isian Singkat</option>
                            </select>

                            <select
                              aria-label={`Kesulitan soal ${q.number}`}
                              value={q.difficulty}
                              onChange={(e) =>
                                handleUpdateQuestion(idx, {
                                  difficulty: e.target.value as QuizDifficulty,
                                })
                              }
                              className="rounded-lg border border-[#CFE2F3] bg-white px-2 py-1 text-xs font-semibold text-[#0D9488]"
                            >
                              <option value="Mudah">Mudah</option>
                              <option value="Sedang">Sedang</option>
                              <option value="Tantangan">Tantangan</option>
                            </select>
                          </div>

                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#4B647D]">
                              <span>Bobot:</span>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={q.scoreWeight}
                                onChange={(e) =>
                                  handleUpdateQuestion(idx, {
                                    scoreWeight: Math.max(
                                      1,
                                      Math.min(100, Number(e.target.value) || 1)
                                    ),
                                  })
                                }
                                className="w-16 rounded-lg border border-[#CFE2F3] bg-white px-2 py-1 text-xs font-mono font-bold text-[#0F2942] tabular-nums"
                              />
                            </label>

                            <button
                              type="button"
                              onClick={() => handleRemoveQuestion(idx)}
                              aria-label={`Hapus soal ${q.number}`}
                              className="rounded-lg p-1.5 text-[#64748B] hover:bg-white hover:text-[#DC2626] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={q.question}
                          onChange={(e) =>
                            handleUpdateQuestion(idx, { question: e.target.value })
                          }
                          placeholder={`Tuliskan pertanyaan untuk Soal #${q.number}...`}
                          className="w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                        />

                        {q.type === 'Pilihan Ganda' && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {['A', 'B', 'C', 'D'].map((letter, optIdx) => {
                              const optVal =
                                (q.options && q.options[optIdx]) || `${letter}. `;
                              return (
                                <input
                                  key={letter}
                                  type="text"
                                  value={optVal}
                                  onChange={(e) =>
                                    handleUpdateOption(idx, optIdx, e.target.value)
                                  }
                                  placeholder={`Pilihan ${letter}...`}
                                  className="rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                />
                              );
                            })}
                          </div>
                        )}

                        {showQuizAnswers && (
                          <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#D8E6F3] bg-white p-3 sm:grid-cols-2">
                            <div>
                              <label className="block text-[11px] font-bold text-[#0D9488]">
                                Kunci Jawaban
                              </label>
                              {q.type === 'Pilihan Ganda' ? (
                                <select
                                  value={selectedLetter}
                                  onChange={(e) => {
                                    const letter = e.target.value;
                                    const matchedOpt = (q.options || []).find((o) =>
                                      o.trim().toUpperCase().startsWith(letter)
                                    );
                                    handleUpdateQuestion(idx, {
                                      answerKey: matchedOpt || letter,
                                    });
                                  }}
                                  className="mt-1 w-full rounded-lg border border-[#CFE2F3] bg-[#F8FBFE] px-2.5 py-1.5 text-xs font-semibold text-[#0F2942]"
                                >
                                  <option value="A">Pilihan A</option>
                                  <option value="B">Pilihan B</option>
                                  <option value="C">Pilihan C</option>
                                  <option value="D">Pilihan D</option>
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  value={q.answerKey}
                                  onChange={(e) =>
                                    handleUpdateQuestion(idx, {
                                      answerKey: e.target.value,
                                    })
                                  }
                                  placeholder="Jawaban singkat (pisahkan variasi dgn |)"
                                  className="mt-1 w-full rounded-lg border border-[#CFE2F3] bg-[#F8FBFE] px-2.5 py-1.5 text-xs font-semibold text-[#0F2942]"
                                />
                              )}
                            </div>

                            <div>
                              <label className="block text-[11px] font-medium text-[#4B647D]">
                                Pembahasan Singkat (Opsional)
                              </label>
                              <input
                                type="text"
                                value={q.explanation}
                                onChange={(e) =>
                                  handleUpdateQuestion(idx, {
                                    explanation: e.target.value,
                                  })
                                }
                                placeholder="Penjelasan singkat setelah siswa kumpul..."
                                className="mt-1 w-full rounded-lg border border-[#CFE2F3] bg-[#F8FBFE] px-2.5 py-1.5 text-xs text-[#0F2942]"
                              />
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={handleAddManualQuestion}
                  className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3.5 py-2 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tambah Soal Manual</span>
                </button>

                <button
                  type="button"
                  disabled={isSavingQuiz || !activeUserUid}
                  onClick={handleSaveQuizToBank}
                  className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {isSavingQuiz ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {editingQuizId ? 'Perbarui Bank Soal' : 'Simpan ke Bank Soal'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

        </div>
      )}

      {/* Daftar Bank Soal: Draf belum terbit (di 3. Buat Kuis) & Terbit (di 4. Arsip) */}
      {(viewScope === 'create' ||
        (viewScope === 'archive'
          ? subTab === 'bank' || subTab === 'editor'
          : viewScope === 'all' && subTab === 'editor')) && (
        <div className="space-y-3">
          {viewScope === 'archive' && quizError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]"
            >
              {quizError}
            </div>
          )}
          {viewScope === 'archive' && quizNotice && (
            <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-3.5 text-xs font-medium text-[#0F766E]">
              {quizNotice}
            </div>
          )}
          <div className={viewScope !== 'archive' ? 'space-y-3 border-t border-[#D8E6F3] pt-4' : 'space-y-3'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F2942]">
                  {viewScope === 'create'
                    ? `Draf Kuis Belum Terbit (${displayedQuizzes.length})`
                    : viewScope === 'archive'
                    ? `Bank Soal Terbit (${displayedQuizzes.length})`
                    : `Bank Soal Tersimpan (${displayedQuizzes.length})`}
                </h3>
                <p className="text-xs text-[#4B647D]">
                  {viewScope === 'create'
                    ? 'Pilih "Terbitkan ke Kelas" agar kuis tampil di Mode Siswa dan pindah ke menu 4. Arsip.'
                    : 'Kunci jawaban tersimpan aman dan tidak pernah dikirim ke siswa sebelum submit.'}
                </p>
              </div>
              {viewScope === 'archive' && onGoToCreateQuiz && (
                <button
                  type="button"
                  onClick={onGoToCreateQuiz}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#4338CA] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3730A3] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Buat Kuis Baru</span>
                </button>
              )}
            </div>

            {displayedQuizzes.length === 0 ? (
              <div className="flex flex-col gap-2.5 rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-4 text-xs text-[#4B647D] sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {viewScope === 'create' ? (
                    <>
                      Belum ada draf kuis yang belum diterbitkan. Susun soal di atas lalu klik{' '}
                      <strong>Simpan ke Bank Soal</strong>.
                    </>
                  ) : (
                    <>
                      Belum ada bank soal yang diterbitkan ke kelas. Buat dan terbitkan kuis melalui menu{' '}
                      <strong>3. Buat Kuis</strong>.
                    </>
                  )}
                </span>
                {viewScope === 'archive' && onGoToCreateQuiz && (
                  <button
                    type="button"
                    onClick={onGoToCreateQuiz}
                    className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg bg-[#4338CA] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#3730A3] cursor-pointer"
                  >
                    Buka 3. Buat Kuis
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {displayedQuizzes.map((quiz) => {
                  const publishedCount = assignments.filter(
                    (a) => a.quizId === quiz.id
                  ).length;
                  const quizHasPendingEdits = assignments.some(
                    (a) =>
                      a.quizId === quiz.id &&
                      isQuizContentModifiedSincePublish(quiz, a)
                  );
                  return (
                  <div
                    key={quiz.id}
                    className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                      editingQuizId === quiz.id
                        ? 'border-[#1B4D8E] bg-[#E0F2FE]/40'
                        : 'border-[#D8E6F3] bg-[#F8FBFE]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-sm font-bold text-[#0F2942] truncate">
                          {quiz.title}
                        </p>
                        <span className="rounded-md bg-white border border-[#CFE2F3] px-2 py-0.5 text-[11px] font-semibold text-[#1B4D8E]">
                          {quiz.sourceType === 'materi_ai' ? 'AI Materi' : 'Manual'}
                        </span>
                        {publishedCount > 0 ? (
                          <span className="rounded-md bg-[#CCFBF1] px-2 py-0.5 text-[11px] font-semibold text-[#0F766E]">
                            {quizHasPendingEdits
                              ? `Terbit di ${publishedCount} kelas (Menyinkronkan...)`
                              : `Terbit di ${publishedCount} kelas · Tersinkron`}
                          </span>
                        ) : (
                          <span className="rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#92400E]">
                            Draf
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#4B647D] tabular-nums">
                        {quiz.subject} · {quiz.gradeLevel} · {quiz.questions.length} soal ·{' '}
                        {isLowerGradeNoTimeLimit(quiz.gradeLevel)
                          ? 'Tanpa batas waktu'
                          : `${getQuizDurationFromQuestions(quiz.questions).durationMinutes} menit`}{' '}
                        · Skor Maks <strong>{quiz.totalMaxScore}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (viewScope === 'archive' && onRequestEditQuiz) {
                            onRequestEditQuiz(quiz);
                          } else {
                            handleLoadQuizToEditor(quiz);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/50 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedQuizIdForAssign(quiz.id);
                          if (viewScope === 'create') {
                            assignFormRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'center',
                            });
                          } else {
                            setSubTab('assignments');
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer ${
                          publishedCount > 0 && !quizHasPendingEdits
                            ? 'bg-[#64748B] hover:bg-[#475569]'
                            : quizHasPendingEdits
                            ? 'bg-[#4338CA] hover:bg-[#3730A3]'
                            : 'bg-[#0D9488] hover:bg-[#0F766E]'
                        }`}
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {publishedCount > 0
                            ? quizHasPendingEdits
                              ? 'Perbarui Kuis'
                              : 'Lihat Terbit'
                            : 'Terbitkan ke Kelas'}
                        </span>
                      </button>

                      {(isInisiator || !quiz.ownerUid || quiz.ownerUid === activeUserUid) && (
                        <button
                          type="button"
                          disabled={deletingQuizId === quiz.id || isSavingQuiz}
                          onClick={() => void handleDeleteSavedQuiz(quiz)}
                          aria-label={`Hapus ${quiz.title}`}
                          className="rounded-lg p-1.5 text-[#64748B] hover:bg-white hover:text-[#DC2626] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {deletingQuizId === quiz.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Form Penerbitan Kuis ke Kelas (di 3. Buat Kuis / Mode Gabungan) */}
      {(viewScope === 'create' || (viewScope === 'all' && subTab === 'assignments')) && (
        <div className="space-y-4 border-t border-[#D8E6F3] pt-4">
          <form
            ref={assignFormRef}
            onSubmit={handlePublishAssignment}
            className="space-y-3 rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] p-4"
          >
            <div>
              <h3 className="font-display text-sm font-bold text-[#0F2942]">
                Terbitkan Kuis ke Kelas / Rombel
              </h3>
              <p className="text-xs text-[#4B647D]">
                Siswa masuk langsung memilih kelasnya dan mengetik nama lengkap sesuai daftar
                siswa resmi (whitelist) rombel tanpa perlu kode token. Setelah diterbitkan, kuis
                masuk ke <strong>4. Arsip</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="assign-quiz-select"
                  className="block text-xs font-medium text-[#4B647D]"
                >
                  Pilih Bank Soal (Kuis)
                </label>
                <select
                  id="assign-quiz-select"
                  value={selectedQuizIdForAssign}
                  onChange={(e) => setSelectedQuizIdForAssign(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                >
                  {selectableQuizzesForAssign.length === 0 ? (
                    <option value="">Belum ada draf kuis siap terbit</option>
                  ) : (
                    selectableQuizzesForAssign.map((q) => (
                      <option key={q.id} value={q.id}>
                        {editingPublishedQuizForAssign?.id === q.id ? '[Edit Terbit] ' : ''}
                        {q.title} ({q.questions.length} soal · Maks {q.totalMaxScore})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="assign-rombel-select"
                  className="block text-xs font-medium text-[#4B647D]"
                >
                  Pilih Kelas / Rombel (Whitelist Siswa)
                </label>
                <select
                  id="assign-rombel-select"
                  value={selectedRombelIdForAssign}
                  onChange={(e) => setSelectedRombelIdForAssign(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                >
                  {visibleRombels.length === 0 ? (
                    <option value="">Belum ada Kelas / Rombel</option>
                  ) : (
                    visibleRombels.map((r) => {
                      const activeMats = r.materials.filter(
                        (m) => !isMaterialPermanentlyExpired(m.createdAtMs)
                      );
                      const latestMatTitle =
                        activeMats[0]?.title ||
                        (r.materialTitle && r.materialTitle !== EMPTY_ROMBEL_MATERIAL_TITLE
                          ? r.materialTitle
                          : '');
                      const extraMatCount =
                        activeMats.length > 1 ? ` +${activeMats.length - 1} lainnya` : '';
                      const materialSuffix = latestMatTitle
                        ? ` — Materi: ${latestMatTitle}${extraMatCount}`
                        : ' — Belum ada materi';
                      return (
                        <option key={r.id} value={r.id}>
                          {r.name}
                          {!r.isPublished ? ' [Draf]' : ''} ({r.students.length} siswa terdaftar)
                          {materialSuffix}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>
            </div>

            {selectedRombelForAssign && (() => {
              const activeMats = selectedRombelForAssign.materials.filter(
                (m) => !isMaterialPermanentlyExpired(m.createdAtMs)
              );
              const fallbackTitle =
                selectedRombelForAssign.materialTitle &&
                selectedRombelForAssign.materialTitle !== EMPTY_ROMBEL_MATERIAL_TITLE
                  ? selectedRombelForAssign.materialTitle
                  : '';
              const matLabels =
                activeMats.length > 0
                  ? activeMats.map((m) => `${m.subject}: ${m.title}`)
                  : fallbackTitle
                  ? [`${selectedRombelForAssign.subject}: ${fallbackTitle}`]
                  : [];
              const classSubjects = new Set(
                (activeMats.length > 0
                  ? activeMats.map((m) => m.subject)
                  : fallbackTitle
                  ? [selectedRombelForAssign.subject]
                  : []
                ).map((s) => s.trim().replace(/\s+/g, ' ').toLowerCase())
              );
              const selectedQuizObj = savedQuizzes.find(
                (q) => q.id === selectedQuizIdForAssign
              );
              const quizSubjectNorm = (selectedQuizObj?.subject || '')
                .trim()
                .replace(/\s+/g, ' ')
                .toLowerCase();
              const hasSubjectMismatch = Boolean(
                selectedQuizObj &&
                  classSubjects.size > 0 &&
                  quizSubjectNorm &&
                  !classSubjects.has(quizSubjectNorm)
              );

              return (
                <div className="space-y-2">
                  <div className="rounded-lg border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs text-[#1E3A5F]">
                    <span className="font-semibold text-[#1B4D8E]">
                      Materi di kelas {selectedRombelForAssign.name}:{' '}
                    </span>
                    {matLabels.length > 0 ? (
                      <span className="font-medium text-[#0F2942] break-words">
                        {matLabels.join(' · ')}
                      </span>
                    ) : (
                      <span className="italic text-[#64748B]">
                        Belum ada materi diterapkan pada kelas ini.
                      </span>
                    )}
                  </div>
                  {hasSubjectMismatch && selectedQuizObj && (
                    <p className="rounded-lg border border-[#F59E0B]/60 bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                      Perhatian: Mapel kuis <strong>{selectedQuizObj.subject}</strong> tidak cocok dengan materi di kelas{' '}
                      <strong>{selectedRombelForAssign.name}</strong>. Di ruang siswa, kuis hanya tampil pada materi dengan mata pelajaran yang sama.
                    </p>
                  )}
                </div>
              );
            })()}

            {selectedRombelForAssign && selectedRombelForAssign.students.length === 0 && (
              <p className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                Perhatian: <strong>{selectedRombelForAssign.name}</strong> belum memiliki daftar
                nama siswa. Tambahkan nama siswa di menu <strong>2. Buat Kelas</strong> agar siswa
                dapat masuk mengerjakan kuis.
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] cursor-pointer">
                <input
                  type="checkbox"
                  checked={singleAttempt}
                  onChange={(e) => setSingleAttempt(e.target.checked)}
                  className="h-4 w-4 accent-[#0D9488]"
                />
                <span>Batasi 1x Pengerjaan</span>
              </label>

              <label className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeOnCreate}
                  onChange={(e) => setActiveOnCreate(e.target.checked)}
                  className="h-4 w-4 accent-[#4338CA]"
                />
                <span>Langsung Aktif untuk Siswa</span>
              </label>
            </div>

            {existingAssignmentForSelection && (
              <p
                className={`rounded-lg border px-3 py-2 text-xs ${
                  hasUnpublishedQuizChanges
                    ? 'border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]'
                    : 'border-[#BCE3E0] bg-[#F0FDFA] text-[#0F766E]'
                }`}
              >
                {hasUnpublishedQuizChanges ? (
                  <>
                    Terdeteksi perubahan pada kuis atau pengaturan untuk{' '}
                    <strong>{existingAssignmentForSelection.rombelName}</strong>. Klik{' '}
                    <strong>Terbitkan Pembaruan ke Kelas</strong> untuk memperbarui kuis yang sama
                    tanpa membuat dobel kuis di Mode Siswa.
                  </>
                ) : (
                  <>
                    Kuis ini <strong>sudah diterbitkan 1 kali</strong> di{' '}
                    <strong>{existingAssignmentForSelection.rombelName}</strong> dan tidak dapat
                    diterbitkan ulang. Edit soal di Bank Soal atau ubah pengaturannya terlebih
                    dahulu untuk menerbitkan pembaruan.
                  </>
                )}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={
                  assignBusy ||
                  selectableQuizzesForAssign.length === 0 ||
                  visibleRombels.length === 0 ||
                  isSelectedQuizLocked
                }
                className={`inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold text-white disabled:cursor-not-allowed transition-colors ${
                  isSelectedQuizLocked
                    ? 'bg-[#94A3B8] opacity-80'
                    : hasUnpublishedQuizChanges
                    ? 'bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer'
                    : 'bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-50 cursor-pointer'
                }`}
              >
                {assignBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : isSelectedQuizLocked ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {isSelectedQuizLocked
                    ? 'Sudah Diterbitkan'
                    : hasUnpublishedQuizChanges
                    ? 'Terbitkan Pembaruan ke Kelas'
                    : 'Terbitkan Kuis ke Kelas'}
                </span>
              </button>
            </div>
          </form>

          {assignError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]"
            >
              {assignError}
            </div>
          )}

          {assignNotice && (
            <div className="flex flex-col gap-2 rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-3.5 text-xs font-medium text-[#0F766E] sm:flex-row sm:items-center sm:justify-between">
              <span>{assignNotice}</span>
              {viewScope === 'create' && onGoToArchive && (
                <button
                  type="button"
                  onClick={onGoToArchive}
                  className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg bg-[#334155] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#1E293B] cursor-pointer"
                >
                  Lihat di 4. Arsip
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Daftar Kuis Kelas Aktif & Nonaktif (di 4. Arsip -> Kuis & Nilai -> Kuis) */}
      {viewScope !== 'create' && subTab === 'assignments' && (
        <div className="space-y-4">
          {assignError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]"
            >
              {assignError}
            </div>
          )}

          {assignNotice && (
            <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-3.5 text-xs font-medium text-[#0F766E]">
              {assignNotice}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F2942]">
                  Daftar Kuis per Kelas ({assignments.length})
                </h3>
                <p className="text-[11px] text-[#4B647D]">
                  Seluruh materi, kelas, dan kuis yang masuk ke 4. Arsip tersinkron otomatis ke Mode Siswa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadTeacherExamData()}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Muat Ulang</span>
              </button>
            </div>

            {assignments.length === 0 ? (
              <div className="flex flex-col gap-2.5 rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-4 text-xs text-[#4B647D] sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Belum ada kuis yang diterbitkan ke kelas. Buat dan terbitkan kuis melalui menu{' '}
                  <strong>3. Buat Kuis</strong>.
                </span>
                {onGoToCreateQuiz && (
                  <button
                    type="button"
                    onClick={onGoToCreateQuiz}
                    className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg bg-[#4338CA] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#3730A3] cursor-pointer"
                  >
                    Buka 3. Buat Kuis
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {assignments.map((item) => {
                  const matchedSourceQuiz =
                    savedQuizzes.find((q) => q.id === item.quizId) || null;
                  const sourceQuizMissing = !isLoadingBank && !matchedSourceQuiz;
                  return (
                  <div
                    key={item.assignmentId}
                    className={`rounded-xl border p-4 space-y-3 ${
                      sourceQuizMissing
                        ? 'border-[#FECACA] bg-[#FEF2F2]/45'
                        : item.active
                          ? 'border-[#BCE3E0] bg-[#F0FDFA]/55'
                          : 'border-[#D8E6F3] bg-[#F8FBFE]'
                    }`}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg border border-[#1B4D8E]/25 bg-white px-2.5 py-0.5 text-xs font-bold text-[#1B4D8E]">
                            {item.rombelName}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              item.active
                                ? 'bg-[#CCFBF1] text-[#0F766E]'
                                : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            {item.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                          <span className="rounded-md bg-white border border-[#CFE2F3] px-2 py-0.5 text-[11px] font-semibold text-[#4B647D]">
                            {item.singleAttempt ? '1x Pengerjaan' : 'Bisa Diulang'}
                          </span>
                          {sourceQuizMissing ? (
                            <span className="rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-semibold text-[#991B1B]">
                              Bank Soal Dihapus
                            </span>
                          ) : (
                            item.active && (
                              <span className="rounded-md bg-[#E0F2FE] px-2 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                                Tersinkron Otomatis
                              </span>
                            )
                          )}
                        </div>

                        <p className="mt-1.5 text-xs sm:text-sm font-bold text-[#0F2942]">
                          {item.quizTitle}
                        </p>
                        <p className="text-xs text-[#4B647D] tabular-nums">
                          {item.subject} · {item.gradeLevel} · {item.questionCount} soal
                          {isLowerGradeNoTimeLimit(item.gradeLevel, item.rombelName)
                            ? ' · Tanpa batas waktu'
                            : matchedSourceQuiz
                            ? ` · ${getQuizDurationFromQuestions(matchedSourceQuiz.questions, { gradeLevel: item.gradeLevel, rombelName: item.rombelName }).durationMinutes} menit`
                            : ''}{' '}
                          · Skor Maks {item.totalMaxScore}
                        </p>
                        {sourceQuizMissing && (
                          <p className="mt-1 text-[11px] font-medium text-[#991B1B]">
                            Bank soal asal sudah dihapus. Klik tombol Hapus untuk mengosongkan kuis ini dari kelas.
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={assignBusy || deletingAssignmentId === item.assignmentId}
                          onClick={() => handleToggleAssignmentActive(item)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#E0F2FE]/50 disabled:opacity-50 cursor-pointer"
                        >
                          <Power className="h-3.5 w-3.5 text-[#0D9488]" aria-hidden="true" />
                          <span>{item.active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={assignBusy || deletingAssignmentId === item.assignmentId}
                          onClick={() => handleToggleSingleAttempt(item)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4B647D] hover:text-[#0F2942] disabled:opacity-50 cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{item.singleAttempt ? 'Mode 1x' : 'Multi'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={deletingAssignmentId === item.assignmentId}
                          onClick={() => void handleDeleteAssignment(item)}
                          aria-label={`Hapus ${item.quizTitle} untuk ${item.rombelName}`}
                          title={
                            sourceQuizMissing
                              ? 'Hapus kuis ini dari kelas karena bank soal asal sudah dihapus'
                              : 'Hapus kuis ini dari kelas'
                          }
                          className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
                            sourceQuizMissing
                              ? 'border-[#F87171] bg-[#FEE2E2] font-bold text-[#B91C1C] hover:bg-[#FECACA]'
                              : 'border-[#CFE2F3] bg-white font-medium text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626]'
                          }`}
                        >
                          {deletingAssignmentId === item.assignmentId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{deletingAssignmentId === item.assignmentId ? 'Menghapus...' : 'Hapus'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {viewScope !== 'create' && subTab === 'grades' && (
        <div className="space-y-4">
          {assignError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
            >
              {assignError}
            </div>
          )}

          {/* Rekap Nilai Siswa */}
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#0D9488]" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-[#0F2942]">
                  Rekap Nilai Siswa ({filteredSubmissions.length})
                </h3>
                <button
                  type="button"
                  onClick={() => void loadTeacherExamData()}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Muat Ulang</span>
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <select
                  aria-label="Filter rekap nilai berdasarkan paket kuis"
                  value={filterAssignmentRecap}
                  onChange={(e) => setFilterAssignmentRecap(e.target.value)}
                  className="w-full sm:w-auto min-h-[40px] rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942]"
                >
                  <option value="ALL">Semua Kuis &amp; Kelas</option>
                  {assignments.map((a) => (
                    <option key={a.assignmentId} value={a.assignmentId}>
                      {a.rombelName} · {a.quizTitle}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={filteredSubmissions.length === 0}
                  onClick={handleCopyRecapCsv}
                  className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1 rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/50 disabled:opacity-50 cursor-pointer"
                >
                  {copiedRecap ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#0D9488]" aria-hidden="true" />
                      <span>CSV Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Salin CSV</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <p className="rounded-xl border border-[#DCEAF6] bg-[#F8FBFE] px-3 py-2 text-[11px] text-[#475569] leading-snug">
              Materi, kelas, dan kuis yang diterbitkan terhapus otomatis setelah <strong>3 hari</strong> (2 hari Materi Hari Ini + 1 hari Materi Terdahulu). Rekap nilai siswa ikut terhapus otomatis jika materi atau kuisnya dihapus — gunakan tombol <strong>Download PDF</strong> di atas menu Arsip sebelum batas waktu berakhir.
            </p>

            {filteredSubmissions.length > 0 && (
              <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                <div className="rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] p-2.5 sm:p-3">
                  <span className="block text-[10px] sm:text-[11px] text-[#4B647D]">Siswa Selesai</span>
                  <span className="font-display text-sm sm:text-base font-bold text-[#0F2942] tabular-nums">
                    {filteredSubmissions.length}
                  </span>
                </div>
                <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-2.5 sm:p-3">
                  <span className="block text-[10px] sm:text-[11px] text-[#0F766E]">Rata-rata</span>
                  <span className="font-display text-sm sm:text-base font-bold text-[#0D9488] tabular-nums">
                    {avgScorePct}
                  </span>
                </div>
                <div className="rounded-xl border border-[#BAE6FD] bg-[#E0F2FE]/55 p-2.5 sm:p-3">
                  <span className="block text-[10px] sm:text-[11px] text-[#1B4D8E]">Tertinggi</span>
                  <span className="font-display text-sm sm:text-base font-bold text-[#1B4D8E] tabular-nums">
                    {topScorePct}
                  </span>
                </div>
              </div>
            )}

            {filteredSubmissions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-4 text-center text-xs text-[#4B647D]">
                <Users className="mx-auto mb-1.5 h-4 w-4 text-[#4B647D]" aria-hidden="true" />
                Belum ada siswa yang mengumpulkan jawaban untuk filter kuis ini.
              </div>
            ) : (
              <>
                {/* Tampilan Kartu Ringkas untuk HP */}
                <ul className="space-y-2 sm:hidden">
                  {filteredSubmissions.map((sub) => (
                    <li
                      key={`mob-${sub.id}`}
                      className="rounded-xl border border-[#D8E6F3] bg-white p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-bold text-[#0F2942] break-words">
                            {sub.studentName}
                          </p>
                          <p className="text-[11px] text-[#4B647D]">
                            {sub.rombelName} · {sub.quizTitle}
                          </p>
                          {typeof sub.exitAttemptCount === 'number' ? (
                            <p
                              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                sub.exitAttemptCount > 0
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : 'bg-[#F0FDFA] text-[#0F766E]'
                              }`}
                            >
                              {sub.exitAttemptCount > 0
                                ? `Mencoba keluar aplikasi: ${sub.exitAttemptCount}x`
                                : 'Tetap fokus (0x keluar)'}
                            </p>
                          ) : (
                            <p className="text-[10px] text-[#64748B]">
                              Keluar aplikasi: belum tercatat
                            </p>
                          )}
                        </div>
                        <span
                          className={`inline-block shrink-0 rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                            sub.percentage >= 75
                              ? 'bg-[#CCFBF1] text-[#0F766E]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                          }`}
                        >
                          {sub.percentage}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-[#E5EFF8] pt-2 text-[11px] text-[#4B647D] tabular-nums">
                        <span>
                          Benar {sub.correctCount}/{sub.totalQuestions} · Skor {sub.totalScore}/{sub.maxScore}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span>{formatDateTimeLabel(sub.submittedAt)}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubmission(sub.id)}
                            aria-label={`Hapus nilai ${sub.studentName}`}
                            className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Tampilan Tabel untuk Layar Tablet & Desktop */}
                <div className="hidden sm:block overflow-x-auto rounded-xl border border-[#D8E6F3] bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5EFF8] bg-[#F8FBFE] text-[#4B647D]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Siswa &amp; Kelas</th>
                        <th className="px-3 py-2.5 font-semibold">Paket Kuis</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Benar</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Skor</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Nilai</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Waktu</th>
                        <th className="px-2 py-2.5 text-right">
                          <span className="sr-only">Aksi</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EFF8]">
                      {filteredSubmissions.map((sub) => (
                        <tr key={sub.id} className="hover:bg-[#F8FBFE]">
                          <td className="px-3.5 py-2.5 space-y-0.5">
                            <p className="font-bold text-[#0F2942]">{sub.studentName}</p>
                            <p className="text-[11px] text-[#4B647D]">{sub.rombelName}</p>
                            {typeof sub.exitAttemptCount === 'number' ? (
                              <span
                                className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                  sub.exitAttemptCount > 0
                                    ? 'bg-[#FEF3C7] text-[#B45309]'
                                    : 'bg-[#F0FDFA] text-[#0F766E]'
                                }`}
                              >
                                {sub.exitAttemptCount > 0
                                  ? `Mencoba keluar aplikasi: ${sub.exitAttemptCount}x`
                                  : 'Tetap fokus (0x keluar)'}
                              </span>
                            ) : (
                              <span className="block text-[10px] text-[#64748B]">
                                Keluar aplikasi: belum tercatat
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-[#1B4D8E] truncate max-w-[180px]">
                              {sub.quizTitle}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#0F2942]">
                            {sub.correctCount}/{sub.totalQuestions}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#4B647D]">
                            {sub.totalScore}/{sub.maxScore}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 font-mono font-bold tabular-nums ${
                                sub.percentage >= 75
                                  ? 'bg-[#CCFBF1] text-[#0F766E]'
                                  : 'bg-[#FEF3C7] text-[#92400E]'
                              }`}
                            >
                              {sub.percentage}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right text-[11px] text-[#4B647D] whitespace-nowrap">
                            {formatDateTimeLabel(sub.submittedAt)}
                          </td>
                          <td className="px-2 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteSubmission(sub.id)}
                              aria-label={`Hapus nilai ${sub.studentName}`}
                              className="rounded-lg p-1 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
