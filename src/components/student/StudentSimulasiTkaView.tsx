import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  Flag,
  GraduationCap,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  LogOut,
  Maximize2,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  clearTkaDraft,
  hasStudentCompletedTkaPackage,
  loadTkaDraft,
  saveTkaDraft,
  submitTkaSubmission,
  verifyStudentTkaAccess,
} from '../../services/simulasiTkaService';
import type {
  TkaExamDraft,
  TkaPackage,
  TkaQuestion,
  TkaSubmission,
} from '../../types/kelasSaku';
import { MascotHeadBlinking } from '../MascotHeadBlinking';
import {
  buildQuestionOrder,
  buildTkaSubmissionId,
  computeTkaSubmission,
  formatDurationCompact,
  isValidTkaPinFormat,
  normalizeTkaStudentName,
} from '../../utils/tkaAccess';

interface StudentSimulasiTkaViewProps {
  onBackToHome?: () => void;
  onActiveExamChange?: (active: boolean) => void;
}

function getQuestionTypeLabel(tipe: TkaQuestion['tipe']): string {
  switch (tipe) {
    case 'pg_kompleks':
      return 'Pilihan Ganda Kompleks';
    case 'benar_salah':
      return 'Benar / Salah';
    case 'isian_singkat':
      return 'Isian Singkat';
    default:
      return 'Pilihan Ganda';
  }
}

function extractOptionLetter(opt: string, fallbackIndex: number): string {
  const m = (opt || '').trim().match(/^([A-D])(?:\s*[.):\-]|\s*$)/i);
  if (m) return m[1].toUpperCase();
  return String.fromCharCode(65 + fallbackIndex);
}

