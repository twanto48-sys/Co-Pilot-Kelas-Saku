import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Download,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  downloadTkaRosterTemplateExcel,
  parseTkaRosterExcelFile,
} from '../../utils/tkaRosterExcel';
import {
  downloadTkaRecapPdf,
  downloadTkaStudentReportPdf,
} from '../../utils/tkaReportPdf';
import { generateTkaQuestionsApi } from '../../services/kelasSakuApi';
import {
  buildSimulasiSubjectBreakdown,
  buildTkaDomainBreakdown,
  buildTkaMisconceptionInsights,
  bulkSaveTkaRosterStudents,
  createSampleGrade6TkaQuestions,
  deleteTkaPackage,
  deleteTkaPackagesBulk,
  deleteTkaRosterStudent,
  deleteTkaSubmission,
  deleteTkaSubmissionsBulk,
  formatTkaExpiryRemaining,
  generateRandomPin6,
  listTeacherTkaPackages,
  listTeacherTkaRoster,
  listTkaSubmissionsForTeacher,
  purgeExpiredTkaPackages,
  saveTkaPackage,
  saveTkaRosterStudent,
} from '../../services/simulasiTkaService';
import type {
  TeacherAccessRecord,
  TkaPackage,
  TkaPackageStatus,
  TkaPackageType,
  TkaPinMode,
  TkaQuestion,
  TkaQuestionType,
  TkaRosterStudent,
  TkaStudentPinEntry,
  TkaSubmission,
} from '../../types/kelasSaku';
import {
  canTeacherManageTka,
  formatDurationCompact,
  isValidTkaPinFormat,
} from '../../utils/tkaAccess';

type TkaTeacherTab = 'peserta' | 'paket' | 'bank_soal' | 'rekap';
type BankSoalMode = 'manual' | 'ai';

interface TeacherSimulasiTkaPanelProps {
  activeUserUid?: string;
  activeTeacherName?: string;
  assignedSchoolName?: string;
  isInisiator?: boolean;
  teacherRecord?: TeacherAccessRecord | null;
}

const DEFAULT_MAPEL_OPTIONS = [
  'Literasi Membaca',
  'Numerasi',
  'Penalaran',
  'Matematika',
  'Bahasa Indonesia',
  'IPAS',
  'Pendidikan Pancasila',
  'Bahasa Inggris',
  'PAI / PABP',
  'PJOK',
  'SBdP',
];

const TKA_DOMAIN_TOPICS: Record<
  'Literasi Membaca' | 'Numerasi' | 'Penalaran',
  {
    summary: string;
    topics: Array<{ label: string; value: string }>;
  }
> = {
  'Literasi Membaca': {
    summary:
      'Fokus pada menangkap, menafsirkan, dan mengevaluasi isi teks (bukan sekadar mencari definisi).',
    topics: [
      {
        label: 'Struktur & gagasan',
        value:
          'Struktur & gagasan: ide pokok, informasi tersirat, serta hubungan antarparagraf',
      },
      {
        label: 'Jenis teks (Bahasa Indonesia)',
        value:
          'Jenis teks (konteks Bahasa Indonesia): teks eksplanasi, argumentasi, prosedur, dan persuasi',
      },
      {
        label: 'Konteks Bahasa Inggris',
        value:
          'Konteks Bahasa Inggris (jenjang tertentu): reading comprehension, functional text, procedure text, serta kosakata dan tata bahasa dalam konteks bacaan',
      },
    ],
  },
  Numerasi: {
    summary:
      'Fokus pada penerapan konsep matematika untuk membaca data, mengukur, dan menyelesaikan masalah sehari-hari.',
    topics: [
      {
        label: 'Bilangan & operasi',
        value:
          'Bilangan & operasi: pecahan, rasio/persentase, serta perhitungan laju atau rata-rata dalam soal cerita',
      },
      {
        label: 'Aljabar & fungsi',
        value:
          'Aljabar & fungsi: persamaan/pertidaksamaan, sistem persamaan (misalnya SPLDV), dan relasi/fungsi',
      },
      {
        label: 'Geometri & pengukuran',
        value:
          'Geometri & pengukuran: luas/keliling, teorema Pythagoras, bangun datar/lingkaran, serta konversi satuan',
      },
      {
        label: 'Data & ketidakpastian',
        value:
          'Data & ketidakpastian: membaca tabel/grafik, statistika dasar, dan peluang',
      },
    ],
  },
  Penalaran: {
    summary:
      'Penalaran menyatu di dalam soal literasi maupun numerasi (termasuk konteks sains/sosial pada materi tertentu).',
    topics: [
      {
        label: 'Logika & pemecahan masalah',
        value:
          'Logika & pemecahan masalah: menarik kesimpulan, menguji asumsi, menyusun langkah dari kondisi yang diberikan, dan memilih strategi penyelesaian',
      },
      {
        label: 'Analisis data & lintas konteks',
        value:
          'Analisis data & lintas konteks: menghubungkan informasi teks dengan angka/grafik, membandingkan skenario, serta memperkirakan dampak perubahan satu variabel (konteks IPA/IPS seperti sistem organ, ekosistem, energi, ekonomi, atau geografi)',
      },
    ],
  },
};

function getTkaDomainPreset(subject: string) {
  if (
    subject === 'Literasi Membaca' ||
    subject === 'Numerasi' ||
    subject === 'Penalaran'
  ) {
    return TKA_DOMAIN_TOPICS[subject];
  }
  return null;
}

function parseStudentPinLines(raw: string): TkaStudentPinEntry[] {
  const out: TkaStudentPinEntry[] = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/[,;\t|]+/);
    if (parts.length < 2) continue;
    const studentName = parts[0].trim();
    const pin = parts[1].replace(/\D/g, '').slice(0, 6);
    if (studentName.length >= 2 && isValidTkaPinFormat(pin)) {
      out.push({ studentName, pin });
    }
  }
  return out;
}

function formatStudentPinLines(entries: TkaStudentPinEntry[]): string {
  return (entries || [])
    .filter((e) => e.studentName)
    .map((e) => `${e.studentName}, ${e.pin || ''}`)
    .join('\n');
}

