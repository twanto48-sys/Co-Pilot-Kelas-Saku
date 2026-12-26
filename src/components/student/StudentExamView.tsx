import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  GraduationCap,
  Loader2,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  enterStudentExamApi,
  KelasSakuApiError,
  submitStudentExamApi,
} from '../../services/kelasSakuApi';
import type {
  ExamAssignmentRecord,
  Rombel,
  StudentExamSession,
  StudentExamSubmitResult,
} from '../../types/kelasSaku';
import {
  formatCountdownMmSs,
  getQuizDurationFromQuestions,
  isLowerGradeNoTimeLimit,
} from '../../utils/quizDuration';
import { setAutoUpdateDeferred } from '../../utils/autoUpdate';
import {
  clearExamDraft,
  enqueuePendingSubmission,
  isLikelyNetworkOfflineError,
  loadExamDraft,
  removePendingSubmission,
  saveExamDraft,
} from '../../utils/offlineExamQueue';
import { APP_LOGO_SRC } from '../PWAInstallButton';

interface StudentExamViewProps {
  lockedRombel: Rombel;
  lockedRombelIds?: string[];
  lockedMaterialTitle?: string;
  lockedMaterialSubject?: string;
  lockedAssignments: ExamAssignmentRecord[];
  verifiedStudentName: string;
  completedAssignmentIds?: string[];
  isLoadingLockedAssignments?: boolean;
  onRefreshLockedAssignments?: () => Promise<void> | void;
  onBackToMateri?: () => void;
  onQuizCompleted?: (assignmentId: string) => void;
  onExitToStudentHome?: () => void;
}

