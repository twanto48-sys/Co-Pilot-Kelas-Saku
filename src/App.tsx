import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  Lock,
  LogIn,
  Settings,
} from 'lucide-react';
import studentHeroSd from './assets/images/student_hero_sd_1797617448900.jpg';
import { HeaderBar } from './components/HeaderBar';
import { StudentModeView } from './components/StudentModeView';
import { StudentSplashScreen } from './components/StudentSplashScreen';

function isDynamicImportError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('Loading chunk') ||
    msg.includes('error loading dynamically imported module')
  );
}

function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  cacheKey: string
) {
  return lazy(async () => {
    try {
      const mod = await factory();
      try {
        window.sessionStorage.removeItem(`ks_lazy_retry_${cacheKey}`);
      } catch {
        // Abaikan jika sessionStorage tidak tersedia
      }
      return mod;
    } catch (firstError) {
      if (!isDynamicImportError(firstError)) {
        throw firstError;
      }
      // Coba ulang sekali setelah jeda singkat untuk mengatasi gangguan jaringan sementara
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        const mod = await factory();
        try {
          window.sessionStorage.removeItem(`ks_lazy_retry_${cacheKey}`);
        } catch {
          // Abaikan
        }
        return mod;
      } catch (retryError) {
        try {
          const alreadyReloaded =
            window.sessionStorage.getItem(`ks_lazy_retry_${cacheKey}`) === '1';
          if (!alreadyReloaded) {
            window.sessionStorage.setItem(`ks_lazy_retry_${cacheKey}`, '1');
            window.location.reload();
            return new Promise<{ default: T }>(() => {});
          }
        } catch {
          // Abaikan dan teruskan ke ErrorBoundary
        }
        throw retryError;
      }
    }
  });
}

const TeacherModeView = lazyWithRetry(
  () =>
    import('./components/TeacherModeView').then((m) => ({
      default: m.TeacherModeView,
    })),
  'TeacherModeView'
);
const InitiatorInfoModal = lazyWithRetry(
  () =>
    import('./components/InitiatorInfoModal').then((m) => ({
      default: m.InitiatorInfoModal,
    })),
  'InitiatorInfoModal'
);
const LoginModal = lazyWithRetry(
  () => import('./components/LoginModal').then((m) => ({ default: m.LoginModal })),
  'LoginModal'
);
const RulesModal = lazyWithRetry(
  () => import('./components/RulesModal').then((m) => ({ default: m.RulesModal })),
  'RulesModal'
);
const SettingsModal = lazyWithRetry(
  () =>
    import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
  'SettingsModal'
);
import { auth, ensureFirestoreOnline, testFirestoreConnection } from './firebase';
import {
  addRombelStudentLog,
  ensureRombelForTeacherAccess,
  flushExpiredMaterialsCleanup,
  formatMaterialDateTime,
  getTeacherRoleLabel,
  isMaterialPermanentlyExpired,
  listRombelsWithStudents,
  loadActiveSdMaterial,
  loadTeacherWorkspace,
  publishActiveSdMaterial,
  resolveUserRole,
  saveTeacherWorkspaceMateri,
} from './services/accessService';
import {
  deleteExamAssignmentApi,
  syncAllExamAssignmentsApi,
} from './services/kelasSakuApi';
import type {
  AppMode,
  MateriGuru,
  Rombel,
  RombelMaterialEntry,
  StudentChatMessage,
  StudentPortalTab,
  TeacherAccessRecord,
} from './types/kelasSaku';

const INITIAL_WELCOME_MESSAGE: StudentChatMessage = {
  id: 'msg-welcome',
  role: 'model',
  text: [
    'Halo! Saya **Co-Pilot Kelas Saku**, teman belajarmu hari ini.',
    '',
    '- Kirim pertanyaanmu atau tulis **langkah kerjamu** seputar **materi guru SD hari ini**.',
    '',
    'Yuk, ketik bagian mana yang sedang kamu pelajari sekarang!',
  ].join('\n'),
  timestamp: 'Siap membantu',
};

const DEFAULT_INITIAL_MATERI: MateriGuru = {
  id: 'k5-mtk',
  title: 'Operasi Hitung Pecahan & Pecahan Senilai',
  subject: 'Matematika',
  gradeLevel: 'Kelas V SD (Fase C)',
  content: `Topik: Pecahan Senilai, Penjumlahan, dan Pengurangan Pecahan (Kelas 5 SD)
1. Mengenal Pecahan: Pecahan ditulis a/b, dengan 'a' pembilang dan 'b' penyebut.
2. Pecahan Senilai: Pembilang dan penyebut dikali atau dibagi bilangan yang sama (bukan nol). Contoh: 1/2 = 2/4 = 3/6.
3. Penjumlahan & Pengurangan Berpenyebut Sama: Jumlahkan/kurangkan pembilang saja, penyebut TETAP.
4. Berbeda Penyebut: Samakan penyebut dengan KPK terlebih dahulu, ubah pembilang dengan pengali yang sama, lalu hitung pembilangnya. Jangan menjumlahkan penyebut dengan penyebut!`,
};

