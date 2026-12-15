import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  BookOpen,
  Info,
  Loader2,
  Lock,
  LogIn,
  Settings,
} from 'lucide-react';
import { HeaderBar } from './components/HeaderBar';
import { LoginModal } from './components/LoginModal';
import { RulesModal } from './components/RulesModal';
import { SettingsModal } from './components/SettingsModal';
import { StudentModeView } from './components/StudentModeView';
import { TeacherModeView } from './components/TeacherModeView';
import {
  INITIAL_STUDENT_LOGS,
  PRESET_MATERI_GURU,
} from './data/kelasSakuPresets';
import { auth, testFirestoreConnection } from './firebase';
import {
  addTeacherWorkspaceLog,
  deleteTeacherWorkspaceLog,
  ensureRombelForTeacherAccess,
  formatMaterialDate,
  listRombelsWithStudents,
  loadActiveSdMaterial,
  loadTeacherWorkspace,
  publishActiveSdMaterial,
  resolveUserRole,
  saveTeacherWorkspaceMateri,
  updateRombelMaterial,
} from './services/accessService';
import type {
  AppMode,
  MateriGuru,
  Rombel,
  RombelMaterialEntry,
  StudentChatMessage,
  StudentErrorLog,
  StudentPortalTab,
  TeacherAccessRecord,
} from './types/kelasSaku';

const INITIAL_WELCOME_MESSAGE: StudentChatMessage = {
  id: 'msg-welcome',
  role: 'model',
  text: [
    'Halo! Saya **Co-Pilot Kelas Saku**, teman belajarmu hari ini.',
    '',
    '- Kirim pertanyaanmu seputar **materi guru SD hari ini**.',
    '- Kamu juga bisa unggah **foto coretan PR** untuk saya periksa langkahnya.',
    '',
    'Yuk, ketik bagian mana yang sedang kamu pelajari sekarang!',
  ].join('\n'),
  timestamp: 'Siap membantu',
};

function detectInitialPortalView(): AppMode {
  if (typeof window === 'undefined') return 'siswa';
  const path = window.location.pathname.toLowerCase();
  const search = new URLSearchParams(window.location.search);
  const hash = window.location.hash.toLowerCase();
  if (
    path === '/guru' ||
    path.startsWith('/guru/') ||
    search.get('akses') === 'guru' ||
    hash === '#guru'
  ) {
    return 'guru';
  }
  return 'siswa';
}

