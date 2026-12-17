import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  GraduationCap,
  History,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  formatMaterialDateTime,
  isMaterialOlderThanThreeDays,
  listActiveExamAssignments,
} from '../services/accessService';
import {
  KelasSakuApiError,
  sendStudentSocraticMessage,
} from '../services/kelasSakuApi';
import type {
  ExamAssignmentRecord,
  MateriGuru,
  Rombel,
  RombelMaterialEntry,
  StudentChatMessage,
  StudentPortalTab,
} from '../types/kelasSaku';
import { APP_LOGO_SRC } from './PWAInstallButton';
import { SafeFormattedText } from './SafeFormattedText';
import { StudentExamView } from './student/StudentExamView';

interface StudentModeViewProps {
  materi: MateriGuru;
  rombels: Rombel[];
  selectedRombel: Rombel | null;
  selectedMaterial?: RombelMaterialEntry | null;
  selectedSessionBucket?: 'hari_ini' | 'terdahulu' | null;
  confirmedStudentName: string | null;
  isLoadingRombels?: boolean;
  activeTab?: StudentPortalTab;
  onChangeTab?: (tab: StudentPortalTab) => void;
  onConfirmStudentIdentity: (
    rombel: Rombel,
    studentId: string,
    studentName: string,
    materialEntry: RombelMaterialEntry,
    bucket: 'hari_ini' | 'terdahulu'
  ) => void;
  onResetStudentIdentity: () => void;
  messages: StudentChatMessage[];
  onAppendMessages: (
    newMsgs: StudentChatMessage[],
    logText?: { question: string; hasPhoto: boolean }
  ) => void;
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
  activeTab: controlledTab,
  onChangeTab,
  onConfirmStudentIdentity,
  onResetStudentIdentity,
  messages,
  onAppendMessages,
  onResetChat,
}: StudentModeViewProps) {
  const [internalTab, setInternalTab] = useState<StudentPortalTab>('hari_ini');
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
  const [streamingReplyText, setStreamingReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showFullMateri, setShowFullMateri] = useState(true);
  const [hasFinishedReading, setHasFinishedReading] = useState(false);
  const [isCoPilotOpen, setIsCoPilotOpen] = useState(false);
  const [quizLockedNotice, setQuizLockedNotice] = useState<string | null>(null);

  // Paket Kuis aktif per kelas (hanya tampil setelah siswa konfirmasi & masuk belajar)
  const [activeAssignments, setActiveAssignments] = useState<ExamAssignmentRecord[]>([]);
  const [isLoadingAssignments, setIsLoadingAssignments] = useState(false);
  const [inClassView, setInClassView] = useState<'materi' | 'kuis'>('materi');

  const chatEndRef = useRef<HTMLDivElement>(null);

  const refreshExamAssignments = async () => {
    setIsLoadingAssignments(true);
    try {
      const items = await listActiveExamAssignments();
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
    setIsCoPilotOpen(false);
    setQuizLockedNotice(null);
    if (!confirmedStudentName || !selectedRombel) {
      setInClassView('materi');
    }
  }, [confirmedStudentName, selectedRombel?.id, selectedMaterial?.id, selectedSessionBucket]);

  useEffect(() => {
    if (!selectedGateChoice) return;
    const matchedRombel = rombels.find(
      (r) => r.id === selectedGateChoice.rombelId
    );
    const matchedMat = matchedRombel?.materials.find(
      (m) => m.id === selectedGateChoice.materialId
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
    setIsCoPilotOpen(false);
    setQuizLockedNotice(null);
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

  const submitStudentTurn = async (textOverride?: string) => {
    const cleanText = (textOverride ?? inputText).trim();
    if (!cleanText) {
      setErrorMsg('Tulis pertanyaan atau langkah kerjamu terlebih dahulu.');
      return;
    }

    const nowTime = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());

    const userMsg: StudentChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: cleanText,
      timestamp: `${nowTime} WIB`,
    };

    setInputText('');
    setErrorMsg(null);
    setStreamingReplyText('');
    setIsSending(true);

    onAppendMessages([userMsg]);

    setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 50);

    try {
      const result = await sendStudentSocraticMessage({
        message: userMsg.text,
        materiGuru: materi.content,
        materiTitle: materi.title,
        materiAttachment: materi.attachment,
        history: messages,
        onDelta: (partial) => {
          setStreamingReplyText(partial);
        },
      });

      const replyTime = new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());

      const aiMsg: StudentChatMessage = {
        id: `msg-ai-${Date.now()}`,
        role: 'model',
        text: result.reply,
        timestamp: `${replyTime} WIB`,
        blockedBySafety: result.blockedBySafety,
      };

      setStreamingReplyText('');
      onAppendMessages([aiMsg], {
        question: userMsg.text,
        hasPhoto: false,
      });
    } catch (err) {
      setStreamingReplyText('');
      setErrorMsg(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal terhubung ke Co-Pilot Kelas Saku.'
      );
    } finally {
      setIsSending(false);
      setStreamingReplyText('');
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitStudentTurn();
  };

  const rombelEmblemTones = [
    'bg-[#E0F2FE] text-[#1B4D8E] border-[#BAE6FD]',
    'bg-[#CCFBF1] text-[#0D9488] border-[#99F6E4]',
    'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
    'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
  ];

  const studentTabSwitcher = (
    <div
      role="tablist"
      aria-label="Pilihan periode materi siswa"
      className="mx-auto mb-4 grid w-full max-w-md grid-cols-2 gap-1.5 rounded-2xl border border-[#CFE2F3] bg-white p-1.5 shadow-xs"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'hari_ini'}
        onClick={() => setActiveTab('hari_ini')}
        className={`flex min-w-0 min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
          activeTab === 'hari_ini'
            ? 'bg-[#1B4D8E] text-white shadow-xs'
            : 'text-[#4B647D] hover:text-[#1B4D8E]'
        }`}
      >
        <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">Materi Hari Ini</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'terdahulu'}
        onClick={() => setActiveTab('terdahulu')}
        className={`flex min-w-0 min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
          activeTab === 'terdahulu'
            ? 'bg-[#D97706] text-white shadow-xs'
            : 'text-[#4B647D] hover:text-[#B45309]'
        }`}
      >
        <History className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">Materi Terdahulu</span>
      </button>
    </div>
  );

  const getClassAssignments = (rombelId: string) =>
    activeAssignments.filter((a) => a.rombelId === rombelId);

  const currentBucket: 'hari_ini' | 'terdahulu' =
    activeTab === 'terdahulu' ? 'terdahulu' : 'hari_ini';

  const isInActiveStudySession = Boolean(
    confirmedStudentName &&
      selectedRombel &&
      selectedMaterial &&
      selectedSessionBucket === currentBucket
  );

  // Gerbang pilih kelas (rombel) & konfirmasi nama siswa untuk Materi Hari Ini atau Materi Terdahulu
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
        const latest = rombel.materials[0];
        if (latest && !isMaterialOlderThanThreeDays(latest.createdAtMs, nowMs)) {
          bucketEntries.push({ rombel, material: latest });
        }
      }
    } else {
      for (const rombel of rombels) {
        if (!rombel.isPublished) continue;
        for (const mat of rombel.materials) {
          if (isMaterialOlderThanThreeDays(mat.createdAtMs, nowMs)) {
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
            rombel.teacherName.toLowerCase().includes(searchLower) ||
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
            { rombel: Rombel; materials: RombelMaterialEntry[] }
          >();
          for (const item of activeGradeGroup.items) {
            const existing = rombelMap.get(item.rombel.id);
            if (existing) {
              existing.materials.push(item.material);
            } else {
              rombelMap.set(item.rombel.id, {
                rombel: item.rombel,
                materials: [item.material],
              });
            }
          }
          return Array.from(rombelMap.values())
            .map((entry) => ({
              rombel: entry.rombel,
              materials: [...entry.materials].sort(
                (a, b) => b.createdAtMs - a.createdAtMs
              ),
            }))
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
        ? gradeRombels.find((rg) => rg.rombel.id === selectedRombelGateId) || null
        : null;

    return (
      <div>
        {studentTabSwitcher}
        <section
          aria-label="Pilih sekolah, kelas, rombel, dan materi siswa"
          className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-[#CFE2F3] bg-white shadow-xs"
        >
          <div className="flex items-center gap-3.5 border-b border-[#D8E6F3] bg-gradient-to-r from-[#E0F2FE]/80 via-[#F8FBFE] to-[#FEF3C7]/65 px-4 py-3.5 sm:px-5 sm:py-4">
            <img
              src={APP_LOGO_SRC}
              alt="Logo Co-Pilot Kelas Saku"
              referrerPolicy="no-referrer"
              className="h-10 w-10 sm:h-11 sm:w-11 shrink-0 rounded-xl border border-[#BAE6FD] object-contain bg-white p-1 shadow-xs"
            />
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#0F2942] break-words">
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
                  ? 'Materi Terdahulu (> 3 Hari) · Pilih Sekolah'
                  : 'Materi Hari Ini · Pilih Sekolah'}
              </h2>
              <p className="mt-0.5 text-xs text-[#4B647D] break-words">
                {selectedGateEntry
                  ? 'Ketik nama lengkapmu sesuai daftar siswa rombel ini untuk konfirmasi.'
                  : activeSchoolObj && activeGradeGroup && activeRombelGroup
                  ? `Pilih materi yang terbit di ${activeRombelGroup.rombel.name} untuk mulai belajar.`
                  : activeSchoolObj && activeGradeGroup
                  ? 'Klik rombel kelasmu (contoh: 6 A) untuk melihat materi yang terbit.'
                  : activeSchoolObj
                  ? 'Klik pilihan kelasmu terlebih dahulu untuk melihat daftar rombel.'
                  : currentBucket === 'terdahulu'
                  ? 'Klik nama sekolahmu untuk melihat pilihan kelas arsip materi (> 3 hari).'
                  : 'Klik nama sekolahmu untuk melihat pilihan kelas yang tersedia.'}
              </p>
            </div>
          </div>

          {!selectedGateEntry ? (
            <div className="p-4 sm:p-5 space-y-3.5">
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
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 transition-colors cursor-pointer"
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
                  <span className="text-xs font-medium text-[#4B647D] tabular-nums">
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
                  <h3 className="font-display text-xs sm:text-sm font-bold text-[#1B4D8E]">
                    {currentBucket === 'terdahulu'
                      ? `Daftar Sekolah Materi Terdahulu (${groupedSchools.length})`
                      : `Daftar Sekolah Terdaftar (${groupedSchools.length})`}
                  </h3>
                  {isLoadingRombels && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#4B647D]">
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin text-[#0D9488]"
                        aria-hidden="true"
                      />
                      <span>Memuat sekolah...</span>
                    </span>
                  )}
                </div>
              )}

              {bucketEntries.length > 4 && (
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={rombelSearchQuery}
                    onChange={(e) => setRombelSearchQuery(e.target.value)}
                    placeholder="Cari nama sekolah, rombel, judul materi, mapel, atau guru..."
                    className="w-full min-h-[38px] rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] pl-8 pr-3 py-1.5 text-xs text-[#0F2942] placeholder:text-[#64748B] focus:border-[#0D9488] focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              {bucketEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-5 text-center space-y-2.5">
                  <p className="text-xs sm:text-sm text-[#4B647D]">
                    {currentBucket === 'terdahulu'
                      ? 'Belum ada materi yang telah berlalu 3 hari. Materi terbaru saat ini masih tersedia di menu Materi Hari Ini.'
                      : 'Belum ada materi kelas terbaru dalam 3 hari terakhir. Materi sebelumnya otomatis masuk ke menu Materi Terdahulu.'}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveTab(
                        currentBucket === 'terdahulu' ? 'hari_ini' : 'terdahulu'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/50 cursor-pointer"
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
              ) : filteredEntries.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-4 text-xs text-[#4B647D]">
                  Tidak ada sekolah, rombel, atau materi yang cocok dengan pencarian &quot;
                  {rombelSearchQuery}&quot;.
                </p>
              ) : searchLower ? (
                /* Saat siswa mengetik pencarian, tampilkan langsung hasil rombel yang cocok */
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-[460px] overflow-y-auto pr-0.5">
                  {filteredEntries.map(({ rombel, material }) => (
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
                      className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-[#D8E6F3] bg-white px-3 py-2.5 text-left transition-colors hover:border-[#0D9488] hover:bg-[#F0FDFA]/65 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="font-display text-xs sm:text-sm font-bold text-[#0F2942] truncate">
                          {rombel.name}
                          {rombel.schoolName ? ` · ${rombel.schoolName}` : ''}
                        </p>
                        <p
                          className={`text-[10px] font-semibold tabular-nums truncate ${
                            currentBucket === 'terdahulu'
                              ? 'text-[#B45309]'
                              : 'text-[#0D9488]'
                          }`}
                        >
                          Terbit{' '}
                          {formatMaterialDateTime(
                            currentBucket === 'hari_ini'
                              ? rombel.materialUpdatedAtMs
                              : material.createdAtMs
                          )}
                        </p>
                        <p className="text-[11px] font-semibold text-[#1B4D8E] truncate">
                          {material.subject} · {material.title}
                        </p>
                        <p className="text-[11px] text-[#4B647D] truncate">
                          {rombel.teacherName}
                        </p>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-[#0D9488]"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              ) : !activeSchoolObj ? (
                /* Langkah 1: Hanya tampilkan Nama Sekolah */
                <div className="grid grid-cols-1 gap-2.5">
                  {groupedSchools.map((school) => (
                    <button
                      key={school.schoolKey}
                      type="button"
                      onClick={() => {
                        setSelectedSchoolKey(school.schoolKey);
                        setSelectedGradeCode(null);
                        setSelectedRombelGateId(null);
                      }}
                      className="flex w-full min-w-0 min-h-[56px] items-center justify-between gap-3 rounded-xl border border-[#DCEAF6] bg-[#F8FBFE] px-4 py-3 text-left transition-colors hover:border-[#1B4D8E] hover:bg-white cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#BAE6FD] bg-[#E0F2FE] text-[#1B4D8E]">
                          <Building2 className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-display text-sm sm:text-base font-bold text-[#0F2942] break-words">
                            {school.schoolLabel}
                          </p>
                          <p className="text-xs text-[#4B647D] tabular-nums">
                            {school.grades.length} pilihan kelas · Klik untuk memilih kelas
                          </p>
                        </div>
                      </div>

                      <ChevronRight
                        className="h-5 w-5 shrink-0 text-[#1B4D8E]"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              ) : !activeGradeGroup ? (
                /* Langkah 2: Setelah klik Sekolah -> tampilkan pilihan Kelas saja */
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {activeSchoolObj.grades.map((group, groupIdx) => {
                    const emblemTone =
                      rombelEmblemTones[groupIdx % rombelEmblemTones.length];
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
                        className="flex w-full min-w-0 min-h-[56px] items-center justify-between gap-3 rounded-xl border border-[#DCEAF6] bg-[#F8FBFE] px-4 py-3 text-left transition-colors hover:border-[#1B4D8E] hover:bg-white cursor-pointer"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-sm font-extrabold ${emblemTone}`}
                          >
                            {group.code === 'LAINNYA' ? 'SD' : group.code}
                          </span>
                          <div className="min-w-0">
                            <p className="font-display text-sm sm:text-base font-bold text-[#0F2942] truncate">
                              {group.label}
                            </p>
                            <p className="text-xs text-[#4B647D] tabular-nums truncate">
                              {rombelCount} rombel tersedia
                            </p>
                          </div>
                        </div>

                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-[#1B4D8E]"
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              ) : !activeRombelGroup ? (
                /* Langkah 3: Setelah klik Kelas -> tampilkan pilihan Rombel saja (contoh 6 A, 6 B) */
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {gradeRombels.map(({ rombel, materials }) => (
                    <button
                      key={rombel.id}
                      type="button"
                      onClick={() => setSelectedRombelGateId(rombel.id)}
                      className="flex w-full min-w-0 min-h-[56px] items-center justify-between gap-3 rounded-xl border border-[#D8E6F3] bg-white px-4 py-3 text-left transition-colors hover:border-[#0D9488] hover:bg-[#F0FDFA]/65 cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#BAE6FD] bg-[#E0F2FE] text-[#1B4D8E]">
                          <GraduationCap className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-display text-sm sm:text-base font-bold text-[#0F2942] truncate">
                            {rombel.name}
                          </p>
                          <p className="text-xs text-[#4B647D] truncate tabular-nums">
                            Guru: {rombel.teacherName} · {materials.length} materi terbit
                          </p>
                        </div>
                      </div>

                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-[#0D9488]"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              ) : (
                /* Langkah 4: Setelah klik Rombel (contoh 6 A) -> barulah tampil materi yang terbit */
                <div className="grid grid-cols-1 gap-2.5 max-h-[460px] overflow-y-auto pr-0.5">
                  {activeRombelGroup.materials.map((material) => (
                    <button
                      key={`${activeRombelGroup.rombel.id}-${material.id}`}
                      type="button"
                      onClick={() => {
                        setSelectedGateChoice({
                          rombelId: activeRombelGroup.rombel.id,
                          materialId: material.id,
                          bucket: currentBucket,
                        });
                        setTypedStudentName('');
                        setNameInputError(null);
                      }}
                      className="flex w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BCE3E0] bg-[#F0FDFA]/50 px-4 py-3 text-left transition-colors hover:border-[#0D9488] hover:bg-white cursor-pointer"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-display text-sm font-bold text-[#0F2942] break-words">
                          {material.title}
                        </p>
                        <p className="text-xs font-semibold text-[#1B4D8E]">
                          {material.subject} · {activeRombelGroup.rombel.name}
                        </p>
                        <p
                          className={`text-[11px] font-semibold tabular-nums ${
                            currentBucket === 'terdahulu'
                              ? 'text-[#B45309]'
                              : 'text-[#0D9488]'
                          }`}
                        >
                          Terbit{' '}
                          {formatMaterialDateTime(
                            currentBucket === 'hari_ini'
                              ? activeRombelGroup.rombel.materialUpdatedAtMs
                              : material.createdAtMs
                          )}{' '}
                          · Guru: {activeRombelGroup.rombel.teacherName}
                        </p>
                      </div>

                      <ChevronRight
                        className="h-5 w-5 shrink-0 text-[#0D9488]"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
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
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 transition-colors cursor-pointer"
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

              <div className="rounded-xl border border-[#BAE6FD] bg-[#F0F7FC] px-4 py-3 text-xs space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-display text-sm font-bold text-[#0F2942]">
                    {selectedGateEntry.rombel.name}
                  </span>
                  {selectedGateEntry.rombel.schoolName && (
                    <span className="font-semibold text-[#0F766E]">
                      · {selectedGateEntry.rombel.schoolName}
                    </span>
                  )}
                  <span className="font-semibold text-[#1B4D8E]">
                    · {selectedGateEntry.material.subject}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4B647D] tabular-nums">
                    <Calendar className="h-3 w-3 text-[#0D9488]" aria-hidden="true" />
                    <span>
                      Terbit{' '}
                      {formatMaterialDateTime(
                        currentBucket === 'hari_ini'
                          ? selectedGateEntry.rombel.materialUpdatedAtMs
                          : selectedGateEntry.material.createdAtMs
                      )}
                    </span>
                  </span>
                </div>
                <p className="text-[#4B647D]">
                  Guru:{' '}
                  <strong className="text-[#0F2942]">
                    {selectedGateEntry.rombel.teacherName}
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
                  className="flex items-center gap-1.5 text-xs font-bold text-[#0F2942]"
                >
                  <UserCheck
                    className="h-3.5 w-3.5 text-[#0D9488]"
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
                  className="mt-1.5 w-full min-h-[48px] rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-4 py-2.5 text-sm text-[#0F2942] placeholder:text-[#64748B] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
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
                className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[#0F766E] transition-colors cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Konfirmasi &amp; Masuk Belajar</span>
              </button>
            </form>
          )}
        </section>
      </div>
    );
  }

  const classAssignments = getClassAssignments(selectedRombel.id);

  return (
    <div className="min-w-0 space-y-4">
      {studentTabSwitcher}
      {/* Bar Identitas Siswa Terkonfirmasi */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-[#BCE3E0] bg-gradient-to-r from-[#E0F2FE]/70 via-[#F0FDFA] to-[#FEF3C7]/55 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5 text-xs sm:text-sm text-[#0F2942]">
          <div className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white border border-[#BCE3E0] text-[#0D9488]">
            <UserCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="min-w-0 break-words">
            Siswa: <strong className="text-[#1B4D8E]">{confirmedStudentName}</strong> ·{' '}
            <span className="font-semibold text-[#0F2942]">
              {selectedRombel.name}
              {selectedRombel.schoolName ? ` (${selectedRombel.schoolName})` : ''}
            </span>{' '}
            ({selectedRombel.subject}) ·{' '}
            <span className="text-[#4B647D]">Guru: {selectedRombel.teacherName}</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onResetStudentIdentity}
          className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:border-[#1B4D8E]/50 hover:bg-[#F0F7FC] cursor-pointer transition-colors shrink-0"
        >
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Ganti Kelas / Nama</span>
        </button>
      </div>

      {/* Paket Kelas: Materi & Tanya Jawab vs Kerjakan Kuis (Terbuka setelah Selesai Membaca) */}
      <div
        role="tablist"
        aria-label={`Paket belajar ${selectedRombel.name}`}
        className="grid w-full grid-cols-2 gap-1.5 rounded-2xl border border-[#CFE2F3] bg-white p-1.5 shadow-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={inClassView === 'materi'}
          onClick={() => {
            setInClassView('materi');
            setQuizLockedNotice(null);
          }}
          className={`inline-flex min-w-0 min-h-[44px] items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            inClassView === 'materi'
              ? 'bg-[#1B4D8E] text-white shadow-xs'
              : 'text-[#4B647D] hover:bg-[#F8FBFE] hover:text-[#1B4D8E]'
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
          className={`inline-flex min-w-0 min-h-[44px] items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            inClassView === 'kuis'
              ? 'bg-[#0D9488] text-white shadow-xs'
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
          lockedAssignments={classAssignments}
          verifiedStudentName={confirmedStudentName}
          isLoadingLockedAssignments={isLoadingAssignments}
          onRefreshLockedAssignments={refreshExamAssignments}
          onBackToMateri={() => setInClassView('materi')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 items-start">
          {/* Tanya Co-Pilot: Ringkas (hanya Logo & "Tanya Co-Pilot") sampai diklik siswa */}
          <section
            id="tanya-copilot"
            aria-label="Ruang tanya jawab Socratic siswa"
            className={
              isCoPilotOpen
                ? 'order-2 min-w-0 lg:order-1 lg:col-span-4 flex flex-col overflow-hidden rounded-2xl border border-[#CFE2F3] bg-white min-h-[380px] max-h-[540px] lg:max-h-[580px]'
                : 'order-2 min-w-0 lg:col-span-12 overflow-hidden rounded-2xl border border-[#CFE2F3] bg-white'
            }
          >
            {!isCoPilotOpen ? (
              <button
                type="button"
                aria-expanded={false}
                onClick={() => setIsCoPilotOpen(true)}
                className="flex w-full min-h-[56px] items-center justify-between gap-3 bg-gradient-to-r from-[#EFF6FF] via-[#F8FBFE] to-[#F0FDFA] px-4 py-3 text-left transition-colors hover:from-[#E0F2FE] hover:to-[#CCFBF1]/45 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={APP_LOGO_SRC}
                    alt="Logo Co-Pilot Kelas Saku"
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 shrink-0 rounded-xl border border-[#BAE6FD] object-contain bg-white p-0.5 shadow-xs"
                  />
                  <span className="font-display text-sm sm:text-base font-bold text-[#0F2942] truncate">
                    Tanya Co-Pilot
                  </span>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B4D8E]">
                  <span>Buka</span>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>
            ) : (
              <>
                {/* Chat Header */}
                <div className="flex items-center justify-between gap-2 border-b border-[#D8E6F3] bg-gradient-to-r from-[#EFF6FF] via-[#F8FBFE] to-[#F0FDFA] px-3.5 py-3 sm:px-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={APP_LOGO_SRC}
                      alt="Logo Co-Pilot Kelas Saku"
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 shrink-0 rounded-lg border border-[#BAE6FD] object-contain bg-white p-0.5"
                    />
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-bold text-[#0F2942] truncate">
                        Tanya Co-Pilot
                      </h2>
                      <p className="flex items-center gap-1 text-[11px] text-[#4B647D] truncate">
                        <ShieldCheck className="h-3 w-3 shrink-0 text-[#0D9488]" aria-hidden="true" />
                        <span className="truncate">Sesuai materi {selectedRombel.name}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={onResetChat}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/50 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                    <button
                      type="button"
                      aria-expanded={true}
                      onClick={() => setIsCoPilotOpen(false)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4B647D] hover:text-[#0F2942] transition-colors cursor-pointer"
                    >
                      <span>Tutup</span>
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-3.5 space-y-3 bg-[#F8FBFE]">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] break-words rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm ${
                        isUser
                          ? 'bg-[#1B4D8E] text-white shadow-xs'
                          : msg.blockedBySafety
                          ? 'border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                          : 'border border-[#D8E6F3] bg-white text-[#0F2942]'
                      }`}
                    >
                      {isUser ? (
                        <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-line">
                          {msg.text}
                        </p>
                      ) : (
                        <SafeFormattedText text={msg.text} />
                      )}
                    </div>
                    <span className="mt-1 px-1 text-[10px] text-[#4B647D] tabular-nums">
                      {isUser ? confirmedStudentName : 'Co-Pilot'} · {msg.timestamp}
                    </span>
                  </div>
                );
              })}

              {isSending && (
                <div className="flex flex-col items-start">
                  {streamingReplyText ? (
                    <div className="max-w-[92%] break-words rounded-2xl border border-[#D8E6F3] bg-white px-3.5 py-2.5 text-xs sm:text-sm text-[#0F2942]">
                      <SafeFormattedText text={streamingReplyText} />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-2xl border border-[#D8E6F3] bg-white px-3.5 py-2.5 text-xs text-[#4B647D]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0D9488]" aria-hidden="true" />
                      <span>Menyiapkan bantuan langkah belajar...</span>
                    </div>
                  )}
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {/* Error Alert */}
            {errorMsg && (
              <div
                role="alert"
                className="border-t border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#92400E]"
              >
                {errorMsg}
              </div>
            )}

            {/* Compact Text-Only Composer (Tanpa Kamera) */}
            <form
              onSubmit={handleFormSubmit}
              className="border-t border-[#D8E6F3] bg-white p-2.5 sm:p-3"
            >
                <div className="flex items-end gap-2">
                  <textarea
                    rows={2}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void submitStudentTurn();
                      }
                    }}
                    placeholder="Tulis pertanyaan atau langkah kerjamu di sini..."
                    className="min-w-0 flex-1 resize-none rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] placeholder:text-[#64748B] focus:border-[#0D9488] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
                  />

                  <button
                    type="submit"
                    disabled={isSending || !inputText.trim()}
                    aria-label="Kirim pesan"
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Kirim</span>
                  </button>
                </div>
              </form>
              </>
            )}
          </section>

          {/* Materi Pelajaran Siswa + Tombol Selesai Membaca */}
          <aside
            id="materi-siswa"
            className={
              isCoPilotOpen
                ? 'order-1 min-w-0 lg:order-2 lg:col-span-8 flex flex-col'
                : 'order-1 min-w-0 lg:col-span-12 flex flex-col'
            }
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
                            selectedSessionBucket === 'terdahulu'
                              ? selectedMaterial.createdAtMs
                              : selectedRombel.materialUpdatedAtMs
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

              <h3 className="mt-4 font-display text-base sm:text-lg font-bold text-[#0D9488] break-words">
                {materi.title}
              </h3>

              <div className="mt-3 flex-1 rounded-xl border border-[#E5EFF8] bg-[#F8FBFE] p-3.5 sm:p-5 text-sm sm:text-[15px] leading-relaxed text-[#1E3A5F]">
                <div
                  className={
                    showFullMateri
                      ? 'max-h-[540px] overflow-y-auto pr-1.5 whitespace-pre-line break-words'
                      : 'line-clamp-8 whitespace-pre-line break-words'
                  }
                >
                  {materi.content}
                </div>
                {materi.content.length > 360 && (
                  <button
                    type="button"
                    onClick={() => setShowFullMateri((prev) => !prev)}
                    className="mt-3 text-xs font-semibold text-[#1B4D8E] hover:text-[#0D9488] hover:underline cursor-pointer"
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