export function StudentExamView({
  lockedRombel,
  lockedRombelIds,
  lockedMaterialTitle,
  lockedMaterialSubject,
  lockedAssignments,
  verifiedStudentName,
  completedAssignmentIds = [],
  isLoadingLockedAssignments = false,
  onRefreshLockedAssignments,
  onBackToMateri,
  onQuizCompleted,
  onExitToStudentHome,
}: StudentExamViewProps) {
  const rombelIdsKey =
    lockedRombelIds && lockedRombelIds.length > 0
      ? lockedRombelIds.join('|')
      : lockedRombel.id;

  const assignments = useMemo(() => {
    const allowedSet = new Set(rombelIdsKey.split('|').filter(Boolean));
    return lockedAssignments.filter((a) => allowedSet.has(a.rombelId));
  }, [lockedAssignments, rombelIdsKey]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [isEntering, setIsEntering] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateErrorCode, setGateErrorCode] = useState<string | null>(null);

  const [session, setSession] = useState<StudentExamSession | null>(null);
  const [answersByQuestionId, setAnswersByQuestionId] = useState<
    Record<string, string>
  >({});
  const [confirmIncomplete, setConfirmIncomplete] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitResult, setSubmitResult] =
    useState<StudentExamSubmitResult | null>(null);
  const RESULT_AUTO_RETURN_SECONDS = 20;
  const [returnCountdownSec, setReturnCountdownSec] = useState(
    RESULT_AUTO_RETURN_SECONDS
  );
  const [autoReturnPaused, setAutoReturnPaused] = useState(false);
  const [quizExitCount, setQuizExitCount] = useState(0);
  const lastQuizExitAtRef = useRef(0);
  const wasQuizFullscreenRef = useRef(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [sessionDurationMinutes, setSessionDurationMinutes] = useState<number>(0);
  const [timeExpiredTriggered, setTimeExpiredTriggered] = useState(false);
  const quizDeadlineMsRef = useRef<number | null>(null);
  const autoSubmittedSessionKeyRef = useRef<string | null>(null);
  const resultTopRef = useRef<HTMLElement | null>(null);
  const [offlineQueuedNotice, setOfflineQueuedNotice] = useState<string | null>(
    null
  );

  // Tunda auto-update selama siswa aktif mengerjakan kuis agar jawaban tidak hilang
  useEffect(() => {
    const active = Boolean(session && !submitResult);
    setAutoUpdateDeferred(active);
    return () => {
      setAutoUpdateDeferred(false);
    };
  }, [session, submitResult]);

  useEffect(() => {
    const savedDraft = loadExamDraft(lockedRombel.id, verifiedStudentName);
    if (savedDraft) {
      setSession(savedDraft.session);
      setAnswersByQuestionId(savedDraft.answersByQuestionId);
      setQuizExitCount(savedDraft.quizExitCount);
      const isSavedUnlimited =
        savedDraft.session.durationMinutes === 0 ||
        isLowerGradeNoTimeLimit(
          savedDraft.session.gradeLevel,
          savedDraft.session.rombelName
        );
      quizDeadlineMsRef.current = isSavedUnlimited
        ? null
        : savedDraft.deadlineMs;
      setSubmitResult(null);
      setConfirmIncomplete(false);
      setSubmitError(null);
      setGateError(null);
      setGateErrorCode(null);
      setOfflineQueuedNotice(null);
      setReturnCountdownSec(RESULT_AUTO_RETURN_SECONDS);
      setAutoReturnPaused(false);
      setTimeExpiredTriggered(false);
      autoSubmittedSessionKeyRef.current = null;
      return;
    }

    setSession(null);
    setSubmitResult(null);
    setAnswersByQuestionId({});
    setConfirmIncomplete(false);
    setSubmitError(null);
    setGateError(null);
    setGateErrorCode(null);
    setOfflineQueuedNotice(null);
    setReturnCountdownSec(RESULT_AUTO_RETURN_SECONDS);
    setAutoReturnPaused(false);
    setQuizExitCount(0);
    lastQuizExitAtRef.current = 0;
    setRemainingSeconds(null);
    setSessionDurationMinutes(0);
    setTimeExpiredTriggered(false);
    quizDeadlineMsRef.current = null;
    autoSubmittedSessionKeyRef.current = null;
  }, [lockedRombel.id, verifiedStudentName]);

  // Hitung percobaan keluar aplikasi khusus selama siswa aktif mengerjakan kuis
  useEffect(() => {
    if (!session || submitResult) return;

    wasQuizFullscreenRef.current = Boolean(document.fullscreenElement);

    const recordExitAttempt = () => {
      const now = Date.now();
      if (now - lastQuizExitAtRef.current < 800) return;
      lastQuizExitAtRef.current = now;
      setQuizExitCount((prev) => Math.min(999, prev + 1));
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        recordExitAttempt();
      }
    };

    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      if (active) {
        wasQuizFullscreenRef.current = true;
      } else if (wasQuizFullscreenRef.current) {
        wasQuizFullscreenRef.current = false;
        recordExitAttempt();
      }
    };

    const handlePopState = () => {
      recordExitAttempt();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        ['t', 'n', 'w', 'l'].includes(e.key.toLowerCase())
      ) {
        recordExitAttempt();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [session, submitResult]);

  // Hitung mundur waktu pengerjaan kuis berbasis deadline agar akurat walau tab berpindah
  useEffect(() => {
    if (!session || submitResult) {
      quizDeadlineMsRef.current = null;
      return;
    }

    const isUnlimited =
      session.durationMinutes === 0 ||
      isLowerGradeNoTimeLimit(session.gradeLevel, session.rombelName);

    if (isUnlimited) {
      quizDeadlineMsRef.current = null;
      setSessionDurationMinutes(0);
      setRemainingSeconds(null);
      setTimeExpiredTriggered(false);
      autoSubmittedSessionKeyRef.current = null;
      return;
    }

    const computedMinutes =
      typeof session.durationMinutes === 'number' && session.durationMinutes > 0
        ? session.durationMinutes
        : getQuizDurationFromQuestions(session.questions, {
            gradeLevel: session.gradeLevel,
            rombelName: session.rombelName,
          }).durationMinutes;

    const totalSec = Math.max(60, Math.round(computedMinutes * 60));
    setSessionDurationMinutes(computedMinutes);
    setTimeExpiredTriggered(false);
    autoSubmittedSessionKeyRef.current = null;

    // Gunakan deadline tersimpan jika siswa memulihkan sesi dari mode offline/reload
    const existingDeadline = quizDeadlineMsRef.current;
    const deadlineMs =
      typeof existingDeadline === 'number' && existingDeadline > 0
        ? existingDeadline
        : Date.now() + totalSec * 1000;
    quizDeadlineMsRef.current = deadlineMs;

    const initialRemaining = Math.max(
      0,
      Math.ceil((deadlineMs - Date.now()) / 1000)
    );
    setRemainingSeconds(initialRemaining);
    if (initialRemaining === 0) {
      setTimeExpiredTriggered(true);
    }

    const tick = () => {
      if (quizDeadlineMsRef.current === null) return;
      const nextRemaining = Math.max(
        0,
        Math.ceil((quizDeadlineMsRef.current - Date.now()) / 1000)
      );
      setRemainingSeconds(nextRemaining);
      if (nextRemaining === 0) {
        setTimeExpiredTriggered(true);
      }
    };

    const timer = window.setInterval(tick, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, [session, submitResult]);

  // Simpan otomatis progres jawaban siswa ke perangkat (debounce agar ringan saat mengetik)
  const latestDraftRef = useRef<{
    rombelId: string;
    studentName: string;
    session: StudentExamSession;
    answersByQuestionId: Record<string, string>;
    deadlineMs: number | null;
    quizExitCount: number;
  } | null>(null);

  useEffect(() => {
    if (!session || submitResult) {
      latestDraftRef.current = null;
      return;
    }
    latestDraftRef.current = {
      rombelId: lockedRombel.id,
      studentName: verifiedStudentName,
      session,
      answersByQuestionId,
      deadlineMs: quizDeadlineMsRef.current,
      quizExitCount,
    };
    const saveTimer = window.setTimeout(() => {
      const latest = latestDraftRef.current;
      if (latest) {
        saveExamDraft(latest.rombelId, latest.studentName, {
          session: latest.session,
          answersByQuestionId: latest.answersByQuestionId,
          deadlineMs: latest.deadlineMs,
          quizExitCount: latest.quizExitCount,
        });
      }
    }, 350);
    return () => {
      window.clearTimeout(saveTimer);
    };
  }, [
    lockedRombel.id,
    verifiedStudentName,
    session,
    submitResult,
    answersByQuestionId,
    quizExitCount,
  ]);

  useEffect(() => {
    const flushDraftNow = () => {
      const latest = latestDraftRef.current;
      if (latest) {
        saveExamDraft(latest.rombelId, latest.studentName, {
          session: latest.session,
          answersByQuestionId: latest.answersByQuestionId,
          deadlineMs: latest.deadlineMs,
          quizExitCount: latest.quizExitCount,
        });
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushDraftNow();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushDraftNow);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushDraftNow);
      flushDraftNow();
    };
  }, []);

  useEffect(() => {
    if (assignments.length === 0) {
      setSelectedAssignmentId('');
      return;
    }

    const stillExists = assignments.some(
      (a) => a.assignmentId === selectedAssignmentId
    );
    if (!stillExists) {
      setSelectedAssignmentId(assignments[0].assignmentId);
    }
  }, [assignments, selectedAssignmentId]);

  useEffect(() => {
    if (!submitResult || !onExitToStudentHome || autoReturnPaused) {
      return;
    }
    const timer = window.setInterval(() => {
      setReturnCountdownSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [submitResult, onExitToStudentHome, autoReturnPaused]);

  useEffect(() => {
    if (submitResult && onExitToStudentHome && returnCountdownSec === 0) {
      handleExitToHome();
    }
  }, [submitResult, onExitToStudentHome, returnCountdownSec]);

  // Arahkan layar otomatis ke kartu nilai paling atas saat siswa selesai mengumpulkan kuis
  useEffect(() => {
    if (!submitResult) return;
    const scrollToScore = () => {
      const target = resultTopRef.current;
      if (target) {
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
        target.focus({ preventScroll: true });
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    const rafId = window.requestAnimationFrame(scrollToScore);
    const timeoutId = window.setTimeout(scrollToScore, 80);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
    };
  }, [submitResult]);

  const handleEnterExam = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = verifiedStudentName.trim();

    if (!selectedAssignmentId) {
      setGateError('Pilih paket kuis kelas yang ingin kamu kerjakan.');
      return;
    }
    if (cleanName.length < 2) {
      setGateError('Nama siswa belum terkonfirmasi di kelas ini.');
      return;
    }

    setIsEntering(true);
    setGateError(null);
    setGateErrorCode(null);
    try {
      let nextSession: StudentExamSession;
      try {
        nextSession = await enterStudentExamApi({
          assignmentId: selectedAssignmentId,
          studentName: cleanName,
        });
      } catch (firstErr) {
        if (
          firstErr instanceof KelasSakuApiError &&
          firstErr.code === 'QUESTIONS_NOT_READY'
        ) {
          await new Promise((resolve) => window.setTimeout(resolve, 600));
          nextSession = await enterStudentExamApi({
            assignmentId: selectedAssignmentId,
            studentName: cleanName,
          });
        } else {
          throw firstErr;
        }
      }
      quizDeadlineMsRef.current = null;
      autoSubmittedSessionKeyRef.current = null;
      setOfflineQueuedNotice(null);
      setTimeExpiredTriggered(false);
      setSession(nextSession);
      setAnswersByQuestionId({});
      setConfirmIncomplete(false);
      setSubmitError(null);
      setSubmitResult(null);
      setQuizExitCount(0);
      lastQuizExitAtRef.current = 0;
    } catch (err) {
      if (err instanceof KelasSakuApiError) {
        const lowerMsg = err.message.toLowerCase();
        if (
          err.code === 'ALREADY_SUBMITTED' ||
          err.code === 'CONFLICT' ||
          lowerMsg.includes('sudah mengerjakan') ||
          lowerMsg.includes('sudah mengumpulkan')
        ) {
          onQuizCompleted?.(selectedAssignmentId);
        }
        setGateErrorCode(err.code);
        setGateError(err.message);
      } else {
        setGateErrorCode(null);
        setGateError(
          'Gagal memverifikasi sesi kuis kelas ini. Periksa koneksi lalu coba lagi.'
        );
      }
    } finally {
      setIsEntering(false);
    }
  };

  const handleSetAnswer = (questionId: string, value: string) => {
    setAnswersByQuestionId((prev) => ({
      ...prev,
      [questionId]: value,
    }));
    if (confirmIncomplete) setConfirmIncomplete(false);
    if (submitError) setSubmitError(null);
  };

  const handleSubmitExam = async (forceSubmit = false) => {
    if (!session || isSubmitting) return;

    const unansweredCount = session.questions.filter(
      (q) => !(answersByQuestionId[q.id] || '').trim()
    ).length;

    if (unansweredCount > 0 && !forceSubmit) {
      setConfirmIncomplete(true);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setOfflineQueuedNotice(null);
    setConfirmIncomplete(false);
    const payload = {
      assignmentId: session.assignmentId,
      studentId: session.studentId,
      studentName: session.studentName,
      answers: session.questions.map((q) => ({
        questionId: q.id,
        answer: (answersByQuestionId[q.id] || '').trim(),
      })),
      exitAttemptCount: quizExitCount,
    };
    const queueId = `${session.assignmentId}:${session.studentId}`;

    try {
      const result = await submitStudentExamApi(payload);
      removePendingSubmission(queueId);
      clearExamDraft(lockedRombel.id, verifiedStudentName);
      setOfflineQueuedNotice(null);
      setSubmitResult(result);
      setReturnCountdownSec(RESULT_AUTO_RETURN_SECONDS);
      setAutoReturnPaused(false);
      onQuizCompleted?.(session.assignmentId);
    } catch (err) {
      if (isLikelyNetworkOfflineError(err)) {
        enqueuePendingSubmission({
          ...payload,
          quizTitle: session.quizTitle,
          rombelName: session.rombelName,
        });
        setOfflineQueuedNotice(
          'Sinyal sedang hilang, namun seluruh jawabanmu sudah AMAN tersimpan di perangkat ini. Begitu sinyal kembali, jawaban otomatis dikirim ke guru.'
        );
        return;
      }
      if (err instanceof KelasSakuApiError && err.code === 'ALREADY_SUBMITTED') {
        removePendingSubmission(queueId);
        clearExamDraft(lockedRombel.id, verifiedStudentName);
        onQuizCompleted?.(session.assignmentId);
      }
      setSubmitError(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal mengumpulkan jawaban kuis. Silakan coba kirim ulang.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Kirim otomatis jika sinyal pulih saat siswa masih berada di layar kuis dengan jawaban tertunda
  useEffect(() => {
    if (!session || submitResult || !offlineQueuedNotice) return;
    const handleOnlineRetry = () => {
      if (navigator.onLine !== false && !isSubmitting) {
        void handleSubmitExam(true);
      }
    };
    window.addEventListener('online', handleOnlineRetry);
    return () => {
      window.removeEventListener('online', handleOnlineRetry);
    };
  }, [session, submitResult, offlineQueuedNotice, isSubmitting]);

  useEffect(() => {
    if (!session || submitResult || !timeExpiredTriggered || isSubmitting || offlineQueuedNotice) {
      return;
    }
    const key = `${session.assignmentId}:${session.studentId}`;
    if (autoSubmittedSessionKeyRef.current === key) return;
    autoSubmittedSessionKeyRef.current = key;
    void handleSubmitExam(true);
  }, [session, submitResult, timeExpiredTriggered, isSubmitting, offlineQueuedNotice]);

  const handleResetToGate = () => {
    clearExamDraft(lockedRombel.id, verifiedStudentName);
    setSession(null);
    setSubmitResult(null);
    setAnswersByQuestionId({});
    setConfirmIncomplete(false);
    setSubmitError(null);
    setOfflineQueuedNotice(null);
    setGateError(null);
    setGateErrorCode(null);
    setReturnCountdownSec(RESULT_AUTO_RETURN_SECONDS);
    setAutoReturnPaused(false);
    setQuizExitCount(0);
    lastQuizExitAtRef.current = 0;
    setRemainingSeconds(null);
    setSessionDurationMinutes(0);
    setTimeExpiredTriggered(false);
    quizDeadlineMsRef.current = null;
    autoSubmittedSessionKeyRef.current = null;
    void onRefreshLockedAssignments?.();
  };

  const handleExitToHome = () => {
    clearExamDraft(lockedRombel.id, verifiedStudentName);
    setSession(null);
    setSubmitResult(null);
    setAnswersByQuestionId({});
    setConfirmIncomplete(false);
    setSubmitError(null);
    setGateError(null);
    setGateErrorCode(null);
    setReturnCountdownSec(RESULT_AUTO_RETURN_SECONDS);
    setAutoReturnPaused(false);
    setQuizExitCount(0);
    lastQuizExitAtRef.current = 0;
    setRemainingSeconds(null);
    setSessionDurationMinutes(0);
    setTimeExpiredTriggered(false);
    quizDeadlineMsRef.current = null;
    autoSubmittedSessionKeyRef.current = null;
    onExitToStudentHome?.();
  };

  // STATE 3: Hasil & Pembahasan setelah submit di server
  if (submitResult) {
    const scoreTone =
      submitResult.percentage >= 80
        ? {
            banner:
              'border-[#99F6E4] bg-gradient-to-r from-[#CCFBF1]/70 via-white to-[#E0F2FE]/60',
            badge: 'bg-[#CCFBF1] text-[#0F766E] border-[#99F6E4]',
            label: 'Hebat! Pemahamanmu sudah sangat baik.',
          }
        : submitResult.percentage >= 60
        ? {
            banner:
              'border-[#BAE6FD] bg-gradient-to-r from-[#E0F2FE]/80 via-white to-[#FEF3C7]/45',
            badge: 'bg-[#E0F2FE] text-[#1B4D8E] border-[#BAE6FD]',
            label: 'Bagus! Terus berlatih agar makin mahir.',
          }
        : {
            banner:
              'border-[#FDE68A] bg-gradient-to-r from-[#FEF3C7]/75 via-white to-[#E0F2FE]/45',
            badge: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
            label: 'Tetap semangat! Pelajari pembahasan di bawah bersama gurumu.',
          };

    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <section
          ref={resultTopRef}
          tabIndex={-1}
          aria-label="Hasil nilai kuis siswa"
          className={`scroll-mt-20 overflow-hidden rounded-2xl border p-5 sm:p-6 shadow-xs outline-none ${scoreTone.banner}`}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#CFE2F3] bg-white text-[#0D9488] shadow-xs">
                <Award className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#4B647D]">
                  Hasil Kuis Kelas Terverifikasi
                </p>
                <h2 className="mt-0.5 font-display text-lg sm:text-xl font-bold text-[#0F2942]">
                  {submitResult.quizTitle}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#4B647D]">
                  Siswa:{' '}
                  <strong className="text-[#1B4D8E]">
                    {submitResult.studentName}
                  </strong>{' '}
                  · {submitResult.rombelName}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-auto">
              <div className="rounded-2xl border border-[#CFE2F3] bg-white px-5 py-3 text-center shadow-xs">
                <p className="text-[11px] font-semibold text-[#4B647D]">
                  Nilai Akhir
                </p>
                <p className="font-display text-3xl font-extrabold text-[#1B4D8E] tabular-nums">
                  {submitResult.percentage}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#D8E6F3] pt-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold ${scoreTone.badge}`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Benar {submitResult.correctCount} dari{' '}
                  {submitResult.totalQuestions} soal
                </span>
              </span>
              <span className="inline-flex items-center rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1 font-semibold text-[#0F2942] tabular-nums">
                Skor Bobot: {submitResult.totalScore} / {submitResult.maxScore}
              </span>
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              {onBackToMateri && (
                <button
                  type="button"
                  onClick={onBackToMateri}
                  className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D9488] hover:bg-[#F0FDFA] transition-colors cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kembali ke Materi</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleResetToGate}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-4 py-2 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Daftar Kuis {lockedRombel.name}</span>
              </button>
            </div>
          </div>

          <p className="mt-3 text-xs sm:text-sm font-medium text-[#0F2942]">
            {scoreTone.label}
          </p>

          {onExitToStudentHome && (
            <div className="mt-4 flex flex-col gap-2.5 rounded-xl border border-[#BAE6FD] bg-white/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-medium text-[#0F2942]">
                {autoReturnPaused ? (
                  'Kembali otomatis dijeda agar kamu bisa membaca pembahasan.'
                ) : (
                  <>
                    Silakan lihat skor, jawaban &amp; pembahasanmu. Kembali
                    otomatis ke <strong>Ruang Belajar Siswa</strong> dalam{' '}
                    <strong className="text-[#1B4D8E] tabular-nums">
                      {returnCountdownSec}
                    </strong>{' '}
                    detik.
                  </>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setAutoReturnPaused((p) => !p)}
                  className="min-h-[36px] rounded-lg border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-1.5 text-xs font-semibold text-[#4B647D] hover:text-[#0F2942] cursor-pointer"
                >
                  {autoReturnPaused ? 'Lanjutkan Otomatis' : 'Lihat Pembahasan'}
                </button>
                <button
                  type="button"
                  onClick={handleExitToHome}
                  className="min-h-[36px] rounded-lg bg-[#1B4D8E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163E73] cursor-pointer"
                >
                  Kembali Sekarang
                </button>
              </div>
            </div>
          )}
        </section>

        <section
          aria-label="Pembahasan jawaban kuis"
          className="rounded-2xl border border-[#CFE2F3] bg-white p-5 sm:p-6 space-y-4"
        >
          <h3 className="font-display text-base font-bold text-[#0F2942]">
            Rincian Jawaban &amp; Pembahasan
          </h3>

          <div className="space-y-3">
            {submitResult.results.map((item) => (
              <div
                key={item.questionId}
                className={`rounded-xl border p-4 space-y-2 ${
                  item.isCorrect
                    ? 'border-[#99F6E4] bg-[#F0FDFA]/55'
                    : 'border-[#FDE68A] bg-[#FFFBEB]/55'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-xs sm:text-sm font-bold text-[#0F2942]">
                    Soal {item.number}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                      item.isCorrect
                        ? 'bg-[#CCFBF1] text-[#0F766E]'
                        : 'bg-[#FEF3C7] text-[#B45309]'
                    }`}
                  >
                    {item.isCorrect ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {item.isCorrect ? 'Benar' : 'Kurang Tepat'} (+
                      {item.earnedScore}/{item.maxScore} poin)
                    </span>
                  </span>
                </div>

                <p className="text-sm text-[#0F2942] whitespace-pre-line">
                  {item.question}
                </p>

                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-[#D8E6F3] bg-white px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#4B647D]">
                      Jawabanmu:
                    </span>
                    <span className="font-medium text-[#0F2942]">
                      {item.userAnswer || '(Tidak dijawab)'}
                    </span>
                  </div>
                  <div className="rounded-lg border border-[#99F6E4] bg-white px-3 py-2">
                    <span className="block text-[11px] font-semibold text-[#0F766E]">
                      Kunci Jawaban:
                    </span>
                    <span className="font-semibold text-[#0F2942]">
                      {item.correctAnswer}
                    </span>
                  </div>
                </div>

                {item.explanation && (
                  <p className="rounded-lg bg-white/80 px-3 py-2 text-xs leading-relaxed text-[#4B647D] border border-[#E5EFF8]">
                    <strong className="text-[#1B4D8E]">Pembahasan: </strong>
                    {item.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // STATE 2: Ruang Pengerjaan Kuis (Kunci jawaban tidak ada di client)
  if (session) {
    const answeredCount = session.questions.filter(
      (q) => (answersByQuestionId[q.id] || '').trim().length > 0
    ).length;
    const totalCount = session.questions.length;
    const unansweredCount = totalCount - answeredCount;
    const isUnlimited =
      session.durationMinutes === 0 ||
      isLowerGradeNoTimeLimit(session.gradeLevel, session.rombelName);
    const fallbackDurationMinutes =
      typeof session.durationMinutes === 'number' && session.durationMinutes > 0
        ? session.durationMinutes
        : getQuizDurationFromQuestions(session.questions, {
            gradeLevel: session.gradeLevel,
            rombelName: session.rombelName,
          }).durationMinutes;
    const displayMinutes =
      sessionDurationMinutes > 0 ? sessionDurationMinutes : fallbackDurationMinutes;
    const displayRemaining =
      remainingSeconds !== null ? remainingSeconds : displayMinutes * 60;
    const isUrgent = !isUnlimited && displayRemaining <= 60;

    return (
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Bilah Status Waktu Tetap di Atas Saat Siswa Mengerjakan Kuis */}
        {isUnlimited ? (
          <div
            role="status"
            aria-live="polite"
            aria-label="Kuis tanpa batas waktu untuk Kelas 1 sampai 3"
            className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#99F6E4] bg-[#F0FDFA]/95 px-4 py-2.5 text-[#0F766E] shadow-sm backdrop-blur-sm"
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Tanpa batas waktu (Kelas 1–3)</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] sm:text-xs font-semibold">
              <span className="tabular-nums">
                Terjawab {answeredCount}/{totalCount}
              </span>
            </div>
          </div>
        ) : (
          <div
            role="timer"
            aria-live="polite"
            aria-label={`Sisa waktu mengerjakan kuis ${formatCountdownMmSs(displayRemaining)}`}
            className={`sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 shadow-sm backdrop-blur-sm ${
              timeExpiredTriggered
                ? 'border-[#FCA5A5] bg-[#FEF2F2]/95 text-[#991B1B]'
                : isUrgent
                ? 'border-[#FCD34D] bg-[#FFFBEB]/95 text-[#92400E]'
                : 'border-[#99F6E4] bg-[#F0FDFA]/95 text-[#0F766E]'
            }`}
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                {timeExpiredTriggered
                  ? 'Waktu habis · Mengumpulkan otomatis...'
                  : `Sisa waktu: ${formatCountdownMmSs(displayRemaining)}`}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] sm:text-xs font-semibold">
              <span className="tabular-nums opacity-85">
                Durasi {displayMinutes} menit
              </span>
              <span className="opacity-50">·</span>
              <span className="tabular-nums">
                Terjawab {answeredCount}/{totalCount}
              </span>
            </div>
          </div>
        )}

        <section className="rounded-2xl border border-[#BCE3E0] bg-gradient-to-r from-[#E0F2FE]/75 via-white to-[#F0FDFA] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#0D9488]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sesi Kuis Terverifikasi</span>
                </span>
                {session.singleAttempt && (
                  <>
                    <span>·</span>
                    <span className="text-[#B45309]">Batas 1x Pengerjaan</span>
                  </>
                )}
              </div>
              <h2 className="mt-1 font-display text-lg sm:text-xl font-bold text-[#0F2942]">
                {session.quizTitle}
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4B647D]">
                Siswa:{' '}
                <strong className="text-[#1B4D8E]">
                  {session.studentName}
                </strong>{' '}
                · {session.rombelName} ({session.subject} · {session.gradeLevel}
                )
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] tabular-nums">
                Terjawab {answeredCount}/{totalCount} · Total{' '}
                {session.totalMaxScore} poin
              </span>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleResetToGate}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-semibold text-[#4B647D] hover:text-[#0F2942] hover:bg-[#F8FBFE] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </section>

        <div className="space-y-4">
          {session.questions.map((q) => {
            const currentAnswer = answersByQuestionId[q.id] || '';
            const isPg = q.type === 'Pilihan Ganda' && q.options.length > 0;

            return (
              <article
                key={q.id}
                className="rounded-2xl border border-[#CFE2F3] bg-white p-3.5 sm:p-5 space-y-3 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg bg-[#E0F2FE] px-2 text-xs font-bold text-[#1B4D8E]">
                      {q.number}
                    </span>
                    <span className="text-xs font-semibold text-[#4B647D]">
                      {q.type} · {q.difficulty}
                    </span>
                  </div>
                  <span className="rounded-lg border border-[#D8E6F3] bg-[#F8FBFE] px-2.5 py-0.5 text-[11px] sm:text-xs font-semibold text-[#0D9488] tabular-nums">
                    {q.scoreWeight} poin
                  </span>
                </div>

                <p className="text-[14px] sm:text-base font-medium leading-relaxed text-[#0F2942] whitespace-pre-line break-words">
                  {q.question}
                </p>

                {isPg ? (
                  <div className="grid grid-cols-1 gap-2 pt-0.5">
                    {q.options.map((opt, optIdx) => {
                      const isSelected = currentAnswer === opt;
                      return (
                        <label
                          key={`${q.id}-opt-${optIdx}`}
                          className={`flex min-h-[50px] items-center gap-3 rounded-xl border px-3 py-2.5 text-[13px] sm:text-sm transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[#0D9488] bg-[#F0FDFA] text-[#0F2942] font-semibold'
                              : 'border-[#D8E6F3] bg-[#F8FBFE] text-[#1E3A5F] hover:border-[#0284C7]/60 hover:bg-white'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`question-${q.id}`}
                            value={opt}
                            checked={isSelected}
                            disabled={isSubmitting || timeExpiredTriggered}
                            onChange={() => handleSetAnswer(q.id, opt)}
                            className="h-4 w-4 accent-[#0D9488] shrink-0"
                          />
                          <span className="leading-snug">{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor={`short-answer-${q.id}`}
                      className="block text-xs font-semibold text-[#4B647D]"
                    >
                      Jawaban Singkat
                    </label>
                    <input
                      id={`short-answer-${q.id}`}
                      type="text"
                      value={currentAnswer}
                      disabled={isSubmitting || timeExpiredTriggered}
                      onChange={(e) => handleSetAnswer(q.id, e.target.value)}
                      placeholder="Ketik jawaban singkatmu di sini..."
                      className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3.5 py-2 text-sm text-[#0F2942] placeholder:text-[#64748B] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>

        <section className="rounded-2xl border border-[#CFE2F3] bg-white p-5 space-y-3">
          {offlineQueuedNotice && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-4 py-3 text-xs sm:text-sm font-medium text-[#0F766E] space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="h-4 w-4 shrink-0 mt-0.5 text-[#0D9488]"
                  aria-hidden="true"
                />
                <span>{offlineQueuedNotice}</span>
              </div>
              <div className="pl-6">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleSubmitExam(true)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#5EEAD4] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1] cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kirim Ulang Sekarang</span>
                </button>
              </div>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs sm:text-sm text-[#92400E]"
            >
              <AlertCircle
                className="h-4 w-4 shrink-0 mt-0.5 text-[#B45309]"
                aria-hidden="true"
              />
              <span>{submitError}</span>
            </div>
          )}

          {confirmIncomplete && (
            <div
              role="status"
              className="flex flex-col gap-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="text-xs sm:text-sm text-[#92400E]">
                Masih ada <strong>{unansweredCount} soal</strong> yang belum
                kamu isi. Tetap kumpulkan jawaban sekarang?
              </p>
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmIncomplete(false)}
                  className="min-h-[42px] rounded-xl border border-[#FDE68A] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#78350F] hover:bg-[#FEF3C7]/40 cursor-pointer"
                >
                  Periksa Lagi
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleSubmitExam(true)}
                  className="min-h-[42px] rounded-xl bg-[#B45309] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#92400E] cursor-pointer"
                >
                  Ya, Kumpulkan
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#4B647D]">
              Pastikan semua jawaban sudah diperiksa. Penilaian dilakukan
              otomatis saat kamu menekan kumpulkan.
            </p>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleSubmitExam(false)}
              className="inline-flex min-h-[48px] w-full sm:w-auto shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-6 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[#0F766E] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Menilai Jawaban...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Kumpulkan Jawaban &amp; Lihat Nilai</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // STATE 1: Pilihan Kuis Aktif Khusus Kelas Ini (Terikat pada paket kelas guru)
  return (
    <section
      aria-label={`Kuis kelas ${lockedRombel.name}`}
      className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[#CFE2F3] bg-white shadow-xs"
    >
      <div className="flex flex-col gap-3 border-b border-[#D8E6F3] bg-gradient-to-r from-[#E0F2FE]/80 via-[#F8FBFE] to-[#FEF3C7]/65 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-4">
          <img
            src={APP_LOGO_SRC}
            alt="Logo Co-Pilot Kelas Saku"
            referrerPolicy="no-referrer"
            className="h-12 w-12 shrink-0 rounded-2xl border border-[#BAE6FD] object-contain bg-white p-1 shadow-xs"
          />
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1B4D8E]">
              <Lock className="h-3.5 w-3.5 text-[#0D9488]" aria-hidden="true" />
              <span>Paket Kuis {lockedRombel.name}</span>
            </div>
            <h2 className="mt-0.5 font-display text-lg font-bold text-[#0F2942]">
              Kerjakan Kuis Kelas
            </h2>
            <p className="mt-0.5 text-xs text-[#4B647D]">
              Guru: <strong className="text-[#0F2942]">{lockedRombel.teacherName}</strong> ·{' '}
              <strong className="text-[#1B4D8E]">
                {lockedMaterialSubject || lockedRombel.subject}
              </strong>
              {lockedMaterialTitle ? ` · ${lockedMaterialTitle}` : ''}
            </p>
          </div>
        </div>

        {onBackToMateri && (
          <button
            type="button"
            onClick={onBackToMateri}
            className="inline-flex min-h-[38px] self-start sm:self-auto items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 transition-colors cursor-pointer shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lihat Materi Kelas</span>
          </button>
        )}
      </div>

      <form onSubmit={handleEnterExam} className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-[#0F2942]">
            <UserCheck className="h-4 w-4 text-[#0D9488]" aria-hidden="true" />
            <span>
              Siswa terkonfirmasi:{' '}
              <strong className="text-[#1B4D8E]">{verifiedStudentName}</strong>
            </span>
          </div>
          <span className="font-semibold text-[#0F766E]">
            {lockedRombel.name}
          </span>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-[#0F2942]">
              <BookOpenCheck
                className="h-3.5 w-3.5 text-[#1B4D8E]"
                aria-hidden="true"
              />
              <span>Daftar Kuis Aktif di {lockedRombel.name}</span>
            </span>
            {onRefreshLockedAssignments && (
              <button
                type="button"
                disabled={isLoadingLockedAssignments}
                onClick={() => void onRefreshLockedAssignments()}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#CFE2F3] bg-[#F8FBFE] px-2.5 py-1 text-[11px] font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isLoadingLockedAssignments ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Muat Ulang</span>
              </button>
            )}
          </div>

          {isLoadingLockedAssignments && assignments.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] px-4 py-4 text-xs text-[#4B647D]">
              <Loader2
                className="h-4 w-4 animate-spin text-[#0D9488]"
                aria-hidden="true"
              />
              <span>Memuat kuis aktif untuk {lockedRombel.name}...</span>
            </div>
          ) : assignments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] px-4 py-5 text-center space-y-3">
              <p className="text-xs sm:text-sm text-[#4B647D]">
                Belum ada kuis aktif dari guru untuk materi{' '}
                <strong className="text-[#0F2942]">
                  {lockedMaterialTitle
                    ? `${lockedMaterialSubject || lockedRombel.subject} — ${lockedMaterialTitle}`
                    : `${lockedMaterialSubject || lockedRombel.subject} (${lockedRombel.name})`}
                </strong>{' '}
                saat ini.
              </p>
              {onBackToMateri && (
                <button
                  type="button"
                  onClick={onBackToMateri}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-4 py-2 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/50 cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kembali ke Materi &amp; Tanya Jawab</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {assignments.map((item) => {
                const isSelected = selectedAssignmentId === item.assignmentId;
                return (
                  <button
                    key={item.assignmentId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedAssignmentId(item.assignmentId);
                      if (gateError) setGateError(null);
                    }}
                    className={`flex w-full items-start justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#0D9488] bg-[#F0FDFA] shadow-xs'
                        : 'border-[#D8E6F3] bg-[#F8FBFE] hover:border-[#0284C7]/60 hover:bg-white'
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div
                        className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                          isSelected
                            ? 'border-[#99F6E4] bg-white text-[#0D9488]'
                            : 'border-[#BAE6FD] bg-[#E0F2FE] text-[#1B4D8E]'
                        }`}
                      >
                        <GraduationCap
                          className="h-4 w-4"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-bold text-[#0F2942]">
                            {item.quizTitle}
                          </span>
                          {completedAssignmentIds.includes(item.assignmentId) && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Selesai
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#4B647D]">
                          {item.subject} · {item.gradeLevel} ·{' '}
                          {item.questionCount} soal · Total {item.totalMaxScore}{' '}
                          poin ·{' '}
                          {item.singleAttempt
                            ? 'Batas 1x pengerjaan'
                            : 'Boleh ulang'}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 pt-1">
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full border ${
                          isSelected
                            ? 'border-[#0D9488] bg-[#0D9488] text-white'
                            : 'border-[#BFD7ED] bg-white'
                        }`}
                      >
                        {isSelected && (
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {gateError && (
          <div
            role="alert"
            className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs sm:text-sm font-medium text-[#991B1B] space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]"
                aria-hidden="true"
              />
              <span>{gateError}</span>
            </div>
            {gateErrorCode === 'QUESTIONS_NOT_READY' && onRefreshLockedAssignments && (
              <div className="pl-6">
                <button
                  type="button"
                  onClick={() => {
                    setGateError(null);
                    setGateErrorCode(null);
                    void onRefreshLockedAssignments();
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Muat Ulang Daftar Kuis</span>
                </button>
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={isEntering || assignments.length === 0}
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-[#0F766E] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {isEntering ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Menyiapkan Soal Kuis...</span>
            </>
          ) : (
            <>
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              <span>Mulai Kerjakan Kuis</span>
            </>
          )}
        </button>

        <div className="rounded-xl border border-[#E5EFF8] bg-[#F8FBFE] px-4 py-3 text-xs text-[#4B647D] flex items-start gap-2">
          <ShieldCheck
            className="h-4 w-4 shrink-0 mt-0.5 text-[#0D9488]"
            aria-hidden="true"
          />
          <span>
            Kuis ini merupakan satu paket dengan materi dari guru kelas{' '}
            <strong>{lockedRombel.name}</strong>. Nilai dihitung otomatis saat
            jawaban dikumpulkan.
          </span>
        </div>
      </form>
    </section>
  );
}