export function TeacherSimulasiTkaPanel({
  activeUserUid = 'local-guru',
  activeTeacherName = 'Guru Kelas 6',
  assignedSchoolName = '',
  isInisiator = false,
  teacherRecord = null,
}: TeacherSimulasiTkaPanelProps) {
  const hasAccess = canTeacherManageTka(teacherRecord, isInisiator);

  const [tab, setTab] = useState<TkaTeacherTab>('peserta');
  const [packages, setPackages] = useState<TkaPackage[]>([]);
  const [roster, setRoster] = useState<TkaRosterStudent[]>([]);
  const [submissions, setSubmissions] = useState<TkaSubmission[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form Peserta & PIN Mandiri (terpisah dari menu Input Siswa)
  const [editingRosterId, setEditingRosterId] = useState<string | null>(null);
  const [rosterName, setRosterName] = useState('');
  const [rosterPin, setRosterPin] = useState(() => generateRandomPin6());
  const rosterFileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedRoster, setCopiedRoster] = useState(false);

  // Paket terpilih untuk Bank Soal & Generator AI
  const [selectedPkgId, setSelectedPkgId] = useState<string>('');

  // Form Paket & Jadwal
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [judul, setJudul] = useState('');
  const [jenis, setJenis] = useState<TkaPackageType>('simulasi_ujian');
  const [durasiMenit, setDurasiMenit] = useState('60');
  const [tanggalAktif, setTanggalAktif] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [acakSoal, setAcakSoal] = useState(true);
  const [tampilkanPembahasan, setTampilkanPembahasan] = useState(true);
  const [status, setStatus] = useState<TkaPackageStatus>('draft');
  const [pinMode, setPinMode] = useState<TkaPinMode>('class');
  const [classPin, setClassPin] = useState('123456');
  const [studentPinsText, setStudentPinsText] = useState('');

  // Mode Bank Soal (Manual atau Generator AI)
  const [bankSoalMode, setBankSoalMode] = useState<BankSoalMode>('manual');
  const questionFormRef = useRef<HTMLFormElement | null>(null);

  // Form Bank Soal
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [qMapel, setQMapel] = useState('Numerasi');
  const [qKompetensi, setQKompetensi] = useState('');
  const [qStimulus, setQStimulus] = useState('');
  const [qPertanyaan, setQPertanyaan] = useState('');
  const [qTipe, setQTipe] = useState<TkaQuestionType>('pg');
  const [qOpsi, setQOpsi] = useState<string[]>(['A. ', 'B. ', 'C. ', 'D. ']);
  const [qKunci, setQKunci] = useState('A');
  const [qBobot, setQBobot] = useState(10);
  const [qPembahasan, setQPembahasan] = useState('');

  // Generator AI (JSON Terstruktur)
  const [aiTopic, setAiTopic] = useState('');
  const [aiSubject, setAiSubject] = useState('Literasi Membaca');
  const [aiCount, setAiCount] = useState('4');
  const [aiDifficulty, setAiDifficulty] = useState<'Mudah' | 'Sedang' | 'Tantangan'>('Sedang');
  const [aiQuestionTypeChoice, setAiQuestionTypeChoice] = useState<
    TkaQuestionType | 'gabungan'
  >('gabungan');
  const [aiQuotaMode, setAiQuotaMode] = useState<'hemat' | 'standar'>('hemat');
  const [aiMeta, setAiMeta] = useState<{
    cacheHit?: boolean;
    modelUsed?: string;
    quotaMode?: string;
  } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiDraftQuestions, setAiDraftQuestions] = useState<TkaQuestion[]>([]);
  const [showRawJson, setShowRawJson] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [showSavedQuestions, setShowSavedQuestions] = useState(false);
  const [showRosterList, setShowRosterList] = useState(false);
  const [confirmDeleteAllPkgs, setConfirmDeleteAllPkgs] = useState(false);
  const [confirmDeleteAllQuestions, setConfirmDeleteAllQuestions] = useState(false);

  // Filter Rekap, Hapus, & Ekspor PDF
  const [rekapFilterPkgId, setRekapFilterPkgId] = useState<string>('all');
  const [rekapTrackFilter, setRekapTrackFilter] = useState<'all' | TkaPackageType>('all');
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<string | null>(null);
  const [confirmDeleteBulk, setConfirmDeleteBulk] = useState(false);
  const [deletingSubBusy, setDeletingSubBusy] = useState(false);
  const [pdfBusyKey, setPdfBusyKey] = useState<string | null>(null);
  const lastRefreshAtRef = useRef(0);

  const refreshData = async () => {
    if (!hasAccess) return;
    lastRefreshAtRef.current = Date.now();
    setLoading(true);
    try {
      const [pkgs, rosterList] = await Promise.all([
        listTeacherTkaPackages(activeUserUid, isInisiator),
        listTeacherTkaRoster(activeUserUid, isInisiator),
      ]);
      const cleanup = await purgeExpiredTkaPackages(pkgs);
      const activePkgs = cleanup.activePackages;
      setPackages(activePkgs);
      setRoster(rosterList);
      if (activePkgs.length > 0 && !activePkgs.some((p) => p.id === selectedPkgId)) {
        setSelectedPkgId(activePkgs[0].id);
      } else if (activePkgs.length === 0) {
        setSelectedPkgId('');
      }
      if (cleanup.deletedCount > 0) {
        setNotice(
          `${cleanup.deletedCount} paket aktif (> 3 hari) beserta bank soal dan cache sementaranya telah dibersihkan otomatis.`
        );
      }
      const subs = await listTkaSubmissionsForTeacher(
        activeUserUid,
        isInisiator,
        activePkgs.map((p) => p.id)
      );
      setSubmissions(subs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshData();
  }, [hasAccess, activeUserUid, isInisiator]);

  useEffect(() => {
    if (!hasAccess || typeof window === 'undefined') return;
    const handleFocusSync = () => {
      if (document.visibilityState !== 'visible') return;
      if (navigator.onLine === false) return;
      if (Date.now() - lastRefreshAtRef.current < 10_000) return;
      void refreshData();
    };
    document.addEventListener('visibilitychange', handleFocusSync);
    window.addEventListener('online', handleFocusSync);
    return () => {
      document.removeEventListener('visibilitychange', handleFocusSync);
      window.removeEventListener('online', handleFocusSync);
    };
  }, [hasAccess, activeUserUid, isInisiator]);

  const activePackage = useMemo(
    () => packages.find((p) => p.id === selectedPkgId) || packages[0] || null,
    [packages, selectedPkgId]
  );

  const trackFilteredPackages = useMemo(
    () =>
      rekapTrackFilter === 'all'
        ? packages
        : packages.filter((p) => p.jenis === rekapTrackFilter),
    [packages, rekapTrackFilter]
  );

  const trackFilteredSubmissions = useMemo(
    () =>
      rekapTrackFilter === 'all'
        ? submissions
        : submissions.filter((s) => s.packageType === rekapTrackFilter),
    [submissions, rekapTrackFilter]
  );

  const filteredSubmissions = useMemo(
    () =>
      trackFilteredSubmissions.filter((s) => {
        if (rekapFilterPkgId !== 'all' && s.packageId !== rekapFilterPkgId) return false;
        return true;
      }),
    [trackFilteredSubmissions, rekapFilterPkgId]
  );

  const pdfPackages = useMemo(
    () =>
      rekapFilterPkgId === 'all'
        ? trackFilteredPackages
        : trackFilteredPackages.filter((p) => p.id === rekapFilterPkgId),
    [trackFilteredPackages, rekapFilterPkgId]
  );

  const misconceptionInsights = useMemo(
    () => buildTkaMisconceptionInsights(filteredSubmissions),
    [filteredSubmissions]
  );

  const domainInsights = useMemo(
    () => buildTkaDomainBreakdown(filteredSubmissions),
    [filteredSubmissions]
  );

  const subjectInsights = useMemo(
    () => buildSimulasiSubjectBreakdown(filteredSubmissions),
    [filteredSubmissions]
  );

  // Guard keamanan ketat jika komponen dirender tanpa hak akses Kelas 6
  if (!hasAccess) {
    return (
      <div className="rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-5 text-center space-y-2">
        <Lock className="mx-auto h-6 w-6 text-[#B91C1C]" aria-hidden="true" />
        <h3 className="font-display text-sm font-bold text-[#991B1B]">
          Akses Terbatas Khusus Guru Kelas 6
        </h3>
        <p className="text-xs text-[#7F1D1D]">
          Menu Kelola Simulasi &amp; TKA hanya tersedia untuk akun guru yang terdaftar mengampu Kelas 6.
        </p>
      </div>
    );
  }

  const resetPackageForm = () => {
    setEditingPkgId(null);
    setJudul('');
    setJenis('simulasi_ujian');
    setDurasiMenit('60');
    setTanggalAktif(new Date().toISOString().slice(0, 10));
    setAcakSoal(true);
    setTampilkanPembahasan(true);
    setStatus('draft');
    setPinMode('class');
    setClassPin('123456');
    setStudentPinsText('');
  };

  const handleEditPackage = (pkg: TkaPackage) => {
    setEditingPkgId(pkg.id);
    setJudul(pkg.judul);
    setJenis(pkg.jenis);
    setDurasiMenit(String(pkg.durasiMenit));
    setTanggalAktif(pkg.tanggalAktif || new Date().toISOString().slice(0, 10));
    setAcakSoal(pkg.acakSoal);
    setTampilkanPembahasan(pkg.tampilkanPembahasan);
    setStatus(pkg.status);
    setPinMode(pkg.pinMode);
    setClassPin(pkg.classPin || '');
    setStudentPinsText(formatStudentPinLines(pkg.studentPins));
    setNotice(null);
    setErrorMsg(null);
  };

  const handleSavePackage = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);

    if (judul.trim().length < 3) {
      setErrorMsg('Judul paket minimal 3 karakter.');
      return;
    }
    const cleanDurasi = durasiMenit.trim();
    const parsedDurasi = Number(cleanDurasi);
    if (!cleanDurasi || Number.isNaN(parsedDurasi) || parsedDurasi < 5 || parsedDurasi > 240) {
      setErrorMsg('Durasi (menit) harus diisi antara 5 sampai 240 menit.');
      return;
    }
    if (pinMode === 'class' && !editingPkgId && !isValidTkaPinFormat(classPin)) {
      setErrorMsg('PIN Kelas harus berupa 4 sampai 6 digit angka.');
      return;
    }
    const parsedPins = pinMode === 'per_student' ? parseStudentPinLines(studentPinsText) : [];
    if (pinMode === 'per_student' && parsedPins.length === 0) {
      setErrorMsg('Isi minimal 1 baris daftar siswa dengan format: Nama Lengkap, 4-6 digit PIN.');
      return;
    }

    setSaving(true);
    try {
      const existing = editingPkgId ? packages.find((p) => p.id === editingPkgId) : null;
      const { pkg, syncedToFirestore } = await saveTkaPackage({
        id: editingPkgId || `tka-${Date.now()}`,
        ownerUid: existing?.ownerUid || activeUserUid,
        ownerName: existing?.ownerName || activeTeacherName,
        schoolName: existing?.schoolName || assignedSchoolName,
        judul: judul.trim(),
        jenis,
        durasiMenit: Math.round(parsedDurasi),
        tanggalAktif,
        acakSoal,
        tampilkanPembahasan,
        status,
        pinMode,
        classPin: pinMode === 'class' ? classPin.trim() : '',
        classPinHash: existing?.classPinHash || '',
        studentPins: parsedPins,
        questions: existing?.questions || [],
        createdAtMs: existing?.createdAtMs,
      });
      await refreshData();
      setSelectedPkgId(pkg.id);
      resetPackageForm();
      setNotice(
        syncedToFirestore
          ? `Paket "${pkg.judul}" tersimpan & tersinkron ke Firestore.`
          : `Paket "${pkg.judul}" tersimpan secara lokal di perangkat ini.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCreateQuickSamplePackage = async () => {
    setSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const sampleQuestions = createSampleGrade6TkaQuestions();
      const { pkg, syncedToFirestore } = await saveTkaPackage({
        id: `tka-contoh-${Date.now()}`,
        ownerUid: activeUserUid,
        ownerName: activeTeacherName,
        schoolName: assignedSchoolName,
        judul: 'Simulasi TKA Kelas 6 — Paket Latihan',
        jenis: 'tka',
        durasiMenit: 30,
        tanggalAktif: new Date().toISOString().slice(0, 10),
        acakSoal: true,
        tampilkanPembahasan: true,
        status: 'aktif',
        pinMode: 'class',
        classPin: '123456',
        studentPins: [],
        questions: sampleQuestions,
      });
      await refreshData();
      setSelectedPkgId(pkg.id);
      setNotice(
        `Paket contoh aktif (PIN: 123456) berhasil dibuat dengan 4 tipe soal${
          syncedToFirestore ? ' & tersinkron ke Firestore.' : ' secara lokal.'
        }`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePackage = async (pkg: TkaPackage) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const { syncedToFirestore } = await deleteTkaPackage(pkg.id);
      await refreshData();
      if (syncedToFirestore) {
        setNotice(`Paket "${pkg.judul}" dihapus dan disinkronkan ke semua perangkat.`);
      } else {
        setNotice(
          `Paket "${pkg.judul}" dihapus di perangkat ini, namun belum tersinkron ke server (periksa koneksi internet).`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAllPackages = async () => {
    if (packages.length === 0) return;
    setSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const { deletedCount, syncedCount } = await deleteTkaPackagesBulk(
        packages.map((p) => p.id)
      );
      resetPackageForm();
      resetQuestionForm();
      setSelectedPkgId('');
      setAiDraftQuestions([]);
      setConfirmDeleteAllPkgs(false);
      setConfirmDeleteAllQuestions(false);
      await refreshData();
      if (syncedCount === deletedCount) {
        setNotice(
          `Semua ${deletedCount} paket beserta bank soal dan cache sementaranya telah dihapus dari semua perangkat.`
        );
      } else {
        setNotice(
          `${deletedCount} paket dihapus di perangkat ini (${syncedCount} tersinkron ke server). Periksa koneksi internet bila masih ada yang tersisa.`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAllQuestions = async () => {
    if (!activePackage || activePackage.questions.length === 0) return;
    setSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const totalDeleted = activePackage.questions.length;
      await saveTkaPackage({
        ...activePackage,
        questions: [],
      });
      resetQuestionForm();
      setConfirmDeleteAllQuestions(false);
      await refreshData();
      setNotice(
        `Semua ${totalDeleted} soal di paket "${activePackage.judul}" berhasil dihapus.`
      );
    } finally {
      setSaving(false);
    }
  };

  // Bank Soal helpers
  const resetQuestionForm = () => {
    setEditingQId(null);
    setQKompetensi('');
    setQStimulus('');
    setQPertanyaan('');
    setQTipe('pg');
    setQOpsi(['A. ', 'B. ', 'C. ', 'D. ']);
    setQKunci('A');
    setQBobot(10);
    setQPembahasan('');
  };

  const handleEditQuestion = (q: TkaQuestion) => {
    setBankSoalMode('manual');
    setEditingQId(q.id);
    setQMapel(q.mapel);
    setQKompetensi(q.kompetensi);
    setQStimulus(q.stimulus);
    setQPertanyaan(q.pertanyaan);
    setQTipe(q.tipe);
    setQOpsi(
      q.tipe === 'pg' || q.tipe === 'pg_kompleks'
        ? [0, 1, 2, 3].map((i) => q.opsi[i] || `${String.fromCharCode(65 + i)}. `)
        : q.opsi
    );
    setQKunci(q.kunci);
    setQBobot(q.bobot);
    setQPembahasan(q.pembahasan);
    window.setTimeout(() => {
      questionFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSaveQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePackage) {
      setErrorMsg('Pilih atau buat paket soal terlebih dahulu pada tab Paket & Jadwal.');
      return;
    }
    if (qPertanyaan.trim().length < 5) {
      setErrorMsg('Pertanyaan minimal 5 karakter.');
      return;
    }
    if (!qKunci.trim()) {
      setErrorMsg('Kunci jawaban wajib diisi.');
      return;
    }

    const qId = editingQId || `q-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nextQuestion: TkaQuestion = {
      id: qId,
      mapel: qMapel.trim() || 'Umum',
      kompetensi: qKompetensi.trim(),
      stimulus: qStimulus.trim(),
      pertanyaan: qPertanyaan.trim(),
      tipe: qTipe,
      opsi:
        qTipe === 'benar_salah'
          ? ['Benar', 'Salah']
          : qTipe === 'isian_singkat'
          ? []
          : qOpsi.map((o, i) => o.trim() || `${String.fromCharCode(65 + i)}. -`),
      kunci: qKunci.trim(),
      bobot: Math.max(1, Math.min(100, Number(qBobot) || 10)),
      pembahasan: qPembahasan.trim(),
    };

    const nextQuestions = editingQId
      ? activePackage.questions.map((q) => (q.id === editingQId ? nextQuestion : q))
      : [...activePackage.questions, nextQuestion];

    setSaving(true);
    try {
      await saveTkaPackage({ ...activePackage, questions: nextQuestions });
      await refreshData();
      resetQuestionForm();
      setNotice(editingQId ? 'Butir soal diperbarui.' : 'Butir soal ditambahkan ke Bank Soal.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteQuestion = async (qId: string) => {
    if (!activePackage) return;
    setSaving(true);
    try {
      await saveTkaPackage({
        ...activePackage,
        questions: activePackage.questions.filter((q) => q.id !== qId),
      });
      await refreshData();
      setNotice('Butir soal dihapus.');
    } finally {
      setSaving(false);
    }
  };

  // AI Generator helpers
  const handleGenerateAi = async (e: FormEvent) => {
    e.preventDefault();
    if (aiTopic.trim().length < 3) {
      setErrorMsg('Isi topik minimal 3 karakter sebelum membuat draf soal AI.');
      return;
    }
    const parsedCount = Number.parseInt(aiCount.trim(), 10);
    if (!Number.isFinite(parsedCount) || parsedCount < 1 || parsedCount > 15) {
      setErrorMsg('Jumlah soal AI harus diisi antara 1 sampai 15.');
      return;
    }
    setAiBusy(true);
    setErrorMsg(null);
    setNotice(null);
    const selectedTypes: TkaQuestionType[] =
      aiQuestionTypeChoice === 'gabungan'
        ? ['pg', 'pg_kompleks', 'benar_salah', 'isian_singkat']
        : [aiQuestionTypeChoice];
    try {
      const res = await generateTkaQuestionsApi({
        topic: aiTopic.trim(),
        subject: aiSubject,
        count: parsedCount,
        difficulty: aiDifficulty,
        questionTypes: selectedTypes,
        quotaMode: aiQuotaMode,
      });
      setAiDraftQuestions(res.questions);
      setAiMeta({
        cacheHit: res.cacheHit,
        modelUsed: res.modelUsed,
        quotaMode: res.quotaMode || aiQuotaMode,
      });
      setNotice(
        `${res.questions.length} draf soal siap ditinjau sebelum ditambahkan ke Bank Soal${
          res.cacheHit
            ? ' (dari cache — 0 kuota terpakai).'
            : res.quotaMode === 'hemat'
            ? ' (Mode Hemat Kuota).'
            : '.'
        }`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membuat soal AI. Silakan coba lagi.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleApproveAiDraftsToBank = async () => {
    if (!activePackage) {
      setErrorMsg('Buat atau pilih paket tujuan di tab Paket & Jadwal terlebih dahulu.');
      return;
    }
    if (aiDraftQuestions.length === 0) return;
    setSaving(true);
    try {
      await saveTkaPackage({
        ...activePackage,
        questions: [...activePackage.questions, ...aiDraftQuestions],
      });
      await refreshData();
      setNotice(
        `${aiDraftQuestions.length} soal hasil pratinjau berhasil dipublikasikan ke "${activePackage.judul}".`
      );
      setAiDraftQuestions([]);
      setBankSoalMode('manual');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSubmission = async (sub: TkaSubmission) => {
    setDeletingSubBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const { syncedToFirestore } = await deleteTkaSubmission(sub.id, {
        packageId: sub.packageId,
        studentName: sub.studentName,
      });
      setConfirmDeleteSubId(null);
      await refreshData();
      setNotice(
        `Hasil pengerjaan "${sub.studentName}" dihapus${
          syncedToFirestore ? ' dari database & perangkat ini' : ' dari perangkat ini'
        }. Akses 1× pengerjaan siswa tersebut kini terbuka kembali.`
      );
    } catch {
      setErrorMsg('Gagal menghapus hasil pengerjaan siswa. Coba lagi.');
    } finally {
      setDeletingSubBusy(false);
    }
  };

  const handleDeleteFilteredSubmissions = async () => {
    if (filteredSubmissions.length === 0) return;
    setDeletingSubBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const items = filteredSubmissions.map((s) => ({
        id: s.id,
        packageId: s.packageId,
        studentName: s.studentName,
      }));
      const { deletedCount, syncedCount } = await deleteTkaSubmissionsBulk(items);
      setConfirmDeleteBulk(false);
      await refreshData();
      setNotice(
        `${deletedCount} hasil pengerjaan terfilter telah dibersihkan${
          syncedCount > 0 ? ` (${syncedCount} tersinkron ke database)` : ' di perangkat ini'
        } dan akses 1× pengerjaan siswa dibuka kembali.`
      );
    } catch {
      setErrorMsg('Gagal membersihkan hasil pengerjaan siswa. Coba lagi.');
    } finally {
      setDeletingSubBusy(false);
    }
  };

  const getRekapFilterLabel = (): string => {
    const trackLabel =
      rekapTrackFilter === 'tka'
        ? 'TKA'
        : rekapTrackFilter === 'simulasi_ujian'
        ? 'Simulasi Ujian Sekolah'
        : 'Semua Jalur';
    const pkgLabel =
      rekapFilterPkgId === 'all'
        ? 'Semua Paket'
        : trackFilteredPackages.find((p) => p.id === rekapFilterPkgId)?.judul ||
          packages.find((p) => p.id === rekapFilterPkgId)?.judul ||
          'Paket Terpilih';
    return `${trackLabel} - ${pkgLabel}`;
  };

  const handleDownloadRecapPdf = async () => {
    setPdfBusyKey('recap');
    setErrorMsg(null);
    setNotice(null);
    try {
      await downloadTkaRecapPdf({
        submissions: filteredSubmissions,
        domainInsights,
        subjectInsights,
        misconceptionInsights,
        packages: pdfPackages,
        trackMode: rekapTrackFilter,
        schoolName: assignedSchoolName,
        teacherName: activeTeacherName,
        filterLabel: getRekapFilterLabel(),
      });
      setNotice('PDF Rekap, Analisis & Paket Soal berhasil diunduh.');
    } catch {
      setErrorMsg('Gagal membuat PDF rekap. Silakan coba beberapa saat lagi.');
    } finally {
      setPdfBusyKey(null);
    }
  };

  const handleDownloadStudentPdf = async (sub: TkaSubmission) => {
    setPdfBusyKey(sub.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      const matchedPkg = packages.find((p) => p.id === sub.packageId) || null;
      await downloadTkaStudentReportPdf(sub, {
        schoolName: assignedSchoolName,
        teacherName: activeTeacherName,
        pkg: matchedPkg,
      });
      setNotice(`PDF hasil pengerjaan "${sub.studentName}" berhasil diunduh.`);
    } catch {
      setErrorMsg('Gagal membuat PDF hasil siswa. Silakan coba lagi.');
    } finally {
      setPdfBusyKey(null);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify({ questions: aiDraftQuestions }, null, 2)
      );
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Abaikan
    }
  };

  const handleSaveRosterStudent = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    const cleanName = rosterName.trim();
    const cleanPin = rosterPin.replace(/\D/g, '').slice(0, 6);
    if (cleanName.length < 2) {
      setErrorMsg('Nama peserta minimal 2 huruf.');
      return;
    }
    if (!isValidTkaPinFormat(cleanPin)) {
      setErrorMsg('PIN peserta harus 4 sampai 6 digit angka.');
      return;
    }
    setSaving(true);
    try {
      const prev = editingRosterId ? roster.find((s) => s.id === editingRosterId) : null;
      const { student, syncedToFirestore } = await saveTkaRosterStudent({
        id: editingRosterId || undefined,
        ownerUid: prev?.ownerUid || activeUserUid,
        schoolName: prev?.schoolName || assignedSchoolName,
        studentName: cleanName,
        pin: cleanPin,
        createdAtMs: prev?.createdAtMs,
      });
      await refreshData();
      setEditingRosterId(null);
      setRosterName('');
      setRosterPin(generateRandomPin6());
      setNotice(
        `Peserta "${student.studentName}" disimpan${syncedToFirestore ? ' ke database & lokal' : ' di perangkat lokal'} (terpisah dari menu Input Siswa).`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadRosterTemplate = () => {
    setErrorMsg(null);
    try {
      downloadTkaRosterTemplateExcel();
      setNotice(
        'Template Excel "template-peserta-un-tka.xlsx" berhasil diunduh. Isi kolom No, Nama Siswa, dan PIN (4–6 digit), lalu klik Impor Template.'
      );
    } catch {
      setErrorMsg('Gagal membuat file template Excel. Coba ulangi beberapa saat lagi.');
    }
  };

  const handleImportRosterFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      const parsed = await parseTkaRosterExcelFile(file);
      const { savedCount, syncedCount } = await bulkSaveTkaRosterStudents(
        activeUserUid,
        assignedSchoolName,
        parsed.map((item) => ({ studentName: item.studentName, pin: item.pin })),
        roster
      );
      await refreshData();
      const autoPinCount = parsed.filter((item) => item.autoGeneratedPin).length;
      setNotice(
        `${savedCount} peserta berhasil diimpor dari "${file.name}" (${syncedCount} tersinkron ke database).${
          autoPinCount > 0 ? ` ${autoPinCount} PIN kosong/tidak valid dibuatkan acak 6 digit otomatis.` : ''
        }`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal membaca file Excel template. Pastikan berformat .xlsx/.xls/.csv dengan kolom No, Nama Siswa, dan PIN.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRosterStudent = async (item: TkaRosterStudent) => {
    await deleteTkaRosterStudent(item.id);
    await refreshData();
    setNotice(`Peserta "${item.studentName}" dihapus dari daftar UN-TKA.`);
  };

  const handleCopyRoster = async () => {
    const text = roster.map((s) => `${s.studentName}, ${s.pin || '(PIN terenkripsi)'}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRoster(true);
      window.setTimeout(() => setCopiedRoster(false), 1800);
    } catch {
      // Abaikan
    }
  };

  const handleApplyRosterToPackageForm = () => {
    if (roster.length === 0) {
      setErrorMsg('Daftar Peserta & PIN Mandiri masih kosong.');
      return;
    }
    const lines = roster
      .filter((s) => s.studentName && s.pin)
      .map((s) => `${s.studentName}, ${s.pin}`)
      .join('\n');
    if (!lines) {
      setErrorMsg('PIN peserta belum tersedia di perangkat ini. Edit PIN pada tab Peserta & PIN terlebih dahulu.');
      return;
    }
    setPinMode('per_student');
    setStudentPinsText(lines);
    setNotice(`${roster.filter((s) => s.pin).length} peserta beserta PIN dimuat ke formulir paket ini.`);
  };

  return (
    <div className="space-y-4">
      {/* Header Panel Mandiri */}
      <div className="rounded-2xl border border-[#C7D2FE] bg-gradient-to-r from-[#EEF2FF] via-white to-[#F0F9FF] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#4F46E5] text-white">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="font-display text-sm sm:text-base font-extrabold text-[#0F2942]">
                  Ruang Mandiri Simulasi Ujian &amp; TKA
                </h3>
                <span className="rounded-md bg-[#4F46E5] px-2 py-0.5 text-[10px] font-bold text-white">
                  Kelas 6
                </span>
                <span className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">
                  Terpisah dari Menu 1–5
                </span>
              </div>
              <p className="text-[11px] text-[#475569] mt-0.5">
                Pengelolaan peserta, PIN, paket, bank soal (manual &amp; Generator AI), dan rekap hasil berdiri sendiri (tidak bercampur dengan Input Siswa, Sumber Materi, Buat Kelas, Buat Kuis, Miskonsepsi, maupun Arsip).
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void refreshData()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-bold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Muat Ulang</span>
          </button>
        </div>

        {/* Ringkasan Fokus Dua Jalur */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-[#7DD3FC] border-l-4 border-l-[#0369A1] bg-[#E0F2FE]/55 px-3 py-2">
            <p className="text-[11px] font-extrabold text-[#0369A1]">
              Simulasi Ujian Sekolah
            </p>
            <p className="text-[10.5px] text-[#334155]">
              Paket terjadwal &amp; berwaktu, navigasi nomor soal, auto-save jawaban lokal (aman saat sinyal HP naik-turun), dan rekap nilai akhir.
            </p>
          </div>
          <div className="rounded-xl border border-[#6EE7B7] border-l-4 border-l-[#059669] bg-[#ECFDF5]/80 px-3 py-2">
            <p className="text-[11px] font-extrabold text-[#047857]">
              Tes Kemampuan Akademik (TKA)
            </p>
            <p className="text-[10.5px] text-[#334155]">
              Fokus pada <strong>Literasi Membaca</strong>, <strong>Numerasi</strong>, dan <strong>Penalaran</strong> dengan pemetaan topik lemah/miskonsepsi.
            </p>
          </div>
        </div>
      </div>

      {/* 4 Sub-Tab Navigasi Mandiri */}
      <div
        role="tablist"
        aria-label="Sub menu Kelola Simulasi dan TKA"
        className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 rounded-2xl border border-[#CBD5E1] bg-white p-1.5"
      >
        {[
          {
            id: 'peserta',
            label: `Peserta (${roster.length})`,
            icon: Users,
            activeCls: 'bg-[#0D9488] text-white border border-[#0D9488] shadow-xs',
            inactiveCls:
              'border border-[#5EEAD4] bg-[#CCFBF1]/45 text-[#0F766E] hover:bg-[#99F6E4]/65',
          },
          {
            id: 'paket',
            label: 'Paket & Jadwal',
            icon: KeyRound,
            activeCls: 'bg-[#0284C7] text-white border border-[#0284C7] shadow-xs',
            inactiveCls:
              'border border-[#7DD3FC] bg-[#E0F2FE]/65 text-[#0369A1] hover:bg-[#BAE6FD]/75',
          },
          {
            id: 'bank_soal',
            label: 'Bank Soal (Manual & AI)',
            icon: BookOpen,
            activeCls: 'bg-[#4F46E5] text-white border border-[#4F46E5] shadow-xs',
            inactiveCls:
              'border border-[#A5B4FC] bg-[#E0E7FF]/60 text-[#4338CA] hover:bg-[#C7D2FE]/75',
          },
          {
            id: 'rekap',
            label: 'Rekap & Analisis',
            icon: BarChart3,
            activeCls: 'bg-[#E11D48] text-white border border-[#E11D48] shadow-xs',
            inactiveCls:
              'border border-[#FDA4AF] bg-[#FFE4E6]/65 text-[#BE123C] hover:bg-[#FECDD3]/80',
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(item.id as TkaTeacherTab);
                setErrorMsg(null);
              }}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                active ? item.activeCls : item.inactiveCls
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2.5 text-xs text-[#0F766E]">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* =================================================
          TAB 1: PESERTA & PIN MANDIRI (TERPISAH DARI INPUT SISWA)
          ================================================= */}
      {tab === 'peserta' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <form
              onSubmit={handleSaveRosterStudent}
              className="rounded-2xl border border-[#CBD5E1] bg-white p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#0F2942]">
                  <UserPlus className="h-4 w-4 text-[#4F46E5]" aria-hidden="true" />
                  <span>{editingRosterId ? 'Edit Peserta & PIN' : 'Tambah Peserta Kelas 6'}</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setRosterPin(generateRandomPin6())}
                  className="text-[11px] font-bold text-[#4338CA] hover:underline cursor-pointer"
                >
                  Acak PIN
                </button>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Nama Lengkap Siswa
                </label>
                <input
                  type="text"
                  value={rosterName}
                  onChange={(e) => setRosterName(e.target.value)}
                  placeholder="Contoh: Aulia Pratama"
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  PIN Akses (4–6 Digit)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={rosterPin}
                  onChange={(e) => setRosterPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm font-bold tracking-widest"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-bold text-white hover:bg-[#4338CA] disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{editingRosterId ? 'Simpan Perubahan' : 'Simpan Peserta'}</span>
                </button>
                {editingRosterId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRosterId(null);
                      setRosterName('');
                      setRosterPin(generateRandomPin6());
                    }}
                    className="min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#475569] cursor-pointer"
                  >
                    Batal
                  </button>
                )}
              </div>
            </form>

            <div className="rounded-2xl border border-[#CBD5E1] bg-white p-4 space-y-3 flex flex-col justify-between">
              <div className="space-y-2">
                <h4 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#0F2942]">
                  <FileSpreadsheet className="h-4 w-4 text-[#0D9488]" aria-hidden="true" />
                  <span>Template Excel Peserta UN-TKA</span>
                </h4>
                <p className="text-xs text-[#475569] leading-relaxed">
                  Unduh template Excel berformat <strong>.xlsx</strong> dengan kolom{' '}
                  <strong>No</strong>, <strong>Nama Siswa</strong>, dan <strong>PIN</strong>. Setelah diisi, unggah kembali lewat tombol <strong>Impor Template</strong>.
                </p>
                <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-b border-[#E2E8F0] bg-[#EEF2FF] text-[#3730A3]">
                      <tr>
                        <th className="px-2.5 py-1.5 font-bold w-10">No</th>
                        <th className="px-2.5 py-1.5 font-bold">Nama Siswa</th>
                        <th className="px-2.5 py-1.5 font-bold w-24">PIN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] text-[#475569]">
                      <tr>
                        <td className="px-2.5 py-1 tabular-nums">1</td>
                        <td className="px-2.5 py-1">Aulia Pratama</td>
                        <td className="px-2.5 py-1 font-mono font-bold text-[#4338CA]">123456</td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1 tabular-nums">2</td>
                        <td className="px-2.5 py-1">Budi Santoso</td>
                        <td className="px-2.5 py-1 font-mono font-bold text-[#4338CA]">654321</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="text-[10.5px] text-[#64748B]">
                  PIN boleh dikosongkan jika ingin dibuatkan acak 6 digit otomatis. Mendukung file <strong>.xlsx</strong>, <strong>.xls</strong>, dan <strong>.csv</strong> (maks. 2 MB).
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadRosterTemplate}
                  className="inline-flex min-h-[40px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl border border-[#4F46E5] bg-[#EEF2FF] px-4 py-2 text-xs font-bold text-[#3730A3] hover:bg-[#E0E7FF] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download Template</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => rosterFileInputRef.current?.click()}
                  className="inline-flex min-h-[40px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Impor Template</span>
                </button>
                <input
                  ref={rosterFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                  onChange={(e) => void handleImportRosterFile(e)}
                  className="hidden"
                  aria-label="Pilih file Excel template peserta UN-TKA"
                />
              </div>
            </div>
          </div>

          <section className="overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
              <button
                type="button"
                onClick={() => setShowRosterList((v) => !v)}
                aria-expanded={showRosterList}
                className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-[#0F2942] truncate">
                    Daftar Peserta Khusus Simulasi Ujian &amp; TKA ({roster.length} siswa)
                  </h4>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">
                    {showRosterList
                      ? 'Klik judul untuk menyembunyikan daftar nama siswa.'
                      : 'Klik judul untuk menampilkan daftar nama siswa & PIN.'}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#334155]">
                  <span>{showRosterList ? 'Tutup' : 'Lihat'}</span>
                  {showRosterList ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
              </button>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {roster.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleCopyRoster()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#334155] cursor-pointer"
                    >
                      {copiedRoster ? <Check className="h-3 w-3" /> : <ClipboardCopy className="h-3 w-3" />}
                      <span>{copiedRoster ? 'Tersalin' : 'Salin Daftar'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleApplyRosterToPackageForm();
                        setTab('paket');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#4F46E5] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                    >
                      <KeyRound className="h-3 w-3" />
                      <span>Pakai di Paket</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            {showRosterList &&
              (roster.length === 0 ? (
                <p className="p-5 text-center text-xs text-[#64748B]">
                  Belum ada peserta Simulasi Ujian &amp; TKA. Tambahkan secara satuan atau impor massal di atas.
                </p>
              ) : (
                <div className="max-h-[340px] overflow-auto overscroll-contain">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] shadow-[0_1px_0_0_#E2E8F0]">
                      <tr>
                        <th className="px-4 py-2 font-bold">Nama Lengkap</th>
                        <th className="px-4 py-2 font-bold">PIN Akses</th>
                        <th className="px-4 py-2 font-bold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {roster.map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-2.5 font-semibold text-[#0F2942]">
                            {item.studentName}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-bold text-[#4338CA] tracking-wider">
                            {item.pin || '(Belum tersinkron — klik Edit)'}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRosterId(item.id);
                                setRosterName(item.studentName);
                                setRosterPin(item.pin || generateRandomPin6());
                              }}
                              className="mr-2 inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] px-2 py-1 text-[11px] font-bold text-[#334155] cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteRosterStudent(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-2 py-1 text-[11px] font-bold text-[#B91C1C] cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Hapus</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
          </section>
        </div>
      )}

      {/* =================================================
          TAB 2: PAKET & JADWAL
          ================================================= */}
      {tab === 'paket' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSavePackage}
            className="rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-[#0F2942]">
                {editingPkgId ? 'Edit Paket Simulasi / TKA' : 'Tambah Paket Simulasi / TKA Baru'}
              </h4>
              {!editingPkgId && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleCreateQuickSamplePackage()}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-1 text-[11px] font-bold text-[#4338CA] hover:bg-[#E0E7FF] cursor-pointer"
                >
                  <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Buat Paket Contoh Cepat</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Judul Paket
                </label>
                <input
                  type="text"
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder="Contoh: Simulasi Ujian Sekolah Matematika Paket 1"
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Jenis Paket
                </label>
                <select
                  value={jenis}
                  onChange={(e) => setJenis(e.target.value as TkaPackageType)}
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs sm:text-sm"
                >
                  <option value="simulasi_ujian">Simulasi Ujian</option>
                  <option value="tka">Tes Kemampuan Akademik (TKA)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Status Publikasi
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TkaPackageStatus)}
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs sm:text-sm"
                >
                  <option value="draft">Draft</option>
                  <option value="aktif">Aktif</option>
                  <option value="arsip">Arsip</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Durasi (menit)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={durasiMenit}
                  onChange={(e) => setDurasiMenit(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="Contoh: 60 (5–240 menit)"
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Tanggal Aktif
                </label>
                <input
                  type="date"
                  value={tanggalAktif}
                  onChange={(e) => setTanggalAktif(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 py-2 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs font-semibold text-[#334155]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acakSoal}
                  onChange={(e) => setAcakSoal(e.target.checked)}
                  className="h-4 w-4 accent-[#4F46E5]"
                />
                <span>Acak urutan soal</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tampilkanPembahasan}
                  onChange={(e) => setTampilkanPembahasan(e.target.checked)}
                  className="h-4 w-4 accent-[#4F46E5]"
                />
                <span>Tampilkan pembahasan setelah selesai</span>
              </label>
            </div>

            {/* Pengaturan PIN Akses */}
            <div className="rounded-xl border border-[#DCEBF7] bg-[#F8FBFF] p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-[#0F2942]">Pengaturan PIN Akses (4–6 Digit)</p>
              <div className="flex flex-wrap gap-3 text-xs font-semibold">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={pinMode === 'class'}
                    onChange={() => setPinMode('class')}
                    className="accent-[#4F46E5]"
                  />
                  <span>1 PIN Kelas</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={pinMode === 'per_student'}
                    onChange={() => setPinMode('per_student')}
                    className="accent-[#4F46E5]"
                  />
                  <span>Daftar Nama + PIN per Siswa</span>
                </label>
              </div>

              {pinMode === 'class' ? (
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={classPin}
                  onChange={(e) => setClassPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Contoh: 123456"
                  className="w-full sm:w-52 min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs tracking-widest font-bold"
                />
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#475569]">
                      Masukkan format <code>Nama Lengkap, PIN</code> per baris:
                    </span>
                    <button
                      type="button"
                      onClick={handleApplyRosterToPackageForm}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-bold text-[#4338CA] hover:bg-[#E0E7FF] cursor-pointer"
                    >
                      <Users className="h-3 w-3" aria-hidden="true" />
                      <span>Ambil dari Peserta &amp; PIN Mandiri ({roster.length})</span>
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={studentPinsText}
                    onChange={(e) => setStudentPinsText(e.target.value)}
                    placeholder={'Satu siswa per baris (Nama, PIN):\nBudi Santoso, 1234\nSiti Rahmawati, 5678'}
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white p-2.5 text-xs font-mono"
                  />
                </div>
              )}
              <p className="text-[10px] text-[#64748B]">
                PIN otomatis di-hash (SHA-256) saat disimpan ke database agar aman.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-5 py-2 text-xs font-bold text-white hover:bg-[#4338CA] disabled:opacity-60 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{editingPkgId ? 'Simpan Perubahan' : 'Simpan Paket'}</span>
              </button>
              {editingPkgId && (
                <button
                  type="button"
                  onClick={resetPackageForm}
                  className="min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-bold text-[#475569] cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
            </div>
          </form>

          {/* Daftar Paket */}
          <div className="space-y-2.5">
            {packages.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5">
                  <p className="text-[11px] text-[#475569]">
                    Tersimpan <strong>{packages.length}</strong> paket · Mode hapus otomatis (<strong>3 hari</strong>) hanya berlaku untuk status <strong>Aktif</strong> (<strong>Draft</strong> aman &amp; tidak terhapus otomatis).
                  </p>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmDeleteAllPkgs((v) => !v)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-1 text-[11px] font-bold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hapus Semua ({packages.length})</span>
                  </button>
                </div>

                {confirmDeleteAllPkgs && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                    <span>
                      Hapus permanen semua <strong>{packages.length} paket</strong> beserta seluruh bank soal dan cache sementaranya?
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDeleteAllPackages()}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
                      >
                        {saving ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
                        <span>Ya, Hapus Semua</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setConfirmDeleteAllPkgs(false)}
                        className="min-h-[32px] rounded-lg border border-[#CBD5E1] bg-white px-3 py-1 text-[11px] font-bold text-[#475569] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {packages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-5 text-center text-xs text-[#64748B]">
                Belum ada paket Simulasi / TKA. Buat baru atau klik <strong>Buat Paket Contoh Cepat</strong> di atas.
              </div>
            ) : (
              packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="rounded-2xl border border-[#CBD5E1] bg-white p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#4338CA] uppercase">
                        {pkg.jenis === 'tka' ? 'TKA' : 'Simulasi'}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          pkg.status === 'aktif'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : pkg.status === 'arsip'
                            ? 'bg-[#E2E8F0] text-[#475569]'
                            : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        {pkg.status}
                      </span>
                      <span className="text-[11px] font-semibold text-[#64748B]">
                        {pkg.questions.length} soal · {pkg.durasiMenit} mnt
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          pkg.status === 'aktif'
                            ? 'bg-[#FEF3C7]/80 text-[#92400E]'
                            : 'bg-[#F1F5F9] text-[#475569]'
                        }`}
                      >
                        {formatTkaExpiryRemaining(pkg)}
                      </span>
                    </div>
                    <h5 className="font-display text-sm font-bold text-[#0F2942] truncate">
                      {pkg.judul}
                    </h5>
                    <p className="text-[11px] text-[#64748B]">
                      PIN: {pkg.pinMode === 'class' ? pkg.classPin || 'Terenkripsi' : `${pkg.studentPins.length} siswa`} ·{' '}
                      {pkg.acakSoal ? 'Acak' : 'Urut'} · {pkg.tampilkanPembahasan ? 'Pembahasan Aktif' : 'Tanpa Pembahasan'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPkgId(pkg.id);
                        setTab('bank_soal');
                      }}
                      className="min-h-[36px] rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-1 text-[11px] font-bold text-[#4338CA] cursor-pointer"
                    >
                      Bank Soal
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditPackage(pkg)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#334155] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePackage(pkg)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-bold text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Hapus
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* =================================================
          TAB 3: BANK SOAL TERPADU (MANUAL & GENERATOR AI)
          ================================================= */}
      {tab === 'bank_soal' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#0F2942]">Paket Aktif:</label>
              <select
                value={activePackage?.id || ''}
                onChange={(e) => {
                  setSelectedPkgId(e.target.value);
                  setConfirmDeleteAllQuestions(false);
                }}
                className="flex-1 min-w-[200px] min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-semibold"
              >
                {packages.length === 0 ? (
                  <option value="">Belum ada paket</option>
                ) : (
                  packages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.judul} ({p.questions.length} soal)
                    </option>
                  ))
                )}
              </select>
            </div>

            {!activePackage && (
              <p className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#92400E]">
                Belum ada paket soal aktif. Silakan buat paket terlebih dahulu di tab{' '}
                <button
                  type="button"
                  onClick={() => setTab('paket')}
                  className="font-bold underline cursor-pointer"
                >
                  Paket &amp; Jadwal
                </button>
                .
              </p>
            )}

            {/* Pilihan Mode Penyusunan Soal */}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-1.5">
              <button
                type="button"
                onClick={() => {
                  setBankSoalMode('manual');
                  setErrorMsg(null);
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  bankSoalMode === 'manual'
                    ? 'bg-[#D97706] text-white border border-[#D97706] shadow-xs'
                    : 'border border-[#FCD34D] bg-[#FEF3C7]/65 text-[#B45309] hover:bg-[#FDE68A]/75'
                }`}
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Buat Soal Manual</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBankSoalMode('ai');
                  setErrorMsg(null);
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  bankSoalMode === 'ai'
                    ? 'bg-[#7C3AED] text-white border border-[#7C3AED] shadow-xs'
                    : 'border border-[#C4B5FD] bg-[#EDE9FE]/75 text-[#6D28D9] hover:bg-[#DDD6FE]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Generator AI{aiDraftQuestions.length > 0 ? ` (${aiDraftQuestions.length})` : ''}
                </span>
              </button>
            </div>
          </div>

          {bankSoalMode === 'manual' ? (
            <form
              ref={questionFormRef}
              onSubmit={handleSaveQuestion}
              className="rounded-2xl border border-[#FCD34D] border-l-4 border-l-[#D97706] bg-white p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-[#0F2942]">
                  {editingQId ? 'Edit Butir Soal' : 'Tambah Butir Soal Manual'}
                </h4>
                <button
                  type="button"
                  onClick={() => setBankSoalMode('ai')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-bold text-[#4338CA] hover:bg-[#E0E7FF] cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>Butuh draf cepat? Pakai AI</span>
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#334155] mb-1">Mapel</label>
                  <select
                    value={qMapel}
                    onChange={(e) => setQMapel(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs"
                  >
                    {DEFAULT_MAPEL_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#334155] mb-1">Tipe Soal</label>
                  <select
                    value={qTipe}
                    onChange={(e) => {
                      const nextType = e.target.value as TkaQuestionType;
                      setQTipe(nextType);
                      if (nextType === 'benar_salah') setQKunci('Benar');
                      else if (nextType === 'pg') setQKunci('A');
                      else if (nextType === 'pg_kompleks') setQKunci('A,C');
                      else setQKunci('');
                    }}
                    className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs"
                  >
                    <option value="pg">Pilihan Ganda (4 opsi)</option>
                    <option value="pg_kompleks">Pilihan Ganda Kompleks</option>
                    <option value="benar_salah">Benar / Salah</option>
                    <option value="isian_singkat">Isian Singkat</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#334155] mb-1">Bobot</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={qBobot}
                    onChange={(e) => setQBobot(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] px-2.5 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <input
                  type="text"
                  value={qKompetensi}
                  onChange={(e) => setQKompetensi(e.target.value)}
                  placeholder="Kompetensi / Indikator soal (misal: Menyelesaikan masalah pecahan)"
                  className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] px-3 text-xs"
                />
                {(() => {
                  const preset = getTkaDomainPreset(qMapel);
                  if (!preset) return null;
                  return (
                    <div className="rounded-lg border border-[#DCEBF7] bg-[#F8FBFF] p-2.5 space-y-1.5">
                      <p className="text-[10.5px] font-medium text-[#475569] leading-snug">
                        <strong className="text-[#0F2942]">Fokus {qMapel}:</strong>{' '}
                        {preset.summary}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {preset.topics.map((t) => {
                          const selected = qKompetensi === t.value;
                          return (
                            <button
                              key={t.label}
                              type="button"
                              onClick={() => setQKompetensi(t.value)}
                              className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold transition-colors cursor-pointer ${
                                selected
                                  ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                                  : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#EFF6FF]'
                              }`}
                            >
                              {t.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
              <textarea
                rows={2}
                value={qStimulus}
                onChange={(e) => setQStimulus(e.target.value)}
                placeholder="Stimulus / bacaan singkat / data (opsional)"
                className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-xs"
              />
              <textarea
                rows={2}
                value={qPertanyaan}
                onChange={(e) => setQPertanyaan(e.target.value)}
                placeholder="Tulis pertanyaan soal..."
                className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-xs"
              />

              {(qTipe === 'pg' || qTipe === 'pg_kompleks') && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((i) => (
                    <input
                      key={i}
                      type="text"
                      value={qOpsi[i] || ''}
                      onChange={(e) =>
                        setQOpsi((prev) => prev.map((v, idx) => (idx === i ? e.target.value : v)))
                      }
                      placeholder={`Opsi ${String.fromCharCode(65 + i)}`}
                      className="min-h-[38px] rounded-lg border border-[#CBD5E1] px-3 text-xs"
                    />
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                    Kunci ({qTipe === 'pg_kompleks' ? 'misal: A,C' : qTipe === 'isian_singkat' ? 'pisahkan | untuk sinonim' : qTipe === 'benar_salah' ? 'Benar / Salah' : 'A / B / C / D'})
                  </label>
                  <input
                    type="text"
                    value={qKunci}
                    onChange={(e) => setQKunci(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                    Pembahasan
                  </label>
                  <input
                    type="text"
                    value={qPembahasan}
                    onChange={(e) => setQPembahasan(e.target.value)}
                    placeholder="Penjelasan singkat jawaban benar"
                    className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] px-3 text-xs"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={saving || !activePackage}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{editingQId ? 'Simpan Soal' : 'Tambah ke Bank Soal'}</span>
                </button>
                {editingQId && (
                  <button
                    type="button"
                    onClick={resetQuestionForm}
                    className="min-h-[40px] rounded-xl border border-[#CBD5E1] px-3 text-xs font-bold text-[#475569] cursor-pointer"
                  >
                    Batal
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <form
                onSubmit={handleGenerateAi}
                className="rounded-2xl border border-[#C4B5FD] border-l-4 border-l-[#7C3AED] bg-gradient-to-br from-[#F5F3FF]/80 via-white to-[#EDE9FE]/45 p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-sm font-bold text-[#0F2942]">
                      Generator Soal AI (JSON Terstruktur)
                    </h4>
                    <p className="text-[11px] text-[#475569]">
                      Draf akan tampil pada layar pratinjau agar bisa diedit dan disetujui sebelum masuk ke Bank Soal paket aktif.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">Mata Pelajaran</label>
                    <select
                      value={aiSubject}
                      onChange={(e) => setAiSubject(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs"
                    >
                      {DEFAULT_MAPEL_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Jumlah Soal</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={aiCount}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                          setAiCount(digits);
                        }}
                        placeholder="1–15"
                        className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Kesulitan</label>
                      <select
                        value={aiDifficulty}
                        onChange={(e) =>
                          setAiDifficulty(e.target.value as 'Mudah' | 'Sedang' | 'Tantangan')
                        }
                        className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-2 text-xs"
                      >
                        <option value="Mudah">Mudah</option>
                        <option value="Sedang">Sedang</option>
                        <option value="Tantangan">Tantangan</option>
                      </select>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="ai-question-type-select"
                      className="block text-xs font-semibold text-[#334155] mb-1"
                    >
                      Tipe Soal
                    </label>
                    <select
                      id="ai-question-type-select"
                      value={aiQuestionTypeChoice}
                      onChange={(e) =>
                        setAiQuestionTypeChoice(
                          e.target.value as TkaQuestionType | 'gabungan'
                        )
                      }
                      className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#0F2942] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/15"
                    >
                      <option value="pg">1. Pilihan Ganda (4 Opsi)</option>
                      <option value="pg_kompleks">2. Pilihan Ganda Kompleks</option>
                      <option value="benar_salah">3. Benar / Salah</option>
                      <option value="isian_singkat">4. Isian Singkat</option>
                      <option value="gabungan">5. Gabungan Pilihan 1, 2, 3 dan 4</option>
                    </select>
                    <p className="mt-1 text-[10.5px] text-[#64748B]">
                      {aiQuestionTypeChoice === 'pg' &&
                        'Semua soal yang dibuat berupa Pilihan Ganda 4 opsi (A–D) dengan 1 jawaban benar.'}
                      {aiQuestionTypeChoice === 'pg_kompleks' &&
                        'Semua soal berupa Pilihan Ganda Kompleks (4 opsi A–D) dengan 2–3 jawaban benar.'}
                      {aiQuestionTypeChoice === 'benar_salah' &&
                        'Semua soal berupa pernyataan dengan pilihan jawaban Benar atau Salah.'}
                      {aiQuestionTypeChoice === 'isian_singkat' &&
                        'Semua soal berupa Isian Singkat dengan kunci jawaban tegas.'}
                      {aiQuestionTypeChoice === 'gabungan' &&
                        'AI mencampur secara bervariasi: Pilihan Ganda, Pilihan Ganda Kompleks, Benar/Salah, dan Isian Singkat.'}
                    </p>
                  </div>
                  <div className="sm:col-span-2 space-y-2">
                    <label className="block text-xs font-semibold text-[#334155]">
                      Topik / Materi
                    </label>
                    <textarea
                      rows={2}
                      value={aiTopic}
                      onChange={(e) => setAiTopic(e.target.value)}
                      placeholder="Pilih rekomendasi topik di bawah atau ketik sendiri (misal: Operasi hitung pecahan campuran & perbandingan senilai)"
                      className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs sm:text-sm"
                    />
                    {(() => {
                      const preset = getTkaDomainPreset(aiSubject);
                      if (!preset) return null;
                      return (
                        <div className="rounded-xl border border-[#C7D2FE] bg-white p-3 space-y-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="text-[11px] text-[#334155] leading-snug">
                              <strong className="text-[#312E81]">
                                Fokus {aiSubject}:
                              </strong>{' '}
                              {preset.summary}
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                setAiTopic(
                                  preset.topics.map((t) => t.label).join('; ')
                                )
                              }
                              className="shrink-0 rounded-lg border border-[#A5B4FC] bg-[#EEF2FF] px-2.5 py-1 text-[10.5px] font-bold text-[#3730A3] hover:bg-[#E0E7FF] cursor-pointer"
                            >
                              Pakai Semua Subtopik
                            </button>
                          </div>
                          <ul className="space-y-1.5">
                            {preset.topics.map((t) => {
                              const active = aiTopic.trim() === t.value;
                              return (
                                <li key={t.label}>
                                  <button
                                    type="button"
                                    onClick={() => setAiTopic(t.value)}
                                    className={`w-full rounded-lg border px-3 py-2 text-left text-[11px] leading-snug transition-colors cursor-pointer ${
                                      active
                                        ? 'border-[#4F46E5] bg-[#EEF2FF] text-[#312E81] font-semibold'
                                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#A5B4FC] hover:bg-[#EEF2FF]/50'
                                    }`}
                                  >
                                    • {t.value}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })()}
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Mode Kuota AI
                    </label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setAiQuotaMode('hemat')}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                          aiQuotaMode === 'hemat'
                            ? 'border-[#0D9488] bg-[#F0FDFA] text-[#0F766E]'
                            : 'border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <span className="text-xs font-bold">
                          Mode Hemat Kuota (Direkomendasikan)
                        </span>
                        <span className="text-[10.5px] opacity-85">
                          Prompt &amp; JSON ramping + cache 30 menit + akurasi kunci ketat.
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiQuotaMode('standar')}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                          aiQuotaMode === 'standar'
                            ? 'border-[#4F46E5] bg-[#EEF2FF] text-[#312E81]'
                            : 'border-[#CBD5E1] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <span className="text-xs font-bold">
                          Mode Standar (Detail Lebih Panjang)
                        </span>
                        <span className="text-[10.5px] opacity-85">
                          Stimulus bacaan &amp; pembahasan sedikit lebih rinci (token lebih besar).
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={aiBusy}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#0284C7] px-5 py-2 text-xs font-bold text-white disabled:opacity-60 cursor-pointer"
                >
                  {aiBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{aiBusy ? 'Menyusun JSON Soal...' : 'Buat Draf Soal AI'}</span>
                </button>
                <p className="text-[11px] text-[#64748B]">
                  Mode Hemat Kuota memangkas ~35–45% token tanpa mengurangi akurasi, otomatis memakai cache untuk permintaan identik (0 kuota), serta merotasi seluruh API key cadangan di server.
                </p>
              </form>

              {/* Layar Pratinjau Wajib Sebelum Masuk Bank Soal */}
              {aiDraftQuestions.length > 0 && (
                <section className="rounded-2xl border-2 border-[#A5B4FC] bg-[#EEF2FF]/45 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h5 className="font-display text-sm font-extrabold text-[#312E81]">
                          Pratinjau &amp; Persetujuan Soal ({aiDraftQuestions.length})
                        </h5>
                        {aiMeta?.cacheHit && (
                          <span className="rounded-md bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-bold text-[#0F766E]">
                            Dari cache · 0 kuota
                          </span>
                        )}
                        {!aiMeta?.cacheHit && aiMeta?.quotaMode === 'hemat' && (
                          <span className="rounded-md bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                            Hemat Kuota
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#4338CA]">
                        Periksa dan edit butir soal sebelum ditambahkan ke paket:{' '}
                        <strong>{activePackage?.judul || '(Belum dipilih)'}</strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowRawJson((v) => !v)}
                        className="rounded-lg border border-[#A5B4FC] bg-white px-2.5 py-1 text-[11px] font-bold text-[#3730A3] cursor-pointer"
                      >
                        {showRawJson ? 'Sembunyikan JSON' : 'Lihat JSON'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyJson()}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#A5B4FC] bg-white px-2.5 py-1 text-[11px] font-bold text-[#3730A3] cursor-pointer"
                      >
                        {copiedJson ? <Check className="h-3 w-3" /> : <ClipboardCopy className="h-3 w-3" />}
                        {copiedJson ? 'Tersalin' : 'Salin JSON'}
                      </button>
                    </div>
                  </div>

                  {showRawJson && (
                    <pre className="max-h-[240px] overflow-auto rounded-xl border border-[#CBD5E1] bg-slate-900 p-3 text-[11px] text-emerald-300">
                      {JSON.stringify({ questions: aiDraftQuestions }, null, 2)}
                    </pre>
                  )}

                  <div className="space-y-2.5">
                    {aiDraftQuestions.map((dq, idx) => (
                      <div
                        key={dq.id}
                        className="rounded-xl border border-[#CBD5E1] bg-white p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#3730A3]">
                            Draf #{idx + 1} · {dq.tipe} · {dq.bobot} poin
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setAiDraftQuestions((prev) => prev.filter((item) => item.id !== dq.id))
                            }
                            className="text-[11px] font-bold text-[#B91C1C] cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                        <input
                          type="text"
                          value={dq.pertanyaan}
                          onChange={(e) =>
                            setAiDraftQuestions((prev) =>
                              prev.map((item) =>
                                item.id === dq.id ? { ...item, pertanyaan: e.target.value } : item
                              )
                            )
                          }
                          className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                        />
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            value={dq.kunci}
                            onChange={(e) =>
                              setAiDraftQuestions((prev) =>
                                prev.map((item) =>
                                  item.id === dq.id ? { ...item, kunci: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Kunci jawaban"
                            className="rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-bold"
                          />
                          <input
                            type="text"
                            value={dq.pembahasan}
                            onChange={(e) =>
                              setAiDraftQuestions((prev) =>
                                prev.map((item) =>
                                  item.id === dq.id ? { ...item, pembahasan: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Pembahasan"
                            className="rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={saving || !activePackage}
                    onClick={() => void handleApproveAiDraftsToBank()}
                    className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-5 py-2 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Setujui &amp; Tambahkan ke Bank Soal</span>
                  </button>
                </section>
              )}
            </div>
          )}

          {/* Daftar Soal Paket Aktif (tertutup secara bawaan agar hemat ruang) */}
          {activePackage && (
            <section className="overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 transition-colors hover:bg-[#F8FAFC]">
                <button
                  type="button"
                  onClick={() => setShowSavedQuestions((prev) => !prev)}
                  aria-expanded={showSavedQuestions}
                  className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <h4 className="font-display text-xs sm:text-sm font-bold text-[#0F2942] truncate">
                      Daftar Soal di &ldquo;{activePackage.judul}&rdquo; ({activePackage.questions.length} soal)
                    </h4>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      {showSavedQuestions
                        ? 'Klik judul untuk menyembunyikan daftar soal.'
                        : 'Klik judul untuk melihat, mengedit, atau menghapus soal.'}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-bold text-[#334155]">
                    <span>{showSavedQuestions ? 'Tutup' : 'Lihat'}</span>
                    {showSavedQuestions ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                </button>
                {activePackage.questions.length > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmDeleteAllQuestions((v) => !v)}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-bold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hapus Semua</span>
                  </button>
                )}
              </div>

              {confirmDeleteAllQuestions && activePackage.questions.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#FCA5A5] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
                  <span>
                    Hapus permanen semua <strong>{activePackage.questions.length} soal</strong> yang tersimpan di paket &ldquo;{activePackage.judul}&rdquo;?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeleteAllQuestions()}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
                      <span>Ya, Hapus Semua</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmDeleteAllQuestions(false)}
                      className="min-h-[32px] rounded-lg border border-[#CBD5E1] bg-white px-3 py-1 text-[11px] font-bold text-[#475569] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}

              {showSavedQuestions && (
                <div className="border-t border-[#E2E8F0] p-3.5 space-y-2.5 bg-[#F8FAFC]/50">
                  {activePackage.questions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-5 text-center text-xs text-[#64748B]">
                      Belum ada soal pada paket ini. Tambahkan secara manual atau gunakan mode{' '}
                      <strong>Generator AI</strong> di atas.
                    </div>
                  ) : (
                    activePackage.questions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="rounded-xl border border-[#CBD5E1] bg-white p-3.5 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F2942]">
                            #{idx + 1} · {q.mapel} · {q.tipe} · {q.bobot} poin
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleEditQuestion(q)}
                              className="rounded-lg border border-[#CBD5E1] px-2.5 py-1 text-[11px] font-bold text-[#334155] cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteQuestion(q.id)}
                              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-bold text-[#B91C1C] cursor-pointer"
                            >
                              Hapus
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-[#334155]">{q.pertanyaan}</p>
                        <p className="text-[11px] text-[#0F766E] font-semibold">
                          Kunci: {q.kunci} {q.kompetensi ? `· ${q.kompetensi}` : ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* =================================================
          TAB 4: REKAP & ANALISIS MISKONSEPSI
          ================================================= */}
      {tab === 'rekap' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#CBD5E1] bg-white p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  {
                    id: 'all',
                    label: 'Semua Jalur',
                    activeCls: 'bg-[#334155] text-white border border-[#334155] shadow-xs',
                    inactiveCls:
                      'border border-[#CBD5E1] bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]',
                  },
                  {
                    id: 'simulasi_ujian',
                    label: 'Simulasi Ujian Sekolah',
                    activeCls: 'bg-[#0369A1] text-white border border-[#0369A1] shadow-xs',
                    inactiveCls:
                      'border border-[#7DD3FC] bg-[#E0F2FE]/70 text-[#0369A1] hover:bg-[#BAE6FD]/80',
                  },
                  {
                    id: 'tka',
                    label: 'TKA (Literasi/Numerasi/Penalaran)',
                    activeCls: 'bg-[#059669] text-white border border-[#059669] shadow-xs',
                    inactiveCls:
                      'border border-[#6EE7B7] bg-[#D1FAE5]/65 text-[#047857] hover:bg-[#A7F3D0]/80',
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const nextTrack = opt.id as 'all' | TkaPackageType;
                      setRekapTrackFilter(nextTrack);
                      setRekapFilterPkgId('all');
                      setConfirmDeleteBulk(false);
                      setConfirmDeleteSubId(null);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                      rekapTrackFilter === opt.id ? opt.activeCls : opt.inactiveCls
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <select
                value={rekapFilterPkgId}
                onChange={(e) => {
                  setRekapFilterPkgId(e.target.value);
                  setConfirmDeleteBulk(false);
                  setConfirmDeleteSubId(null);
                }}
                className="min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold"
              >
                <option value="all">
                  {rekapTrackFilter === 'tka'
                    ? `Semua Paket TKA (${trackFilteredSubmissions.length})`
                    : rekapTrackFilter === 'simulasi_ujian'
                    ? `Semua Paket Ujian Sekolah (${trackFilteredSubmissions.length})`
                    : `Semua Paket (${trackFilteredSubmissions.length})`}
                </option>
                {trackFilteredPackages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.judul}
                  </option>
                ))}
              </select>
            </div>

            {/* Aksi Ekspor PDF & Pembersihan Data Rekap */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
              <p className="text-[11px] text-[#475569]">
                Menampilkan <strong>{filteredSubmissions.length}</strong> hasil pengerjaan siswa ·{' '}
                <strong>{pdfPackages.length}</strong> paket soal siap ikut terunduh di PDF.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    (filteredSubmissions.length === 0 && pdfPackages.length === 0) ||
                    pdfBusyKey !== null
                  }
                  onClick={() => void handleDownloadRecapPdf()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer"
                >
                  {pdfBusyKey === 'recap' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Download PDF Rekap</span>
                </button>
                <button
                  type="button"
                  disabled={filteredSubmissions.length === 0 || deletingSubBusy}
                  onClick={() => {
                    setConfirmDeleteBulk((v) => !v);
                    setConfirmDeleteSubId(null);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-1.5 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hapus Terfilter ({filteredSubmissions.length})</span>
                </button>
              </div>
            </div>

            {confirmDeleteBulk && filteredSubmissions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                <span>
                  Hapus permanen <strong>{filteredSubmissions.length}</strong> hasil pengerjaan siswa sesuai filter saat ini? (Menghapus hasil juga membuka kembali akses 1× pengerjaan bagi siswa terkait.)
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={deletingSubBusy}
                    onClick={() => void handleDeleteFilteredSubmissions()}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
                  >
                    {deletingSubBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                    <span>Ya, Bersihkan</span>
                  </button>
                  <button
                    type="button"
                    disabled={deletingSubBusy}
                    onClick={() => setConfirmDeleteBulk(false)}
                    className="min-h-[32px] rounded-lg border border-[#CBD5E1] bg-white px-3 py-1 text-[11px] font-bold text-[#475569] cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Pemetaan Kemampuan Sesuai Jalur */}
          {rekapTrackFilter === 'simulasi_ujian' ? (
            <section className="rounded-2xl border border-[#BAE6FD] bg-[#F0F9FF]/60 p-4 space-y-3">
              <div>
                <h4 className="font-display text-sm font-bold text-[#0369A1]">
                  Pemetaan Penguasaan Mata Pelajaran (Simulasi Ujian Sekolah)
                </h4>
                <p className="text-[11px] text-[#475569]">
                  Persentase ketuntasan per mata pelajaran dan indikator/materi ujian sekolah yang perlu penguatan.
                </p>
              </div>
              {subjectInsights.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#BAE6FD] bg-white px-3 py-4 text-center text-xs text-[#64748B]">
                  Belum ada data pengerjaan Simulasi Ujian Sekolah untuk dipetakan per mata pelajaran.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {subjectInsights.map((s) => (
                    <div
                      key={s.subject}
                      className="rounded-xl border border-[#CBD5E1] bg-white p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F2942] truncate">
                          {s.subject}
                        </span>
                        <span
                          className={`text-xs font-extrabold tabular-nums shrink-0 ${
                            s.totalQuestions === 0
                              ? 'text-[#64748B]'
                              : s.accuracyPercent >= 75
                              ? 'text-[#15803D]'
                              : s.accuracyPercent >= 50
                              ? 'text-[#B45309]'
                              : 'text-[#B91C1C]'
                          }`}
                        >
                          {s.totalQuestions === 0 ? '—' : `${s.accuracyPercent}%`}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                        <div
                          className={`h-full rounded-full ${
                            s.accuracyPercent >= 75
                              ? 'bg-[#16A34A]'
                              : s.accuracyPercent >= 50
                              ? 'bg-[#F59E0B]'
                              : 'bg-[#DC2626]'
                          }`}
                          style={{ width: `${s.totalQuestions === 0 ? 0 : s.accuracyPercent}%` }}
                        />
                      </div>
                      <p className="text-[10.5px] text-[#64748B] tabular-nums">
                        {s.correctCount}/{s.totalQuestions} jawaban benar
                      </p>
                      {s.weakTopics.length > 0 && (
                        <p className="text-[10.5px] text-[#92400E] leading-snug">
                          <strong>Materi perlu penguatan:</strong> {s.weakTopics.join('; ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section className="rounded-2xl border border-[#6EE7B7] bg-[#ECFDF5]/65 p-4 space-y-3">
              <div>
                <h4 className="font-display text-sm font-bold text-[#047857]">
                  Pemetaan Kemampuan TKA (Literasi Membaca, Numerasi &amp; Penalaran)
                </h4>
                <p className="text-[11px] text-[#475569]">
                  Persentase ketepatan dan topik yang paling sering salah berdasarkan hasil pengerjaan siswa.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {domainInsights.map((d) => (
                  <div
                    key={d.domain}
                    className="rounded-xl border border-[#CBD5E1] bg-white p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F2942]">{d.domain}</span>
                      <span
                        className={`text-xs font-extrabold tabular-nums ${
                          d.totalQuestions === 0
                            ? 'text-[#64748B]'
                            : d.accuracyPercent >= 75
                            ? 'text-[#15803D]'
                            : d.accuracyPercent >= 50
                            ? 'text-[#B45309]'
                            : 'text-[#B91C1C]'
                        }`}
                      >
                        {d.totalQuestions === 0 ? '—' : `${d.accuracyPercent}%`}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                      <div
                        className={`h-full rounded-full ${
                          d.accuracyPercent >= 75
                            ? 'bg-[#16A34A]'
                            : d.accuracyPercent >= 50
                            ? 'bg-[#F59E0B]'
                            : 'bg-[#DC2626]'
                        }`}
                        style={{ width: `${d.totalQuestions === 0 ? 0 : d.accuracyPercent}%` }}
                      />
                    </div>
                    <p className="text-[10.5px] text-[#64748B] tabular-nums">
                      {d.correctCount}/{d.totalQuestions} jawaban benar
                    </p>
                    {d.weakTopics.length > 0 && (
                      <p className="text-[10.5px] text-[#92400E] leading-snug">
                        <strong>Topik lemah:</strong> {d.weakTopics.join('; ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                  <tr>
                    <th className="px-3.5 py-2.5 font-bold">Nama</th>
                    <th className="px-3.5 py-2.5 font-bold">Paket</th>
                    <th className="px-3.5 py-2.5 font-bold">Skor</th>
                    <th className="px-3.5 py-2.5 font-bold">Durasi</th>
                    <th className="px-3.5 py-2.5 font-bold">Status</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-[#64748B]">
                        Belum ada hasil pengerjaan siswa.
                      </td>
                    </tr>
                  ) : (
                    filteredSubmissions.map((sub) => (
                      <tr key={sub.id}>
                        <td className="px-3.5 py-2.5 font-semibold text-[#0F2942] whitespace-nowrap">
                          {sub.studentName}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#475569]">{sub.packageTitle}</td>
                        <td className="px-3.5 py-2.5 font-bold text-[#1D4ED8] tabular-nums">
                          {sub.percentage}
                        </td>
                        <td className="px-3.5 py-2.5 tabular-nums text-[#475569]">
                          {formatDurationCompact(sub.durationSeconds)}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                              sub.status === 'waktu_habis'
                                ? 'bg-[#FEF3C7] text-[#B45309]'
                                : 'bg-[#DCFCE7] text-[#15803D]'
                            }`}
                          >
                            {sub.status === 'waktu_habis' ? 'Waktu Habis' : 'Selesai'}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          {confirmDeleteSubId === sub.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingSubBusy}
                                onClick={() => void handleDeleteSubmission(sub)}
                                className="inline-flex min-h-[28px] items-center rounded-lg bg-[#DC2626] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                              >
                                Ya
                              </button>
                              <button
                                type="button"
                                disabled={deletingSubBusy}
                                onClick={() => setConfirmDeleteSubId(null)}
                                className="inline-flex min-h-[28px] items-center rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-bold text-[#475569] cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={pdfBusyKey !== null}
                                onClick={() => void handleDownloadStudentPdf(sub)}
                                title={`Download PDF hasil ${sub.studentName}`}
                                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-2.5 py-1 text-[11px] font-bold text-[#0F766E] hover:bg-[#CCFBF1] disabled:opacity-50 cursor-pointer"
                              >
                                {pdfBusyKey === sub.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                ) : (
                                  <FileText className="h-3 w-3" aria-hidden="true" />
                                )}
                                <span>PDF</span>
                              </button>
                              <button
                                type="button"
                                disabled={deletingSubBusy}
                                onClick={() => {
                                  setConfirmDeleteSubId(sub.id);
                                  setConfirmDeleteBulk(false);
                                }}
                                title={`Hapus hasil ${sub.studentName}`}
                                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-bold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB]/65 p-4 space-y-3">
            <h4 className="font-display text-sm font-bold text-[#92400E]">
              Ringkasan Soal Tersulit &amp; Catatan Miskonsepsi (Bahan Remedial)
            </h4>
            {misconceptionInsights.length === 0 ? (
              <p className="text-xs text-[#78350F]">
                Belum ada data kesalahan soal yang tercatat.
              </p>
            ) : (
              <div className="space-y-2.5">
                {misconceptionInsights.map((item) => (
                  <div
                    key={`${item.packageTitle}-${item.questionId}`}
                    className="rounded-xl border border-[#FCD34D] bg-white p-3 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F2942]">
                        {item.mapel} · {item.kompetensi || item.packageTitle}
                      </span>
                      <span className="rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-bold text-[#B91C1C] tabular-nums">
                        Salah {item.errorRatePercent}% ({item.wrongCount}/{item.attemptCount})
                      </span>
                    </div>
                    <p className="text-xs text-[#334155]">{item.pertanyaan}</p>
                    <p className="text-[11px] text-[#92400E]">
                      <strong>Miskonsepsi / Remedial: </strong>
                      {item.remedialNote} (Kunci: <strong>{item.correctAnswer}</strong>)
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