export default function App() {
  // Aplikasi selalu dibuka pada Mode Siswa (termasuk saat reload atau dari bookmark)
  const [portalView, setPortalView] = useState<AppMode>('siswa');
  const [showSplash, setShowSplash] = useState<boolean>(true);
  const [studentTab, setStudentTab] = useState<StudentPortalTab>('hari_ini');
  const [materi, setMateri] = useState<MateriGuru>(DEFAULT_INITIAL_MATERI);
  const [messages, setMessages] = useState<StudentChatMessage[]>([
    INITIAL_WELCOME_MESSAGE,
  ]);

  const [rulesOpen, setRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [initiatorInfoOpen, setInitiatorInfoOpen] = useState(false);
  const [mobileGuruToolbarOpen, setMobileGuruToolbarOpen] = useState(false);

  // Firebase Auth & RBAC state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthorizedTeacher, setIsAuthorizedTeacher] = useState(false);
  const [isInisiator, setIsInisiator] = useState(false);
  const [teacherRecord, setTeacherRecord] =
    useState<TeacherAccessRecord | null>(null);

  // Rombel & Student confirmation state
  const [firestoreRombels, setFirestoreRombels] = useState<Rombel[]>([]);
  const [isLoadingRombels, setIsLoadingRombels] = useState<boolean>(true);
  const [selectedRombelId, setSelectedRombelId] = useState<string | null>(null);
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const [selectedSessionBucket, setSelectedSessionBucket] = useState<
    'hari_ini' | 'terdahulu' | null
  >(null);
  const [confirmedStudentId, setConfirmedStudentId] = useState<string | null>(
    null
  );
  const [confirmedStudentName, setConfirmedStudentName] = useState<string | null>(
    null
  );
  const [studentFocusLocked, setStudentFocusLocked] = useState(false);
  const [focusLockAlertNonce, setFocusLockAlertNonce] = useState(0);

  // Material publish feedback
  const [isPublishingMateri, setIsPublishingMateri] = useState(false);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);

  const materiRef = useRef(materi);
  materiRef.current = materi;
  const publishNoticeTimerRef = useRef<number | null>(null);
  const rombelsCountRef = useRef(0);
  rombelsCountRef.current = firestoreRombels.length;
  const rombelsInFlightRef = useRef<Promise<void> | null>(null);

  const showTimedPublishNotice = (message: string, durationMs = 3500) => {
    if (publishNoticeTimerRef.current !== null) {
      window.clearTimeout(publishNoticeTimerRef.current);
    }
    setPublishNotice(message);
    publishNoticeTimerRef.current = window.setTimeout(() => {
      setPublishNotice(null);
      publishNoticeTimerRef.current = null;
    }, durationMs);
  };

  useEffect(() => {
    if (portalView !== 'siswa' && showSplash) {
      setShowSplash(false);
    }
  }, [portalView, showSplash]);

  useEffect(() => {
    // Bersihkan penanda URL Portal Guru saat aplikasi pertama dibuka agar selalu mulai di Mode Siswa
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      const lowerPath = path.toLowerCase();
      const params = new URLSearchParams(window.location.search);
      const isGuruPath = lowerPath === '/guru' || lowerPath.startsWith('/guru/');
      const isGuruParam = params.get('akses') === 'guru';
      const isGuruHash = window.location.hash.toLowerCase() === '#guru';
      if (isGuruPath || isGuruParam || isGuruHash) {
        if (isGuruParam) params.delete('akses');
        const nextQuery = params.toString();
        const nextPath = isGuruPath ? '/' : path;
        const nextUrl = `${nextPath}${nextQuery ? `?${nextQuery}` : ''}`;
        try {
          window.history.replaceState(null, '', nextUrl);
        } catch {
          // Abaikan jika browser membatasi history.replaceState
        }
      }
    }

    return () => {
      if (publishNoticeTimerRef.current !== null) {
        window.clearTimeout(publishNoticeTimerRef.current);
      }
    };
  }, []);

  const selectedRombel =
    firestoreRombels.find((r) => r.id === selectedRombelId) || null;

  const activeSelectedRombelMaterials = selectedRombel
    ? selectedRombel.materials.filter(
        (m) => !isMaterialPermanentlyExpired(m.createdAtMs)
      )
    : [];

  const selectedMaterial: RombelMaterialEntry | null =
    selectedRombel && selectedMaterialId
      ? activeSelectedRombelMaterials.find((m) => m.id === selectedMaterialId) ||
        activeSelectedRombelMaterials[0] ||
        null
      : activeSelectedRombelMaterials[0] || null;

  const refreshRombels = async (options?: { force?: boolean }) => {
    const force = Boolean(options?.force);
    if (!force && rombelsInFlightRef.current) {
      return rombelsInFlightRef.current;
    }
    const task = (async () => {
      setIsLoadingRombels(true);
      try {
        const loaded = await listRombelsWithStudents({ force });
        rombelsCountRef.current = loaded.length;
        setFirestoreRombels(loaded);

        if (selectedRombelId) {
          const matched = loaded.find((r) => r.id === selectedRombelId);
          if (!matched) {
            setSelectedRombelId(null);
            setSelectedMaterialId(null);
            setSelectedSessionBucket(null);
            setConfirmedStudentId(null);
            setConfirmedStudentName(null);
          } else if (
            selectedMaterialId &&
            !matched.materials.some((m) => m.id === selectedMaterialId)
          ) {
            setSelectedRombelId(null);
            setSelectedMaterialId(null);
            setSelectedSessionBucket(null);
            setConfirmedStudentId(null);
            setConfirmedStudentName(null);
          }
        }
      } catch {
        // Abaikan jika gagal membaca daftar kelas agar tidak memicu crash UI
      } finally {
        setIsLoadingRombels(false);
        rombelsInFlightRef.current = null;
      }
    })();
    rombelsInFlightRef.current = task;
    return task;
  };

  const syncRoleAndWorkspace = async (targetUser: User | null) => {
    try {
      const roleInfo = await resolveUserRole(targetUser);
      setIsAuthorizedTeacher(roleInfo.isAuthorizedTeacher);
      setIsInisiator(roleInfo.isInisiator);
      setTeacherRecord(roleInfo.record);

      if (targetUser && roleInfo.isAuthorizedTeacher) {
        const ws = await loadTeacherWorkspace(targetUser.uid);
        if (ws.materi) {
          setMateri(ws.materi);
        }

        if (
          roleInfo.record &&
          roleInfo.record.role === 'guru' &&
          roleInfo.record.schoolClass.trim().length >= 2
        ) {
          try {
            await ensureRombelForTeacherAccess({
              name: roleInfo.record.schoolClass,
              schoolName: roleInfo.record.schoolName || '',
              teacherName: roleInfo.record.displayName,
              ownerUid: targetUser.uid,
              defaultMateri: ws.materi || materiRef.current,
            });
          } catch {
            // Abaikan bila gagal menyinkronkan rombel otomatis saat login
          }
          await refreshRombels();
        } else if (rombelsCountRef.current === 0) {
          await refreshRombels();
        }

        void flushExpiredMaterialsCleanup({
          uid: targetUser.uid,
          isInisiator: roleInfo.isInisiator,
          role: roleInfo.record?.role || (roleInfo.isInisiator ? 'inisiator' : null),
          assignedSchoolName: roleInfo.record?.schoolName || '',
          assignedClassName: roleInfo.record?.schoolClass || '',
          deleteAssignmentFn: async (assignmentId) => {
            const idToken = await targetUser.getIdToken();
            await deleteExamAssignmentApi(idToken, assignmentId);
          },
        }).then((deletedCount) => {
          if (deletedCount > 0) {
            void refreshRombels();
          }
        });

        void targetUser
          .getIdToken()
          .then((idToken) => syncAllExamAssignmentsApi(idToken))
          .catch(() => {
            // Sinkronisasi kuis latar belakang tidak menghalangi akses Portal Guru
          });
      }
    } catch {
      setIsAuthorizedTeacher(false);
      setIsInisiator(false);
      setTeacherRecord(null);
    }
  };

  useEffect(() => {
    void testFirestoreConnection();
    void refreshRombels();

    loadActiveSdMaterial()
      .then((saved) => {
        if (saved) setMateri(saved);
      })
      .catch(() => {
        // Gunakan materi SD bawaan jika belum ada dokumen tersimpan
      });

    const handleOnline = () => {
      void ensureFirestoreOnline().then(() => {
        void refreshRombels();
        loadActiveSdMaterial()
          .then((saved) => {
            if (saved) setMateri(saved);
          })
          .catch(() => {});
        if (auth.currentUser) {
          void syncRoleAndWorkspace(auth.currentUser);
        }
      });
    };

    window.addEventListener('online', handleOnline);

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      await syncRoleAndWorkspace(nextUser);
      setAuthReady(true);
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      unsubscribe();
    };
  }, []);

  // Pintasan keyboard tersembunyi (Ctrl+Shift+G) & sinkron hash #guru untuk Portal Guru
  const studentFocusLockedRef = useRef(studentFocusLocked);
  studentFocusLockedRef.current = studentFocusLocked;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (studentFocusLockedRef.current) {
          setFocusLockAlertNonce((n) => n + 1);
          return;
        }
        setPortalView('guru');
      }
    };
    const handleHashChange = () => {
      if (window.location.hash.toLowerCase() === '#guru') {
        if (studentFocusLockedRef.current) {
          setFocusLockAlertNonce((n) => n + 1);
          window.history.replaceState(null, '', window.location.pathname);
          return;
        }
        setPortalView('guru');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  const handleLockToStudentMode = () => {
    setRulesOpen(false);
    setSettingsOpen(false);
    setLoginOpen(false);
    setPortalView('siswa');
    void refreshRombels();
    if (window.location.hash === '#guru') {
      window.history.replaceState(null, '', window.location.pathname);
    }
  };

  const handleEnterGuruPortal = () => {
    setPortalView('guru');
  };

  const buildPersonalizedWelcome = (
    studentName?: string | null,
    rombel?: Rombel | null,
    materialEntry?: RombelMaterialEntry | null
  ): StudentChatMessage => {
    if (studentName && rombel) {
      const topicTitle = materialEntry?.title || rombel.materialTitle;
      const topicSubject = materialEntry?.subject || rombel.subject;
      const dateSuffix = materialEntry?.createdAtMs
        ? ` (${formatMaterialDateTime(
            rombel.materialUpdatedAtMs || materialEntry.createdAtMs
          )})`
        : '';
      return {
        id: `msg-welcome-${Date.now()}`,
        role: 'model',
        text: [
          `Halo **${studentName}**! Selamat belajar bersama **Co-Pilot Kelas Saku** di **${rombel.name}**.`,
          '',
          `- Kita belajar topik **${topicTitle}** (${topicSubject})${dateSuffix}.`,
          '- Ketik pertanyaan atau langkah kerjamu agar saya bantu pahami langkah demi langkah.',
          '',
          'Bagian mana yang ingin kamu coba pahami sekarang?',
        ].join('\n'),
        timestamp: 'Siap membantu',
      };
    }
    return INITIAL_WELCOME_MESSAGE;
  };

  const handleConfirmStudentIdentity = (
    rombel: Rombel,
    studentId: string,
    studentName: string,
    materialEntry: RombelMaterialEntry,
    bucket: 'hari_ini' | 'terdahulu'
  ) => {
    setSelectedRombelId(rombel.id);
    setSelectedMaterialId(materialEntry.id);
    setSelectedSessionBucket(bucket);
    setConfirmedStudentId(studentId);
    setConfirmedStudentName(studentName);
    setMessages([buildPersonalizedWelcome(studentName, rombel, materialEntry)]);
  };

  const handleResetStudentIdentity = () => {
    setStudentFocusLocked(false);
    setConfirmedStudentId(null);
    setConfirmedStudentName(null);
    setSelectedRombelId(null);
    setSelectedMaterialId(null);
    setSelectedSessionBucket(null);
    setStudentTab('hari_ini');
    setMessages([INITIAL_WELCOME_MESSAGE]);
  };

  const handleSwitchMaterial = (
    rombel: Rombel,
    materialEntry: RombelMaterialEntry
  ) => {
    setSelectedRombelId(rombel.id);
    setSelectedMaterialId(materialEntry.id);
    setMessages([
      buildPersonalizedWelcome(confirmedStudentName, rombel, materialEntry),
    ]);
  };

  const handleAppendMessages = (
    newMsgs: StudentChatMessage[],
    logContext?: { question: string; hasPhoto: boolean }
  ) => {
    setMessages((prev) => [...prev, ...newMsgs]);

    if (
      logContext &&
      selectedRombel &&
      confirmedStudentId &&
      confirmedStudentName
    ) {
      const nowTime = new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());

      void addRombelStudentLog({
        rombelId: selectedRombel.id,
        rombelName: selectedRombel.name,
        studentId: confirmedStudentId,
        studentName: confirmedStudentName,
        question: logContext.question,
        studentAttempt: logContext.hasPhoto
          ? 'Mengirim foto coretan langkah kerja'
          : logContext.question,
        errorNote: 'Tercatat otomatis dari percakapan Mode Siswa',
        recordedAt: `${nowTime} WIB`,
        source: 'Sesi Siswa',
      }).catch(() => {
        // Tetap biarkan chat siswa lancar bila penulisan log latar belakang gagal
      });
    }
  };

  const handleSendQuestionToTeacher = async (
    questionText: string
  ): Promise<{ ok: boolean; error?: string; recordedAt?: string }> => {
    const cleanQuestion = questionText.trim().replace(/\s+/g, ' ').slice(0, 500);
    if (cleanQuestion.length < 2) {
      return {
        ok: false,
        error: 'Tulis pertanyaan minimal 2 huruf terlebih dahulu.',
      };
    }
    if (!selectedRombel || !confirmedStudentId || !confirmedStudentName) {
      return {
        ok: false,
        error: 'Identitas kelas atau nama siswa belum terverifikasi. Silakan pilih kelas ulang.',
      };
    }

    const nowTime = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
    const recordedAt = `${nowTime} WIB`;
    const noteText = selectedMaterial
      ? `Pertanyaan materi: ${selectedMaterial.subject} - ${selectedMaterial.title}`
      : 'Pertanyaan langsung dari Mode Siswa';

    try {
      await addRombelStudentLog({
        rombelId: selectedRombel.id,
        rombelName: selectedRombel.name,
        studentId: confirmedStudentId,
        studentName: confirmedStudentName,
        question: cleanQuestion,
        studentAttempt: '-',
        errorNote: noteText.slice(0, 300),
        recordedAt,
        source: 'Sesi Siswa',
      });
      return { ok: true, recordedAt };
    } catch {
      return {
        ok: false,
        error: 'Pertanyaan belum berhasil terkirim ke guru. Periksa koneksi internet lalu coba lagi.',
      };
    }
  };

  const handleResetChat = () => {
    setMessages([
      buildPersonalizedWelcome(confirmedStudentName, selectedRombel, selectedMaterial),
    ]);
  };

  const handleSavePersonalDraft = async () => {
    if (!user || !isAuthorizedTeacher) return;
    if (materi.title.trim().length < 2 || materi.content.trim().length < 10) {
      showTimedPublishNotice(
        'Isi judul topik (minimal 2 huruf) dan materi (minimal 10 huruf) terlebih dahulu.'
      );
      return;
    }
    setIsPublishingMateri(true);
    setPublishNotice(null);
    try {
      await saveTeacherWorkspaceMateri(user.uid, materi);
      showTimedPublishNotice('Draf materi SD tersimpan di ruang kerja pribadi Anda.');
    } catch {
      setPublishNotice('Gagal menyimpan draf pribadi. Periksa panjang teks materi.');
    } finally {
      setIsPublishingMateri(false);
    }
  };

  const handlePublishMateri = async () => {
    if (!user || !isAuthorizedTeacher) return;
    if (materi.title.trim().length < 2 || materi.content.trim().length < 10) {
      showTimedPublishNotice(
        'Isi judul topik (minimal 2 huruf) dan materi (minimal 10 huruf) sebelum disimpan.'
      );
      return;
    }
    setIsPublishingMateri(true);
    setPublishNotice(null);
    try {
      await Promise.all([
        saveTeacherWorkspaceMateri(user.uid, materi),
        publishActiveSdMaterial(materi, user),
      ]);

      showTimedPublishNotice(
        'Materi [MATERI_GURU] tersimpan. Buat/pilih kelas di menu Buat Kelas, klik "Terapkan Materi", lalu terbitkan setelah daftar siswa resmi ditambahkan.',
        4500
      );
    } catch {
      setPublishNotice('Gagal menyimpan materi ke database. Periksa kembali isi materi.');
    } finally {
      setIsPublishingMateri(false);
    }
  };

  const activeTeacherName =
    teacherRecord?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    undefined;

  const activeTeacherClass =
    teacherRecord?.schoolClass ||
    (isInisiator ? 'Inisiator' : getTeacherRoleLabel(teacherRecord?.role));

  const headerTeacherLabel = user ? activeTeacherName || 'Akun Guru' : null;

  return (
    <div
      id="top"
      className={`min-h-screen overflow-x-hidden flex flex-col ${
        portalView === 'guru'
          ? 'guru-soft-theme bg-[#E6EAEF] text-[#162A3F]'
          : 'siswa-modern-theme bg-[#F4F9FF] text-[#0F2942]'
      }`}
    >
      <HeaderBar
        portalView={portalView}
        isAuthorizedTeacher={isAuthorizedTeacher}
        teacherLabel={headerTeacherLabel}
        studentTab={studentTab}
        isFocusLocked={portalView === 'siswa' && studentFocusLocked}
        onFocusLockBlocked={() => setFocusLockAlertNonce((n) => n + 1)}
        onSelectStudentTab={setStudentTab}
        onResetStudentChat={handleResetChat}
        onEnterGuruPortal={() => {
          if (portalView === 'siswa' && studentFocusLocked) {
            setFocusLockAlertNonce((n) => n + 1);
            return;
          }
          handleEnterGuruPortal();
        }}
        onLockToStudentMode={handleLockToStudentMode}
        onOpenRules={() => setRulesOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenLogin={() => setLoginOpen(true)}
      />

      <main className="mx-auto w-full min-w-0 max-w-[1280px] flex-1 space-y-4 sm:space-y-6 px-3 py-3.5 sm:px-6 lg:px-8 lg:py-7">
        {/* MODE SISWA TERISOLASI: Hanya menampilkan materi & pendamping belajar siswa */}
        {portalView === 'siswa' ? (
          <>
            <div
              className={`mx-auto w-full ${
                confirmedStudentName &&
                selectedRombel &&
                selectedMaterial &&
                studentTab === selectedSessionBucket
                  ? 'max-w-[1280px]'
                  : 'max-w-3xl'
              } rounded-[24px] bg-[linear-gradient(120deg,#2563EB_0%,#06B6D4_38%,#10B981_68%,#F59E0B_100%)] p-[2px] shadow-[0_12px_30px_-14px_rgba(37,99,235,0.34)]`}
            >
              <section className="relative overflow-hidden rounded-[22px] bg-[linear-gradient(100deg,#CBE8FF_0%,#E6F9FF_48%,#FEF3C7_100%)]">
                {/* Generated student illustration smoothly blended on the right */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 flex w-[92px] min-[390px]:w-[108px] sm:w-[270px] items-end justify-end overflow-hidden"
                >
                  <img
                    src={studentHeroSd}
                    alt=""
                    className="h-full w-auto max-w-none translate-x-2 sm:translate-x-2 object-cover object-[72%_20%]"
                  />
                  <div className="absolute inset-y-0 left-0 w-10 sm:w-28 bg-gradient-to-r from-[#E6F9FF] via-[#E6F9FF]/75 to-transparent" />
                </div>

                <div className="relative z-10 flex min-h-[76px] sm:min-h-[136px] flex-col justify-center px-3 py-3 pr-[78px] min-[390px]:px-3.5 min-[390px]:pr-[94px] sm:px-7 sm:py-5 sm:pr-[245px]">
                  <h1 className="flex items-center gap-1.5 sm:gap-2.5 font-display text-[15px] min-[390px]:text-[16.5px] font-extrabold tracking-tight text-[#0F2942] sm:text-[28px] leading-tight whitespace-nowrap">
                    <span className="inline-flex h-7 w-7 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-gradient-to-br from-[#2563EB] via-[#0284C7] to-[#0D9488] text-white shadow-[0_6px_14px_-4px_rgba(2,132,199,0.55)]">
                      <BookOpen className="h-3.5 w-3.5 sm:h-5 sm:w-5" aria-hidden="true" />
                    </span>
                    <span className="whitespace-nowrap">Ruang Belajar Siswa</span>
                  </h1>
                  {confirmedStudentName &&
                  selectedRombel &&
                  selectedMaterial &&
                  studentTab === selectedSessionBucket ? (
                    <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-sm font-medium leading-snug text-[#334155] break-words">
                      {selectedSessionBucket === 'terdahulu'
                        ? 'Materi Terdahulu'
                        : 'Materi Hari Ini'}{' '}
                      {selectedRombel.name}:{' '}
                      <span className="font-semibold text-[#1D4ED8]">
                        {selectedMaterial.title}
                      </span>
                      {' · '}
                      <span>
                        {selectedMaterial.subject} ({selectedMaterial.gradeLevel}) ·{' '}
                        Terbit{' '}
                        {formatMaterialDateTime(
                          selectedMaterial.createdAtMs || selectedRombel.materialUpdatedAtMs
                        )}
                      </span>
                    </p>
                  ) : studentTab === 'simulasi_tka' ? (
                    <p className="mt-1 sm:mt-1.5 max-w-md text-[11px] sm:text-sm font-medium leading-snug sm:leading-relaxed text-[#334155]">
                      Simulasi Ujian Sekolah &amp; Tes Kemampuan Akademik (TKA) khusus Kelas 6 menggunakan Nama Lengkap dan PIN.
                    </p>
                  ) : studentTab === 'terdahulu' ? (
                    <p className="mt-1 sm:mt-1.5 max-w-md text-[11px] sm:text-sm font-medium leading-snug sm:leading-relaxed text-[#334155]">
                      Arsip materi kelas selama 1 hari setelah melewati 2 hari di Materi Hari Ini, lalu terhapus otomatis.
                    </p>
                  ) : (
                    <p className="mt-1 sm:mt-1.5 max-w-md text-[11px] sm:text-sm font-medium leading-snug sm:leading-relaxed text-[#334155]">
                      Pilih kelasmu untuk mempelajari materi terbaru dan mengerjakan kuis dari gurumu.
                    </p>
                  )}
                </div>
              </section>
            </div>

            <div id="materi-terdahulu">
              <StudentModeView
                materi={
                  confirmedStudentName && selectedRombel && selectedMaterial
                    ? {
                        id: selectedMaterial.id,
                        title: selectedMaterial.title,
                        subject: selectedMaterial.subject,
                        gradeLevel: selectedMaterial.gradeLevel,
                        content: selectedMaterial.content,
                        attachment: null,
                      }
                    : materi
                }
                rombels={firestoreRombels}
                selectedRombel={selectedRombel}
                selectedMaterial={selectedMaterial}
                selectedSessionBucket={selectedSessionBucket}
                confirmedStudentName={confirmedStudentName}
                isLoadingRombels={isLoadingRombels}
                onRefreshRombels={() => refreshRombels({ force: true })}
                activeTab={studentTab}
                onChangeTab={setStudentTab}
                onConfirmStudentIdentity={handleConfirmStudentIdentity}
                onSwitchMaterial={handleSwitchMaterial}
                onResetStudentIdentity={handleResetStudentIdentity}
                onFocusLockChange={setStudentFocusLocked}
                focusLockAlertNonce={focusLockAlertNonce}
                messages={messages}
                onAppendMessages={handleAppendMessages}
                onSendQuestionToTeacher={handleSendQuestionToTeacher}
                onResetChat={handleResetChat}
              />
            </div>
          </>
        ) : (
          /* PORTAL GURU: Hanya muncul jika diakses lewat /guru, #guru, ?akses=guru, Ctrl+Shift+G, atau triple-click logo */
          <>
            <section className="flex flex-col gap-2 rounded-xl border border-[#CFE2F3] bg-gradient-to-r from-[#EFF6FF] via-white to-[#F0FDFA] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-2.5">
              <div className="min-w-0">
                {/* Mobile: klik judul untuk menampilkan/menyembunyikan Materi aktif & tombol menu */}
                <button
                  type="button"
                  onClick={() => setMobileGuruToolbarOpen((prev) => !prev)}
                  aria-expanded={mobileGuruToolbarOpen}
                  aria-controls="guru-mobile-header-details"
                  className="flex w-full items-center justify-between gap-2 text-left sm:hidden cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D8E]"
                >
                  <span className="font-display text-sm font-bold leading-snug tracking-tight text-[#0F2942]">
                    PORTAL GURU
                  </span>
                  {mobileGuruToolbarOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-[#4B647D]" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#4B647D]" aria-hidden="true" />
                  )}
                </button>
                <h1 className="hidden sm:block font-display text-base font-bold leading-snug tracking-tight text-[#0F2942]">
                  PORTAL GURU
                </h1>

                <p
                  id="guru-mobile-header-details"
                  className={`mt-1 text-[11px] sm:mt-0.5 sm:text-xs text-[#4B647D] break-words ${
                    mobileGuruToolbarOpen ? 'block' : 'hidden sm:block'
                  }`}
                >
                  Materi aktif:{' '}
                  <span className="font-semibold text-[#1B4D8E]">{materi.title}</span>
                  {' · '}
                  <span>
                    {materi.subject} ({materi.gradeLevel})
                  </span>
                </p>
              </div>

              <div className="flex flex-col gap-2 self-stretch sm:flex-row sm:flex-wrap sm:items-center sm:self-auto shrink-0">
                <div
                  className={`flex-wrap items-center gap-2 ${
                    mobileGuruToolbarOpen ? 'flex' : 'hidden sm:flex'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setInitiatorInfoOpen(true)}
                    aria-label="Informasi Aplikasi dan Biodata Inisiator"
                    title="Informasi Aplikasi & Biodata Inisiator"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#CFE2F3] bg-white text-[#1B4D8E] hover:border-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer transition-colors"
                  >
                    <AlertCircle className="h-5 w-5" aria-hidden="true" />
                  </button>
                  {isAuthorizedTeacher && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#DC2626] px-3 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] cursor-pointer transition-colors whitespace-nowrap shadow-xs"
                      >
                        <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Pengaturan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRulesOpen(true)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs font-semibold text-[#1B4D8E] hover:border-[#1B4D8E]/50 hover:bg-[#E0F2FE]/50 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Aturan AI</span>
                      </button>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleLockToStudentMode}
                  className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F766E] cursor-pointer transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Buka Mode Siswa</span>
                </button>
              </div>
            </section>

            {!authReady ? (
              <div className="flex items-center justify-center rounded-2xl border border-[#D8E6F3] bg-white p-12">
                <div className="flex items-center gap-2.5 text-sm text-[#4B647D]">
                  <Loader2 className="h-5 w-5 animate-spin text-[#1B4D8E]" aria-hidden="true" />
                  <span>Memeriksa akses Mode Guru...</span>
                </div>
              </div>
            ) : !isAuthorizedTeacher ? (
              <section
                aria-label="Menu login Mode Guru"
                className="mx-auto max-w-xl rounded-2xl border border-[#CFE2F3] bg-white p-6 sm:p-8 text-center"
              >
                <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#B45309]">
                  <Lock className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="mt-4 font-display text-lg font-bold text-[#0F2942]">
                  {!user
                    ? 'Login Mode Guru untuk Memulai Pekerjaan'
                    : 'Akun Belum Terdaftar sebagai Guru SD'}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#4B647D]">
                  {!user
                    ? 'Silakan login dengan akun Google guru Anda agar dapat mengakses ruang kerja materi SD pribadi, analisis miskonsepsi kelas, dan pembuat kuis.'
                    : `Anda sedang login sebagai ${user.email}, namun akun ini belum ditambahkan oleh Inisiator. Silakan ganti ke akun guru terdaftar atau hubungi Inisiator.`}
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setLoginOpen(true)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1B4D8E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#163E73] cursor-pointer transition-colors"
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    <span>{!user ? 'Login Akun Guru' : 'Ganti Akun / Cek Status'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLockToStudentMode}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-5 py-2.5 text-sm font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/50 cursor-pointer transition-colors"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Kembali ke Mode Siswa</span>
                  </button>
                </div>
              </section>
            ) : (
              <>
                <Suspense
                  fallback={
                    <div className="flex items-center justify-center rounded-2xl border border-[#D8E6F3] bg-white p-10">
                      <div className="flex items-center gap-2.5 text-sm text-[#4B647D]">
                        <Loader2 className="h-5 w-5 animate-spin text-[#1B4D8E]" aria-hidden="true" />
                        <span>Memuat ruang kerja guru...</span>
                      </div>
                    </div>
                  }
                >
                  <TeacherModeView
                    materi={materi}
                    onChangeMateri={setMateri}
                    onPublishMateri={handlePublishMateri}
                    onSavePersonalDraft={handleSavePersonalDraft}
                    isPublishingMateri={isPublishingMateri}
                    publishNotice={publishNotice}
                    activeTeacherName={activeTeacherName}
                    activeTeacherClass={activeTeacherClass}
                    activeUserUid={user?.uid}
                    isInisiator={isInisiator}
                    teacherRecord={teacherRecord}
                    rombels={firestoreRombels}
                    isLoadingRombels={isLoadingRombels}
                    onRefreshRombels={() => refreshRombels({ force: true })}
                    onUpdateRombelsLocal={setFirestoreRombels}
                  />
                </Suspense>
              </>
            )}
          </>
        )}
      </main>

      {/* Footer ringkas dengan tanggal pembaruan, Versi 3.0, dan nama Inisiator */}
      <footer
        className={`mt-4 py-2.5 ${
          portalView === 'siswa'
            ? 'border-t border-[#BFDBFE]/75 bg-white/80 backdrop-blur-sm'
            : 'border-t border-[#D8E6F3] bg-white/90'
        }`}
      >
        <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-8 space-y-0.5 text-[10px] sm:text-[11px] leading-snug text-[#64748B]">
          <div className="flex flex-col items-center gap-0.5 text-center sm:flex-row sm:justify-between sm:gap-2">
            <div className="flex flex-wrap items-center justify-center gap-x-1.5 sm:justify-start">
              <span className="font-medium text-[#0F2942]">Co-Pilot Kelas Saku</span>
              <span className="text-[#94A3B8]" aria-hidden="true">
                ·
              </span>
              <span>
                {portalView === 'siswa' ? 'Ruang Belajar Siswa' : 'PORTAL GURU'}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-1.5 tabular-nums sm:justify-end">
              {typeof __APP_UPDATED_AT__ === 'string' && __APP_UPDATED_AT__ && (
                <>
                  <span>Diperbarui {__APP_UPDATED_AT__}</span>
                  <span className="text-[#94A3B8]" aria-hidden="true">
                    ·
                  </span>
                </>
              )}
              <span className="font-medium text-[#1B4D8E]">
                Versi {typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '3.0'}
              </span>
            </div>
          </div>

          <p className="text-center tracking-wide">
            Inisiator:{' '}
            <span className="font-semibold text-[#334155]">TRISWANTO, S.I.P.</span>
          </p>
        </div>
      </footer>

      {/* Modal khusus guru hanya dirender saat berada di Portal Guru */}
      {portalView === 'guru' && (
        <Suspense fallback={null}>
          {initiatorInfoOpen && (
            <InitiatorInfoModal
              isOpen={initiatorInfoOpen}
              onClose={() => setInitiatorInfoOpen(false)}
              user={user}
              isInisiator={isInisiator}
            />
          )}

          {rulesOpen && (
            <RulesModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />
          )}

          {loginOpen && (
            <LoginModal
              isOpen={loginOpen}
              onClose={() => setLoginOpen(false)}
              user={user}
              authReady={authReady}
              isAuthorizedTeacher={isAuthorizedTeacher}
              isInisiator={isInisiator}
              teacherRecord={teacherRecord}
              onRefreshRole={() => syncRoleAndWorkspace(auth.currentUser)}
              onStartTeacherWork={() => setPortalView('guru')}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}

          {settingsOpen && (
            <SettingsModal
              isOpen={settingsOpen}
              onClose={() => setSettingsOpen(false)}
              user={user}
              authReady={authReady}
              isAuthorizedTeacher={isAuthorizedTeacher}
              isInisiator={isInisiator}
              defaultMateri={materi}
              onRefreshRole={() => syncRoleAndWorkspace(auth.currentUser)}
              onRombelsChanged={() => refreshRombels({ force: true })}
            />
          )}
        </Suspense>
      )}
      {/* Splash Screen pembuka: hanya tampil saat awal membuka aplikasi di Ruang Belajar Siswa SD */}
      {showSplash && portalView === 'siswa' && (
        <StudentSplashScreen onFinish={() => setShowSplash(false)} />
      )}
    </div>
  );
}
