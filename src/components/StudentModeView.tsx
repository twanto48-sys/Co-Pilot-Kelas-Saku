import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  History,
  Loader2,
  Lock,
  Maximize2,
  RefreshCw,
  Rocket,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import girlSmileIcon from '../assets/images/girl_smile_icon_1797617868953.jpg';
import schoolIconImg from '../assets/images/school_icon_sd_1797617468276.jpg';
import {
  formatMaterialDateTime,
  getMaterialLifecycleStage,
  isMaterialPermanentlyExpired,
  listActiveExamAssignments,
} from '../services/accessService';
import type {
  ExamAssignmentRecord,
  MateriGuru,
  Rombel,
  RombelMaterialEntry,
  StudentChatMessage,
  StudentPortalTab,
} from '../types/kelasSaku';
import { filterAssignmentsForMaterial } from '../utils/quizMaterialMatch';
import { APP_LOGO_SRC } from './PWAInstallButton';
import { StudentExamView } from './student/StudentExamView';
import { StudentSimulasiTkaView } from './student/StudentSimulasiTkaView';

interface StudentModeViewProps {
  materi: MateriGuru;
  rombels: Rombel[];
  selectedRombel: Rombel | null;
  selectedMaterial?: RombelMaterialEntry | null;
  selectedSessionBucket?: 'hari_ini' | 'terdahulu' | null;
  confirmedStudentName: string | null;
  isLoadingRombels?: boolean;
  onRefreshRombels?: () => void | Promise<unknown>;
  activeTab?: StudentPortalTab;
  onChangeTab?: (tab: StudentPortalTab) => void;
  onConfirmStudentIdentity: (
    rombel: Rombel,
    studentId: string,
    studentName: string,
    materialEntry: RombelMaterialEntry,
    bucket: 'hari_ini' | 'terdahulu'
  ) => void;
  onSwitchMaterial?: (rombel: Rombel, materialEntry: RombelMaterialEntry) => void;
  onResetStudentIdentity: () => void;
  onFocusLockChange?: (locked: boolean) => void;
  focusLockAlertNonce?: number;
  messages: StudentChatMessage[];
  onAppendMessages: (
    newMsgs: StudentChatMessage[],
    logText?: { question: string; hasPhoto: boolean }
  ) => void;
  onSendQuestionToTeacher?: (
    question: string
  ) => Promise<{ ok: boolean; error?: string; recordedAt?: string }>;
  onResetChat: () => void;
}