export function StudentSimulasiTkaView({
  onBackToHome,
  onActiveExamChange,
}: StudentSimulasiTkaViewProps) {
  // Gerbang Akses Siswa
  const [nameInput, setNameInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [verifiedName, setVerifiedName] = useState('');
  const [accessiblePackages, setAccessiblePackages] = useState<TkaPackage[]>([]);
  const [completedPackageIds, setCompletedPackageIds] = useState<Set<string>>(
    () => new Set()
  );
  const [startingPkgId, setStartingPkgId] = useState<string | null>(null);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  // Sesi Pengerjaan Aktif
  const [activePackage, setActivePackage] = useState<TkaPackage | null>(null);
  const [draft, setDraft] = useState<TkaExamDraft | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [showNavDrawer, setShowNavDrawer] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<TkaSubmission | null>(null);
  const [focusOverlayVisible, setFocusOverlayVisible] = useState(false);
  const [focusLeaveCount, setFocusLeaveCount] = useState(0);
  const [isFullscreenActive, setIsFullscreenActive] = useState(false);

  const resultTopRef = useRef<HTMLElement | null>(null);
  const autoSubmittedRef = useRef<string | null>(null);
  const latestDraftRef = useRef<TkaExamDraft | null>(null);
  const wasFullscreenEnteredRef = useRef(false);
  const isExamFocusLocked = Boolean(activePackage && draft && !submitResult);

  const requestFocusFullscreen = () => {
    try {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!document.fullscreenElement) {
        if (typeof el.requestFullscreen === 'function') {
          void Promise.resolve(el.requestFullscreen()).catch(() => {});
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          void Promise.resolve(el.webkitRequestFullscreen()).catch(() => {});
        }
      }
    } catch {
      // Abaikan jika browser/iframe membatasi fullscreen
    }
  };

  const exitFocusFullscreen = () => {
    wasFullscreenEnteredRef.current = false;
    try {
      const doc = document as Document & {
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      if (document.fullscreenElement) {
        if (typeof doc.exitFullscreen === 'function') {
          void Promise.resolve(doc.exitFullscreen()).catch(() => {});
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          void Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
        }
      }
    } catch {
      // Abaikan jika browser tidak mendukung exitFullscreen
    }
  };

  // Beri tahu parent jika sedang aktif mengerjakan ujian
  useEffect(() => {
    onActiveExamChange?.(isExamFocusLocked);
    return () => {
      onActiveExamChange?.(false);
    };
  }, [isExamFocusLocked, onActiveExamChange]);

  // Penjaga Mode Fokus Ketat selama siswa sedang mengerjakan Simulasi Ujian & TKA
  useEffect(() => {
    if (!isExamFocusLocked) {
      setFocusOverlayVisible(false);
      setIsFullscreenActive(false);
      return;
    }

    const triggerFocusWarning = () => {
      setFocusLeaveCount((c) => c + 1);
      setFocusOverlayVisible(true);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerFocusWarning();
      }
    };

    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreenActive(active);
      if (active) {
        wasFullscreenEnteredRef.current = true;
      } else if (wasFullscreenEnteredRef.current) {
        triggerFocusWarning();
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue =
        'Ujian Simulasi & TKA masih berlangsung. Kumpulkan jawaban sebelum keluar.';
      return e.returnValue;
    };

    const handlePopState = () => {
      window.history.pushState({ tkaFocusGuard: true }, '', window.location.href);
      triggerFocusWarning();
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ['t', 'n', 'w', 'l'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        triggerFocusWarning();
      }
    };

    window.history.pushState({ tkaFocusGuard: true }, '', window.location.href);
    setIsFullscreenActive(Boolean(document.fullscreenElement));
    if (document.fullscreenElement) {
      wasFullscreenEnteredRef.current = true;
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopState);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExamFocusLocked]);

  // Auto-scroll ke bagian atas kartu nilai ketika selesai mengumpulkan
  useEffect(() => {
    if (!submitResult) return;
    const scrollToTop = () => {
      if (resultTopRef.current) {
        resultTopRef.current.scrollIntoView({ behavior: 'auto', block: 'start' });
        resultTopRef.current.focus({ preventScroll: true });
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    const rafId = window.requestAnimationFrame(scrollToTop);
    const tId = window.setTimeout(scrollToTop, 80);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(tId);
    };
  }, [submitResult]);

  // Auto-save draf ujian (debounce 200ms + flush saat halaman ditutup/berpindah)
  useEffect(() => {
    if (!draft || submitResult) {
      latestDraftRef.current = null;
      return;
    }
    latestDraftRef.current = draft;
    const timer = window.setTimeout(() => {
      if (latestDraftRef.current) {
        saveTkaDraft(latestDraftRef.current);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [draft, submitResult]);

  useEffect(() => {
    const flushNow = () => {
      if (latestDraftRef.current) {
        saveTkaDraft(latestDraftRef.current);
      }
    };
    const handleVis = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    document.addEventListener('visibilitychange', handleVis);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', handleVis);
      window.removeEventListener('pagehide', flushNow);
      flushNow();
    };
  }, []);

  // Timer berbasis timestamp (startTime & endTime tersimpan -> tidak reset saat refresh/HP mati!)
  useEffect(() => {
    if (!activePackage || !draft || submitResult) return;

    const tick = () => {
      const rem = Math.max(0, Math.ceil((draft.endTimeMs - Date.now()) / 1000));
      setRemainingSeconds(rem);
      if (rem === 0) {
        const key = `${draft.packageId}:${draft.studentName}:${draft.startTimeMs}`;
        if (autoSubmittedRef.current !== key) {
          autoSubmittedRef.current = key;
          void finalizeSubmission('waktu_habis');
        }
      }
    };

    tick();
    const interval = window.setInterval(tick, 500);
    return () => window.clearInterval(interval);
  }, [activePackage, draft?.packageId, draft?.startTimeMs, draft?.endTimeMs, submitResult]);

  const orderedQuestions = useMemo(() => {
    if (!activePackage || !draft) return [];
    const byId = new Map(activePackage.questions.map((q) => [q.id, q]));
    const ordered: TkaQuestion[] = [];
    for (const id of draft.questionOrder) {
      const q = byId.get(id);
      if (q) ordered.push(q);
    }
    if (ordered.length === 0) return activePackage.questions;
    return ordered;
  }, [activePackage, draft]);

  const handleGateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = normalizeTkaStudentName(nameInput);
    const cleanPin = pinInput.trim();

    if (cleanName.length < 2) {
      setGateError('Masukkan Nama Lengkapmu minimal 2 huruf.');
      return;
    }
    if (!isValidTkaPinFormat(cleanPin)) {
      setGateError('PIN Akses harus berupa 4 sampai 6 digit angka.');
      return;
    }

    setGateBusy(true);
    setGateError(null);
    try {
      const result = await verifyStudentTkaAccess(cleanName, cleanPin);
      if (result.totalActivePackages === 0) {
        setGateError(
          'Saat ini belum ada paket Simulasi Ujian atau TKA Kelas 6 yang berstatus Aktif. Tunggu jadwal dari gurumu.'
        );
        return;
      }
      if (result.matchedPackages.length === 0) {
        setGateError(
          'Nama Lengkap atau PIN tidak sesuai dengan paket Simulasi Ujian & TKA yang sedang aktif. Periksa kembali ejaan nama dan PIN dari guru.'
        );
        return;
      }
      setVerifiedName(result.cleanName);
      setAccessiblePackages(result.matchedPackages);
      setCompletedPackageIds(new Set(result.completedPackageIds));
      setSubmitResult(null);
      setActivePackage(null);
      setDraft(null);
    } catch {
      setGateError('Terjadi kendala saat memeriksa akses. Coba lagi sebentar.');
    } finally {
      setGateBusy(false);
    }
  };

  const handleStartPackage = async (pkg: TkaPackage) => {
    if (!pkg.questions || pkg.questions.length === 0) {
      setGateError('Paket ini belum memiliki butir soal. Hubungi gurumu.');
      return;
    }
    if (completedPackageIds.has(pkg.id)) {
      setGateError(
        `Kamu sudah menyelesaikan "${pkg.judul}". Setiap siswa hanya diperbolehkan mengerjakan 1 kali.`
      );
      return;
    }

    setStartingPkgId(pkg.id);
    setGateError(null);
    try {
      const alreadyDone = await hasStudentCompletedTkaPackage(pkg.id, verifiedName);
      if (alreadyDone) {
        setCompletedPackageIds((prev) => {
          const next = new Set(prev);
          next.add(pkg.id);
          return next;
        });
        clearTkaDraft(pkg.id, verifiedName);
        setGateError(
          `Kamu sudah menyelesaikan "${pkg.judul}". Setiap siswa hanya diperbolehkan mengerjakan 1 kali. Hubungi guru jika perlu membuka ulang.`
        );
        return;
      }
    } finally {
      setStartingPkgId(null);
    }

    setSubmitResult(null);
    setConfirmSubmitOpen(false);
    setShowNavDrawer(false);
    autoSubmittedRef.current = null;

    const existingDraft = loadTkaDraft(pkg.id, verifiedName);
    let nextDraft: TkaExamDraft;
    if (existingDraft && existingDraft.questionOrder.length > 0) {
      nextDraft = existingDraft;
    } else {
      const startTimeMs = Date.now();
      const durationMs = Math.max(5, pkg.durasiMenit || 60) * 60 * 1000;
      nextDraft = {
        packageId: pkg.id,
        studentName: verifiedName,
        startTimeMs,
        endTimeMs: startTimeMs + durationMs,
        questionOrder: buildQuestionOrder(
          pkg.questions,
          pkg.acakSoal,
          `${pkg.id}:${verifiedName.toLowerCase()}`
        ),
        answers: {},
        flaggedIds: [],
        updatedAtMs: startTimeMs,
      };
      saveTkaDraft(nextDraft);
    }

    setActivePackage(pkg);
    setDraft(nextDraft);
    setCurrentIndex(0);
    setFocusLeaveCount(0);
    setFocusOverlayVisible(false);
    setRemainingSeconds(Math.max(0, Math.ceil((nextDraft.endTimeMs - Date.now()) / 1000)));
    requestFocusFullscreen();
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSetAnswer = (questionId: string, value: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        answers: {
          ...prev.answers,
          [questionId]: value,
        },
        updatedAtMs: Date.now(),
      };
    });
  };

  const handleToggleComplexOption = (questionId: string, letter: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const currentRaw = prev.answers[questionId] || '';
      const set = new Set(
        currentRaw
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      );
      if (set.has(letter)) set.delete(letter);
      else set.add(letter);
      const nextVal = Array.from(set).sort().join(',');
      return {
        ...prev,
        answers: {
          ...prev.answers,
          [questionId]: nextVal,
        },
        updatedAtMs: Date.now(),
      };
    });
  };

  const handleToggleFlag = (questionId: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const exists = prev.flaggedIds.includes(questionId);
      const flaggedIds = exists
        ? prev.flaggedIds.filter((id) => id !== questionId)
        : [...prev.flaggedIds, questionId];
      return {
        ...prev,
        flaggedIds,
        updatedAtMs: Date.now(),
      };
    });
  };

  const finalizeSubmission = async (status: 'selesai' | 'waktu_habis') => {
    if (!activePackage || !draft || isSubmitting) return;
    if (status === 'selesai') {
      const firstEmptyIdx = orderedQuestions.findIndex(
        (q) => (draft.answers[q.id] || '').trim().length === 0
      );
      if (firstEmptyIdx !== -1) {
        setConfirmSubmitOpen(false);
        setCurrentIndex(firstEmptyIdx);
        return;
      }
    }
    setIsSubmitting(true);
    setConfirmSubmitOpen(false);
    try {
      const durationSeconds = Math.max(
        1,
        Math.round((Date.now() - draft.startTimeMs) / 1000)
      );
      const studentName = verifiedName || draft.studentName;
      const submissionId = await buildTkaSubmissionId(activePackage.id, studentName);
      const computed = computeTkaSubmission({
        pkg: activePackage,
        studentName,
        answers: draft.answers,
        durationSeconds,
        status,
        submissionId,
      });
      await submitTkaSubmission(computed);
      clearTkaDraft(activePackage.id, draft.studentName);
      latestDraftRef.current = null;
      setCompletedPackageIds((prev) => {
        const next = new Set(prev);
        next.add(activePackage.id);
        return next;
      });
      setFocusOverlayVisible(false);
      exitFocusFullscreen();
      setSubmitResult(computed);
    } finally {
      setIsSubmitting(false);
    }
  };

  // =========================================================
  // TAMPILAN 4: HASIL & RINGKASAN SKOR PER MAPEL / KOMPETENSI
  // =========================================================
  if (submitResult && activePackage) {
    const scoreTone =
      submitResult.percentage >= 80
        ? {
            banner: 'border-[#99F6E4] bg-gradient-to-r from-[#CCFBF1]/80 via-white to-[#E0F2FE]/70',
            badge: 'bg-[#CCFBF1] text-[#0F766E] border-[#99F6E4]',
            msg: 'Luar biasa! Kesiapan ujian & TKA kamu sudah sangat baik.',
          }
        : submitResult.percentage >= 60
        ? {
            banner: 'border-[#BAE6FD] bg-gradient-to-r from-[#E0F2FE]/80 via-white to-[#FEF3C7]/55',
            badge: 'bg-[#E0F2FE] text-[#1B4D8E] border-[#BAE6FD]',
            msg: 'Bagus! Tingkatkan lagi latihan pada kompetensi yang masih kurang.',
          }
        : {
            banner: 'border-[#FDE68A] bg-gradient-to-r from-[#FEF3C7]/80 via-white to-[#FFF7ED]/70',
            badge: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
            msg: 'Tetap semangat! Gunakan hasil ini untuk fokus berlatih bersama guru.',
          };

    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <section
          ref={resultTopRef}
          tabIndex={-1}
          aria-label="Hasil Simulasi Ujian dan TKA"
          className={`scroll-mt-20 rounded-2xl border p-5 sm:p-6 shadow-xs outline-none ${scoreTone.banner}`}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#CFE2F3] bg-white text-[#4F46E5] shadow-xs">
                <Award className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                  {submitResult.packageType === 'tka'
                    ? 'Hasil Tes Kemampuan Akademik (TKA)'
                    : 'Hasil Simulasi Ujian Kelas 6'}
                </p>
                <h2 className="mt-0.5 font-display text-lg sm:text-xl font-extrabold text-[#0F2942]">
                  {submitResult.packageTitle}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#475569]">
                  Peserta: <strong className="text-[#1D4ED8]">{submitResult.studentName}</strong> ·{' '}
                  Durasi {formatDurationCompact(submitResult.durationSeconds)} ·{' '}
                  <span className="font-semibold">
                    {submitResult.status === 'waktu_habis' ? 'Waktu Habis' : 'Selesai'}
                  </span>
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#CFE2F3] bg-white px-5 py-3 text-center shadow-xs self-start sm:self-auto">
              <p className="text-[11px] font-semibold text-[#475569]">Skor Akhir</p>
              <p className="font-display text-3xl font-extrabold text-[#1D4ED8] tabular-nums">
                {submitResult.percentage}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#D8E6F3] pt-3.5">
            <div className="flex flex-wrap gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold ${scoreTone.badge}`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Benar {submitResult.correctCount}/{submitResult.totalQuestions}
              </span>
              <span className="inline-flex items-center rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1 font-semibold text-[#0F2942] tabular-nums">
                Bobot: {submitResult.totalScore}/{submitResult.maxScore}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setActivePackage(null);
                setDraft(null);
                setSubmitResult(null);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1B4D8E] px-4 py-2 text-xs font-bold text-white hover:bg-[#163E73] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kembali ke Daftar Paket</span>
            </button>
          </div>
          <p className="mt-3 text-xs sm:text-sm font-medium text-[#0F2942]">{scoreTone.msg}</p>
        </section>

        {/* Ringkasan Skor per Mapel & Kompetensi */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <section className="rounded-2xl border-2 border-[#C7D2FE] bg-gradient-to-br from-white via-white to-[#EEF2FF]/65 p-4 sm:p-5 space-y-3 shadow-xs">
            <h3 className="font-display text-sm font-bold text-[#312E81]">
              Skor per Mata Pelajaran
            </h3>
            <div className="space-y-2.5">
              {submitResult.subjectBreakdown.map((item) => (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0F2942]">{item.label}</span>
                    <span className="font-bold text-[#1D4ED8] tabular-nums">
                      {item.percentage}% ({item.correctCount}/{item.totalQuestions})
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                    <div
                      className={`h-full rounded-full ${
                        item.percentage >= 80
                          ? 'bg-[#0D9488]'
                          : item.percentage >= 60
                          ? 'bg-[#2563EB]'
                          : 'bg-[#F59E0B]'
                      }`}
                      style={{ width: `${item.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border-2 border-[#C7D2FE] bg-gradient-to-br from-white via-white to-[#F0F9FF]/70 p-4 sm:p-5 space-y-3 shadow-xs">
            <h3 className="font-display text-sm font-bold text-[#312E81]">
              Capaian per Kompetensi
            </h3>
            <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
              {submitResult.competencyBreakdown.map((item) => (
                <div key={item.key} className="rounded-xl border border-[#C7D2FE]/80 bg-[#F5F7FF] p-2.5">
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <span className="font-medium text-[#0F2942] leading-snug">{item.label}</span>
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 font-bold tabular-nums ${
                        item.percentage >= 75
                          ? 'bg-[#CCFBF1] text-[#0F766E]'
                          : 'bg-[#FEF3C7] text-[#B45309]'
                      }`}
                    >
                      {item.percentage}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Pembahasan (Hanya tampil jika diizinkan oleh pengaturan paket) */}
        {activePackage.tampilkanPembahasan ? (
          <section className="rounded-2xl border-2 border-[#C7D2FE] bg-white p-4 sm:p-6 space-y-3 shadow-xs">
            <h3 className="font-display text-base font-bold text-[#312E81]">
              Pembahasan Soal
            </h3>
            <div className="space-y-3">
              {submitResult.questionResults.map((res, idx) => (
                <div
                  key={res.questionId}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    res.isCorrect
                      ? 'border-[#99F6E4] bg-[#F0FDFA]/60'
                      : 'border-[#FDE68A] bg-[#FFFBEB]/65'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F2942]">
                      Soal {idx + 1} · {res.mapel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        res.isCorrect
                          ? 'bg-[#CCFBF1] text-[#0F766E]'
                          : 'bg-[#FEF3C7] text-[#B45309]'
                      }`}
                    >
                      {res.isCorrect ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                      )}
                      {res.isCorrect ? 'Benar' : 'Kurang Tepat'} ({res.earnedScore}/{res.maxScore})
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#0F2942] whitespace-pre-line">
                    {res.pertanyaan}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                    <div className="rounded-lg border border-[#D8E6F3] bg-white px-3 py-1.5">
                      <span className="text-[10px] font-semibold text-[#64748B] block">
                        Jawabanmu:
                      </span>
                      <span className="font-semibold text-[#0F2942]">
                        {res.userAnswer || '(Kosong)'}
                      </span>
                    </div>
                    <div className="rounded-lg border border-[#99F6E4] bg-white px-3 py-1.5">
                      <span className="text-[10px] font-semibold text-[#0F766E] block">
                        Kunci:
                      </span>
                      <span className="font-semibold text-[#0F2942]">
                        {res.correctAnswer}
                      </span>
                    </div>
                  </div>
                  {res.pembahasan && (
                    <p className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#475569] leading-relaxed">
                      <strong className="text-[#1D4ED8]">Pembahasan: </strong>
                      {res.pembahasan}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        ) : (
          <div className="rounded-2xl border border-[#C7D2FE] bg-[#EEF2FF]/70 p-4 text-center text-xs font-medium text-[#3730A3]">
            Pembahasan soal disembunyikan oleh pengaturan paket ujian ini.
          </div>
        )}
      </div>
    );
  }

  // =========================================================
  // TAMPILAN 3: RUANG PENGERJAAN SOAL (TIMER TIMESTAMP + AUTO-SAVE)
  // =========================================================
  if (activePackage && draft && orderedQuestions.length > 0) {
    const safeIdx = Math.min(currentIndex, orderedQuestions.length - 1);
    const activeQ = orderedQuestions[safeIdx];
    const currentAnswer = draft.answers[activeQ.id] || '';
    const isFlagged = draft.flaggedIds.includes(activeQ.id);
    const answeredCount = orderedQuestions.filter(
      (q) => (draft.answers[q.id] || '').trim().length > 0
    ).length;
    const flaggedCount = draft.flaggedIds.filter((id) =>
      orderedQuestions.some((q) => q.id === id)
    ).length;
    const unansweredItems = orderedQuestions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => (draft.answers[q.id] || '').trim().length === 0);
    const unansweredCount = unansweredItems.length;
    const isUrgent = remainingSeconds <= 180;

    return (
      <div className="mx-auto max-w-3xl rounded-3xl border-2 border-[#C7D2FE] bg-[linear-gradient(180deg,#EEF2FF_0%,#F0F9FF_55%,#F8FAFF_100%)] p-3 sm:p-5 space-y-4 shadow-[0_14px_34px_-18px_rgba(79,70,229,0.28)]">
        {/* Spanduk Peringatan Mode Fokus Aktif */}
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#F59E0B] bg-[#FBF4E1] px-3.5 py-2.5 text-xs text-[#92400E]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
            <span className="font-bold leading-snug">
              Mode Fokus Aktif · Tidak boleh keluar sebelum menekan Kumpulkan Jawaban.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {focusLeaveCount > 0 && (
              <span className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C] tabular-nums">
                {focusLeaveCount}× keluar fokus
              </span>
            )}
            {!isFullscreenActive && (
              <button
                type="button"
                onClick={requestFocusFullscreen}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[#FCD34D] bg-white px-2.5 py-1 text-[11px] font-bold text-[#92400E] hover:bg-[#FEF3C7] cursor-pointer"
              >
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
                <span>Layar Penuh</span>
              </button>
            )}
          </div>
        </div>

        {/* Bilah Timer Sticky */}
        <div
          className={`sticky top-[62px] sm:top-[68px] z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 shadow-md backdrop-blur-md transition-colors ${
            isUrgent
              ? 'border-[#F87171] bg-[#FEF2F2]/95 text-[#991B1B]'
              : 'border-[#6366F1]/70 bg-[linear-gradient(90deg,#312E81_0%,#3730A3_55%,#1E40AF_100%)] text-white'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-display text-sm sm:text-base font-extrabold tabular-nums">
              {formatDurationCompact(remainingSeconds)}
            </span>
            <span
              className={`hidden sm:inline text-xs truncate max-w-[180px] ${
                isUrgent ? 'text-[#991B1B]/80' : 'text-[#E0E7FF]'
              }`}
            >
              · {activePackage.judul}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`rounded-lg px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                isUrgent
                  ? 'bg-[#FEE2E2] text-[#991B1B]'
                  : 'bg-white/15 text-[#CCFBF1] border border-white/20'
              }`}
            >
              {answeredCount}/{orderedQuestions.length} terjawab
            </span>
            <button
              type="button"
              onClick={() => setShowNavDrawer((v) => !v)}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                isUrgent
                  ? 'border-[#FCA5A5] bg-white text-[#991B1B] hover:bg-[#FEE2E2]'
                  : 'border-white/30 bg-white text-[#312E81] hover:bg-[#EEF2FF]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nomor</span>
            </button>
          </div>
        </div>

        {/* Panel Navigasi Nomor Soal */}
        {showNavDrawer && (
          <section
            aria-label="Navigasi nomor soal"
            className="rounded-2xl border-2 border-[#A5B4FC] bg-white p-4 shadow-md space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
              <span className="font-display text-xs font-bold text-[#312E81]">
                Daftar Nomor Soal
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1 text-[#0F766E]">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#0D9488]" /> Dijawab ({answeredCount})
                </span>
                <span className="inline-flex items-center gap-1 text-[#B45309]">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#F59E0B]" /> Ragu ({flaggedCount})
                </span>
                <span className="inline-flex items-center gap-1 text-[#3730A3]">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#E0E7FF] border border-[#A5B4FC]" /> Belum ({unansweredCount})
                </span>
              </div>
            </div>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-10">
              {orderedQuestions.map((q, idx) => {
                const answered = (draft.answers[q.id] || '').trim().length > 0;
                const flagged = draft.flaggedIds.includes(q.id);
                const isCurrent = idx === safeIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setShowNavDrawer(false);
                    }}
                    className={`min-h-[38px] rounded-xl text-xs font-bold tabular-nums border transition-all cursor-pointer ${
                      isCurrent ? 'ring-2 ring-[#4F46E5] ring-offset-1' : ''
                    } ${
                      flagged
                        ? 'border-[#F59E0B] bg-[#FEF3C7] text-[#92400E]'
                        : answered
                        ? 'border-[#0D9488] bg-[#CCFBF1] text-[#0F766E]'
                        : 'border-[#C7D2FE] bg-[#EEF2FF]/70 text-[#3730A3] hover:bg-[#E0E7FF]'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Kartu Soal Aktif */}
        <article className="rounded-2xl border-2 border-[#C7D2FE] bg-white p-4 sm:p-6 shadow-[0_10px_26px_-16px_rgba(79,70,229,0.24)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0E7FF] pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-lg bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-2.5 py-1 text-xs font-bold text-white tabular-nums shadow-2xs">
                Soal {safeIdx + 1} / {orderedQuestions.length}
              </span>
              <span className="rounded-lg border border-[#A5B4FC] bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-bold text-[#3730A3]">
                {activeQ.mapel}
              </span>
              <span className="text-[11px] font-semibold text-[#475569]">
                {getQuestionTypeLabel(activeQ.tipe)} · {activeQ.bobot} poin
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleToggleFlag(activeQ.id)}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                isFlagged
                  ? 'border-[#F59E0B] bg-[#FEF3C7] text-[#92400E]'
                  : 'border-[#C7D2FE] bg-[#F5F7FF] text-[#3730A3] hover:border-[#F59E0B] hover:bg-[#FFFBEB] hover:text-[#92400E]'
              }`}
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isFlagged ? 'Ragu-ragu' : 'Tandai Ragu'}</span>
            </button>
          </div>

          {activeQ.kompetensi && (
            <p className="text-[11px] font-semibold text-[#4338CA]">
              Kompetensi: <span className="font-medium text-[#334155]">{activeQ.kompetensi}</span>
            </p>
          )}

          {activeQ.stimulus && (
            <div className="rounded-xl border border-[#C7D2FE] border-l-4 border-l-[#4F46E5] bg-[#F5F7FF] p-3.5 text-xs sm:text-sm leading-relaxed text-[#0F2942] whitespace-pre-line">
              {activeQ.stimulus}
            </div>
          )}

          <p className="text-sm sm:text-base font-semibold leading-relaxed text-[#0F2942] whitespace-pre-line">
            {activeQ.pertanyaan}
          </p>

          {/* Input Jawaban per Tipe Soal */}
          {activeQ.tipe === 'pg' && (
            <div className="grid grid-cols-1 gap-2.5">
              {activeQ.opsi.map((opt, optIdx) => {
                const letter = extractOptionLetter(opt, optIdx);
                const selected = currentAnswer === letter || currentAnswer === opt;
                return (
                  <label
                    key={`${activeQ.id}-pg-${optIdx}`}
                    className={`flex min-h-[50px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm cursor-pointer transition-colors ${
                      selected
                        ? 'border-2 border-[#0D9488] bg-[#ECFDF5] font-semibold text-[#064E3B] shadow-2xs'
                        : 'border-[#CBD5E1] bg-[#F8FAFF] text-[#1E293B] hover:border-[#4F46E5] hover:bg-[#EEF2FF]'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`tka-${activeQ.id}`}
                      checked={selected}
                      onChange={() => handleSetAnswer(activeQ.id, letter)}
                      className="h-4 w-4 accent-[#0D9488] shrink-0"
                    />
                    <span className="leading-snug">{opt}</span>
                  </label>
                );
              })}
            </div>
          )}

          {activeQ.tipe === 'pg_kompleks' && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-[#4338CA]">
                Pilih lebih dari satu jawaban yang benar:
              </p>
              <div className="grid grid-cols-1 gap-2.5">
                {activeQ.opsi.map((opt, optIdx) => {
                  const letter = extractOptionLetter(opt, optIdx);
                  const selectedSet = new Set(
                    currentAnswer
                      .split(',')
                      .map((s) => s.trim().toUpperCase())
                      .filter(Boolean)
                  );
                  const checked = selectedSet.has(letter);
                  return (
                    <label
                      key={`${activeQ.id}-pgk-${optIdx}`}
                      className={`flex min-h-[50px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm cursor-pointer transition-colors ${
                        checked
                          ? 'border-2 border-[#4F46E5] bg-[#EEF2FF] font-semibold text-[#1E1B4B] shadow-2xs'
                          : 'border-[#CBD5E1] bg-[#F8FAFF] text-[#1E293B] hover:border-[#4F46E5] hover:bg-[#EEF2FF]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleComplexOption(activeQ.id, letter)}
                        className="h-4 w-4 accent-[#4F46E5] shrink-0"
                      />
                      <span className="leading-snug">{opt}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {activeQ.tipe === 'benar_salah' && (
            <div className="grid grid-cols-2 gap-3">
              {['Benar', 'Salah'].map((choice) => {
                const selected = currentAnswer.toLowerCase() === choice.toLowerCase();
                return (
                  <button
                    key={choice}
                    type="button"
                    onClick={() => handleSetAnswer(activeQ.id, choice)}
                    className={`min-h-[54px] rounded-xl border-2 text-sm font-bold transition-colors cursor-pointer ${
                      selected
                        ? choice === 'Benar'
                          ? 'border-[#0D9488] bg-[#CCFBF1] text-[#0F766E] shadow-2xs'
                          : 'border-[#EA580C] bg-[#FFEDD5] text-[#9A3412] shadow-2xs'
                        : 'border-[#CBD5E1] bg-[#F8FAFF] text-[#334155] hover:border-[#4F46E5] hover:bg-[#EEF2FF]'
                    }`}
                  >
                    {choice}
                  </button>
                );
              })}
            </div>
          )}

          {activeQ.tipe === 'isian_singkat' && (
            <div>
              <label
                htmlFor={`tka-short-${activeQ.id}`}
                className="block text-xs font-semibold text-[#3730A3] mb-1.5"
              >
                Tulis jawaban singkatmu:
              </label>
              <input
                id={`tka-short-${activeQ.id}`}
                type="text"
                value={currentAnswer}
                onChange={(e) => handleSetAnswer(activeQ.id, e.target.value)}
                placeholder="Ketik jawaban di sini..."
                className="w-full min-h-[48px] rounded-xl border border-[#A5B4FC] bg-[#F8FAFF] px-3.5 py-2 text-sm text-[#0F2942] focus:border-[#4F46E5] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
              />
            </div>
          )}

          <p className="text-[11px] text-[#64748B]">
            Jawaban tersimpan otomatis di perangkatmu. Timer tetap berjalan walau halaman di-refresh.
          </p>
        </article>

        {/* Tombol Navigasi Bawah */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={safeIdx === 0}
            onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border-2 border-[#A5B4FC] bg-white px-4 py-2 text-xs sm:text-sm font-bold text-[#3730A3] hover:bg-[#EEF2FF] disabled:opacity-45 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Sebelumnya</span>
          </button>

          {safeIdx < orderedQuestions.length - 1 ? (
            <button
              type="button"
              onClick={() =>
                setCurrentIndex((i) => Math.min(orderedQuestions.length - 1, i + 1))
              }
              className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:opacity-95 cursor-pointer"
            >
              <span>Selanjutnya</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={unansweredCount > 0}
              onClick={() => setConfirmSubmitOpen(true)}
              className={`inline-flex min-h-[46px] items-center gap-1.5 rounded-xl px-5 py-2 text-xs sm:text-sm font-bold transition-colors ${
                unansweredCount > 0
                  ? 'border border-[#B6C2CF] bg-[#CBD5E1] text-[#64748B] cursor-not-allowed'
                  : 'bg-[#0D9488] text-white hover:bg-[#0F766E] cursor-pointer'
              }`}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>
                {unansweredCount > 0
                  ? `Kumpulkan Jawaban (${unansweredCount} belum)`
                  : 'Kumpulkan Jawaban'}
              </span>
            </button>
          )}
        </div>

        {/* Tombol cepat Kumpulkan Jawaban di luar nomor terakhir */}
        {safeIdx < orderedQuestions.length - 1 && (
          <div className="flex justify-center">
            <button
              type="button"
              disabled={unansweredCount > 0}
              onClick={() => setConfirmSubmitOpen(true)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-4 py-1.5 text-xs font-bold transition-colors ${
                unansweredCount > 0
                  ? 'border-[#C5D0DC] bg-[#D9E0E8] text-[#64748B] cursor-not-allowed'
                  : 'border-[#5EEAD4] bg-[#E3F5F2] text-[#0F766E] hover:bg-[#CCFBF1] cursor-pointer'
              }`}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {unansweredCount > 0
                  ? `Selesai & Kumpulkan (${unansweredCount} soal belum dijawab)`
                  : 'Selesai & Kumpulkan Jawaban'}
              </span>
            </button>
          </div>
        )}

        {/* Pengingat nomor soal yang belum dijawab (bisa diklik langsung) */}
        {unansweredCount > 0 && (
          <div
            role="note"
            className="rounded-2xl border border-[#F59E0B]/70 bg-[#FBF4E1] px-3.5 py-2.5 text-xs text-[#92400E] space-y-2"
          >
            <p className="font-semibold leading-snug">
              Masih ada <strong>{unansweredCount} soal</strong> belum dijawab. Semua soal wajib diisi sebelum dapat mengumpulkan jawaban:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {unansweredItems.map(({ q, idx }) => (
                <button
                  key={`unanswered-${q.id}`}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg border border-[#F59E0B] bg-white/90 px-2 text-[11px] font-bold text-[#92400E] tabular-nums hover:bg-[#FEF3C7] cursor-pointer"
                >
                  {idx + 1}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Modal Konfirmasi Kumpulkan */}
        {confirmSubmitOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-md rounded-2xl border-2 border-[#A5B4FC] bg-white p-5 shadow-xl space-y-4">
              <h3 className="font-display text-base font-extrabold text-[#312E81]">
                Konfirmasi Kumpulkan Jawaban
              </h3>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-2.5">
                  <p className="font-display text-lg font-extrabold text-[#0F766E] tabular-nums">
                    {answeredCount}
                  </p>
                  <p className="text-[11px] font-semibold text-[#0F766E]">Dijawab</p>
                </div>
                <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-2.5">
                  <p className="font-display text-lg font-extrabold text-[#B45309] tabular-nums">
                    {flaggedCount}
                  </p>
                  <p className="text-[11px] font-semibold text-[#B45309]">Ragu-ragu</p>
                </div>
                <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-2.5">
                  <p className="font-display text-lg font-extrabold text-[#475569] tabular-nums">
                    {unansweredCount}
                  </p>
                  <p className="text-[11px] font-semibold text-[#475569]">Belum</p>
                </div>
              </div>
              <p className="text-xs text-[#475569]">
                {unansweredCount > 0
                  ? `Masih ada ${unansweredCount} soal belum terjawab. Lengkapi semua jawaban terlebih dahulu sebelum mengumpulkan.`
                  : 'Setelah dikumpulkan, jawaban tidak dapat diubah lagi. Yakin ingin mengakhiri ujian sekarang?'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(false)}
                  className="min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white text-xs font-bold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  Periksa Lagi
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || unansweredCount > 0}
                  onClick={() => void finalizeSubmission('selesai')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] text-xs font-bold text-white hover:bg-[#0F766E] disabled:bg-[#CBD5E1] disabled:text-[#64748B] disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Ya, Kumpulkan</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Layar Peringatan Keras Saat Siswa Keluar Dari Mode Fokus */}
        {focusOverlayVisible && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="tka-focus-lock-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/92 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-md rounded-2xl border-2 border-[#F59E0B] bg-white p-6 text-center shadow-2xl space-y-4">
              <div className="relative mx-auto w-fit">
                <MascotHeadBlinking />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#F59E0B] text-white shadow-sm"
                >
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="space-y-2">
                <h3
                  id="tka-focus-lock-title"
                  className="font-display text-lg font-extrabold text-[#0F2942]"
                >
                  Mode Fokus Simulasi Ujian &amp; TKA Aktif!
                </h3>
                <p className="text-xs sm:text-sm leading-relaxed text-[#475569]">
                  Kamu belum selesai mengerjakan. Kamu tidak diperbolehkan keluar dari pengerjaan ini sebelum menekan tombol{' '}
                  <strong className="text-[#0F766E]">Kumpulkan Jawaban</strong>.
                </p>
              </div>
              {focusLeaveCount > 0 && (
                <p className="inline-flex items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-1.5 text-xs font-bold text-[#B91C1C]">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Terdeteksi keluar fokus sebanyak {focusLeaveCount} kali.</span>
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setFocusOverlayVisible(false);
                  requestFocusFullscreen();
                }}
                className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#0284C7] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95 cursor-pointer"
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                <span>Kembali Mengerjakan Sekarang</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================
  // TAMPILAN 2: DAFTAR PAKET SIMULASI & TKA AKTIF
  // =========================================================
  if (verifiedName) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="rounded-2xl border-2 border-[#A5B4FC] bg-gradient-to-r from-[#E0E7FF] via-[#EEF2FF] to-[#E0F2FE] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#2563EB] text-white shadow-sm">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#3730A3] uppercase tracking-wide">
                Akses Terverifikasi · Kelas 6
              </p>
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[#0F2942] truncate">
                Halo, {verifiedName}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setVerifiedName('');
              setAccessiblePackages([]);
              setCompletedPackageIds(new Set());
              setPinInput('');
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-bold text-[#475569] hover:text-[#0F2942] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ganti Akun</span>
          </button>
        </div>

        {gateError && (
          <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{gateError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          {accessiblePackages.map((pkg) => {
            const isCompleted = completedPackageIds.has(pkg.id);
            const isInactive = isCompleted || pkg.status !== 'aktif';
            const existingDraft = isInactive ? null : loadTkaDraft(pkg.id, verifiedName);
            const hasOngoingDraft = Boolean(
              existingDraft && existingDraft.endTimeMs > Date.now()
            );
            const isChecking = startingPkgId === pkg.id;
            return (
              <div
                key={pkg.id}
                className={`rounded-2xl p-4 sm:p-5 space-y-3 transition-colors ${
                  isInactive
                    ? 'border border-[#CBD5E1] bg-[#E2E8F0]/80'
                    : pkg.jenis === 'tka'
                    ? 'border-2 border-[#34D399] bg-gradient-to-br from-[#ECFDF5] via-[#F0FDFA] to-[#CCFBF1]/80 shadow-[0_10px_24px_-16px_rgba(5,150,105,0.45)]'
                    : 'border-2 border-[#60A5FA] bg-gradient-to-br from-[#EFF6FF] via-[#F5F7FF] to-[#E0E7FF]/85 shadow-[0_10px_24px_-16px_rgba(79,70,229,0.4)]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          isInactive
                            ? 'bg-[#CBD5E1] text-[#475569]'
                            : pkg.jenis === 'tka'
                            ? 'bg-[#059669]/15 text-[#065F46]'
                            : 'bg-[#4F46E5]/15 text-[#3730A3]'
                        }`}
                      >
                        {pkg.jenis === 'tka' ? 'TKA' : 'Simulasi Ujian'}
                      </span>
                      {isCompleted ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#CBD5E1] px-2 py-0.5 text-[10px] font-bold text-[#334155]">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Sudah Dikerjakan (1×)
                        </span>
                      ) : pkg.status !== 'aktif' ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#CBD5E1] px-2 py-0.5 text-[10px] font-bold text-[#334155]">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Tidak Aktif
                        </span>
                      ) : (
                        <>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold text-white ${
                              pkg.jenis === 'tka' ? 'bg-[#059669]' : 'bg-[#4F46E5]'
                            }`}
                          >
                            Aktif
                          </span>
                          <span
                            className={`rounded-md bg-white/85 border px-2 py-0.5 text-[10px] font-bold ${
                              pkg.jenis === 'tka'
                                ? 'border-[#A7F3D0] text-[#065F46]'
                                : 'border-[#A5B4FC] text-[#3730A3]'
                            }`}
                          >
                            1× Pengerjaan
                          </span>
                        </>
                      )}
                      {hasOngoingDraft && (
                        <span className="rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                          Draf Tersimpan
                        </span>
                      )}
                    </div>
                    <h3
                      className={`font-display text-base font-extrabold ${
                        isInactive
                          ? 'text-[#475569]'
                          : pkg.jenis === 'tka'
                          ? 'text-[#064E3B]'
                          : 'text-[#1E1B4B]'
                      }`}
                    >
                      {pkg.judul}
                    </h3>
                    <p
                      className={`text-xs ${
                        isInactive
                          ? 'text-[#64748B]'
                          : pkg.jenis === 'tka'
                          ? 'text-[#065F46]'
                          : 'text-[#3730A3]'
                      }`}
                    >
                      {pkg.questions.length} soal · Durasi {pkg.durasiMenit} menit
                      {pkg.tanggalAktif ? ` · Jadwal ${pkg.tanggalAktif}` : ''}
                    </p>
                  </div>

                  {isInactive ? (
                    <button
                      type="button"
                      disabled
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#CBD5E1] px-5 py-2 text-xs font-bold text-[#475569] cursor-not-allowed"
                    >
                      <CheckCircle2 className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                      <span>{isCompleted ? 'Selesai (1×)' : 'Tidak Aktif'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isChecking}
                      onClick={() => void handleStartPackage(pkg)}
                      className={`inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-60 cursor-pointer ${
                        pkg.jenis === 'tka'
                          ? 'bg-gradient-to-r from-[#059669] to-[#0D9488] hover:from-[#047857] hover:to-[#0F766E]'
                          : 'bg-gradient-to-r from-[#4F46E5] to-[#2563EB] hover:from-[#4338CA] hover:to-[#1D4ED8]'
                      }`}
                    >
                      {isChecking ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <ClipboardList className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>
                        {isChecking
                          ? 'Memeriksa...'
                          : hasOngoingDraft
                          ? 'Lanjutkan Ujian'
                          : 'Mulai Kerjakan'}
                      </span>
                    </button>
                  )}
                </div>

                <div
                  className={`flex flex-wrap gap-2 text-[11px] border-t pt-2.5 ${
                    isInactive
                      ? 'border-[#CBD5E1] text-[#64748B]'
                      : pkg.jenis === 'tka'
                      ? 'border-[#A7F3D0] text-[#065F46]'
                      : 'border-[#A5B4FC]/80 text-[#3730A3]'
                  }`}
                >
                  {isCompleted ? (
                    <span className="text-[#475569] font-medium">
                      Paket ini sudah kamu selesaikan (batas 1 kali pengerjaan). Hubungi guru jika perlu membuka ulang.
                    </span>
                  ) : pkg.status !== 'aktif' ? (
                    <span className="text-[#475569] font-medium">
                      Paket ini sedang tidak aktif. Tunggu jadwal dari gurumu.
                    </span>
                  ) : (
                    <>
                      <span>{pkg.acakSoal ? 'Urutan soal diacak' : 'Urutan soal tetap'}</span>
                      <span>·</span>
                      <span>
                        {pkg.tampilkanPembahasan
                          ? 'Pembahasan tampil setelah selesai'
                          : 'Pembahasan disembunyikan'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================
  // TAMPILAN 1: GERBANG AKSES SISWA (NAMA LENGKAP + PIN 4–6 DIGIT)
  // =========================================================
  return (
    <div className="mx-auto max-w-2xl rounded-[24px] p-[2px] bg-[linear-gradient(125deg,#4F46E5_0%,#0284C7_50%,#0D9488_100%)] shadow-[0_14px_32px_-16px_rgba(79,70,229,0.34)]">
      <section
        aria-label="Gerbang Akses Simulasi Ujian dan TKA Kelas 6"
        className="overflow-hidden rounded-[22px] bg-gradient-to-b from-white to-[#F5F7FF]"
      >
        <div className="flex items-center gap-3.5 border-b border-[#A5B4FC] bg-[linear-gradient(100deg,#E0E7FF_0%,#EEF2FF_52%,#E0F2FE_100%)] px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#4F46E5] via-[#2563EB] to-[#0D9488] text-white shadow-sm">
            <GraduationCap className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="font-display text-base sm:text-xl font-extrabold text-[#1E1B4B]">
                Simulasi Ujian &amp; TKA
              </h2>
              <span className="rounded-md bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-2 py-0.5 text-[10px] font-bold text-white shadow-2xs">
                Kelas 6
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#3730A3]/90">
              Masukkan Nama Lengkap dan PIN Akses (4–6 digit) dari gurumu untuk melihat paket soal aktif.
            </p>
          </div>
        </div>

        <form onSubmit={handleGateSubmit} className="p-4 sm:p-6 space-y-4">
          <div className="space-y-3">
            <div>
              <label
                htmlFor="tka-student-name"
                className="block text-xs font-bold text-[#0F2942] mb-1.5"
              >
                Nama Lengkap Siswa
              </label>
              <input
                id="tka-student-name"
                type="text"
                autoComplete="name"
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (gateError) setGateError(null);
                }}
                placeholder="Contoh: Siti Rahmawati"
                className="w-full min-h-[48px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F2942] focus:border-[#4F46E5] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
              />
            </div>

            <div>
              <label
                htmlFor="tka-student-pin"
                className="block text-xs font-bold text-[#0F2942] mb-1.5"
              >
                PIN Akses (4–6 Digit Angka)
              </label>
              <div className="relative">
                <KeyRound
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4F46E5]"
                  aria-hidden="true"
                />
                <input
                  id="tka-student-pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="one-time-code"
                  value={pinInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setPinInput(digits);
                    if (gateError) setGateError(null);
                  }}
                  placeholder="Masukkan 4–6 digit PIN"
                  className="w-full min-h-[48px] rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] pl-10 pr-12 py-2 text-sm tracking-widest text-[#0F2942] focus:border-[#4F46E5] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                  title={showPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#E2E8F0]/70 hover:text-[#0F2942] cursor-pointer"
                >
                  {showPin ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {gateError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
            >
              <Lock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{gateError}</span>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pt-1">
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-bold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kembali</span>
              </button>
            )}
            <button
              type="submit"
              disabled={gateBusy}
              className="inline-flex min-h-[48px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] via-[#2563EB] to-[#0284C7] px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {gateBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Memeriksa Akses...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Masuk Simulasi Ujian &amp; TKA</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
