import { useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  Check,
  Code2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FilePlus2,
  GraduationCap,
  ListChecks,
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
import { auth } from '../../firebase';
import {
  deleteExamSubmission,
  deleteQuizFromBank,
  listExamAssignments,
  listExamSubmissions,
  listQuizzes,
  saveQuizToBank,
} from '../../services/accessService';
import {
  createExamAssignmentApi,
  deleteExamAssignmentApi,
  generateStructuredQuiz,
  KelasSakuApiError,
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
}

type QuizSubTab = 'editor' | 'assignments';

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

export function QuizTokenManager({
  materi,
  activeUserUid,
  activeTeacherName,
  isInisiator,
  visibleRombels,
}: QuizTokenManagerProps) {
  const [subTab, setSubTab] = useState<QuizSubTab>('editor');

  // AI generator controls
  const [quizType, setQuizType] = useState<QuizQuestionType>('Pilihan Ganda');
  const [totalQuestions, setTotalQuestions] = useState<number>(3);
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState(false);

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

  // Feedback alerts
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizNotice, setQuizNotice] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignNotice, setAssignNotice] = useState<string | null>(null);

  const loadTeacherExamData = async () => {
    if (!activeUserUid) return;
    setIsLoadingBank(true);
    try {
      const [quizzes, publishedList, subs] = await Promise.all([
        listQuizzes(activeUserUid, isInisiator),
        listExamAssignments(activeUserUid, isInisiator),
        listExamSubmissions(activeUserUid, isInisiator),
      ]);
      setSavedQuizzes(quizzes);
      setAssignments(publishedList);
      setSubmissions(subs);

      if (quizzes.length > 0 && !selectedQuizIdForAssign) {
        setSelectedQuizIdForAssign(quizzes[0].id);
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
    if (visibleRombels.length > 0 && !selectedRombelIdForAssign) {
      setSelectedRombelIdForAssign(visibleRombels[0].id);
    }
  }, [visibleRombels, selectedRombelIdForAssign]);

  const totalDraftMaxScore = draftQuestions.reduce(
    (sum, q) => sum + (Number.isFinite(q.scoreWeight) ? q.scoreWeight : 0),
    0
  );

  const handleRunQuizGeneration = async () => {
    setIsGeneratingQuiz(true);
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
      });

      const defaultWeight = result.questions.length === 10 ? 10 : 20;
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
      setQuizError(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal menghasilkan kuis terstruktur.'
      );
    } finally {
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
      setQuizNotice(
        `Bank soal "${cleanTitle}" berhasil disimpan (${draftQuestions.length} soal · Skor Maks ${totalDraftMaxScore}).`
      );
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
    setQuizError(null);
    setQuizNotice(null);
    try {
      await deleteQuizFromBank(quiz.id);
      if (editingQuizId === quiz.id) {
        setEditingQuizId(undefined);
      }
      setSavedQuizzes((prev) => {
        const remaining = prev.filter((item) => item.id !== quiz.id);
        if (selectedQuizIdForAssign === quiz.id) {
          setSelectedQuizIdForAssign(remaining[0]?.id || '');
        }
        return remaining;
      });
      setQuizNotice(`Bank soal "${quiz.title}" dihapus.`);
    } catch {
      setQuizError('Gagal menghapus bank soal.');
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

    const idToken = await getIdTokenOrError();
    if (!idToken) return;

    setAssignBusy(true);
    try {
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
        updatedAt: { seconds: Math.floor(Date.now() / 1000) },
      };
      setAssignments((prev) => [
        createdAssignment,
        ...prev.filter((a) => a.assignmentId !== createdAssignment.assignmentId),
      ]);
      setAssignNotice(
        `Kuis berhasil diterbitkan untuk ${rombelLabel} (validasi nama resmi otomatis aktif).`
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

  const handleSyncAssignmentFromQuiz = async (item: ExamAssignmentRecord) => {
    const idToken = await getIdTokenOrError();
    if (!idToken) return;
    setAssignBusy(true);
    setAssignError(null);
    setAssignNotice(null);
    try {
      await updateExamAssignmentApi(idToken, item.assignmentId, {
        syncFromQuiz: true,
      });
      const matchedQuiz = savedQuizzes.find((q) => q.id === item.quizId);
      if (matchedQuiz) {
        setAssignments((prev) =>
          prev.map((a) =>
            a.assignmentId === item.assignmentId
              ? {
                  ...a,
                  quizTitle: matchedQuiz.title,
                  subject: matchedQuiz.subject,
                  gradeLevel: matchedQuiz.gradeLevel,
                  questionCount: matchedQuiz.questions.length,
                  totalMaxScore: matchedQuiz.totalMaxScore,
                }
              : a
          )
        );
      }
      setAssignNotice(
        `Soal & kunci jawaban "${matchedQuiz?.title || item.quizTitle}" untuk ${item.rombelName} disinkronkan ulang.`
      );
    } catch (err) {
      setAssignError(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal menyinkronkan soal dari Bank Soal.'
      );
    } finally {
      setAssignBusy(false);
    }
  };

  const handleDeleteAssignment = async (item: ExamAssignmentRecord) => {
    const idToken = await getIdTokenOrError();
    if (!idToken) return;
    setAssignBusy(true);
    setAssignError(null);
    setAssignNotice(null);
    try {
      await deleteExamAssignmentApi(idToken, item.assignmentId);
      setAssignments((prev) =>
        prev.filter((a) => a.assignmentId !== item.assignmentId)
      );
      setAssignNotice(`Kuis "${item.quizTitle}" untuk ${item.rombelName} berhasil dihapus.`);
    } catch (err) {
      setAssignError(
        err instanceof KelasSakuApiError ? err.message : 'Gagal menghapus kuis kelas.'
      );
    } finally {
      setAssignBusy(false);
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
    const header = 'Nama Siswa,Kelas,Judul Kuis,Benar,Total Soal,Skor,Skor Maks,Nilai (0-100)';
    const rows = filteredSubmissions.map((s) =>
      [
        `"${s.studentName.replace(/"/g, '""')}"`,
        `"${s.rombelName.replace(/"/g, '""')}"`,
        `"${s.quizTitle.replace(/"/g, '""')}"`,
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
      {/* Sub-Navigasi Pembuat Kuis, Bank Soal & Terbitkan ke Kelas */}
      <div className="flex flex-col gap-2 rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] p-1.5 sm:p-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('editor')}
            className={`inline-flex min-w-0 min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'editor'
                ? 'bg-[#4338CA] text-white'
                : 'text-[#4B647D] hover:bg-white hover:text-[#0F2942]'
            }`}
          >
            <FilePlus2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate sm:hidden">Bank Soal ({savedQuizzes.length})</span>
            <span className="hidden sm:inline">Susun &amp; Bank Soal ({savedQuizzes.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('assignments')}
            className={`inline-flex min-w-0 min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'assignments'
                ? 'bg-[#0D9488] text-white'
                : 'text-[#4B647D] hover:bg-white hover:text-[#0F2942]'
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate sm:hidden">Kuis &amp; Nilai ({assignments.length})</span>
            <span className="hidden sm:inline">Kuis Kelas &amp; Rekap Nilai ({assignments.length})</span>
          </button>
        </div>

        {isLoadingBank && (
          <span className="inline-flex items-center gap-1.5 px-2 text-xs text-[#4B647D]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4338CA]" aria-hidden="true" />
            <span>Menyinkronkan bank soal...</span>
          </span>
        )}
      </div>

      {subTab === 'editor' ? (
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
                  onChange={(e) => setQuizType(e.target.value as QuizQuestionType)}
                  className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2.5 text-sm font-semibold text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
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
                  onChange={(e) => setTotalQuestions(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2.5 text-sm font-semibold text-[#0F2942] tabular-nums focus:border-[#1B4D8E] focus:outline-none"
                >
                  <option value={3}>3 soal (1 Mudah · 1 Sedang · 1 Tantangan)</option>
                  <option value={6}>6 soal (2 Mudah · 2 Sedang · 2 Tantangan)</option>
                  <option value={10}>10 soal (3 Mudah · 4 Sedang · 3 Tantangan)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isGeneratingQuiz}
                onClick={handleRunQuizGeneration}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1B4D8E] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#163E73] disabled:opacity-50 cursor-pointer transition-colors"
              >
                {isGeneratingQuiz ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Menyusun Soal AI...</span>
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
                onClick={handleStartManualQuiz}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#0D9488] bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#0F766E] hover:bg-[#F0FDFA] cursor-pointer transition-colors"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Susun Soal Manual Baru</span>
              </button>
            </div>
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
            <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-3.5 text-xs font-medium text-[#0F766E]">
              {quizNotice}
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

          {/* Daftar Bank Soal Tersimpan */}
          <div className="space-y-3 border-t border-[#D8E6F3] pt-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F2942]">
                  Bank Soal Tersimpan ({savedQuizzes.length})
                </h3>
                <p className="text-xs text-[#4B647D]">
                  Kunci jawaban tersimpan aman dan tidak pernah dikirim ke siswa sebelum submit.
                </p>
              </div>
            </div>

            {savedQuizzes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-4 text-xs text-[#4B647D]">
                Belum ada bank soal tersimpan. Buat soal dari materi atau susun soal manual di atas lalu
                klik <strong>Simpan ke Bank Soal</strong>.
              </p>
            ) : (
              <div className="space-y-2.5">
                {savedQuizzes.map((quiz) => (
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
                      </div>
                      <p className="mt-0.5 text-xs text-[#4B647D] tabular-nums">
                        {quiz.subject} · {quiz.gradeLevel} · {quiz.questions.length} soal · Skor Maks{' '}
                        <strong>{quiz.totalMaxScore}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadQuizToEditor(quiz)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/50 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedQuizIdForAssign(quiz.id);
                          setSubTab('assignments');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F766E] cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Terbitkan ke Kelas</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteSavedQuiz(quiz)}
                        aria-label={`Hapus ${quiz.title}`}
                        className="rounded-lg p-1.5 text-[#64748B] hover:bg-white hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Form Penerbitan Kuis ke Kelas (Tanpa Kode Token) */}
          <form
            onSubmit={handlePublishAssignment}
            className="space-y-3 rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] p-4"
          >
            <div>
              <h3 className="font-display text-sm font-bold text-[#0F2942]">
                Terbitkan Kuis ke Kelas / Rombel
              </h3>
              <p className="text-xs text-[#4B647D]">
                Siswa masuk langsung memilih kelasnya dan mengetik nama lengkap sesuai daftar
                siswa resmi (whitelist) rombel tanpa perlu kode token.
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
                  {savedQuizzes.length === 0 ? (
                    <option value="">Belum ada Bank Soal tersimpan</option>
                  ) : (
                    savedQuizzes.map((q) => (
                      <option key={q.id} value={q.id}>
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
                    visibleRombels.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.students.length} siswa terdaftar)
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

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

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={assignBusy || savedQuizzes.length === 0 || visibleRombels.length === 0}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#4338CA] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#3730A3] disabled:opacity-50 cursor-pointer transition-colors"
              >
                {assignBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Terbitkan Kuis ke Kelas</span>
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
            <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-3.5 text-xs font-medium text-[#0F766E]">
              {assignNotice}
            </div>
          )}

          {/* Daftar Kuis Kelas Aktif & Nonaktif */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#0F2942]">
                Daftar Kuis per Kelas ({assignments.length})
              </h3>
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
              <p className="rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-4 text-xs text-[#4B647D]">
                Belum ada kuis yang diterbitkan ke kelas. Pilih Bank Soal dan Rombel di atas lalu
                klik <strong>Terbitkan Kuis ke Kelas</strong>.
              </p>
            ) : (
              <div className="space-y-3">
                {assignments.map((item) => (
                  <div
                    key={item.assignmentId}
                    className={`rounded-xl border p-4 space-y-3 ${
                      item.active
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
                        </div>

                        <p className="mt-1.5 text-xs sm:text-sm font-bold text-[#0F2942]">
                          {item.quizTitle}
                        </p>
                        <p className="text-xs text-[#4B647D] tabular-nums">
                          {item.subject} · {item.gradeLevel} · {item.questionCount} soal · Skor
                          Maks {item.totalMaxScore}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={assignBusy}
                          onClick={() => handleToggleAssignmentActive(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#E0F2FE]/50 disabled:opacity-50 cursor-pointer"
                        >
                          <Power className="h-3.5 w-3.5 text-[#0D9488]" aria-hidden="true" />
                          <span>{item.active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={assignBusy}
                          onClick={() => handleToggleSingleAttempt(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4B647D] hover:text-[#0F2942] disabled:opacity-50 cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{item.singleAttempt ? 'Mode 1x' : 'Multi'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={assignBusy}
                          onClick={() => handleSyncAssignmentFromQuiz(item)}
                          title="Sinkronkan perubahan soal/bobot terbaru dari Bank Soal"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4B647D] hover:text-[#1B4D8E] disabled:opacity-50 cursor-pointer"
                        >
                          <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Sinkron</span>
                        </button>

                        <button
                          type="button"
                          disabled={assignBusy}
                          onClick={() => handleDeleteAssignment(item)}
                          aria-label={`Hapus ${item.quizTitle} untuk ${item.rombelName}`}
                          className="rounded-lg p-1.5 text-[#64748B] hover:bg-white hover:text-[#DC2626] disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Rekap Nilai Siswa */}
          <div className="space-y-3 border-t border-[#D8E6F3] pt-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#0D9488]" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-[#0F2942]">
                  Rekap Nilai Siswa ({filteredSubmissions.length})
                </h3>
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
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0F2942] break-words">
                            {sub.studentName}
                          </p>
                          <p className="text-[11px] text-[#4B647D]">
                            {sub.rombelName} · {sub.quizTitle}
                          </p>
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
                          <td className="px-3.5 py-2.5">
                            <p className="font-bold text-[#0F2942]">{sub.studentName}</p>
                            <p className="text-[11px] text-[#4B647D]">{sub.rombelName}</p>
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