export function StudentModeView({
  materi,
  rombels,
  selectedRombel,
  selectedMaterial = null,
  selectedSessionBucket = null,
  confirmedStudentName,
  isLoadingRombels = false,
  onRefreshRombels,
  activeTab: controlledTab,
  onChangeTab,
  onConfirmStudentIdentity,
  onSwitchMaterial,
  onResetStudentIdentity,
  onFocusLockChange,
  focusLockAlertNonce = 0,
  onSendQuestionToTeacher,
}: StudentModeViewProps) {
  const [internalTab, setInternalTab] = useState<StudentPortalTab>('hari_ini');
  const [isTkaExamActive, setIsTkaExamActive] = useState(false);
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (next: StudentPortalTab) => {
    setInternalTab(next);
    onChangeTab?.(next);
  };

  const [selectedSchoolKey, setSelectedSchoolKey] = useState<string | null>(null);
  const [selectedGradeCode, setSelectedGradeCode] = useState<string | null>(null);
  const [selectedRombelGateId, setSelectedRombelGateId] = useState<string | null>(null);
  const [selectedGateChoice, setSelectedGateChoice] = useState<{
    rombelId: string;
    materialId: string;
    bucket: 'hari_ini' | 'terdahulu';
  } | null>(null);
  const [rombelSearchQuery, setRombelSearchQuery] = useState('');
  const [typedStudentName, setTypedStudentName] = useState<string>('');
  const [nameInputError, setNameInputError] = useState<string | null>(null);

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sentQuestions, setSentQuestions] = useState<
    Array<{ id: string; text: string; materialTitle: string; recordedAt: string }>
  >([]);
  const [questionSuccessMsg, setQuestionSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showFullMateri, setShowFullMateri] = useState(true);
  const [hasFinishedReading, setHasFinishedReading] = useState(false);
  const [quizLockedNotice, setQuizLockedNotice] = useState<string | null>(null);

  // Mode Fokus Belajar: Mengunci navigasi keluar sampai selesai baca & selesai kuis
  const [completedAssignmentIds, setCompletedAssignmentIds] = useState<string[]>([]);
  const [isFullscreenActive, setIsFullscreenActive] = useState(false);
  const [focusOverlayVisible, setFocusOverlayVisible] = useState(false);
  const [focusLeaveCount, setFocusLeaveCount] = useState(0);
  const [focusBlockMessage, setFocusBlockMessage] = useState<string | null>(null);
  const wasFullscreenEnteredRef = useRef(false);
  const focusBlockTimerRef = useRef<number | null>(null);

  // Paket Kuis aktif per kelas (hanya tampil setelah siswa konfirmasi & masuk belajar)
  const [activeAssignments, setActiveAssignments] = useState<ExamAssignmentRecord[]>([]);
  const [isLoadingAssignments, setIsLoadingAssignments] = useState(false);
  const [inClassView, setInClassView] = useState<'materi' | 'kuis'>('materi');

  const chatEndRef = useRef<HTMLDivElement>(null);

  const normalizeClassKey = (schoolName: string | undefined, className: string) =>
    `${(schoolName || '').trim().toLowerCase()}::${className.trim().replace(/\s+/g, ' ').toLowerCase()}`;

  const showFocusBlockedNotice = (msg?: string) => {
    const text =
      msg ||
      'Mode Fokus aktif! Selesaikan membaca materi dan mengerjakan kuis kelas ini terlebih dahulu sebelum keluar.';
    if (focusBlockTimerRef.current !== null) {
      window.clearTimeout(focusBlockTimerRef.current);
    }
    setFocusBlockMessage(text);
    focusBlockTimerRef.current = window.setTimeout(() => {
      setFocusBlockMessage(null);
      focusBlockTimerRef.current = null;
    }, 4500);
  };

  const requestFocusFullscreen = () => {
    try {
      const docEl = document.documentElement;
      if (docEl.requestFullscreen && !document.fullscreenElement) {
        void docEl
          .requestFullscreen()
          .then(() => {
            wasFullscreenEnteredRef.current = true;
            setIsFullscreenActive(true);
            setFocusOverlayVisible(false);
          })
          .catch(() => {
            // Browser / iframe mungkin menolak fullscreen otomatis
          });
      }
    } catch {
      // Abaikan bila Fullscreen API tidak tersedia
    }
  };

  const refreshExamAssignments = async (options?: { force?: boolean }) => {
    setIsLoadingAssignments(true);
    try {
      const items = await listActiveExamAssignments({
        force: Boolean(options?.force),
      });
      setActiveAssignments(items);
    } catch {
      // Abaikan kegagalan background agar sesi belajar materi tetap berjalan
    } finally {
      setIsLoadingAssignments(false);
    }
  };

  useEffect(() => {
    void refreshExamAssignments();
  }, []);

  useEffect(() => {
    setSelectedSchoolKey(null);
    setSelectedGradeCode(null);
    setSelectedRombelGateId(null);
    setSelectedGateChoice(null);
    setTypedStudentName('');
    setNameInputError(null);
    setRombelSearchQuery('');
    setInClassView('materi');
    setQuizLockedNotice(null);
  }, [activeTab]);

  useEffect(() => {
    setHasFinishedReading(false);
    setQuizLockedNotice(null);
    if (!confirmedStudentName || !selectedRombel) {
      setInClassView('materi');
      setCompletedAssignmentIds([]);
      setFocusOverlayVisible(false);
      setFocusLeaveCount(0);
      wasFullscreenEnteredRef.current = false;
    }
  }, [confirmedStudentName, selectedRombel?.id, selectedMaterial?.id, selectedSessionBucket]);

  const selectedClassKey = selectedRombel
    ? normalizeClassKey(selectedRombel.schoolName, selectedRombel.name)
    : '';

  useEffect(() => {
    setCompletedAssignmentIds([]);
    setFocusLeaveCount(0);
    setFocusOverlayVisible(false);
    setSentQuestions([]);
    setQuestionSuccessMsg(null);
    setErrorMsg(null);
    setInputText('');
  }, [confirmedStudentName, selectedClassKey]);

  useEffect(() => {
    if (focusLockAlertNonce > 0) {
      showFocusBlockedNotice();
    }
  }, [focusLockAlertNonce]);

  useEffect(() => {
    return () => {
      if (focusBlockTimerRef.current !== null) {
        window.clearTimeout(focusBlockTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedGateChoice) return;
    const matchedRombel = rombels.find(
      (r) => r.id === selectedGateChoice.rombelId
    );
    const matchedMat = matchedRombel?.materials.find(
      (m) =>
        m.id === selectedGateChoice.materialId &&
        !isMaterialPermanentlyExpired(m.createdAtMs)
    );
    if (!matchedRombel || !matchedMat) {
      setSelectedGateChoice(null);
      setTypedStudentName('');
      setNameInputError(null);
    }
  }, [rombels, selectedGateChoice]);

  const normalizeStudentName = (value: string) =>
    value.trim().replace(/\s+/g, ' ').toLowerCase();

  const confirmGateEntry = (
    rombel: Rombel,
    materialEntry: RombelMaterialEntry,
    bucket: 'hari_ini' | 'terdahulu'
  ) => {
    const cleanInput = typedStudentName.trim().replace(/\s+/g, ' ');
    if (cleanInput.length < 2) {
      setNameInputError('Ketik nama lengkapmu terlebih dahulu.');
      return;
    }

    if (rombel.students.length === 0) {
      setNameInputError(
        `Daftar nama siswa di kelas ${rombel.name} belum didaftarkan oleh guru. Kamu belum dapat masuk ke kelas ini.`
      );
      return;
    }

    const matchedRegistered = rombel.students.find(
      (s) => normalizeStudentName(s.studentName) === normalizeStudentName(cleanInput)
    );

    if (!matchedRegistered) {
      setNameInputError(
        `Nama "${cleanInput}" tidak terdaftar atau tidak cocok dengan daftar siswa di kelas ${rombel.name}. Pastikan ejaan namamu sesuai dengan yang didaftarkan guru.`
      );
      return;
    }

    setNameInputError(null);
    setTypedStudentName('');
    setSelectedGateChoice(null);
    setInClassView('materi');
    setHasFinishedReading(false);
    setQuizLockedNotice(null);
    setCompletedAssignmentIds([]);
    setFocusLeaveCount(0);
    setFocusOverlayVisible(false);
    requestFocusFullscreen();
    onConfirmStudentIdentity(
      rombel,
      matchedRegistered.id,
      matchedRegistered.studentName,
      materialEntry,
      bucket
    );
  };

  const handleIndependentNameSubmit = (
    e: FormEvent,
    rombel: Rombel,
    materialEntry: RombelMaterialEntry,
    bucket: 'hari_ini' | 'terdahulu'
  ) => {
    e.preventDefault();
    confirmGateEntry(rombel, materialEntry, bucket);
  };

  const submitStudentQuestionToTeacher = async () => {
    const cleanText = inputText.trim().replace(/\s+/g, ' ');
    if (cleanText.length < 2) {
      setErrorMsg('Tulis pertanyaan minimal 2 huruf terlebih dahulu.');
      return;
    }
    if (!onSendQuestionToTeacher) {
      setErrorMsg('Layanan kirim pertanyaan ke guru belum siap.');
      return;
    }

    setErrorMsg(null);
    setQuestionSuccessMsg(null);
    setIsSending(true);

    try {
      const result = await onSendQuestionToTeacher(cleanText);
      if (!result.ok) {
        setErrorMsg(result.error || 'Pertanyaan gagal dikirim ke guru.');
        return;
      }

      const fallbackTime = new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());
      const recordedAt = result.recordedAt || `${fallbackTime} WIB`;

      setSentQuestions((prev) => [
        ...prev,
        {
          id: `tq-${Date.now()}`,
          text: cleanText,
          materialTitle: selectedMaterial?.title || materi.title,
          recordedAt,
        },
      ]);
      setInputText('');
      setQuestionSuccessMsg(
        'Pertanyaan berhasil dikirim langsung ke guru dan masuk ke menu 4. Miskonsepsi.'
      );
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } catch {
      setErrorMsg('Pertanyaan gagal dikirim ke guru. Silakan coba lagi.');
    } finally {
      setIsSending(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitStudentQuestionToTeacher();
  };

  const studentCardPalettes = [
    {
      card: 'border-[#7DD3FC] bg-[linear-gradient(135deg,#FFFFFF_0%,#F0F9FF_100%)] hover:border-[#0284C7] hover:shadow-[0_10px_22px_-12px_rgba(2,132,199,0.4)]',
      emblem: 'bg-gradient-to-br from-[#2563EB] to-[#0EA5E9] text-white border-[#38BDF8]/40',
      arrow: 'bg-gradient-to-br from-[#2563EB] to-[#0284C7]',
      meta: 'text-[#0369A1]',
      icon: 'text-[#0284C7]',
    },
    {
      card: 'border-[#5EEAD4] bg-[linear-gradient(135deg,#FFFFFF_0%,#F0FDFA_100%)] hover:border-[#0D9488] hover:shadow-[0_10px_22px_-12px_rgba(13,148,136,0.4)]',
      emblem: 'bg-gradient-to-br from-[#0D9488] to-[#10B981] text-white border-[#34D399]/40',
      arrow: 'bg-gradient-to-br from-[#0D9488] to-[#059669]',
      meta: 'text-[#0F766E]',
      icon: 'text-[#0D9488]',
    },
    {
      card: 'border-[#FCD34D] bg-[linear-gradient(135deg,#FFFFFF_0%,#FFFBEB_100%)] hover:border-[#D97706] hover:shadow-[0_10px_22px_-12px_rgba(217,119,6,0.38)]',
      emblem: 'bg-gradient-to-br from-[#F59E0B] to-[#EA580C] text-white border-[#FBBF24]/40',
      arrow: 'bg-gradient-to-br from-[#F59E0B] to-[#EA580C]',
      meta: 'text-[#B45309]',
      icon: 'text-[#D97706]',
    },
    {
      card: 'border-[#C4B5FD] bg-[linear-gradient(135deg,#FFFFFF_0%,#F5F3FF_100%)] hover:border-[#7C3AED] hover:shadow-[0_10px_22px_-12px_rgba(124,58,237,0.36)]',
      emblem: 'bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] text-white border-[#A78BFA]/40',
      arrow: 'bg-gradient-to-br from-[#6366F1] to-[#7C3AED]',
      meta: 'text-[#5B21B6]',
      icon: 'text-[#7C3AED]',
    },
    {
      card: 'border-[#FDA4AF] bg-[linear-gradient(135deg,#FFFFFF_0%,#FFF1F2_100%)] hover:border-[#E11D48] hover:shadow-[0_10px_22px_-12px_rgba(225,29,72,0.34)]',
      emblem: 'bg-gradient-to-br from-[#F43F5E] to-[#EC4899] text-white border-[#FB7185]/40',
      arrow: 'bg-gradient-to-br from-[#F43F5E] to-[#E11D48]',
      meta: 'text-[#BE123C]',
      icon: 'text-[#E11D48]',
    },
  ];

  const getAssignmentsForRombelIds = (rombelIds: string[]) => {
    const idSet = new Set(rombelIds);
    return activeAssignments.filter((a) => idSet.has(a.rombelId));
  };

  const currentBucket: 'hari_ini' | 'terdahulu' =
    activeTab === 'terdahulu' ? 'terdahulu' : 'hari_ini';

  const isInActiveStudySession = Boolean(
    confirmedStudentName &&
      selectedRombel &&
      selectedMaterial &&
      !isMaterialPermanentlyExpired(selectedMaterial.createdAtMs) &&
      selectedSessionBucket === currentBucket
  );

  const sameClassRombels = useMemo(
    () =>
      selectedRombel
        ? rombels.filter(
            (r) =>
              r.isPublished &&
              normalizeClassKey(r.schoolName, r.name) ===
                normalizeClassKey(selectedRombel.schoolName, selectedRombel.name)
          )
        : [],
    [rombels, selectedRombel]
  );
  const sameClassRombelIds = useMemo(
    () =>
      sameClassRombels.length > 0
        ? sameClassRombels.map((r) => r.id)
        : selectedRombel
        ? [selectedRombel.id]
        : [],
    [sameClassRombels, selectedRombel]
  );
  const sameClassAllActiveMaterials = useMemo(
    () =>
      sameClassRombels.flatMap((r) =>
        r.materials.filter((m) => !isMaterialPermanentlyExpired(m.createdAtMs))
      ),
    [sameClassRombels]
  );
  const classAssignments = useMemo(
    () =>
      isInActiveStudySession && selectedMaterial
        ? filterAssignmentsForMaterial({
            assignments: activeAssignments,
            rombelIds: sameClassRombelIds,
            targetMaterial: selectedMaterial,
            siblingMaterials: sameClassAllActiveMaterials,
          })
        : [],
    [
      isInActiveStudySession,
      selectedMaterial,
      activeAssignments,
      sameClassRombelIds,
      sameClassAllActiveMaterials,
    ]
  );

  const handleExitToStudentHome = () => {
    if (document.fullscreenElement) {
      wasFullscreenEnteredRef.current = false;
      void document.exitFullscreen().catch(() => {});
    }
    setSelectedSchoolKey(null);
    setSelectedGradeCode(null);
    setSelectedRombelGateId(null);
    setSelectedGateChoice(null);
    setRombelSearchQuery('');
    setTypedStudentName('');
    setNameInputError(null);
    setInClassView('materi');
    setHasFinishedReading(false);
    setQuizLockedNotice(null);
    setCompletedAssignmentIds([]);
    setFocusOverlayVisible(false);
    setFocusLeaveCount(0);
    setSentQuestions([]);
    setQuestionSuccessMsg(null);
    setErrorMsg(null);
    setInputText('');
    setActiveTab('hari_ini');
    onResetStudentIdentity();
    void refreshExamAssignments();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const completedInClassCount = classAssignments.filter((a) =>
    completedAssignmentIds.includes(a.assignmentId)
  ).length;
  const hasCompletedAllQuizzes =
    classAssignments.length === 0 || completedInClassCount >= classAssignments.length;
  const isFocusLocked =
    isInActiveStudySession && !(hasFinishedReading && hasCompletedAllQuizzes);

  const isAnyFocusLocked = isFocusLocked || isTkaExamActive;

  const tkaShortcutBanner = (
    <div className="mx-auto mb-3 max-w-3xl">
      <button
        type="button"
        onClick={() => {
          if (isFocusLocked) {
            showFocusBlockedNotice();
            return;
          }
          setActiveTab('simulasi_tka');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        className={`group flex w-full items-center justify-between gap-3 rounded-2xl border-2 border-[#C7D2FE] bg-[linear-gradient(100deg,#EEF2FF_0%,#F5F3FF_55%,#EFF6FF_100%)] p-3 sm:px-5 sm:py-3.5 text-left shadow-[0_8px_22px_-14px_rgba(79,70,229,0.4)] hover:border-[#6366F1] transition-all cursor-pointer ${
          isFocusLocked ? 'opacity-55' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#7C3AED] text-white shadow-sm">
            <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-display text-xs sm:text-base font-extrabold text-[#1E1B4B] leading-tight">
                Simulasi Ujian &amp; TKA
              </span>
              <span className="rounded-md bg-[#4F46E5] px-1.5 py-0.5 text-[9.5px] sm:text-[10px] font-extrabold text-white leading-none">
                Kelas 6
              </span>
            </div>
          </div>
        </div>
        <span className="inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full bg-[#4F46E5] text-white shadow-sm transition-transform group-hover:translate-x-0.5">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </button>
    </div>
  );

  const studentTabSwitcher = (
    <>
      {!isFocusLocked && tkaShortcutBanner}
      <div
        role="tablist"
        aria-label="Pilihan periode materi siswa"
        className="mx-auto mb-4 grid w-full max-w-3xl grid-cols-2 gap-1.5 rounded-2xl border border-[#BAE6FD] bg-white/95 p-1.5 shadow-[0_8px_22px_-12px_rgba(14,116,144,0.28)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'hari_ini'}
          onClick={() => {
            if (isAnyFocusLocked && activeTab !== 'hari_ini') {
              showFocusBlockedNotice();
              return;
            }
            setIsTkaExamActive(false);
            setActiveTab('hari_ini');
          }}
          className={`flex min-w-0 min-h-[46px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold leading-tight transition-all cursor-pointer ${
            isAnyFocusLocked && activeTab !== 'hari_ini' ? 'opacity-50' : ''
          } ${
            activeTab === 'hari_ini'
              ? 'bg-gradient-to-r from-[#2563EB] via-[#0284C7] to-[#0D9488] text-white shadow-[0_6px_14px_-4px_rgba(2,132,199,0.5)]'
              : 'text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]'
          }`}
        >
          <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Materi Hari Ini</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'terdahulu'}
          onClick={() => {
            if (isAnyFocusLocked && activeTab !== 'terdahulu') {
              showFocusBlockedNotice();
              return;
            }
            setIsTkaExamActive(false);
            setActiveTab('terdahulu');
          }}
          className={`flex min-w-0 min-h-[46px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold leading-tight transition-all cursor-pointer ${
            isAnyFocusLocked && activeTab !== 'terdahulu' ? 'opacity-50' : ''
          } ${
            activeTab === 'terdahulu'
              ? 'bg-gradient-to-r from-[#F59E0B] via-[#F97316] to-[#EA580C] text-white shadow-[0_6px_14px_-4px_rgba(234,88,12,0.48)]'
              : 'text-[#334155] hover:bg-[#FFF7ED] hover:text-[#C2410C]'
          }`}
        >
          <History className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Materi Terdahulu</span>
        </button>
      </div>
    </>
  );

  useEffect(() => {
    onFocusLockChange?.(isAnyFocusLocked);
  }, [isAnyFocusLocked, onFocusLockChange]);

  useEffect(() => {
    return () => {
      onFocusLockChange?.(false);
    };
  }, [onFocusLockChange]);

  // Penjaga browser Mode Fokus (tab switch, fullscreen exit, tombol Back, tutup tab)
  useEffect(() => {
    if (!isFocusLocked) {
      setFocusOverlayVisible(false);
      if (document.fullscreenElement && wasFullscreenEnteredRef.current) {
        wasFullscreenEnteredRef.current = false;
        void document.exitFullscreen().catch(() => {});
      }
      return;
    }

    const markLeaveScreen = () => {
      setFocusLeaveCount((c) => c + 1);
      setFocusOverlayVisible(true);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        markLeaveScreen();
      }
    };

    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreenActive(active);
      if (!active && wasFullscreenEnteredRef.current) {
        markLeaveScreen();
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue =
        'Kamu belum selesai membaca materi dan mengerjakan kuis. Tetap keluar?';
      return e.returnValue;
    };

    const handlePopState = () => {
      window.history.pushState({ kelasSakuFocusLock: true }, '', window.location.href);
      showFocusBlockedNotice();
      setFocusOverlayVisible(true);
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ['t', 'n', 'w', 'l'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        showFocusBlockedNotice(
          'Tetap fokus di layar belajar ini sampai membaca materi dan kuis selesai.'
        );
      }
    };

    setIsFullscreenActive(Boolean(document.fullscreenElement));
    window.history.pushState({ kelasSakuFocusLock: true }, '', window.location.href);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFocusLocked]);

  // Gerbang pilih kelas (rombel) & konfirmasi nama siswa untuk Materi Hari Ini atau Materi Terdahulu
  if (activeTab === 'simulasi_tka') {
    return (
      <div className="space-y-3">
        {!isTkaExamActive && (
          <div className="mx-auto max-w-3xl">
            <button
              type="button"
              onClick={() => {
                setIsTkaExamActive(false);
                setActiveTab('hari_ini');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#BAE6FD] bg-white px-3.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:border-[#2563EB] hover:bg-[#EFF6FF] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kembali ke Materi Hari Ini &amp; Terdahulu</span>
            </button>
          </div>
        )}
        <StudentSimulasiTkaView
          onBackToHome={() => {
            setIsTkaExamActive(false);
            setActiveTab('hari_ini');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onActiveExamChange={setIsTkaExamActive}
        />
      </div>
    );
  }

  if (
    !isInActiveStudySession ||
    !selectedRombel ||
    !selectedMaterial ||
    !confirmedStudentName
  ) {
    const nowMs = Date.now();
    const bucketEntries: { rombel: Rombel; material: RombelMaterialEntry }[] = [];

    if (currentBucket === 'hari_ini') {
      for (const rombel of rombels) {
        if (!rombel.isPublished) continue;
        for (const mat of rombel.materials) {
          if (getMaterialLifecycleStage(mat.createdAtMs, nowMs) === 'hari_ini') {
            bucketEntries.push({ rombel, material: mat });
          }
        }
      }
    } else {
      for (const rombel of rombels) {
        if (!rombel.isPublished) continue;
        for (const mat of rombel.materials) {
          if (getMaterialLifecycleStage(mat.createdAtMs, nowMs) === 'terdahulu') {
            bucketEntries.push({ rombel, material: mat });
          }
        }
      }
    }

    const selectedGateEntry = selectedGateChoice
      ? bucketEntries.find(
          (entry) =>
            entry.rombel.id === selectedGateChoice.rombelId &&
            entry.material.id === selectedGateChoice.materialId
        ) || null
      : null;

    const searchLower = rombelSearchQuery.trim().toLowerCase();
    const filteredEntries = searchLower
      ? bucketEntries.filter(
          ({ rombel, material }) =>
            rombel.name.toLowerCase().includes(searchLower) ||
            (rombel.schoolName || '').toLowerCase().includes(searchLower) ||
            material.subject.toLowerCase().includes(searchLower) ||
            material.title.toLowerCase().includes(searchLower) ||
            (material.authorName || rombel.teacherName).toLowerCase().includes(searchLower) ||
            material.gradeLevel.toLowerCase().includes(searchLower)
        )
      : bucketEntries;

    const GRADE_ORDER = ['1', '2', '3', '4', '5', '6'] as const;
    const ROMAN_TO_DIGIT: Record<string, string> = {
      I: '1',
      II: '2',
      III: '3',
      IV: '4',
      V: '5',
      VI: '6',
    };

    const detectGradeCode = (text: string): string | null => {
      const digitMatch = text.match(
        /\b(?:kelas\s*)?([1-6])(?=$|[\s\-_./]|[a-z](?=$|[\s\-_./]))/i
      );
      if (digitMatch) {
        return digitMatch[1];
      }
      const romanMatch = text.match(
        /\b(?:kelas\s*)?(vi|iv|v|iii|ii|i)(?=$|[\s\-_./]|[a-z](?=$|[\s\-_./]))/i
      );
      if (romanMatch) {
        return ROMAN_TO_DIGIT[romanMatch[1].toUpperCase()] || null;
      }
      return null;
    };

    type BucketItem = { rombel: Rombel; material: RombelMaterialEntry };
    const schoolMap = new Map<
      string,
      {
        schoolKey: string;
        schoolLabel: string;
        gradesMap: Map<string, BucketItem[]>;
      }
    >();

    for (const entry of filteredEntries) {
      const cleanSchool = (entry.rombel.schoolName || '').trim();
      const schoolKey = cleanSchool
        ? cleanSchool.toLowerCase()
        : '__default_school__';
      const schoolLabel = cleanSchool || 'Sekolah Terdaftar';
      const code =
        detectGradeCode(entry.rombel.name) ||
        detectGradeCode(entry.material.gradeLevel) ||
        'LAINNYA';

      let schoolBucket = schoolMap.get(schoolKey);
      if (!schoolBucket) {
        schoolBucket = {
          schoolKey,
          schoolLabel,
          gradesMap: new Map<string, BucketItem[]>(),
        };
        schoolMap.set(schoolKey, schoolBucket);
      }

      const gradeItems = schoolBucket.gradesMap.get(code) || [];
      gradeItems.push(entry);
      schoolBucket.gradesMap.set(code, gradeItems);
    }

    const groupedSchools = Array.from(schoolMap.values())
      .map((school) => {
        const grades = Array.from(school.gradesMap.entries())
          .map(([code, items]) => ({
            code,
            label: code === 'LAINNYA' ? 'Kelas Lainnya' : `Kelas ${code}`,
            items: [...items].sort((a, b) => {
              const nameCmp = a.rombel.name.localeCompare(b.rombel.name, 'id', {
                numeric: true,
                sensitivity: 'base',
              });
              if (nameCmp !== 0) return nameCmp;
              return b.material.createdAtMs - a.material.createdAtMs;
            }),
          }))
          .sort((a, b) => {
            const idxA = GRADE_ORDER.indexOf(
              a.code as (typeof GRADE_ORDER)[number]
            );
            const idxB = GRADE_ORDER.indexOf(
              b.code as (typeof GRADE_ORDER)[number]
            );
            if (idxA === -1 && idxB === -1) return a.label.localeCompare(b.label);
            if (idxA === -1) return 1;
            if (idxB === -1) return -1;
            return idxA - idxB;
          });

        const totalItems = grades.reduce((sum, g) => sum + g.items.length, 0);
        return {
          schoolKey: school.schoolKey,
          schoolLabel: school.schoolLabel,
          grades,
          totalItems,
        };
      })
      .sort((a, b) => {
        if (a.schoolKey === '__default_school__') return 1;
        if (b.schoolKey === '__default_school__') return -1;
        return a.schoolLabel.localeCompare(b.schoolLabel, 'id');
      });

    const activeSchoolObj = selectedSchoolKey
      ? groupedSchools.find((s) => s.schoolKey === selectedSchoolKey) || null
      : null;
    const activeGradeGroup =
      activeSchoolObj && selectedGradeCode
        ? activeSchoolObj.grades.find((g) => g.code === selectedGradeCode) || null
        : null;

    const gradeRombels = activeGradeGroup
      ? (() => {
          const rombelMap = new Map<
            string,
            {
              groupKey: string;
              rombel: Rombel;
              rombelIds: string[];
              teacherNames: string[];
              entries: Array<{ rombel: Rombel; material: RombelMaterialEntry }>;
            }
          >();
          for (const item of activeGradeGroup.items) {
            const key = normalizeClassKey(item.rombel.schoolName, item.rombel.name);
            const existing = rombelMap.get(key);
            if (existing) {
              existing.entries.push(item);
              if (!existing.rombelIds.includes(item.rombel.id)) {
                existing.rombelIds.push(item.rombel.id);
              }
              const tName = item.material.authorName || item.rombel.teacherName;
              if (tName && !existing.teacherNames.includes(tName)) {
                existing.teacherNames.push(tName);
              }
            } else {
              const tName = item.material.authorName || item.rombel.teacherName;
              rombelMap.set(key, {
                groupKey: key,
                rombel: item.rombel,
                rombelIds: [item.rombel.id],
                teacherNames: tName ? [tName] : [],
                entries: [item],
              });
            }
          }
          return Array.from(rombelMap.values())
            .map((group) => {
              const sortedEntries = [...group.entries].sort(
                (a, b) => b.material.createdAtMs - a.material.createdAtMs
              );
              const quizzes = getAssignmentsForRombelIds(group.rombelIds);
              return {
                ...group,
                rombel: sortedEntries[0].rombel,
                entries: sortedEntries,
                materials: sortedEntries.map((e) => e.material),
                quizzes,
              };
            })
            .sort((a, b) =>
              a.rombel.name.localeCompare(b.rombel.name, 'id', {
                numeric: true,
                sensitivity: 'base',
              })
            );
        })()
      : [];

    const activeRombelGroup =
      activeGradeGroup && selectedRombelGateId
        ? gradeRombels.find(
            (rg) =>
              rg.groupKey === selectedRombelGateId ||
              rg.rombelIds.includes(selectedRombelGateId)
          ) || null
        : null;

    const searchClassGroups = searchLower
      ? (() => {
          const map = new Map<
            string,
            {
              groupKey: string;
              schoolKey: string;
              gradeCode: string;
              rombel: Rombel;
              rombelIds: string[];
              entries: Array<{ rombel: Rombel; material: RombelMaterialEntry }>;
            }
          >();
          for (const entry of filteredEntries) {
            const cleanSchool = (entry.rombel.schoolName || '').trim();
            const schoolKey = cleanSchool ? cleanSchool.toLowerCase() : '__default_school__';
            const groupKey = normalizeClassKey(entry.rombel.schoolName, entry.rombel.name);
            const gradeCode =
              detectGradeCode(entry.rombel.name) ||
              detectGradeCode(entry.material.gradeLevel) ||
              'LAINNYA';
            const existing = map.get(groupKey);
            if (existing) {
              existing.entries.push(entry);
              if (!existing.rombelIds.includes(entry.rombel.id)) {
                existing.rombelIds.push(entry.rombel.id);
              }
            } else {
              map.set(groupKey, {
                groupKey,
                schoolKey,
                gradeCode,
                rombel: entry.rombel,
                rombelIds: [entry.rombel.id],
                entries: [entry],
              });
            }
          }
          return Array.from(map.values()).map((g) => {
            const sortedEntries = [...g.entries].sort(
              (a, b) => b.material.createdAtMs - a.material.createdAtMs
            );
            return {
              ...g,
              rombel: sortedEntries[0].rombel,
              entries: sortedEntries,
              quizzes: getAssignmentsForRombelIds(g.rombelIds),
            };
          });
        })()
      : [];

    return (
      <div>
        {studentTabSwitcher}
        <div
          className={`mx-auto max-w-3xl rounded-[24px] p-[2px] shadow-[0_14px_32px_-16px_rgba(14,116,144,0.34)] ${
            currentBucket === 'terdahulu'
              ? 'bg-[linear-gradient(125deg,#F59E0B_0%,#F97316_45%,#FB7185_100%)]'
              : 'bg-[linear-gradient(125deg,#2563EB_0%,#06B6D4_38%,#10B981_68%,#F59E0B_100%)]'
          }`}
        >
          <section
            aria-label="Pilih sekolah, kelas, rombel, dan materi siswa"
            className="overflow-hidden rounded-[22px] bg-white/95"
          >
            <div
              className={`flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 border-b px-3 py-3 sm:px-6 sm:py-5 ${
                currentBucket === 'terdahulu'
                  ? 'border-[#FED7AA] bg-[linear-gradient(100deg,#FEF3C7_0%,#FFF7ED_55%,#FFE4E6_100%)]'
                  : 'border-[#BAE6FD] bg-[linear-gradient(100deg,#DFF1FF_0%,#ECFEFF_54%,#FEF9C3_100%)]'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-4">
                <div className="flex h-10 w-10 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-xl sm:rounded-2xl border border-[#DCEBF7] bg-white p-1 sm:p-1.5 shadow-[0_6px_14px_-6px_rgba(37,99,235,0.28)]">
                  <img
                    src={APP_LOGO_SRC}
                    alt="Logo Co-Pilot Kelas Saku"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-[13.5px] sm:text-xl font-extrabold leading-snug tracking-tight text-[#0F2942] break-words">
                    {selectedGateEntry
                      ? `Masuk ke ${selectedGateEntry.rombel.name}${
                          selectedGateEntry.rombel.schoolName
                            ? ` · ${selectedGateEntry.rombel.schoolName}`
                            : ''
                        }`
                      : activeSchoolObj && activeGradeGroup && activeRombelGroup
                      ? `${activeRombelGroup.rombel.name} · Materi Terbit`
                      : activeSchoolObj && activeGradeGroup
                      ? `${activeSchoolObj.schoolLabel} · ${activeGradeGroup.label}`
                      : activeSchoolObj
                      ? `${activeSchoolObj.schoolLabel} · Pilih Kelas`
                      : currentBucket === 'terdahulu'
                      ? 'Materi Terdahulu'
                      : 'Materi Hari Ini'}
                  </h2>
                  <p className="mt-0.5 text-[11px] sm:text-xs leading-snug text-[#475569] break-words">
                    {selectedGateEntry
                      ? 'Ketik nama lengkapmu sesuai daftar siswa rombel ini untuk konfirmasi.'
                      : activeSchoolObj && activeGradeGroup && activeRombelGroup
                      ? `Pilih materi yang terbit di ${activeRombelGroup.rombel.name} untuk mulai belajar.`
                      : activeSchoolObj && activeGradeGroup
                      ? 'Klik rombel kelasmu (contoh: 6 A) untuk melihat materi yang terbit.'
                      : activeSchoolObj
                      ? 'Klik pilihan kelasmu terlebih dahulu untuk melihat daftar rombel.'
                      : currentBucket === 'terdahulu'
                      ? 'Materi kemarin yang masih bisa kamu pelajari hari ini (otomatis hilang besok).'
                      : 'Pilih sekolahmu untuk mulai belajar. (Materi tampil selama 2 hari.)'}
                  </p>
                </div>
              </div>
              {onRefreshRombels && !selectedGateEntry && (
                <button
                  type="button"
                  disabled={isLoadingRombels}
                  onClick={() => void onRefreshRombels()}
                  title="Muat ulang materi terbaru dari guru"
                  className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border bg-white/90 px-3 py-1.5 text-[11px] sm:text-xs font-bold shadow-xs transition-colors disabled:opacity-60 cursor-pointer ${
                    currentBucket === 'terdahulu'
                      ? 'border-[#FDBA74] text-[#B45309] hover:bg-[#FEF3C7]'
                      : 'border-[#7DD3FC] text-[#0369A1] hover:bg-[#E0F2FE]'
                  }`}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 shrink-0 ${isLoadingRombels ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Muat Ulang</span>
                </button>
              )}
            </div>

            {!selectedGateEntry ? (
              <div className="p-3 sm:p-6 space-y-3 sm:space-y-4">
                {activeSchoolObj && !searchLower ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (activeRombelGroup) {
                          setSelectedRombelGateId(null);
                        } else if (activeGradeGroup) {
                          setSelectedGradeCode(null);
                        } else {
                          setSelectedSchoolKey(null);
                        }
                      }}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#BAE6FD] bg-[#F0F9FF] px-3.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:border-[#2563EB] hover:bg-[#E0F2FE] transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {activeRombelGroup
                          ? `Kembali ke Rombel ${activeGradeGroup?.label || ''}`
                          : activeGradeGroup
                          ? 'Kembali ke Pilihan Kelas'
                          : 'Kembali ke Daftar Sekolah'}
                      </span>
                    </button>
                    <span className="text-xs font-semibold text-[#334155] tabular-nums">
                      {[
                        activeSchoolObj.schoolLabel,
                        activeGradeGroup?.label,
                        activeRombelGroup?.rombel.name,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 font-display text-sm sm:text-base font-extrabold text-[#0F2942]">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E0F2FE] text-[#1D4ED8]">
                        <Building2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>
                        {currentBucket === 'terdahulu'
                          ? `Daftar Sekolah Materi Terdahulu (${groupedSchools.length})`
                          : `Sekolah Terdaftar (${groupedSchools.length})`}
                      </span>
                    </h3>
                    {isLoadingRombels && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B647D]">
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin text-[#2563EB]"
                          aria-hidden="true"
                        />
                        <span>Memuat sekolah...</span>
                      </span>
                    )}
                  </div>
                )}

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Cari kelas, guru, atau materi"
                    value={rombelSearchQuery}
                    onChange={(e) => setRombelSearchQuery(e.target.value)}
                    placeholder="Cari kelas, guru, atau materi..."
                    className="w-full min-h-[44px] rounded-xl border-2 border-[#BAE6FD] bg-[#F0F9FF]/70 pl-10 pr-3.5 py-2 text-xs sm:text-sm text-[#0F2942] placeholder:text-[#64748B] focus:border-[#0284C7] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/30 transition-all"
                  />
                </div>

                {bucketEntries.length === 0 ? (
                  <div className="rounded-2xl border-2 border-dashed border-[#BAE6FD] bg-[#F8FBFE] p-6 text-center space-y-3">
                    <p className="text-xs sm:text-sm font-medium text-[#4B647D]">
                      {currentBucket === 'terdahulu'
                        ? 'Belum ada materi di menu Terdahulu. Materi di Materi Hari Ini (2 hari) otomatis pindah ke sini selama 1 hari sebelum terhapus otomatis.'
                        : 'Belum ada materi terbaru dalam 2 hari terakhir. Materi yang melewati 2 hari otomatis pindah ke Materi Terdahulu.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {onRefreshRombels && (
                        <button
                          type="button"
                          disabled={isLoadingRombels}
                          onClick={() => void onRefreshRombels()}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0284C7] px-4 py-2 text-xs font-bold text-white hover:bg-[#0369A1] disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${isLoadingRombels ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>Muat Ulang</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setActiveTab(
                            currentBucket === 'terdahulu' ? 'hari_ini' : 'terdahulu'
                          )
                        }
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#BAE6FD] bg-white px-4 py-2 text-xs font-bold text-[#1D4ED8] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors cursor-pointer"
                      >
                        {currentBucket === 'terdahulu' ? (
                          <>
                            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Lihat Materi Hari Ini</span>
                          </>
                        ) : (
                          <>
                            <History className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Buka Materi Terdahulu</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : filteredEntries.length === 0 ? (
                  <p className="rounded-2xl border-2 border-dashed border-[#BAE6FD] bg-[#F8FBFE] p-5 text-xs sm:text-sm text-[#4B647D]">
                    Tidak ada sekolah, rombel, atau materi yang cocok dengan pencarian &quot;
                    {rombelSearchQuery}&quot;.
                  </p>
                ) : searchLower ? (
                  /* Saat siswa mengetik pencarian, satu kelas tetap tampil dalam 1 kartu; klik untuk melihat materi/kuis terbarunya */
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 max-h-[460px] overflow-y-auto pr-0.5">
                    {searchClassGroups.map((group, searchIdx) => {
                      const newestMat = group.entries[0].material;
                      const palette =
                        studentCardPalettes[searchIdx % studentCardPalettes.length];
                      return (
                        <button
                          key={group.groupKey}
                          type="button"
                          onClick={() => {
                            setRombelSearchQuery('');
                            setSelectedSchoolKey(group.schoolKey);
                            setSelectedGradeCode(group.gradeCode);
                            setSelectedRombelGateId(group.groupKey);
                          }}
                          className={`group flex w-full min-w-0 items-center justify-between gap-3 rounded-2xl border-2 px-3.5 py-3 text-left shadow-[0_4px_12px_-8px_rgba(15,41,66,0.22)] transition-all cursor-pointer ${palette.card}`}
                        >
                          <div className="min-w-0">
                            <p className="font-display text-[11.5px] sm:text-sm font-extrabold leading-snug text-[#0F2942] break-words sm:truncate">
                              {group.rombel.name}
                              {group.rombel.schoolName ? ` · ${group.rombel.schoolName}` : ''}
                            </p>
                            <p
                              className={`text-[11px] font-bold tabular-nums truncate ${
                                currentBucket === 'terdahulu'
                                  ? 'text-[#B45309]'
                                  : palette.meta
                              }`}
                            >
                              {group.entries.length} materi
                              {group.quizzes.length > 0 ? ` · ${group.quizzes.length} kuis aktif` : ''}
                            </p>
                            <p className="text-[11px] font-semibold text-[#1D4ED8] truncate">
                              Terbaru: {newestMat.title}
                            </p>
                            <p className="text-[11px] text-[#4B647D] truncate">
                              Klik untuk pilih materi &amp; kuis
                            </p>
                          </div>
                          <span
                            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-xs transition-transform group-hover:translate-x-0.5 ${palette.arrow}`}
                          >
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : !activeSchoolObj ? (
                  /* Langkah 1: Hanya tampilkan Nama Sekolah */
                  <div className="grid grid-cols-1 gap-3">
                    {groupedSchools.map((school, schoolIdx) => {
                      const palette =
                        studentCardPalettes[schoolIdx % studentCardPalettes.length];
                      return (
                        <button
                          key={school.schoolKey}
                          type="button"
                          onClick={() => {
                            setSelectedSchoolKey(school.schoolKey);
                            setSelectedGradeCode(null);
                            setSelectedRombelGateId(null);
                          }}
                          className={`group flex w-full min-w-0 min-h-[64px] sm:min-h-[78px] items-center justify-between gap-2 sm:gap-4 rounded-2xl border-2 px-2.5 py-2.5 sm:px-4 sm:py-3.5 text-left shadow-[0_6px_16px_-10px_rgba(15,41,66,0.28)] transition-all cursor-pointer ${palette.card}`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5 sm:gap-4">
                            <span
                              className={`h-9 w-9 sm:h-14 sm:w-14 shrink-0 overflow-hidden rounded-xl sm:rounded-2xl border shadow-[0_6px_12px_-4px_rgba(37,99,235,0.4)] ${palette.emblem}`}
                            >
                              <img
                                src={schoolIconImg}
                                alt=""
                                aria-hidden="true"
                                className="h-full w-full scale-[1.08] object-cover"
                              />
                            </span>
                            <div className="min-w-0">
                              <p
                                title={school.schoolLabel}
                                className="font-display text-[12px] min-[380px]:text-[12.5px] sm:text-base font-extrabold leading-tight tracking-tight text-[#0F2942] break-words"
                              >
                                {school.schoolLabel}
                              </p>
                              <p
                                className={`mt-0.5 flex items-center gap-1 text-[10.5px] sm:text-xs font-semibold tabular-nums truncate ${palette.meta}`}
                              >
                                <GraduationCap
                                  className={`h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 ${palette.icon}`}
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {school.grades.length} kelas · Pilih kelas
                                </span>
                              </p>
                            </div>
                          </div>

                          <span
                            className={`inline-flex h-8 w-8 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition-transform group-hover:translate-x-0.5 ${palette.arrow}`}
                          >
                            <ArrowRight className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : !activeGradeGroup ? (
                  /* Langkah 2: Setelah klik Sekolah -> tampilkan pilihan Kelas saja */
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {activeSchoolObj.grades.map((group, groupIdx) => {
                      const palette =
                        studentCardPalettes[groupIdx % studentCardPalettes.length];
                      const rombelCount = new Set(
                        group.items.map((item) => item.rombel.id)
                      ).size;

                      return (
                        <button
                          key={`${activeSchoolObj.schoolKey}-${group.code}`}
                          type="button"
                          onClick={() => {
                            setSelectedGradeCode(group.code);
                            setSelectedRombelGateId(null);
                          }}
                          className={`group flex w-full min-w-0 min-h-[68px] items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left shadow-[0_6px_14px_-10px_rgba(15,41,66,0.24)] transition-all cursor-pointer ${palette.card}`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-base font-extrabold shadow-xs ${palette.emblem}`}
                            >
                              {group.code === 'LAINNYA' ? 'SD' : group.code}
                            </span>
                            <div className="min-w-0">
                              <p className="font-display text-sm sm:text-base font-extrabold text-[#0F2942] truncate">
                                {group.label}
                              </p>
                              <p
                                className={`text-xs font-semibold tabular-nums truncate ${palette.meta}`}
                              >
                                {rombelCount} rombel tersedia
                              </p>
                            </div>
                          </div>

                          <span
                            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-xs transition-transform group-hover:translate-x-0.5 ${palette.arrow}`}
                          >
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : !activeRombelGroup ? (
                  /* Langkah 3: Setelah klik Kelas -> tampilkan 1 kartu per kelas (materi & kuis terkumpul di dalamnya) */
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {gradeRombels.map((group, groupIdx) => {
                      const palette =
                        studentCardPalettes[groupIdx % studentCardPalettes.length];
                      return (
                        <button
                          key={group.groupKey}
                          type="button"
                          onClick={() => setSelectedRombelGateId(group.groupKey)}
                          className={`group flex w-full min-w-0 min-h-[68px] items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left shadow-[0_6px_14px_-10px_rgba(15,41,66,0.24)] transition-all cursor-pointer ${palette.card}`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div
                              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border shadow-xs ${palette.emblem}`}
                            >
                              <GraduationCap className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-display text-sm sm:text-base font-extrabold text-[#0F2942] truncate">
                                {group.rombel.name}
                              </p>
                              <p
                                className={`text-xs font-semibold truncate tabular-nums ${palette.meta}`}
                              >
                                {group.entries.length} materi
                                {group.quizzes.length > 0
                                  ? ` · ${group.quizzes.length} kuis aktif`
                                  : ''}
                                {group.teacherNames.length > 0
                                  ? ` · ${group.teacherNames[0]}`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-xs transition-transform group-hover:translate-x-0.5 ${palette.arrow}`}
                          >
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  /* Langkah 4: Setelah klik Rombel -> barulah tampil pilihan materi & kuis terbaru kelas itu */
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 max-h-[420px] overflow-y-auto pr-0.5">
                      {activeRombelGroup.entries.map(({ rombel, material }, idx) => {
                        const palette =
                          studentCardPalettes[idx % studentCardPalettes.length];
                        const matchedQuizzesForMat = filterAssignmentsForMaterial({
                          assignments: activeRombelGroup.quizzes,
                          rombelIds: activeRombelGroup.rombelIds,
                          targetMaterial: material,
                          siblingMaterials: activeRombelGroup.materials,
                        });
                        return (
                          <button
                            key={`${rombel.id}-${material.id}`}
                            type="button"
                            onClick={() => {
                              setSelectedGateChoice({
                                rombelId: rombel.id,
                                materialId: material.id,
                                bucket: currentBucket,
                              });
                              setTypedStudentName('');
                              setNameInputError(null);
                            }}
                            className={`group flex w-full min-w-0 items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-left shadow-[0_6px_14px_-10px_rgba(13,148,136,0.26)] transition-all cursor-pointer ${palette.card}`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-display text-sm sm:text-base font-extrabold text-[#0F2942] break-words">
                                  {material.title}
                                </p>
                                {idx === 0 && (
                                  <span className="rounded-md bg-gradient-to-r from-[#0D9488] to-[#059669] px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                                    Terbaru
                                  </span>
                                )}
                              </div>
                              <p className={`text-xs font-bold ${palette.meta}`}>
                                {material.subject} · {rombel.name}
                                {matchedQuizzesForMat.length > 0 && (
                                  <span className="text-[#0F766E]">
                                    {' '}
                                    · {matchedQuizzesForMat.length} kuis {material.subject}
                                  </span>
                                )}
                              </p>
                              <p
                                className={`text-[11px] font-semibold tabular-nums ${
                                  currentBucket === 'terdahulu'
                                    ? 'text-[#B45309]'
                                    : 'text-[#475569]'
                                }`}
                              >
                                Terbit {formatMaterialDateTime(material.createdAtMs)} · Guru:{' '}
                                {material.authorName || rombel.teacherName}
                              </p>
                            </div>

                            <span
                              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-xs transition-transform group-hover:translate-x-0.5 ${palette.arrow}`}
                            >
                              <ArrowRight className="h-5 w-5" aria-hidden="true" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <form
                onSubmit={(e) =>
                  handleIndependentNameSubmit(
                    e,
                    selectedGateEntry.rombel,
                    selectedGateEntry.material,
                    currentBucket
                  )
                }
                className="p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGateChoice(null);
                      setTypedStudentName('');
                      setNameInputError(null);
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#BAE6FD] bg-[#F0F9FF] px-3.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:border-[#2563EB] hover:bg-[#E0F2FE] transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {activeRombelGroup
                        ? `Kembali ke Materi ${activeRombelGroup.rombel.name}`
                        : activeGradeGroup
                        ? `Kembali ke ${activeGradeGroup.label}`
                        : 'Kembali ke Daftar Sekolah'}
                    </span>
                  </button>
                </div>

                <div className="rounded-2xl border-2 border-[#BAE6FD] bg-[linear-gradient(100deg,#EFF6FF_0%,#F8FCFF_60%,#FFFBEB_100%)] px-4 py-3.5 text-xs sm:text-sm space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-display text-sm sm:text-base font-extrabold text-[#0F2942]">
                      {selectedGateEntry.rombel.name}
                    </span>
                    {selectedGateEntry.rombel.schoolName && (
                      <span className="font-bold text-[#0F766E]">
                        · {selectedGateEntry.rombel.schoolName}
                      </span>
                    )}
                    <span className="font-bold text-[#1D4ED8]">
                      · {selectedGateEntry.material.subject}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B647D] tabular-nums">
                      <Calendar className="h-3 w-3 text-[#2563EB]" aria-hidden="true" />
                      <span>
                        Terbit {formatMaterialDateTime(selectedGateEntry.material.createdAtMs)}
                      </span>
                    </span>
                  </div>
                  <p className="text-[#334155]">
                    Guru:{' '}
                    <strong className="text-[#0F2942]">
                      {selectedGateEntry.material.authorName ||
                        selectedGateEntry.rombel.teacherName}
                    </strong>
                  </p>
                  <p className="text-[#0F766E]">
                    {currentBucket === 'terdahulu'
                      ? 'Materi terdahulu:'
                      : 'Materi hari ini:'}{' '}
                    <strong className="text-[#0F2942]">
                      {selectedGateEntry.material.title}
                    </strong>
                  </p>
                </div>

                <div>
                  <label
                    htmlFor={`student-name-${selectedGateEntry.rombel.id}`}
                    className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0F2942]"
                  >
                    <UserCheck
                      className="h-4 w-4 text-[#2563EB]"
                      aria-hidden="true"
                    />
                    <span>
                      Ketik Nama Lengkap Kamu (sesuai daftar siswa{' '}
                      {selectedGateEntry.rombel.name})
                    </span>
                  </label>
                  <input
                    id={`student-name-${selectedGateEntry.rombel.id}`}
                    type="text"
                    required
                    autoFocus
                    value={typedStudentName}
                    onChange={(e) => {
                      setTypedStudentName(e.target.value);
                      if (nameInputError) setNameInputError(null);
                    }}
                    placeholder="Ketik nama lengkapmu sesuai yang didaftarkan guru..."
                    className="mt-1.5 w-full min-h-[48px] rounded-xl border-2 border-[#CFE2F3] bg-[#F8FBFE] px-4 py-2.5 text-sm text-[#0F2942] placeholder:text-[#64748B] focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                  />
                </div>

                {nameInputError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
                  >
                    <AlertCircle
                      className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]"
                      aria-hidden="true"
                    />
                    <span>{nameInputError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-5 py-2.5 text-sm font-bold text-white shadow-[0_4px_14px_-2px_rgba(37,99,235,0.45)] hover:from-[#1D4ED8] hover:to-[#1E40AF] transition-all cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Konfirmasi &amp; Masuk Belajar</span>
                </button>
              </form>
            )}
          </section>
        </div>

        <p className="mt-4 flex items-center justify-center gap-2 text-center text-xs sm:text-sm font-semibold text-[#334155]">
          <img
            src={girlSmileIcon}
            alt=""
            aria-hidden="true"
            className="h-6 w-6 sm:h-7 sm:w-7 shrink-0 rounded-full border border-[#FCD34D] bg-[#FFF4CC] object-cover shadow-xs"
          />
          <span>Semangat Belajar, Teman-Teman!</span>
          <Rocket className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
        </p>
      </div>
    );
  }

  const sameClassMaterialEntries = sameClassRombels
    .flatMap((r) =>
      r.materials
        .filter(
          (m) =>
            !isMaterialPermanentlyExpired(m.createdAtMs) &&
            getMaterialLifecycleStage(m.createdAtMs) === currentBucket
        )
        .map((m) => ({ rombel: r, material: m }))
    )
    .sort((a, b) => b.material.createdAtMs - a.material.createdAtMs);

  return (
    <div className="min-w-0 space-y-4">
      {/* Overlay Peringatan Mode Fokus jika siswa berpindah tab / keluar layar penuh sebelum selesai */}
      {isFocusLocked && focusOverlayVisible && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Peringatan Mode Fokus Belajar"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/90 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border-2 border-[#F59E0B] bg-white p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#D97706]">
              <ShieldAlert className="h-8 w-8" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-extrabold text-[#0F2942]">
                Mode Fokus Belajar Aktif!
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed text-[#475569]">
                Kamu terdeteksi meninggalkan layar belajar sebelum selesai membaca materi dan
                mengerjakan kuis. Jangan membuka Google atau aplikasi lain dulu, ya!
              </p>
              {focusLeaveCount > 0 && (
                <p className="text-xs font-bold text-[#B45309] tabular-nums">
                  Catatan keluar layar: {focusLeaveCount}x
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setFocusOverlayVisible(false);
                requestFocusFullscreen();
              }}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-5 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#0F766E] transition-colors cursor-pointer"
            >
              <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Lanjutkan Belajar (Layar Penuh)</span>
            </button>
          </div>
        </div>
      )}

      {studentTabSwitcher}

      {/* Status Mode Fokus Belajar & Progres Kunci */}
      {isFocusLocked ? (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-[#F59E0B]/60 bg-[#FFFBEB] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 items-start gap-2.5 text-xs text-[#92400E]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-bold text-[#78350F]">
                Mode Fokus Aktif · Tidak bisa keluar sebelum tugas selesai
              </p>
              <p className="text-[11px] sm:text-xs">
                1. Baca Materi: <strong>{hasFinishedReading ? 'Selesai' : 'Belum'}</strong>
                {' · '}
                2. Kuis:{' '}
                <strong>
                  {classAssignments.length === 0
                    ? 'Tidak ada kuis'
                    : `${completedInClassCount}/${classAssignments.length} selesai`}
                </strong>
                {focusLeaveCount > 0 ? ` · Keluar layar: ${focusLeaveCount}x` : ''}
              </p>
            </div>
          </div>

          {!isFullscreenActive && (
            <button
              type="button"
              onClick={requestFocusFullscreen}
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#F59E0B]/60 bg-white px-3 py-1.5 text-xs font-bold text-[#92400E] hover:bg-[#FEF3C7]/60 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Layar Penuh</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-2xl border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2.5 text-xs font-semibold text-[#0F766E]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Selamat! Kamu sudah menyelesaikan materi dan kuis kelas ini. Mode Fokus terbuka dan kamu
            bebas keluar atau ganti kelas.
          </span>
        </div>
      )}

      {focusBlockMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" aria-hidden="true" />
          <span>{focusBlockMessage}</span>
        </div>
      )}

      {/* Bar Identitas Siswa Terkonfirmasi */}
      <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#7DD3FC] bg-[linear-gradient(100deg,#DBEAFE_0%,#CCFBF1_56%,#FEF3C7_100%)] px-3.5 py-2.5 shadow-[0_6px_16px_-10px_rgba(2,132,199,0.28)] sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3">
        <div className="flex min-w-0 items-center gap-2.5 text-xs sm:text-sm text-[#0F2942]">
          <div className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0D9488] to-[#0284C7] text-white shadow-xs">
            <UserCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-[#1B4D8E] truncate">
              {confirmedStudentName} · <span className="text-[#0F2942]">{selectedRombel.name}</span>
            </p>
            <p className="text-[11px] sm:text-xs text-[#4B647D] truncate">
              {selectedMaterial.subject}
              {selectedRombel.schoolName ? ` · ${selectedRombel.schoolName}` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (isFocusLocked) {
              showFocusBlockedNotice();
              return;
            }
            onResetStudentIdentity();
          }}
          className={`inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors shrink-0 ${
            isFocusLocked
              ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] cursor-not-allowed'
              : 'border-[#7DD3FC] bg-white text-[#1B4D8E] hover:border-[#0284C7] hover:bg-[#F0F9FF] cursor-pointer'
          }`}
        >
          {isFocusLocked ? (
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#B45309]" aria-hidden="true" />
          ) : (
            <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>Ganti Kelas / Nama</span>
        </button>
      </div>

      {/* Paket Kelas: Materi & Tanya Jawab vs Kerjakan Kuis (Terbuka setelah Selesai Membaca) */}
      <div
        role="tablist"
        aria-label={`Paket belajar ${selectedRombel.name}`}
        className="grid w-full grid-cols-2 gap-1.5 rounded-2xl border border-[#BAE6FD] bg-white/95 p-1.5 shadow-[0_6px_18px_-12px_rgba(2,132,199,0.24)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={inClassView === 'materi'}
          onClick={() => {
            setInClassView('materi');
            setQuizLockedNotice(null);
          }}
          className={`inline-flex min-w-0 min-h-[44px] items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            inClassView === 'materi'
              ? 'bg-gradient-to-r from-[#2563EB] to-[#0284C7] text-white shadow-[0_4px_12px_-3px_rgba(37,99,235,0.45)]'
              : 'text-[#4B647D] hover:bg-[#F0F9FF] hover:text-[#1D4ED8]'
          }`}
        >
          <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Baca Materi</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={inClassView === 'kuis'}
          onClick={() => {
            if (!hasFinishedReading) {
              setQuizLockedNotice(
                'Baca materi terlebih dahulu, lalu klik tombol "Selesai Membaca" di bawah materi untuk lanjut mengerjakan kuis.'
              );
              document
                .getElementById('selesai-membaca-box')
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              return;
            }
            setQuizLockedNotice(null);
            setInClassView('kuis');
          }}
          className={`inline-flex min-w-0 min-h-[44px] items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            inClassView === 'kuis'
              ? 'bg-gradient-to-r from-[#0D9488] to-[#059669] text-white shadow-[0_4px_12px_-3px_rgba(13,148,136,0.45)]'
              : !hasFinishedReading
              ? 'bg-[#F8FAFC] text-[#64748B] hover:bg-[#F1F5F9]'
              : 'text-[#4B647D] hover:bg-[#F0FDFA] hover:text-[#0D9488]'
          }`}
        >
          {hasFinishedReading ? (
            <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#B45309]" aria-hidden="true" />
          )}
          <span className="truncate">
            Kerjakan Kuis
            {classAssignments.length > 0 ? ` (${classAssignments.length})` : ''}
          </span>
        </button>
      </div>

      {quizLockedNotice && inClassView === 'materi' && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-medium text-[#92400E]"
        >
          <Lock className="h-4 w-4 shrink-0 mt-0.5 text-[#B45309]" aria-hidden="true" />
          <span>{quizLockedNotice}</span>
        </div>
      )}

      {inClassView === 'kuis' ? (
        <StudentExamView
          lockedRombel={selectedRombel}
          lockedRombelIds={sameClassRombelIds}
          lockedMaterialTitle={selectedMaterial.title}
          lockedMaterialSubject={selectedMaterial.subject}
          lockedAssignments={classAssignments}
          verifiedStudentName={confirmedStudentName}
          completedAssignmentIds={completedAssignmentIds}
          isLoadingLockedAssignments={isLoadingAssignments}
          onRefreshLockedAssignments={() => refreshExamAssignments({ force: true })}
          onBackToMateri={() => setInClassView('materi')}
          onQuizCompleted={(assignmentId) => {
            setCompletedAssignmentIds((prev) =>
              prev.includes(assignmentId) ? prev : [...prev, assignmentId]
            );
          }}
          onExitToStudentHome={handleExitToStudentHome}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 items-start">
          {/* Tanya Co-Pilot · Kirim ke Guru: Selalu terbuka & tetap di bawah materi */}
          <section
            id="tanya-copilot"
            aria-label="Kirim pertanyaan langsung ke guru"
            className="order-2 min-w-0 lg:col-span-12 overflow-hidden rounded-2xl border border-[#CFE2F3] bg-white"
          >
            {/* Compact Header */}
            <div className="flex items-center gap-2.5 border-b border-[#D8E6F3] bg-gradient-to-r from-[#EFF6FF] via-[#F8FBFE] to-[#F0FDFA] px-4 py-2.5">
              <img
                src={APP_LOGO_SRC}
                alt="Logo Co-Pilot Kelas Saku"
                referrerPolicy="no-referrer"
                className="h-7 w-7 shrink-0 rounded-lg border border-[#BAE6FD] object-contain bg-white p-0.5"
              />
              <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <h2 className="font-display text-sm font-bold text-[#0F2942] truncate">
                  Tanya Co-Pilot · Kirim ke Guru
                </h2>
                <span className="text-[11px] text-[#4B647D] truncate">
                  ({selectedMaterial.authorName || selectedRombel.teacherName} · {selectedRombel.name})
                </span>
              </div>
            </div>

            {/* Form Kolom Pertanyaan & Kirim */}
            <form
              onSubmit={handleFormSubmit}
              className="p-3 sm:p-4 space-y-2 bg-white"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <textarea
                  rows={2}
                  maxLength={500}
                  value={inputText}
                  onChange={(e) => {
                    setInputText(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void submitStudentQuestionToTeacher();
                    }
                  }}
                  placeholder="Tulis pertanyaanmu untuk guru di sini..."
                  className="min-w-0 flex-1 resize-none rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] placeholder:text-[#64748B] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                />

                <button
                  type="submit"
                  disabled={isSending || inputText.trim().length < 2}
                  aria-label="Kirim pertanyaan ke guru"
                  className="inline-flex min-h-[44px] w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {isSending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{isSending ? 'Mengirim...' : 'Kirim'}</span>
                </button>
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#64748B] tabular-nums">
                <span>Tekan Enter untuk mengirim langsung ke guru.</span>
                <span>{inputText.length}/500</span>
              </div>
            </form>

            {/* Notifikasi Sukses / Error */}
            {questionSuccessMsg && (
              <div
                role="status"
                className="border-t border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-xs font-medium text-[#0F766E]"
              >
                {questionSuccessMsg}
              </div>
            )}
            {errorMsg && (
              <div
                role="alert"
                className="border-t border-[#FDE68A] bg-[#FFFBEB] px-4 py-2 text-xs text-[#92400E]"
              >
                {errorMsg}
              </div>
            )}

            {/* Riwayat Pertanyaan Terkirim (tampil hanya setelah ada pertanyaan dikirim) */}
            {sentQuestions.length > 0 && (
              <div className="border-t border-[#E5EFF8] bg-[#F8FBFE] px-4 py-2.5 space-y-1.5">
                {sentQuestions.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#0F2942]"
                  >
                    <p className="min-w-0 flex-1 break-words">
                      <span className="font-semibold text-[#1B4D8E]">Pertanyaanmu:</span>{' '}
                      {item.text}
                    </p>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-[#0F766E] tabular-nums">
                      <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Terkirim · {item.recordedAt}</span>
                    </span>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
            )}
          </section>

          {/* Materi Pelajaran Siswa + Tombol Selesai Membaca */}
          <aside
            id="materi-siswa"
            className="order-1 min-w-0 lg:col-span-12 flex flex-col"
          >
            <section className="flex flex-1 flex-col rounded-2xl border border-[#CFE2F3] bg-white p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#1B4D8E]">
                    <BookOpen className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-base sm:text-lg font-bold text-[#0F2942] break-words">
                      Materi {selectedRombel.name}
                    </h2>
                    <p className="text-xs sm:text-sm font-medium text-[#4B647D] break-words">
                      {materi.subject} · {materi.gradeLevel}
                    </p>
                    {selectedMaterial && (
                      <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-[#0D9488] tabular-nums">
                        <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {selectedSessionBucket === 'terdahulu'
                            ? 'Materi Terdahulu'
                            : 'Materi Hari Ini'}{' '}
                          · Terbit{' '}
                          {formatMaterialDateTime(
                            selectedMaterial.createdAtMs || selectedRombel.materialUpdatedAtMs
                          )}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                {hasFinishedReading && classAssignments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setInClassView('kuis')}
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#0F766E] hover:bg-[#CCFBF1] transition-colors cursor-pointer"
                  >
                    <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Kerjakan Kuis ({classAssignments.length})</span>
                  </button>
                )}
              </div>

              {sameClassMaterialEntries.length > 1 && onSwitchMaterial && (
                <div className="mt-3 rounded-xl border border-[#DCEAF6] bg-[#F8FBFE] p-2.5 space-y-1.5">
                  <span className="block text-[11px] font-bold text-[#1B4D8E]">
                    Pilihan Materi di Kelas {selectedRombel.name} ({sameClassMaterialEntries.length})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {sameClassMaterialEntries.map(({ rombel, material }, idx) => {
                      const isActive =
                        material.id === selectedMaterial.id &&
                        rombel.id === selectedRombel.id;
                      return (
                        <button
                          key={`${rombel.id}-${material.id}`}
                          type="button"
                          onClick={() => {
                            if (
                              material.id !== selectedMaterial.id ||
                              rombel.id !== selectedRombel.id
                            ) {
                              setHasFinishedReading(false);
                              setShowFullMateri(false);
                              setQuizLockedNotice(null);
                              setInClassView('materi');
                            }
                            onSwitchMaterial(rombel, material);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            isActive
                              ? 'border-[#1B4D8E] bg-[#1B4D8E] text-white'
                              : 'border-[#CFE2F3] bg-white text-[#1E3A5F] hover:border-[#1B4D8E]/50 hover:bg-[#EFF6FF]'
                          }`}
                        >
                          <span className="truncate max-w-[200px]">{material.title}</span>
                          {idx === 0 && (
                            <span
                              className={`rounded px-1 text-[9px] font-bold ${
                                isActive
                                  ? 'bg-white/25 text-white'
                                  : 'bg-[#CCFBF1] text-[#0F766E]'
                              }`}
                            >
                              Terbaru
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <h3 className="mt-3.5 font-display text-base sm:text-lg font-bold text-[#0D9488] break-words">
                {materi.title}
              </h3>

              <div className="mt-2.5 flex-1 rounded-xl border border-[#E5EFF8] bg-[#F8FBFE] p-3.5 sm:p-5 text-[14px] sm:text-[15px] leading-relaxed text-[#1E3A5F]">
                <div
                  className={
                    showFullMateri
                      ? 'max-h-[60vh] sm:max-h-[540px] overflow-y-auto pr-1 whitespace-pre-line break-words'
                      : 'line-clamp-8 whitespace-pre-line break-words'
                  }
                >
                  {materi.content}
                </div>
                {(materi.content.length > 360 || materi.content.split('\n').length > 7) && (
                  <button
                    type="button"
                    onClick={() => setShowFullMateri((prev) => !prev)}
                    className="mt-3 inline-flex min-h-[36px] items-center text-xs font-semibold text-[#1B4D8E] hover:text-[#0D9488] hover:underline cursor-pointer"
                  >
                    {showFullMateri ? 'Ringkas tampilan materi' : 'Tampilkan materi penuh'}
                  </button>
                )}
              </div>

              {materi.attachment && (
                <p className="mt-3 text-xs text-[#4B647D]">
                  Lampiran guru:{' '}
                  <span className="font-semibold text-[#0F2942]">{materi.attachment.name}</span>
                </p>
              )}

              {/* Fitur Selesai Membaca: Siswa wajib klik sebelum lanjut mengerjakan kuis */}
              <div
                id="selesai-membaca-box"
                className={`mt-4 flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                  hasFinishedReading
                    ? 'border-[#99F6E4] bg-[#F0FDFA]'
                    : 'border-[#BAE6FD] bg-[#EFF6FF]/70'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-[#0F2942]">
                    {hasFinishedReading
                      ? 'Bacaan materi telah diselesaikan!'
                      : 'Sudah selesai membaca materi di atas?'}
                  </p>
                  <p className="text-[11px] sm:text-xs text-[#4B647D]">
                    {hasFinishedReading
                      ? classAssignments.length > 0
                        ? 'Kuis kelas sudah terbuka. Klik tombol di samping untuk mulai mengerjakan.'
                        : 'Kamu sudah menyelesaikan bacaan materi ini.'
                      : 'Klik tombol Selesai Membaca terlebih dahulu agar menu Kerjakan Kuis dapat dibuka.'}
                  </p>
                </div>

                {!hasFinishedReading ? (
                  <button
                    type="button"
                    onClick={() => {
                      setHasFinishedReading(true);
                      setQuizLockedNotice(null);
                      void refreshExamAssignments();
                    }}
                    className="inline-flex min-h-[46px] w-full sm:w-auto shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs hover:bg-[#0F766E] transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Selesai Membaca</span>
                  </button>
                ) : classAssignments.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuizLockedNotice(null);
                      setInClassView('kuis');
                    }}
                    className="inline-flex min-h-[46px] w-full sm:w-auto shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1B4D8E] px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs hover:bg-[#163E73] transition-colors cursor-pointer"
                  >
                    <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Lanjut Kerjakan Kuis ({classAssignments.length})</span>
                  </button>
                ) : (
                  <span className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#99F6E4] bg-white px-4 py-2 text-xs font-bold text-[#0F766E] shrink-0">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Selesai Dibaca</span>
                  </span>
                )}
              </div>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