export default function App() {
  const [portalView, setPortalView] = useState<AppMode>(detectInitialPortalView);
  const [studentTab, setStudentTab] = useState<StudentPortalTab>('hari_ini');
  const [materi, setMateri] = useState<MateriGuru>(PRESET_MATERI_GURU[0]);
  const [messages, setMessages] = useState<StudentChatMessage[]>([
    INITIAL_WELCOME_MESSAGE,
  ]);
  const [studentLogs, setStudentLogs] =
    useState<StudentErrorLog[]>(INITIAL_STUDENT_LOGS);

  const [rulesOpen, setRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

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
  const [confirmedStudentName, setConfirmedStudentName] = useState<string | null>(
    null
  );

  // Material publish feedback
  const [isPublishingMateri, setIsPublishingMateri] = useState(false);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);

  const materiRef = useRef(materi);
  materiRef.current = materi;

  const selectedRombel =
    firestoreRombels.find((r) => r.id === selectedRombelId) || null;

  const selectedMaterial: RombelMaterialEntry | null =
    selectedRombel && selectedMaterialId
      ? selectedRombel.materials.find((m) => m.id === selectedMaterialId) ||
        selectedRombel.materials[0] ||
        null
      : selectedRombel?.materials[0] || null;

  const refreshRombels = async () => {
    setIsLoadingRombels(true);
    try {
      const loaded = await listRombelsWithStudents();
      setFirestoreRombels(loaded);

      if (selectedRombelId) {
        const matched = loaded.find((r) => r.id === selectedRombelId);
        if (!matched) {
          setSelectedRombelId(null);
          setSelectedMaterialId(null);
          setSelectedSessionBucket(null);
          setConfirmedStudentName(null);
        } else if (
          selectedMaterialId &&
          !matched.materials.some((m) => m.id === selectedMaterialId)
        ) {
          setSelectedRombelId(null);
          setSelectedMaterialId(null);
          setSelectedSessionBucket(null);
          setConfirmedStudentName(null);
        }
      }
    } catch {
      // Abaikan jika gagal membaca daftar kelas agar tidak memicu crash UI
    } finally {
      setIsLoadingRombels(false);
    }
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
        if (ws.logs.length > 0) {
          setStudentLogs(ws.logs);
        } else {
          setStudentLogs(INITIAL_STUDENT_LOGS);
        }

        if (
          roleInfo.record &&
          roleInfo.record.role === 'guru' &&
          roleInfo.record.schoolClass.trim().length >= 2
        ) {
          try {
            await ensureRombelForTeacherAccess({
              name: roleInfo.record.schoolClass,
              teacherName: roleInfo.record.displayName,
              ownerUid: targetUser.uid,
              defaultMateri: ws.materi || materiRef.current,
            });
          } catch {
            // Abaikan bila gagal menyinkronkan rombel otomatis saat login
          }
        }

        await refreshRombels();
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

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      await syncRoleAndWorkspace(nextUser);
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  // Pintasan keyboard tersembunyi (Ctrl+Shift+G) & sinkron hash #guru untuk Portal Guru
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setPortalView('guru');
      }
    };
    const handleHashChange = () => {
      if (window.location.hash.toLowerCase() === '#guru') {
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
        ? ` (${formatMaterialDate(materialEntry.createdAtMs)})`
        : '';
      return {
        id: `msg-welcome-${Date.now()}`,
        role: 'model',
        text: [
          `Halo **${studentName}**! Selamat belajar bersama **Co-Pilot Kelas Saku** di **${rombel.name}**.`,
          '',
          `- Kita belajar topik **${topicTitle}** (${topicSubject})${dateSuffix}.`,
          '- Ketik pertanyaanmu atau unggah **foto coretan PR** agar saya bantu langkah demi langkah.',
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
    studentName: string,
    materialEntry: RombelMaterialEntry,
    bucket: 'hari_ini' | 'terdahulu'
  ) => {
    setSelectedRombelId(rombel.id);
    setSelectedMaterialId(materialEntry.id);
    setSelectedSessionBucket(bucket);
    setConfirmedStudentName(studentName);
    setMessages([buildPersonalizedWelcome(studentName, rombel, materialEntry)]);
  };

  const handleResetStudentIdentity = () => {
    setConfirmedStudentName(null);
    setSelectedRombelId(null);
    setSelectedMaterialId(null);
    setSelectedSessionBucket(null);
    setMessages([INITIAL_WELCOME_MESSAGE]);
  };

  const handleAppendMessages = (
    newMsgs: StudentChatMessage[],
    logContext?: { question: string; hasPhoto: boolean }
  ) => {
    setMessages((prev) => [...prev, ...newMsgs]);

    if (logContext) {
      const nowTime = new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());

      const loggedName =
        confirmedStudentName && selectedRombel
          ? `${confirmedStudentName} (${selectedRombel.name})`
          : 'Siswa SD (Sesi Saku)';

      const newLog: StudentErrorLog = {
        id: `log-live-${Date.now()}`,
        studentName: loggedName,
        question: logContext.question,
        studentAttempt: logContext.hasPhoto
          ? 'Mengirim foto coretan langkah kerja'
          : logContext.question,
        errorNote: 'Tercatat otomatis dari percakapan Mode Siswa',
        recordedAt: `${nowTime} WIB`,
        source: 'Sesi Siswa',
      };

      setStudentLogs((prev) => [newLog, ...prev]);

      if (user && isAuthorizedTeacher) {
        void addTeacherWorkspaceLog(user.uid, newLog).catch(() => {
          // Tetap simpan di memori sesi bila penulisan background gagal
        });
      }
    }
  };

  const handleResetChat = () => {
    setMessages([
      buildPersonalizedWelcome(confirmedStudentName, selectedRombel, selectedMaterial),
    ]);
  };

  const handleAddManualLog = (
    log: Omit<StudentErrorLog, 'id' | 'recordedAt' | 'source'>
  ) => {
    const nowTime = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());

    const created: StudentErrorLog = {
      ...log,
      id: `log-manual-${Date.now()}`,
      recordedAt: `${nowTime} WIB`,
      source: 'Catatan Kelas',
    };

    setStudentLogs((prev) => [created, ...prev]);

    if (user && isAuthorizedTeacher) {
      void addTeacherWorkspaceLog(user.uid, created).catch(() => {
        // Abaikan kegagalan sinkron latar belakang agar UI tetap responsif
      });
    }
  };

  const handleRemoveLog = (id: string) => {
    setStudentLogs((prev) => prev.filter((item) => item.id !== id));
    if (user && isAuthorizedTeacher && !id.startsWith('log-sd-')) {
      void deleteTeacherWorkspaceLog(user.uid, id).catch(() => {
        // Abaikan jika dokumen bawaan lokal
      });
    }
  };

  const handleSavePersonalDraft = async () => {
    if (!user || !isAuthorizedTeacher) return;
    if (materi.title.trim().length < 2 || materi.content.trim().length < 10) {
      setPublishNotice('Isi judul topik (minimal 2 huruf) dan materi (minimal 10 huruf) terlebih dahulu.');
      setTimeout(() => setPublishNotice(null), 3500);
      return;
    }
    setIsPublishingMateri(true);
    setPublishNotice(null);
    try {
      await saveTeacherWorkspaceMateri(user.uid, materi);
      setPublishNotice('Draf materi SD tersimpan di ruang kerja pribadi Anda.');
      setTimeout(() => setPublishNotice(null), 3500);
    } catch {
      setPublishNotice('Gagal menyimpan draf pribadi. Periksa panjang teks materi.');
    } finally {
      setIsPublishingMateri(false);
    }
  };

  const handlePublishMateri = async () => {
    if (!user || !isAuthorizedTeacher) return;
    if (materi.title.trim().length < 2 || materi.content.trim().length < 10) {
      setPublishNotice('Isi judul topik (minimal 2 huruf) dan materi (minimal 10 huruf) sebelum diterapkan.');
      setTimeout(() => setPublishNotice(null), 3500);
      return;
    }
    setIsPublishingMateri(true);
    setPublishNotice(null);
    try {
      const assignedClassLower = teacherRecord?.schoolClass?.trim().toLowerCase() || '';
      const targetRombels = firestoreRombels.filter(
        (r) =>
          r.ownerUid === user.uid ||
          (!isInisiator &&
            assignedClassLower &&
            r.name.trim().toLowerCase() === assignedClassLower)
      );

      await Promise.all([
        saveTeacherWorkspaceMateri(user.uid, materi),
        publishActiveSdMaterial(materi, user),
        ...targetRombels.map((r) =>
          updateRombelMaterial(r.id, {
            gradeLevel: materi.gradeLevel,
            subject: materi.subject,
            materialTitle: materi.title,
            materialContent: materi.content,
            ownerUid: user.uid,
            authorName:
              teacherRecord?.displayName || user.displayName || 'Guru SD',
          })
        ),
      ]);

      await refreshRombels();
      setPublishNotice(
        targetRombels.length > 0
          ? 'Materi SD tersimpan dan langsung diperbarui ke kelas Anda di Mode Siswa.'
          : 'Materi SD tersimpan di ruang kerja Anda dan diterapkan ke Mode Siswa.'
      );
      setTimeout(() => setPublishNotice(null), 3500);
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
    teacherRecord?.schoolClass || (isInisiator ? 'Inisiator' : 'Guru SD');

  const headerTeacherLabel = user ? activeTeacherName || 'Akun Guru' : null;

  return (
    <div id="top" className="min-h-screen bg-[#F4F8FB] text-[#0F2942] flex flex-col">
      <HeaderBar
        portalView={portalView}
        isAuthorizedTeacher={isAuthorizedTeacher}
        teacherLabel={headerTeacherLabel}
        studentTab={studentTab}
        onSelectStudentTab={setStudentTab}
        onResetStudentChat={handleResetChat}
        onEnterGuruPortal={handleEnterGuruPortal}
        onLockToStudentMode={handleLockToStudentMode}
        onOpenRules={() => setRulesOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenLogin={() => setLoginOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1280px] flex-1 space-y-6 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        {/* MODE SISWA TERISOLASI: Hanya menampilkan materi & pendamping belajar siswa */}
        {portalView === 'siswa' ? (
          <>
            <section className="flex flex-col gap-3 rounded-2xl border border-[#CFE2F3] bg-gradient-to-r from-[#E0F2FE]/80 via-white to-[#FEF3C7]/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-[#0F2942] sm:text-2xl text-balance">
                  Ruang Belajar Siswa SD
                </h1>
                {confirmedStudentName &&
                selectedRombel &&
                selectedMaterial &&
                studentTab === selectedSessionBucket ? (
                  <p className="mt-1 text-xs sm:text-sm text-[#4B647D]">
                    {selectedSessionBucket === 'terdahulu'
                      ? 'Materi Terdahulu'
                      : 'Materi Hari Ini'}{' '}
                    {selectedRombel.name}:{' '}
                    <span className="font-semibold text-[#1B4D8E]">
                      {selectedMaterial.title}
                    </span>
                    {' · '}
                    <span>
                      {selectedMaterial.subject} ({selectedMaterial.gradeLevel}) ·{' '}
                      {formatMaterialDate(selectedMaterial.createdAtMs)}
                    </span>
                  </p>
                ) : studentTab === 'terdahulu' ? (
                  <p className="mt-1 text-xs sm:text-sm text-[#4B647D]">
                    Arsip materi kelas yang telah melewati 3 hari beserta tanggal pembuatannya.
                  </p>
                ) : studentTab === 'kuis' ? (
                  <p className="mt-1 text-xs sm:text-sm text-[#4B647D]">
                    Pilih kelas dan kerjakan kuis aktif dari gurumu secara mandiri.
                  </p>
                ) : (
                  <p className="mt-1 text-xs sm:text-sm text-[#4B647D]">
                    Pilih kelasmu untuk mempelajari materi terbaru dalam 3 hari terakhir.
                  </p>
                )}
              </div>

              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0D9488] shrink-0">
                <BookOpen className="h-4 w-4 text-[#1B4D8E]" aria-hidden="true" />
                <span>Belajar Langkah demi Langkah</span>
              </div>
            </section>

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
                activeTab={studentTab}
                onChangeTab={setStudentTab}
                onConfirmStudentIdentity={handleConfirmStudentIdentity}
                onResetStudentIdentity={handleResetStudentIdentity}
                messages={messages}
                onAppendMessages={handleAppendMessages}
                onResetChat={handleResetChat}
              />
            </div>
          </>
        ) : (
          /* PORTAL GURU: Hanya muncul jika diakses lewat /guru, #guru, ?akses=guru, Ctrl+Shift+G, atau triple-click logo */
          <>
            <section className="flex flex-col gap-4 rounded-2xl border border-[#CFE2F3] bg-gradient-to-r from-[#EFF6FF] via-white to-[#F0FDFA] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-[#0F2942] sm:text-2xl text-balance">
                  Portal Guru SD · Ruang Kerja &amp; Kuis Terstruktur
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#4B647D]">
                  Materi aktif:{' '}
                  <span className="font-semibold text-[#1B4D8E]">{materi.title}</span>
                  {' · '}
                  <span>
                    {materi.subject} ({materi.gradeLevel})
                  </span>
                  {user && isAuthorizedTeacher && activeTeacherName ? (
                    <>
                      {' · '}
                      <span className="font-semibold text-[#0F2942]">
                        {isInisiator ? 'Inisiator' : 'Guru'}: {activeTeacherName}
                        {!isInisiator && teacherRecord?.schoolClass
                          ? ` (${teacherRecord.schoolClass})`
                          : ''}
                      </span>
                    </>
                  ) : null}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
                {isAuthorizedTeacher && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(true)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B4D8E] hover:border-[#1B4D8E]/50 hover:bg-[#E0F2FE]/50 cursor-pointer transition-colors"
                    >
                      <Settings className="h-4 w-4" aria-hidden="true" />
                      <span>Pengaturan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRulesOpen(true)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B4D8E] hover:border-[#1B4D8E]/50 hover:bg-[#E0F2FE]/50 cursor-pointer transition-colors"
                    >
                      <Info className="h-4 w-4" aria-hidden="true" />
                      <span>Aturan AI</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={handleLockToStudentMode}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F766E] cursor-pointer transition-colors"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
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
                <div className="rounded-xl border border-[#BAE6FD] bg-[#E0F2FE]/55 px-4 py-3 text-xs text-[#0F2942]">
                  <strong className="text-[#1B4D8E]">Info Mode Siswa:</strong> Saat berada di Mode Siswa, ruang kerja
                  Mode Guru, Pengaturan, dan Aturan AI tetap disembunyikan. Untuk membuka
                  kembali halaman ini dari Mode Siswa, klik tombol{' '}
                  <strong>Portal Guru SD</strong> di bilah atas atau tekan{' '}
                  <span className="font-mono font-semibold text-[#1B4D8E]">Ctrl+Shift+G</span>.
                </div>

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
                  onRefreshRombels={refreshRombels}
                  studentLogs={studentLogs}
                  onAddLog={handleAddManualLog}
                  onRemoveLog={handleRemoveLog}
                />
              </>
            )}
          </>
        )}
      </main>

      {/* Footer bersih: siswa hanya melihat identitas belajar siswa */}
      <footer className="border-t border-[#D8E6F3] bg-white/90 py-4 mt-6">
        <div className="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-2 px-4 text-xs text-[#4B647D] sm:flex-row sm:px-6 lg:px-8">
          {portalView === 'siswa' ? (
            <>
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 sm:justify-start">
                {typeof __APP_UPDATED_AT__ === 'string' && __APP_UPDATED_AT__ && (
                  <>
                    <span className="text-[11px] font-medium text-[#64748B] tabular-nums">
                      Diperbarui {__APP_UPDATED_AT__}
                    </span>
                    <span className="text-[#94A3B8]" aria-hidden="true">
                      ·
                    </span>
                  </>
                )}
                <span>Co-Pilot Kelas Saku · Pendamping Belajar Siswa SD</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <span>Belajar jujur dan mandiri sesuai materi gurumu</span>
                <button
                  type="button"
                  onClick={handleEnterGuruPortal}
                  className="font-semibold text-[#1B4D8E] hover:text-[#0D9488] hover:underline cursor-pointer"
                >
                  Portal Guru SD
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 sm:justify-start">
                {typeof __APP_UPDATED_AT__ === 'string' && __APP_UPDATED_AT__ && (
                  <>
                    <span className="text-[11px] font-medium text-[#64748B] tabular-nums">
                      Diperbarui {__APP_UPDATED_AT__}
                    </span>
                    <span className="text-[#94A3B8]" aria-hidden="true">
                      ·
                    </span>
                  </>
                )}
                <span>Co-Pilot Kelas Saku SD · Portal Guru &amp; Inisiator</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => setLoginOpen(true)}
                  className="font-semibold text-[#1B4D8E] hover:underline cursor-pointer"
                >
                  Login Guru
                </button>
                {isAuthorizedTeacher && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(true)}
                      className="font-semibold text-[#0D9488] hover:underline cursor-pointer"
                    >
                      Pengaturan Akses
                    </button>
                    <button
                      type="button"
                      onClick={() => setRulesOpen(true)}
                      className="font-semibold text-[#4B647D] hover:underline cursor-pointer"
                    >
                      Aturan AI
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </footer>

      {/* Modal khusus guru hanya dirender saat berada di Portal Guru */}
      {portalView === 'guru' && (
        <>
          <RulesModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />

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

          <SettingsModal
            isOpen={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            user={user}
            authReady={authReady}
            isAuthorizedTeacher={isAuthorizedTeacher}
            isInisiator={isInisiator}
            defaultMateri={materi}
            onRefreshRole={() => syncRoleAndWorkspace(auth.currentUser)}
            onRombelsChanged={refreshRombels}
          />
        </>
      )}
    </div>
  );
}
