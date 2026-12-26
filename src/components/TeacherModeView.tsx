import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ClipboardCheck,
  Eraser,
  Lightbulb,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  Save,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  getPhaseClassSubjectPreset,
  inferPhaseFromGradeLevel,
  KURIKULUM_MERDEKA_SD_GRADES,
  KURIKULUM_MERDEKA_SD_PHASES,
  KURIKULUM_MERDEKA_SD_SUBJECTS,
  PHASE_GRADES_MAP,
  type KurikulumMerdekaPhaseId,
} from '../data/kelasSakuPresets';
import { auth } from '../firebase';
import {
  activateTeacherSavedMaterial,
  addRombelStudents,
  createRombel,
  deleteExamRecordsForFilter,
  deleteRombel,
  deleteRombelMaterialEntry,
  deleteRombelStudentLog,
  deleteTeacherSavedMaterial,
  EMPTY_ROMBEL_MATERIAL_CONTENT,
  EMPTY_ROMBEL_MATERIAL_TITLE,
  formatMaterialDateTime,
  getMaterialLifecycleStage,
  getTeacherRoleLabel,
  isAllClassesSubjectRole,
  isMaterialPermanentlyExpired,
  listRombelStudentLogs,
  listTeacherMasterStudents,
  listTeacherSavedMaterials,
  removeRombelStudent,
  saveTeacherSavedMaterial,
  saveTeacherWorkspaceMateri,
  syncRombelSummaryAfterMaterialDelete,
  updateRombelDetails,
  updateRombelMaterial,
  updateRombelPublishStatus,
} from '../services/accessService';
import { deleteExamAssignmentApi } from '../services/kelasSakuApi';
import type {
  GuruStudioTab,
  MateriGuru,
  Rombel,
  RombelMaterialEntry,
  SavedQuiz,
  StudentErrorLog,
  TeacherAccessRecord,
  TeacherMasterStudent,
  TeacherSavedMaterial,
} from '../types/kelasSaku';
import {
  UnifiedPdfDownloadButton,
  UnifiedPdfDownloadPanel,
} from './teacher/UnifiedPdfDownloadControl';
import {
  MasterStudentManager,
  MasterStudentToggleButton,
} from './teacher/MasterStudentManager';
import { RombelMasterStudentPicker } from './teacher/RombelMasterStudentPicker';
import { QuizTokenManager } from './teacher/QuizTokenManager';
import { TeacherSimulasiTkaPanel } from './teacher/TeacherSimulasiTkaPanel';
import { canTeacherManageTka } from '../utils/tkaAccess';

interface TeacherModeViewProps {
  materi: MateriGuru;
  onChangeMateri: (next: MateriGuru) => void;
  onPublishMateri?: () => Promise<void>;
  onSavePersonalDraft?: () => Promise<void>;
  isPublishingMateri?: boolean;
  publishNotice?: string | null;
  activeTeacherName?: string;
  activeTeacherClass?: string;
  activeUserUid?: string;
  isInisiator?: boolean;
  teacherRecord?: TeacherAccessRecord | null;
  rombels: Rombel[];
  isLoadingRombels?: boolean;
  onRefreshRombels: () => Promise<void>;
  onUpdateRombelsLocal?: Dispatch<SetStateAction<Rombel[]>>;
  onSelectedRombelChange?: (rombel: Rombel | null) => void;
}

export function TeacherModeView({
  materi,
  onChangeMateri,
  onPublishMateri,
  onSavePersonalDraft,
  isPublishingMateri = false,
  publishNotice,
  activeTeacherName,
  activeTeacherClass,
  activeUserUid,
  isInisiator = false,
  teacherRecord = null,
  rombels,
  isLoadingRombels = false,
  onRefreshRombels,
  onUpdateRombelsLocal,
  onSelectedRombelChange,
}: TeacherModeViewProps) {
  const [stepError, setStepError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<GuruStudioTab>('materi');
  const [archiveSection, setArchiveSection] = useState<'materi' | 'kelas' | 'kuis'>('materi');
  const [pendingEditQuiz, setPendingEditQuiz] = useState<SavedQuiz | null>(null);

  const isSubjectAllClassesTeacher =
    !isInisiator && isAllClassesSubjectRole(teacherRecord?.role);
  const roleDefaultSubject =
    teacherRecord?.role === 'guru_pabp'
      ? 'Pendidikan Agama dan Budi Pekerti'
      : teacherRecord?.role === 'guru_pjok'
      ? 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)'
      : null;

  const assignedClassName =
    teacherRecord?.schoolClass?.trim() || activeTeacherClass?.trim() || '';
  const assignedSchoolName = teacherRecord?.schoolName?.trim() || '';
  const canManageTkaGrade6 = canTeacherManageTka(teacherRecord, isInisiator);

  // Blokir akses rute/tab Kelola Simulasi & TKA untuk guru selain Kelas 6 & Inisiator
  useEffect(() => {
    if (activeTab === 'simulasi_tka' && !canManageTkaGrade6) {
      setActiveTab('materi');
    }
  }, [activeTab, canManageTkaGrade6]);

  const sameSchoolIfBothSet = (a?: string, b?: string) => {
    const cleanA = (a || '').trim().toLowerCase();
    const cleanB = (b || '').trim().toLowerCase();
    if (!cleanA || !cleanB) return true;
    return cleanA === cleanB;
  };

  const visibleRombels = isInisiator
    ? rombels
    : isSubjectAllClassesTeacher
    ? rombels.filter(
        (r) =>
          (activeUserUid && r.ownerUid === activeUserUid) ||
          sameSchoolIfBothSet(r.schoolName, assignedSchoolName)
      )
    : rombels.filter(
        (r) =>
          (assignedClassName &&
            r.name.trim().toLowerCase() === assignedClassName.toLowerCase() &&
            sameSchoolIfBothSet(r.schoolName, assignedSchoolName)) ||
          (activeUserUid && r.ownerUid === activeUserUid)
      );

  const draftRombels = visibleRombels.filter((r) => !r.isPublished);
  const publishedRombels = visibleRombels.filter((r) => r.isPublished);

  // Rombel & Student Roster state
  const [selectedRombelId, setSelectedRombelId] = useState<string>('');
  const [expandedRombelId, setExpandedRombelId] = useState<string | null>(null);
  const [newRombelSchool, setNewRombelSchool] = useState(assignedSchoolName);
  const [newRombelName, setNewRombelName] = useState('');
  const [newRombelGrade, setNewRombelGrade] = useState(materi.gradeLevel);
  const [newRombelSubject, setNewRombelSubject] = useState(materi.subject);
  const [studentNamesInput, setStudentNamesInput] = useState('');
  const [rombelBusy, setRombelBusy] = useState(false);
  const [rombelNotice, setRombelNotice] = useState<string | null>(null);
  const [rombelError, setRombelError] = useState<string | null>(null);
  const [confirmDeleteRombelId, setConfirmDeleteRombelId] = useState<string | null>(null);
  const [confirmDeleteMaterialId, setConfirmDeleteMaterialId] = useState<string | null>(null);

  const inferGradeLevelFromClassName = (raw: string): string | null => {
    const clean = (raw || '').trim().toUpperCase();
    if (!clean) return null;
    if (/(?:^|\b)(?:KELAS\s+)?(6|VI)(?:\b|\s|[A-Z])/.test(clean)) {
      return 'Kelas VI SD (Fase C)';
    }
    if (/(?:^|\b)(?:KELAS\s+)?(5|V)(?:\b|\s|[A-Z])/.test(clean)) {
      return 'Kelas V SD (Fase C)';
    }
    if (/(?:^|\b)(?:KELAS\s+)?(4|IV)(?:\b|\s|[A-Z])/.test(clean)) {
      return 'Kelas IV SD (Fase B)';
    }
    if (/(?:^|\b)(?:KELAS\s+)?(3|III)(?:\b|\s|[A-Z])/.test(clean)) {
      return 'Kelas III SD (Fase B)';
    }
    if (/(?:^|\b)(?:KELAS\s+)?(2|II)(?:\b|\s|[A-Z])/.test(clean)) {
      return 'Kelas II SD (Fase A)';
    }
    if (/(?:^|\b)(?:KELAS\s+)?(1|I)(?:\b|\s|[A-Z])/.test(clean)) {
      return 'Kelas I SD (Fase A)';
    }
    return null;
  };

  const getShortClassFromGrade = (gradeLevel: string): string => {
    const upper = (gradeLevel || '').toUpperCase();
    if (upper.includes('VI')) return 'Kelas 6';
    if (upper.includes('IV')) return 'Kelas 4';
    if (upper.includes('V')) return 'Kelas 5';
    if (upper.includes('III')) return 'Kelas 3';
    if (upper.includes('II')) return 'Kelas 2';
    if (upper.includes('I SD')) return 'Kelas 1';
    return '';
  };

  const getAutoRombelNameForAccount = (gradeLevel: string): string => {
    if (isInisiator) return '';
    if (isSubjectAllClassesTeacher) {
      return getShortClassFromGrade(gradeLevel) || 'Kelas 1';
    }
    return assignedClassName;
  };

  const [newRombelNameEditedManually, setNewRombelNameEditedManually] = useState(false);

  // Edit Rombel state
  const [editingRombelId, setEditingRombelId] = useState<string | null>(null);
  const [editRombelSchool, setEditRombelSchool] = useState('');
  const [editRombelName, setEditRombelName] = useState('');
  const [editRombelGrade, setEditRombelGrade] = useState('');
  const [editRombelSubject, setEditRombelSubject] = useState('');
  const [editRombelTeacher, setEditRombelTeacher] = useState('');

  // Melacak materi asal dari Riwayat Materi Kelas saat diedit ("Pakai ke Editor") agar tidak dobel
  const [editingSourceMaterial, setEditingSourceMaterial] = useState<{
    rombelId: string;
    materialId: string;
    title: string;
    subject: string;
    gradeLevel: string;
    content: string;
  } | null>(null);

  // Melacak kelas yang sudah terbit namun memiliki perubahan belum diterbitkan ulang
  const [editedPublishedRombelIds, setEditedPublishedRombelIds] = useState<string[]>([]);

  useEffect(() => {
    if (assignedSchoolName && !newRombelSchool.trim()) {
      setNewRombelSchool(assignedSchoolName);
    }
  }, [assignedSchoolName]);

  useEffect(() => {
    if (roleDefaultSubject) {
      setNewRombelSubject(roleDefaultSubject);
      setQuickRefSubject(roleDefaultSubject);
    }
  }, [roleDefaultSubject]);

  // Isi otomatis Nama Kelas / Rombel & Tingkat SD menyesuaikan jenis akun yang login dari Inisiator
  useEffect(() => {
    if (isInisiator) return;
    if (!isSubjectAllClassesTeacher && assignedClassName) {
      const inferredGrade = inferGradeLevelFromClassName(assignedClassName);
      if (inferredGrade) {
        setNewRombelGrade(inferredGrade);
      }
      if (!newRombelNameEditedManually || !newRombelName.trim()) {
        setNewRombelName(assignedClassName);
      }
    } else if (isSubjectAllClassesTeacher && !newRombelNameEditedManually) {
      const autoLabel = getShortClassFromGrade(newRombelGrade);
      if (autoLabel) {
        setNewRombelName(autoLabel);
      }
    }
  }, [
    isInisiator,
    isSubjectAllClassesTeacher,
    assignedClassName,
    newRombelGrade,
    newRombelNameEditedManually,
  ]);

  useEffect(() => {
    if (visibleRombels.length === 0) {
      setSelectedRombelId('');
      setExpandedRombelId(null);
      return;
    }
    if (expandedRombelId && !visibleRombels.some((r) => r.id === expandedRombelId)) {
      setExpandedRombelId(null);
    }
    if (!selectedRombelId || !visibleRombels.some((r) => r.id === selectedRombelId)) {
      const assignedMatch =
        !isInisiator && !isSubjectAllClassesTeacher && assignedClassName
          ? visibleRombels.find(
              (r) =>
                r.name.trim().toLowerCase() === assignedClassName.toLowerCase() &&
                sameSchoolIfBothSet(r.schoolName, assignedSchoolName)
            )
          : undefined;
      const own = activeUserUid
        ? visibleRombels.find((r) => r.ownerUid === activeUserUid)
        : undefined;
      setSelectedRombelId((assignedMatch || own || visibleRombels[0]).id);
    }
  }, [visibleRombels, selectedRombelId, expandedRombelId, activeUserUid, assignedClassName, assignedSchoolName, isInisiator, isSubjectAllClassesTeacher]);

  // Misconception state (terisolasi per kelas/rombel guru yang login)
  const [selectedAnalysisRombelId, setSelectedAnalysisRombelId] = useState<string>('');
  const [rombelLogs, setRombelLogs] = useState<StudentErrorLog[]>([]);
  const [loadingRombelLogs, setLoadingRombelLogs] = useState(false);
  const [rombelLogsError, setRombelLogsError] = useState<string | null>(null);
  const [selectedQuestionMaterial, setSelectedQuestionMaterial] = useState<string>('ALL');
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false);
  const [pdfSelectedScope, setPdfSelectedScope] = useState<string>('ALL');
  const [inputSiswaOpen, setInputSiswaOpen] = useState(false);
  const [masterStudents, setMasterStudents] = useState<TeacherMasterStudent[]>([]);
  const [loadingMasterStudents, setLoadingMasterStudents] = useState(false);
  const [masterStudentsLoaded, setMasterStudentsLoaded] = useState(false);
  const [masterGateNotice, setMasterGateNotice] = useState<string | null>(null);
  const masterSectionRef = useRef<HTMLDivElement>(null);

  // Lampiran error notice
  const [quizError, setQuizError] = useState<string | null>(null);

  // Kurikulum Merdeka SD Subject Menu state
  const [subjectMenuOpen, setSubjectMenuOpen] = useState(false);
  const [customSubjectMode, setCustomSubjectMode] = useState(false);
  const subjectMenuRef = useRef<HTMLDivElement>(null);

  // Referensi contoh materi cepat (Fase A-C -> Kelas -> Semua Mapel SD)
  const [showQuickRef, setShowQuickRef] = useState(false);
  const [lastAppliedMateri, setLastAppliedMateri] = useState<MateriGuru | null>(null);
  const [quickRefPhase, setQuickRefPhase] = useState<KurikulumMerdekaPhaseId>('C');
  const [quickRefGrade, setQuickRefGrade] = useState<string>(
    PHASE_GRADES_MAP.C[0].gradeLevel
  );
  const [quickRefSubject, setQuickRefSubject] = useState<string>('Matematika');

  // Koleksi materi [MATERI_GURU] tersimpan milik guru + pilihan aktifkan
  const [savedMaterials, setSavedMaterials] = useState<TeacherSavedMaterial[]>([]);
  const [loadingSavedMaterials, setLoadingSavedMaterials] = useState(false);
  const [savingLibraryBusy, setSavingLibraryBusy] = useState(false);
  const [activatingMaterialId, setActivatingMaterialId] = useState<string | null>(null);
  const [deletingSavedMaterialId, setDeletingSavedMaterialId] = useState<string | null>(null);
  const [editingSavedMaterialId, setEditingSavedMaterialId] = useState<string | null>(null);
  const [showSavedMaterialsList, setShowSavedMaterialsList] = useState(true);
  const [materialLibraryNotice, setMaterialLibraryNotice] = useState<string | null>(null);
  const [materialLibraryError, setMaterialLibraryError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeUserUid) {
      setSavedMaterials([]);
      return;
    }
    let alive = true;
    setLoadingSavedMaterials(true);
    listTeacherSavedMaterials(activeUserUid)
      .then((items) => {
        if (!alive) return;
        setSavedMaterials(items);
        const activeSaved = items.find((m) => m.isActive);
        if (activeSaved && !materi.title.trim() && !materi.content.trim()) {
          onChangeMateri({
            id: activeSaved.id,
            title: activeSaved.title,
            subject: activeSaved.subject,
            gradeLevel: activeSaved.gradeLevel,
            content: activeSaved.content,
            attachment: null,
          });
          setEditingSavedMaterialId(activeSaved.id);
        }
      })
      .catch(() => {
        if (alive) setSavedMaterials([]);
      })
      .finally(() => {
        if (alive) setLoadingSavedMaterials(false);
      });
    return () => {
      alive = false;
    };
  }, [activeUserUid]);

  const refreshMasterStudents = async () => {
    if (!activeUserUid) {
      setMasterStudents([]);
      setMasterStudentsLoaded(false);
      return;
    }
    setLoadingMasterStudents(true);
    try {
      const items = await listTeacherMasterStudents(activeUserUid);
      setMasterStudents(items);
    } catch {
      setMasterStudents([]);
    } finally {
      setLoadingMasterStudents(false);
      setMasterStudentsLoaded(true);
    }
  };

  useEffect(() => {
    if (!activeUserUid) {
      setMasterStudents([]);
      setMasterStudentsLoaded(false);
      return;
    }
    let alive = true;
    setLoadingMasterStudents(true);
    setMasterStudentsLoaded(false);
    listTeacherMasterStudents(activeUserUid)
      .then((items) => {
        if (alive) setMasterStudents(items);
      })
      .catch(() => {
        if (alive) setMasterStudents([]);
      })
      .finally(() => {
        if (alive) {
          setLoadingMasterStudents(false);
          setMasterStudentsLoaded(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [activeUserUid]);

  const isMasterStudentsRequiredBlocked =
    Boolean(activeUserUid) && masterStudentsLoaded && masterStudents.length === 0;

  useEffect(() => {
    if (isMasterStudentsRequiredBlocked) {
      setInputSiswaOpen(true);
    } else if (masterStudents.length > 0) {
      setMasterGateNotice(null);
    }
  }, [isMasterStudentsRequiredBlocked, masterStudents.length]);

  const handleOpenMasterStudentPanel = () => {
    setInputSiswaOpen(true);
    setTimeout(() => {
      masterSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const activeSavedMaterial = savedMaterials.find((m) => m.isActive) || null;

  const resetTeacherMateriEditor = () => {
    setLastAppliedMateri({ ...materi });
    setEditingSourceMaterial(null);
    setEditingSavedMaterialId(null);
    onChangeMateri({
      id: 'custom',
      title: '',
      subject: roleDefaultSubject || materi.subject,
      gradeLevel: materi.gradeLevel,
      content: '',
      attachment: null,
    });
    setStepError(null);
    setMaterialLibraryError(null);
  };

  const handleStartNewMaterial = (switchToMateriTab = false) => {
    resetTeacherMateriEditor();
    setMaterialLibraryNotice(
      'Formulir dikosongkan untuk membuat materi baru (tidak menimpa atau menduplikasi materi sebelumnya).'
    );
    if (switchToMateriTab) {
      setActiveTab('materi');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSaveMaterialToLibrary = async (activateNow: boolean) => {
    if (!activeUserUid) return;
    if (materi.title.trim().length < 2 || materi.content.trim().length < 10) {
      setStepError(
        'Lengkapi Topik Pembahasan (minimal 2 huruf) dan Isi Materi (minimal 10 huruf) terlebih dahulu.'
      );
      return;
    }

    setSavingLibraryBusy(true);
    setStepError(null);
    setMaterialLibraryError(null);
    setMaterialLibraryNotice(null);
    try {
      const { saved, deduplicated } = await saveTeacherSavedMaterial(
        activeUserUid,
        materi,
        {
          existingId: editingSavedMaterialId || undefined,
          activate: activateNow,
          allExisting: savedMaterials,
        }
      );

      setSavedMaterials((prev) => {
        const mapped = prev
          .filter((item) => item.id !== saved.id)
          .map((item) => (activateNow ? { ...item, isActive: false } : item));
        return [saved, ...mapped];
      });
      setEditingSavedMaterialId(saved.id);

      if (activateNow) {
        const activatedMateri: MateriGuru = {
          id: saved.id,
          title: saved.title,
          subject: saved.subject,
          gradeLevel: saved.gradeLevel,
          content: saved.content,
          attachment: null,
        };
        onChangeMateri(activatedMateri);
        setNewRombelSubject(saved.subject);
        setNewRombelGrade(saved.gradeLevel);
        await saveTeacherWorkspaceMateri(activeUserUid, activatedMateri).catch(() => {});
        if (onPublishMateri) {
          void onPublishMateri().catch(() => {});
        }
        setMaterialLibraryNotice(
          deduplicated
            ? `Materi "${saved.title}" sudah ada di daftar (tidak diduplikasi) dan kini AKTIF sebagai dasar membuat kelas & kuis.`
            : `Materi "${saved.title}" disimpan dan DIAKTIFKAN sebagai dasar membuat kelas & kuis.`
        );
      } else {
        await saveTeacherWorkspaceMateri(activeUserUid, {
          ...materi,
          id: saved.id,
        }).catch(() => {});
        setMaterialLibraryNotice(
          deduplicated
            ? `Materi "${saved.title}" sudah ada di daftar (tidak diduplikasi). Klik "Aktifkan" jika ingin menjadikannya dasar membuat kelas.`
            : `Materi "${saved.title}" disimpan ke daftar materi Anda. Klik "Aktifkan" untuk menggunakannya sebagai dasar membuat kelas & kuis.`
        );
      }
      setShowSavedMaterialsList(true);
    } catch {
      setMaterialLibraryError(
        'Gagal menyimpan materi ke daftar Anda. Periksa koneksi internet dan coba lagi.'
      );
    } finally {
      setSavingLibraryBusy(false);
    }
  };

  const handleActivateSavedMaterial = async (item: TeacherSavedMaterial) => {
    if (!activeUserUid || activatingMaterialId) return;
    setActivatingMaterialId(item.id);
    setMaterialLibraryError(null);
    setMaterialLibraryNotice(null);
    try {
      await activateTeacherSavedMaterial(activeUserUid, item.id, savedMaterials);
      setSavedMaterials((prev) =>
        prev.map((m) => ({ ...m, isActive: m.id === item.id }))
      );
      setEditingSavedMaterialId(item.id);
      setEditingSourceMaterial(null);
      const nextMateri: MateriGuru = {
        id: item.id,
        title: item.title,
        subject: item.subject,
        gradeLevel: item.gradeLevel,
        content: item.content,
        attachment: null,
      };
      onChangeMateri(nextMateri);
      setNewRombelSubject(item.subject);
      setNewRombelGrade(item.gradeLevel);
      await saveTeacherWorkspaceMateri(activeUserUid, nextMateri).catch(() => {});
      setMaterialLibraryNotice(
        `Materi "${item.title}" sekarang AKTIF sebagai dasar membuat kelas baru & kuis.`
      );
    } catch {
      setMaterialLibraryError('Gagal mengaktifkan materi. Coba lagi sebentar.');
    } finally {
      setActivatingMaterialId(null);
    }
  };

  const handleEditSavedMaterial = (item: TeacherSavedMaterial) => {
    setEditingSavedMaterialId(item.id);
    setEditingSourceMaterial(null);
    onChangeMateri({
      id: item.id,
      title: item.title,
      subject: item.subject,
      gradeLevel: item.gradeLevel,
      content: item.content,
      attachment: null,
    });
    setNewRombelSubject(item.subject);
    setNewRombelGrade(item.gradeLevel);
    setStepError(null);
    setMaterialLibraryNotice(
      `Memuat "${item.title}" untuk diedit. Simpan perubahan agar tidak membuat duplikat baru.`
    );
    setActiveTab('materi');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteSavedMaterial = async (item: TeacherSavedMaterial) => {
    if (!activeUserUid || deletingSavedMaterialId) return;
    setDeletingSavedMaterialId(item.id);
    setMaterialLibraryError(null);
    setMaterialLibraryNotice(null);
    try {
      await deleteTeacherSavedMaterial(activeUserUid, item.id);
      setSavedMaterials((prev) => prev.filter((m) => m.id !== item.id));
      if (editingSavedMaterialId === item.id) {
        setEditingSavedMaterialId(null);
      }
      setMaterialLibraryNotice(`Materi "${item.title}" dihapus dari daftar tersimpan.`);
    } catch {
      setMaterialLibraryError('Gagal menghapus materi dari daftar.');
    } finally {
      setDeletingSavedMaterialId(null);
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        subjectMenuRef.current &&
        !subjectMenuRef.current.contains(event.target as Node)
      ) {
        setSubjectMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeAnalysisRombel =
    visibleRombels.find((r) => r.id === selectedAnalysisRombelId) ||
    visibleRombels[0] ||
    null;

  useEffect(() => {
    if (visibleRombels.length === 0) {
      setSelectedAnalysisRombelId('');
      return;
    }
    if (
      !selectedAnalysisRombelId ||
      !visibleRombels.some((r) => r.id === selectedAnalysisRombelId)
    ) {
      const preferred =
        selectedRombelId && visibleRombels.some((r) => r.id === selectedRombelId)
          ? selectedRombelId
          : visibleRombels[0].id;
      setSelectedAnalysisRombelId(preferred);
    }
  }, [visibleRombels, selectedAnalysisRombelId, selectedRombelId]);

  useEffect(() => {
    setSelectedQuestionMaterial('ALL');
  }, [activeAnalysisRombel?.id, activeAnalysisRombel?.name]);

  const fetchAnalysisRombelLogs = async (rombel: Rombel | null) => {
    if (!rombel) {
      setRombelLogs([]);
      return;
    }
    setLoadingRombelLogs(true);
    setRombelLogsError(null);
    try {
      const logs = await listRombelStudentLogs(rombel.id);
      setRombelLogs(logs);
    } catch {
      setRombelLogs([]);
      setRombelLogsError(
        `Gagal memuat log siswa untuk ${rombel.name}. Pastikan kelas ini terhubung dengan akun guru Anda.`
      );
    } finally {
      setLoadingRombelLogs(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'miskonsepsi') return;
    if (!activeAnalysisRombel?.id) {
      setRombelLogs([]);
      return;
    }
    let active = true;
    setLoadingRombelLogs(true);
    setRombelLogsError(null);
    listRombelStudentLogs(activeAnalysisRombel.id)
      .then((logs) => {
        if (active) setRombelLogs(logs);
      })
      .catch(() => {
        if (active) {
          setRombelLogs([]);
          setRombelLogsError(
            `Gagal memuat log siswa untuk ${activeAnalysisRombel.name}. Pastikan kelas ini terhubung dengan akun guru Anda.`
          );
        }
      })
      .finally(() => {
        if (active) setLoadingRombelLogs(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, activeAnalysisRombel?.id, activeAnalysisRombel?.name]);

  const extractMaterialLabelFromLog = (log: StudentErrorLog): string => {
    const note = (log.errorNote || '').trim();
    if (/^pertanyaan materi:\s*/i.test(note)) {
      const cleaned = note.replace(/^pertanyaan materi:\s*/i, '').trim();
      if (cleaned) return cleaned;
    }
    return 'Materi Kelas';
  };

  const handleDeleteRombelLog = async (logId: string) => {
    if (!activeAnalysisRombel) return;
    try {
      await deleteRombelStudentLog(activeAnalysisRombel.id, logId);
      setRombelLogs((prev) => prev.filter((item) => item.id !== logId));
    } catch {
      setRombelLogsError('Gagal menghapus catatan log siswa ini.');
    }
  };

  const selectedRombel =
    visibleRombels.find((r) => r.id === selectedRombelId) || visibleRombels[0] || null;

  const canManageRombel = (rombel: Rombel): boolean => {
    if (!activeUserUid) return false;
    if (isInisiator || rombel.ownerUid === activeUserUid) return true;
    if (isSubjectAllClassesTeacher) {
      return sameSchoolIfBothSet(rombel.schoolName, assignedSchoolName);
    }
    const matchesAssigned = Boolean(
      assignedClassName &&
        rombel.name.trim().toLowerCase() === assignedClassName.toLowerCase() &&
        sameSchoolIfBothSet(rombel.schoolName, assignedSchoolName)
    );
    return matchesAssigned;
  };

  const commitLocalRombelUpdate = async (
    updater: (prev: Rombel[]) => Rombel[]
  ) => {
    if (onUpdateRombelsLocal) {
      onUpdateRombelsLocal(updater);
    } else {
      await onRefreshRombels();
    }
  };

  const toggleExpandRombel = (rombelId: string) => {
    setSelectedRombelId(rombelId);
    setConfirmDeleteRombelId(null);
    setConfirmDeleteMaterialId(null);
    setEditingRombelId(null);
    setStudentNamesInput('');
    setExpandedRombelId((prev) => (prev === rombelId ? null : rombelId));
  };

  const onSelectedRombelChangeRef = useRef(onSelectedRombelChange);
  onSelectedRombelChangeRef.current = onSelectedRombelChange;

  useEffect(() => {
    onSelectedRombelChangeRef.current?.(selectedRombel);
  }, [selectedRombel]);

  const handleCreateRombel = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeUserUid) return;

    const cleanSchool = (newRombelSchool || assignedSchoolName).trim();
    const cleanName = newRombelName.trim();
    const cleanGrade = newRombelGrade.trim() || materi.gradeLevel;
    const cleanSubject = newRombelSubject.trim() || materi.subject;
    const cleanTitle = materi.title.trim();
    const cleanContent = materi.content.trim();

    if (cleanName.length < 2) {
      setRombelError('Nama kelas/rombel minimal 2 karakter (misal: 1 A atau Kelas V A).');
      return;
    }
    if (cleanTitle.length < 2 || cleanContent.length < 10) {
      setRombelError(
        'Lengkapi Judul Topik dan Isi Ringkasan [MATERI_GURU] minimal 10 karakter terlebih dahulu.'
      );
      return;
    }

    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      const createdId = await createRombel({
        name: cleanName,
        schoolName: cleanSchool,
        gradeLevel: cleanGrade,
        subject: cleanSubject,
        teacherName: activeTeacherName || 'Guru SD',
        ownerUid: activeUserUid,
        materialTitle: cleanTitle,
        materialContent: cleanContent,
      });
      const nowMs = Date.now();
      const createdRombel: Rombel = {
        id: createdId,
        name: cleanName,
        schoolName: cleanSchool,
        gradeLevel: cleanGrade,
        subject: cleanSubject,
        teacherName: activeTeacherName || 'Guru SD',
        ownerUid: activeUserUid,
        materialTitle: cleanTitle,
        materialContent: cleanContent,
        materialUpdatedAtMs: nowMs,
        isPublished: false,
        students: [],
        materials: [
          {
            id: `mat-init-${nowMs}`,
            rombelId: createdId,
            ownerUid: activeUserUid,
            authorName: activeTeacherName || 'Guru SD',
            title: cleanTitle,
            subject: cleanSubject,
            gradeLevel: cleanGrade,
            content: cleanContent,
            createdAtMs: nowMs,
          },
        ],
      };
      setNewRombelNameEditedManually(false);
      setNewRombelName(getAutoRombelNameForAccount(cleanGrade));
      await commitLocalRombelUpdate((prev) => [...prev, createdRombel]);
      setSelectedRombelId(createdId);
      setExpandedRombelId(createdId);
      resetTeacherMateriEditor();
      setRombelNotice(
        `Kelas "${cleanName}" berhasil dibuat & materi diterapkan. Tambahkan nama siswa di bawah lalu klik "Terbitkan ke Kelas" agar tampil di Mode Siswa dan masuk ke 5. Arsip.`
      );
    } catch {
      setRombelError('Gagal membuat kelas/rombel baru. Periksa panjang teks dan coba lagi.');
    } finally {
      setRombelBusy(false);
    }
  };

  const handleSyncMaterialToRombel = async (rombel: Rombel) => {
    if (!canManageRombel(rombel) || rombelBusy) return;
    if (materi.title.trim().length < 2 || materi.content.trim().length < 10) {
      setRombelError('Isi materi SD minimal 10 karakter sebelum diterapkan ke kelas.');
      return;
    }

    const norm = (v?: string) => (v || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const isSameMaterialInHistory = rombel.materials.some(
      (m) =>
        norm(m.title) === norm(materi.title) &&
        norm(m.content) === norm(materi.content) &&
        norm(m.subject) === norm(materi.subject) &&
        norm(m.gradeLevel) === norm(materi.gradeLevel)
    );
    const isAlreadyActiveSummary =
      norm(rombel.materialTitle) === norm(materi.title) &&
      norm(rombel.materialContent) === norm(materi.content) &&
      norm(rombel.subject) === norm(materi.subject) &&
      norm(rombel.gradeLevel) === norm(materi.gradeLevel);

    if (isSameMaterialInHistory && isAlreadyActiveSummary) {
      setRombelError(null);
      setRombelNotice(
        `Materi "${materi.title}" sudah aktif di kelas ${rombel.name} (sudah tercatat di Riwayat Materi Kelas, tidak diduplikasi).`
      );
      return;
    }

    const cleanTitleSnapshot = materi.title.trim();
    const replaceMaterialId =
      editingSourceMaterial && editingSourceMaterial.rombelId === rombel.id
        ? editingSourceMaterial.materialId
        : undefined;
    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      const {
        addedNewEntry,
        replacedExisting,
        replacedMaterialId,
        newMaterialId,
      } = await updateRombelMaterial(rombel.id, {
        gradeLevel: materi.gradeLevel,
        subject: materi.subject,
        materialTitle: materi.title,
        materialContent: materi.content,
        ownerUid: activeUserUid || undefined,
        authorName: activeTeacherName || 'Guru SD',
        knownMaterials: rombel.materials,
        replaceMaterialId,
        isInisiator,
      });
      const nowMs = Date.now();
      await commitLocalRombelUpdate((prev) =>
        prev.map((r) => {
          if (r.id !== rombel.id) return r;
          const baseMaterials = r.materials.filter((m) => !m.isLegacyFallback);
          const nextEntry = {
            id: newMaterialId || `mat-${nowMs}`,
            rombelId: r.id,
            ownerUid: activeUserUid || r.ownerUid,
            authorName: activeTeacherName || 'Guru SD',
            title: materi.title.trim(),
            subject: materi.subject.trim(),
            gradeLevel: materi.gradeLevel.trim(),
            content: materi.content.trim(),
            createdAtMs: nowMs,
          };
          const nextMaterials = replacedExisting
            ? [
                nextEntry,
                ...baseMaterials.filter((m) => m.id !== replacedMaterialId),
              ]
            : addedNewEntry
            ? [nextEntry, ...baseMaterials]
            : r.materials;
          return {
            ...r,
            gradeLevel: materi.gradeLevel.trim(),
            subject: materi.subject.trim(),
            materialTitle: materi.title.trim(),
            materialContent: materi.content.trim(),
            materialUpdatedAtMs: nowMs,
            materials: nextMaterials,
          };
        })
      );
      if (rombel.isPublished && (addedNewEntry || replacedExisting)) {
        setEditedPublishedRombelIds((prev) =>
          prev.includes(rombel.id) ? prev : [...prev, rombel.id]
        );
      }
      resetTeacherMateriEditor();
      if (replacedExisting) {
        setRombelNotice(
          rombel.isPublished
            ? `Materi "${cleanTitleSnapshot}" diperbarui di kelas ${rombel.name} (tanpa dobel materi di Mode Siswa). Klik "Terbitkan Pembaruan ke Kelas" untuk mengonfirmasi penerbitan ulang.`
            : `Materi "${cleanTitleSnapshot}" diperbarui di kelas ${rombel.name} tanpa menduplikasi entri. Kolom materi sudah dikosongkan kembali.`
        );
      } else if (!addedNewEntry) {
        setRombelNotice(
          `Materi "${cleanTitleSnapshot}" sudah tersedia di Riwayat Materi Kelas ${rombel.name} (tidak diduplikasi). Kolom materi sudah dikosongkan kembali.`
        );
      } else {
        setRombelNotice(
          rombel.isPublished
            ? `Materi "${cleanTitleSnapshot}" berhasil diterapkan ke kelas ${rombel.name}. Klik "Terbitkan Pembaruan ke Kelas" untuk mengonfirmasi di Mode Siswa. Kolom materi sudah dikosongkan kembali.`
            : `Materi "${cleanTitleSnapshot}" berhasil diterapkan ke kelas ${rombel.name}. Kolom materi sudah dikosongkan kembali. Daftarkan nama siswa resmi lalu klik "Terbitkan ke Kelas".`
        );
      }
    } catch {
      setRombelError('Gagal memperbarui materi untuk rombel ini.');
    } finally {
      setRombelBusy(false);
    }
  };

  const handleBatchSyncMaterialToAllClasses = async () => {
    const targets = visibleRombels.filter((r) => canManageRombel(r));
    if (targets.length === 0 || rombelBusy) return;
    if (materi.title.trim().length < 2 || materi.content.trim().length < 10) {
      setRombelError('Isi materi SD minimal 10 karakter sebelum diterapkan ke semua kelas.');
      return;
    }

    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      const nowMs = Date.now();
      const results = await Promise.all(
        targets.map(async (rombel) => {
          const res = await updateRombelMaterial(rombel.id, {
            gradeLevel: materi.gradeLevel,
            subject: materi.subject,
            materialTitle: materi.title,
            materialContent: materi.content,
            ownerUid: activeUserUid || undefined,
            authorName: activeTeacherName || 'Guru SD',
            knownMaterials: rombel.materials,
            replaceMaterialId:
              editingSourceMaterial && editingSourceMaterial.rombelId === rombel.id
                ? editingSourceMaterial.materialId
                : undefined,
            isInisiator,
          });
          return { rombelId: rombel.id, ...res };
        })
      );

      const resultById = new Map(results.map((res) => [res.rombelId, res]));
      const changedPublishedIds: string[] = [];
      await commitLocalRombelUpdate((prev) =>
        prev.map((r) => {
          const res = resultById.get(r.id);
          if (!res) return r;
          const baseMaterials = r.materials.filter((m) => !m.isLegacyFallback);
          const nextEntry = {
            id: res.newMaterialId || `mat-${nowMs}-${r.id}`,
            rombelId: r.id,
            ownerUid: activeUserUid || r.ownerUid,
            authorName: activeTeacherName || 'Guru SD',
            title: materi.title.trim(),
            subject: materi.subject.trim(),
            gradeLevel: materi.gradeLevel.trim(),
            content: materi.content.trim(),
            createdAtMs: nowMs,
          };
          if (r.isPublished && (res.addedNewEntry || res.replacedExisting)) {
            changedPublishedIds.push(r.id);
          }
          const nextMaterials = res.replacedExisting
            ? [
                nextEntry,
                ...baseMaterials.filter((m) => m.id !== res.replacedMaterialId),
              ]
            : res.addedNewEntry
            ? [nextEntry, ...baseMaterials]
            : r.materials;
          return {
            ...r,
            gradeLevel: materi.gradeLevel.trim(),
            subject: materi.subject.trim(),
            materialTitle: materi.title.trim(),
            materialContent: materi.content.trim(),
            materialUpdatedAtMs: nowMs,
            materials: nextMaterials,
          };
        })
      );

      if (changedPublishedIds.length > 0) {
        setEditedPublishedRombelIds((prev) => {
          const merged = new Set(prev);
          changedPublishedIds.forEach((id) => merged.add(id));
          return Array.from(merged);
        });
      }

      const appliedTitle = materi.title.trim();
      resetTeacherMateriEditor();
      setRombelNotice(
        `Materi "${appliedTitle}" berhasil diterapkan serentak ke ${targets.length} kelas (${targets.map((t) => t.name).join(', ')}) tanpa duplikasi materi. Kolom materi sudah dikosongkan kembali.`
      );
    } catch {
      setRombelError('Gagal menerapkan materi ke sebagian kelas. Coba ulangi.');
    } finally {
      setRombelBusy(false);
    }
  };

  const handleTogglePublishRombel = async (
    rombel: Rombel,
    nextPublished: boolean
  ) => {
    if (!canManageRombel(rombel)) return;
    if (nextPublished && rombel.materials.length === 0) {
      setRombelError(
        'Kelas ini belum memiliki materi aktif. Terapkan materi dari Sumber Materi terlebih dahulu sebelum menerbitkan ke Mode Siswa.'
      );
      return;
    }
    if (nextPublished && rombel.students.length === 0) {
      setRombelError(
        'Tambahkan minimal 1 nama siswa resmi terlebih dahulu sebelum menerbitkan kelas ke Mode Siswa.'
      );
      return;
    }
    const isRepublishUpdate = nextPublished && rombel.isPublished && editedPublishedRombelIds.includes(rombel.id);
    if (nextPublished && rombel.isPublished && !isRepublishUpdate) {
      setRombelNotice(
        `Kelas "${rombel.name}" sudah diterbitkan di Mode Siswa. Edit kelas atau materi terlebih dahulu jika ingin menerbitkan pembaruan.`
      );
      return;
    }
    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      await updateRombelPublishStatus(rombel.id, nextPublished);
      await commitLocalRombelUpdate((prev) =>
        prev.map((r) =>
          r.id === rombel.id ? { ...r, isPublished: nextPublished } : r
        )
      );
      setEditedPublishedRombelIds((prev) => prev.filter((id) => id !== rombel.id));
      setRombelNotice(
        nextPublished
          ? isRepublishUpdate
            ? `Pembaruan kelas & materi "${rombel.name}" berhasil diterbitkan ulang ke Mode Siswa (tanpa dobel materi).`
            : `Kelas "${rombel.name}" dan materinya berhasil diterbitkan ke Mode Siswa dan kini masuk ke menu 5. Arsip.`
          : `Kelas "${rombel.name}" dikembalikan menjadi draf di menu 2. Buat Kelas dan disembunyikan dari Mode Siswa.`
      );
    } catch {
      setRombelError('Gagal memperbarui status penerbitan kelas.');
    } finally {
      setRombelBusy(false);
    }
  };

  const handleAddStudentsToRombel = async (e: FormEvent, rombel: Rombel) => {
    e.preventDefault();
    if (!canManageRombel(rombel) || !activeUserUid) return;

    const parsedNames = studentNamesInput
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 2 && item.length <= 80);

    if (parsedNames.length === 0) {
      setRombelError('Masukkan minimal satu nama siswa (minimal 2 huruf).');
      return;
    }

    const existingSet = new Set(
      rombel.students.map((s) => s.studentName.trim().toLowerCase())
    );
    const uniqueNames = parsedNames.filter(
      (name) => !existingSet.has(name.toLowerCase())
    );

    if (uniqueNames.length === 0) {
      setRombelError('Nama siswa tersebut sudah terdaftar di kelas ini.');
      return;
    }

    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      const createdStudents = await addRombelStudents(
        rombel.id,
        uniqueNames,
        activeUserUid
      );
      setStudentNamesInput('');
      await commitLocalRombelUpdate((prev) =>
        prev.map((r) =>
          r.id === rombel.id
            ? {
                ...r,
                students: [...r.students, ...createdStudents].sort((a, b) =>
                  a.studentName.localeCompare(b.studentName, 'id')
                ),
              }
            : r
        )
      );
      setRombelNotice(
        `${uniqueNames.length} siswa ditambahkan ke kelas ${rombel.name}.`
      );
    } catch {
      setRombelError('Gagal menambahkan daftar siswa ke kelas ini.');
    } finally {
      setRombelBusy(false);
    }
  };

  const handleAddMasterStudentsToRombel = async (
    rombel: Rombel,
    selectedNames: string[]
  ): Promise<boolean> => {
    if (!canManageRombel(rombel) || !activeUserUid) return false;
    const existingSet = new Set(
      rombel.students.map((s) => s.studentName.trim().toLowerCase())
    );
    const uniqueNames = selectedNames
      .map((name) => name.replace(/\s+/g, ' ').trim())
      .filter((name) => name.length >= 2 && name.length <= 80)
      .filter((name) => !existingSet.has(name.toLowerCase()));

    if (uniqueNames.length === 0) {
      setRombelError('Semua siswa yang dipilih sudah terdaftar di kelas ini.');
      return false;
    }

    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      const createdStudents = await addRombelStudents(
        rombel.id,
        uniqueNames,
        activeUserUid
      );
      await commitLocalRombelUpdate((prev) =>
        prev.map((r) =>
          r.id === rombel.id
            ? {
                ...r,
                students: [...r.students, ...createdStudents].sort((a, b) =>
                  a.studentName.localeCompare(b.studentName, 'id')
                ),
              }
            : r
        )
      );
      setRombelNotice(
        `${uniqueNames.length} siswa dari Data Siswa ditambahkan ke kelas ${rombel.name}.`
      );
      return true;
    } catch {
      setRombelError('Gagal menambahkan siswa terpilih ke kelas ini.');
      return false;
    } finally {
      setRombelBusy(false);
    }
  };

  const handleDeleteStudent = async (
    rombel: Rombel,
    studentId: string,
    studentName: string
  ) => {
    if (!canManageRombel(rombel)) return;
    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      await removeRombelStudent(rombel.id, studentId);
      await commitLocalRombelUpdate((prev) =>
        prev.map((r) =>
          r.id === rombel.id
            ? {
                ...r,
                students: r.students.filter((s) => s.id !== studentId),
              }
            : r
        )
      );
      setRombelNotice(`Siswa "${studentName}" dihapus dari ${rombel.name}.`);
    } catch {
      setRombelError('Gagal menghapus nama siswa.');
    } finally {
      setRombelBusy(false);
    }
  };

  const handleConfirmDeleteRombel = async (rombel: Rombel) => {
    if (!canManageRombel(rombel)) return;
    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      const rombelStudentLogs = await listRombelStudentLogs(rombel.id).catch(
        () => []
      );
      await Promise.all([
        ...rombel.students.map((stu) => removeRombelStudent(rombel.id, stu.id)),
        ...rombel.materials
          .filter((mat) => !mat.isLegacyFallback)
          .map((mat) => deleteRombelMaterialEntry(rombel.id, mat.id)),
        ...rombelStudentLogs.map((log) =>
          deleteRombelStudentLog(rombel.id, log.id)
        ),
      ]);
      await deleteRombel(rombel.id);
      if (activeUserUid) {
        const currentUser = auth.currentUser;
        await deleteExamRecordsForFilter({
          ownerUid: activeUserUid,
          isInisiator,
          filter: { rombelId: rombel.id },
          deleteAssignmentFn: currentUser
            ? async (assignmentId) => {
                const idToken = await currentUser.getIdToken();
                await deleteExamAssignmentApi(idToken, assignmentId);
              }
            : undefined,
        }).catch(() => {});
      }
      setConfirmDeleteRombelId(null);
      setConfirmDeleteMaterialId(null);
      setEditingRombelId(null);
      if (expandedRombelId === rombel.id) {
        setExpandedRombelId(null);
      }
      await commitLocalRombelUpdate((prev) =>
        prev.filter((r) => r.id !== rombel.id)
      );
      setRombelNotice(`Kelas "${rombel.name}" beserta materi, kuis, dan rekap nilainya berhasil dihapus.`);
    } catch {
      setRombelError('Gagal menghapus kelas ini.');
    } finally {
      setRombelBusy(false);
    }
  };

  const handleDeleteRombelMaterial = async (
    rombel: Rombel,
    mat: RombelMaterialEntry
  ) => {
    if (!canManageRombel(rombel)) return;
    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      const remaining = rombel.materials.filter(
        (m) => m.id !== mat.id && !m.isLegacyFallback
      );
      if (!mat.isLegacyFallback) {
        await deleteRombelMaterialEntry(rombel.id, mat.id);
      }
      await syncRombelSummaryAfterMaterialDelete(rombel.id, remaining[0] || null);
      if (remaining.length === 0 && activeUserUid) {
        const currentUser = auth.currentUser;
        await deleteExamRecordsForFilter({
          ownerUid: activeUserUid,
          isInisiator,
          filter: { rombelId: rombel.id },
          deleteAssignmentFn: currentUser
            ? async (assignmentId) => {
                const idToken = await currentUser.getIdToken();
                await deleteExamAssignmentApi(idToken, assignmentId);
              }
            : undefined,
        }).catch(() => {});
      }
      setConfirmDeleteMaterialId(null);
      await commitLocalRombelUpdate((prev) =>
        prev.map((r) => {
          if (r.id !== rombel.id) return r;
          const nextActive = remaining[0] || null;
          return {
            ...r,
            materials: remaining,
            gradeLevel: nextActive ? nextActive.gradeLevel : r.gradeLevel,
            subject: nextActive ? nextActive.subject : r.subject,
            materialTitle: nextActive ? nextActive.title : EMPTY_ROMBEL_MATERIAL_TITLE,
            materialContent: nextActive
              ? nextActive.content
              : EMPTY_ROMBEL_MATERIAL_CONTENT,
            isPublished: nextActive ? r.isPublished : false,
            materialUpdatedAtMs: Date.now(),
          };
        })
      );
      setRombelNotice(
        remaining.length > 0
          ? `Materi "${mat.title}" dihapus dari kelas ${rombel.name}.`
          : `Materi "${mat.title}" dihapus beserta kuis dan rekap nilainya. Kelas ${rombel.name} kembali menjadi draf hingga materi baru diterapkan.`
      );
    } catch {
      setRombelError('Gagal menghapus materi ini. Pastikan Anda memiliki akses pengelola kelas.');
    } finally {
      setRombelBusy(false);
    }
  };

  const handleUseRombelMaterialInEditor = (
    rombel: Rombel,
    mat: RombelMaterialEntry
  ) => {
    setEditingSourceMaterial({
      rombelId: rombel.id,
      materialId: mat.id,
      title: mat.title,
      subject: mat.subject,
      gradeLevel: mat.gradeLevel,
      content: mat.content,
    });
    onChangeMateri({
      id: mat.id,
      title: mat.title,
      subject: mat.subject,
      gradeLevel: mat.gradeLevel,
      content: mat.content,
      attachment: null,
    });
    setStepError(null);
    setActiveTab('materi');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setRombelNotice(
      `Materi "${mat.title}" dari ${rombel.name} dimuat ke Sumber Materi Guru SD. Setelah diedit, terapkan kembali ke ${rombel.name} untuk memperbarui tanpa dobel materi.`
    );
  };

  const handleSelectMenu = (nextTab: GuruStudioTab) => {
    if (nextTab === 'simulasi_tka') {
      if (!canManageTkaGrade6) {
        setStepError('Menu 6. UN-TKA hanya tersedia untuk akun guru Kelas 6 terdaftar.');
        return;
      }
      setMasterGateNotice(null);
      setStepError(null);
      setActiveTab('simulasi_tka');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (isMasterStudentsRequiredBlocked) {
      setMasterGateNotice(
        'Menu Input Siswa wajib diisi minimal 1 nama siswa terlebih dahulu sebelum melanjutkan ke Sumber Materi dan menu berikutnya.'
      );
      handleOpenMasterStudentPanel();
      return;
    }
    setMasterGateNotice(null);
    setStepError(null);
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoToCreateClassStep = () => {
    if (isMasterStudentsRequiredBlocked) {
      setMasterGateNotice(
        'Menu Input Siswa wajib diisi minimal 1 nama siswa terlebih dahulu sebelum melanjutkan ke Buat Kelas.'
      );
      handleOpenMasterStudentPanel();
      return;
    }
    if (materi.title.trim().length < 2 || materi.content.trim().length < 10) {
      setStepError(
        'Lengkapi Topik Pembahasan dan Isi Materi minimal 10 karakter terlebih dahulu (atau pilih Referensi Contoh Materi Cepat), lalu klik Selanjutnya.'
      );
      return;
    }
    setMasterGateNotice(null);
    setStepError(null);
    setActiveTab('rombel');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartEditRombel = (rombel: Rombel) => {
    setEditingRombelId(rombel.id);
    setEditRombelSchool(rombel.schoolName || assignedSchoolName || '');
    setEditRombelName(rombel.name);
    setEditRombelGrade(rombel.gradeLevel);
    setEditRombelSubject(rombel.subject);
    setEditRombelTeacher(rombel.teacherName);
    setConfirmDeleteRombelId(null);
    setConfirmDeleteMaterialId(null);
    setRombelError(null);
    setRombelNotice(null);
  };

  const handleSaveRombelEdit = async (e: FormEvent, rombel: Rombel) => {
    e.preventDefault();
    if (!canManageRombel(rombel)) return;

    const cleanSchool = editRombelSchool.trim();
    const cleanName = editRombelName.trim();
    const cleanGrade = editRombelGrade.trim() || materi.gradeLevel;
    const cleanSubject = editRombelSubject.trim() || materi.subject;
    const cleanTeacher = editRombelTeacher.trim();

    if (cleanName.length < 2) {
      setRombelError('Nama kelas/rombel minimal 2 karakter.');
      return;
    }
    if (cleanTeacher.length < 2) {
      setRombelError('Nama guru pengampu minimal 2 karakter.');
      return;
    }

    setRombelBusy(true);
    setRombelError(null);
    setRombelNotice(null);
    try {
      await updateRombelDetails(rombel.id, {
        name: cleanName,
        schoolName: cleanSchool,
        gradeLevel: cleanGrade,
        subject: cleanSubject,
        teacherName: cleanTeacher,
      });
      setEditingRombelId(null);
      await commitLocalRombelUpdate((prev) =>
        prev.map((r) =>
          r.id === rombel.id
            ? {
                ...r,
                name: cleanName,
                schoolName: cleanSchool,
                gradeLevel: cleanGrade,
                subject: cleanSubject,
                teacherName: cleanTeacher,
                materialUpdatedAtMs: Date.now(),
              }
            : r
        )
      );
      const hasDetailChanged =
        cleanName !== rombel.name ||
        cleanSchool !== (rombel.schoolName || '') ||
        cleanGrade !== rombel.gradeLevel ||
        cleanSubject !== rombel.subject ||
        cleanTeacher !== rombel.teacherName;
      if (rombel.isPublished && hasDetailChanged) {
        setEditedPublishedRombelIds((prev) =>
          prev.includes(rombel.id) ? prev : [...prev, rombel.id]
        );
      }
      setRombelNotice(
        rombel.isPublished && hasDetailChanged
          ? `Data kelas "${cleanName}" diperbarui. Klik "Terbitkan Pembaruan ke Kelas" untuk mengonfirmasi pembaruan di Mode Siswa.`
          : `Data kelas "${cleanName}" berhasil diperbarui.`
      );
    } catch {
      setRombelError('Gagal memperbarui data kelas/rombel.');
    } finally {
      setRombelBusy(false);
    }
  };

  const studioTheme =
    activeTab === 'rombel'
      ? {
          border: 'border-[#5EEAD4]',
          header: 'bg-gradient-to-r from-[#0F766E] to-[#0D9488]',
          bodyTint: 'bg-[#F0FDFA]/45',
          summaryAccent: 'text-[#0F766E]',
          title: '2. Buat Kelas, Rombel & Siswa',
          subtitle: 'Buat kelas baru, daftarkan nama siswa, & terbitkan materi ke Mode Siswa',
        }
      : activeTab === 'kuis'
      ? {
          border: 'border-[#A5B4FC]',
          header: 'bg-gradient-to-r from-[#3730A3] to-[#4F46E5]',
          bodyTint: 'bg-[#EEF2FF]/45',
          summaryAccent: 'text-[#4338CA]',
          title: '3. Buat Kuis & Rekap Nilai',
          subtitle: 'Buat kuis otomatis & cepat dari materi guru, kelola bank soal & nilai',
        }
      : activeTab === 'miskonsepsi'
      ? {
          border: 'border-[#FCD34D]',
          header: 'bg-gradient-to-r from-[#B45309] to-[#D97706]',
          bodyTint: 'bg-[#FFFBEB]/55',
          summaryAccent: 'text-[#B45309]',
          title: '4. Miskonsepsi Pertanyaan Siswa',
          subtitle: 'Daftar pertanyaan siswa dari materi terbit untuk dibahas bersama di kelas',
        }
      : activeTab === 'simulasi_tka'
      ? {
          border: 'border-[#A5B4FC]',
          header: 'bg-gradient-to-r from-[#4338CA] to-[#6D28D9]',
          bodyTint: 'bg-[#EEF2FF]/35',
          summaryAccent: 'text-[#4338CA]',
          title: '6. UN-TKA',
          subtitle: 'Ruang mandiri Simulasi Ujian Sekolah & TKA Kelas 6 (peserta, PIN, soal, AI JSON, dan rekap)',
        }
      : {
          border: 'border-[#94A3B8]',
          header: 'bg-gradient-to-r from-[#1E293B] to-[#334155]',
          bodyTint: 'bg-[#F8FAFC]',
          summaryAccent: 'text-[#334155]',
          title: '5. Arsip Materi, Kelas & Kuis Terbit',
          subtitle: 'Pantau seluruh materi, kelas tujuan, dan kuis yang sudah diterbitkan ke siswa',
        };

  return (
    <div className="mx-auto max-w-5xl min-w-0 space-y-3.5 sm:space-y-5">
      {/* Bar Akun Guru & Menu Utama 5 Urutan (Ramah HP: Grid 2 kolom di HP, 5 kolom di desktop) */}
      <div className="space-y-2.5 sm:space-y-3">
        <div className="flex flex-col gap-2">
          {activeTeacherName && (
            <div className="min-w-0 rounded-xl border border-[#CFE2F3] bg-white px-3.5 py-2 text-xs text-[#0F2942] shadow-xs break-words">
              <span className="font-bold text-[#1B4D8E]">
                Akun {getTeacherRoleLabel(isInisiator ? 'inisiator' : teacherRecord?.role)}:
              </span>{' '}
              {activeTeacherName} ·{' '}
              {isInisiator
                ? 'Mengelola seluruh sekolah, rombel & akses guru'
                : isSubjectAllClassesTeacher
                ? `Terdaftar: ${assignedSchoolName || 'Sekolah Terdaftar'} · Akses Semua Kelas 1–6`
                : `Terdaftar: ${[assignedSchoolName, assignedClassName].filter(Boolean).join(' · ') || 'Belum ditetapkan'}`}
            </div>
          )}

          {activeTab !== 'simulasi_tka' && (
          <div ref={masterSectionRef} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <MasterStudentToggleButton
                count={masterStudents.length}
                isLoading={loadingMasterStudents}
                isOpen={inputSiswaOpen}
                onToggleOpen={() => setInputSiswaOpen((prev) => !prev)}
                disabled={!activeUserUid}
                isRequiredEmpty={isMasterStudentsRequiredBlocked}
              />
              {isMasterStudentsRequiredBlocked && (
                <span className="text-[11px] font-semibold text-[#B91C1C]">
                  Wajib isi minimal 1 nama siswa untuk membuka menu 1–5.
                </span>
              )}
            </div>

            {masterGateNotice && isMasterStudentsRequiredBlocked && (
              <div
                role="alert"
                className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#991B1B]"
              >
                {masterGateNotice}
              </div>
            )}

            <MasterStudentManager
              activeUserUid={activeUserUid}
              students={masterStudents}
              isLoading={loadingMasterStudents}
              isOpen={inputSiswaOpen}
              onClose={() => setInputSiswaOpen(false)}
              onRefresh={refreshMasterStudents}
              onStudentsChange={setMasterStudents}
            />
          </div>
          )}
        </div>

        <nav
          aria-label="Menu Utama Portal Guru SD"
          className="rounded-2xl border border-[#CFE2F3] bg-white p-1.5 shadow-xs"
        >
          <div
            role="tablist"
            aria-label="Urutan Menu Portal Guru SD"
            className={`grid grid-cols-2 gap-1.5 sm:grid-cols-3 ${
              canManageTkaGrade6 ? 'md:grid-cols-6' : 'md:grid-cols-5'
            } sm:gap-2`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'materi'}
              aria-disabled={isMasterStudentsRequiredBlocked}
              onClick={() => handleSelectMenu('materi')}
              className={`flex min-w-0 min-h-[48px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                isMasterStudentsRequiredBlocked
                  ? 'opacity-55 cursor-not-allowed border-[#DCEAF8] bg-[#F8FBFF] text-[#4B647D]'
                  : activeTab === 'materi'
                  ? 'cursor-pointer border-[#1B4D8E] bg-[#1B4D8E] text-white shadow-xs'
                  : 'cursor-pointer border-[#DCEAF8] bg-[#F8FBFF] text-[#1B4D8E] hover:bg-[#EFF6FF]'
              }`}
            >
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                  !isMasterStudentsRequiredBlocked && activeTab === 'materi'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#DBEAFE] text-[#1B4D8E]'
                }`}
              >
                1
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-xs sm:text-[13px] font-bold leading-tight truncate">
                  <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Sumber Materi</span>
                </span>
                <span
                  className={`block text-[10px] leading-tight truncate ${
                    !isMasterStudentsRequiredBlocked && activeTab === 'materi'
                      ? 'text-[#DBEAFE]'
                      : 'text-[#4B647D]'
                  }`}
                >
                  Isi materi ajar
                </span>
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'rombel'}
              aria-disabled={isMasterStudentsRequiredBlocked}
              onClick={() => handleSelectMenu('rombel')}
              className={`flex min-w-0 min-h-[48px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                isMasterStudentsRequiredBlocked
                  ? 'opacity-55 cursor-not-allowed border-[#CCFBF1] bg-[#F0FDFA] text-[#4B647D]'
                  : activeTab === 'rombel'
                  ? 'cursor-pointer border-[#0F766E] bg-[#0F766E] text-white shadow-xs'
                  : 'cursor-pointer border-[#CCFBF1] bg-[#F0FDFA] text-[#0F766E] hover:bg-[#CCFBF1]/70'
              }`}
            >
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                  !isMasterStudentsRequiredBlocked && activeTab === 'rombel'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#CCFBF1] text-[#0F766E]'
                }`}
              >
                2
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-xs sm:text-[13px] font-bold leading-tight truncate">
                  <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Buat Kelas</span>
                </span>
                <span
                  className={`block text-[10px] leading-tight truncate ${
                    !isMasterStudentsRequiredBlocked && activeTab === 'rombel'
                      ? 'text-[#CCFBF1]'
                      : 'text-[#0F766E]/80'
                  }`}
                >
                  Rombel &amp; siswa
                </span>
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'kuis'}
              aria-disabled={isMasterStudentsRequiredBlocked}
              onClick={() => handleSelectMenu('kuis')}
              className={`flex min-w-0 min-h-[48px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                isMasterStudentsRequiredBlocked
                  ? 'opacity-55 cursor-not-allowed border-[#C7D2FE] bg-[#EEF2FF] text-[#4B647D]'
                  : activeTab === 'kuis'
                  ? 'cursor-pointer border-[#4338CA] bg-[#4338CA] text-white shadow-xs'
                  : 'cursor-pointer border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA] hover:bg-[#E0E7FF]'
              }`}
            >
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                  !isMasterStudentsRequiredBlocked && activeTab === 'kuis'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#E0E7FF] text-[#4338CA]'
                }`}
              >
                3
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-xs sm:text-[13px] font-bold leading-tight truncate">
                  <ListChecks className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Buat Kuis</span>
                </span>
                <span
                  className={`block text-[10px] leading-tight truncate ${
                    !isMasterStudentsRequiredBlocked && activeTab === 'kuis'
                      ? 'text-[#E0E7FF]'
                      : 'text-[#4338CA]/80'
                  }`}
                >
                  Soal &amp; nilai
                </span>
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'miskonsepsi'}
              aria-disabled={isMasterStudentsRequiredBlocked}
              onClick={() => handleSelectMenu('miskonsepsi')}
              className={`flex min-w-0 min-h-[48px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                isMasterStudentsRequiredBlocked
                  ? 'opacity-55 cursor-not-allowed border-[#FDE68A] bg-[#FFFBEB] text-[#4B647D]'
                  : activeTab === 'miskonsepsi'
                  ? 'cursor-pointer border-[#B45309] bg-[#B45309] text-white shadow-xs'
                  : 'cursor-pointer border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7]'
              }`}
            >
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                  !isMasterStudentsRequiredBlocked && activeTab === 'miskonsepsi'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#FEF3C7] text-[#B45309]'
                }`}
              >
                4
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-xs sm:text-[13px] font-bold leading-tight truncate">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Miskonsepsi</span>
                </span>
                <span
                  className={`block text-[10px] leading-tight truncate ${
                    !isMasterStudentsRequiredBlocked && activeTab === 'miskonsepsi'
                      ? 'text-[#FEF3C7]'
                      : 'text-[#B45309]/80'
                  }`}
                >
                  Pertanyaan siswa
                </span>
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'arsip'}
              aria-disabled={isMasterStudentsRequiredBlocked}
              onClick={() => handleSelectMenu('arsip')}
              className={`col-span-2 sm:col-span-1 flex min-w-0 min-h-[48px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                isMasterStudentsRequiredBlocked
                  ? 'opacity-55 cursor-not-allowed border-[#CBD5E1] bg-[#F8FAFC] text-[#4B647D]'
                  : activeTab === 'arsip'
                  ? 'cursor-pointer border-[#334155] bg-[#334155] text-white shadow-xs'
                  : 'cursor-pointer border-[#CBD5E1] bg-[#F8FAFC] text-[#334155] hover:bg-[#F1F5F9]'
              }`}
            >
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                  !isMasterStudentsRequiredBlocked && activeTab === 'arsip'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#E2E8F0] text-[#334155]'
                }`}
              >
                5
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-xs sm:text-[13px] font-bold leading-tight truncate">
                  <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Arsip</span>
                </span>
                <span
                  className={`block text-[10px] leading-tight truncate ${
                    !isMasterStudentsRequiredBlocked && activeTab === 'arsip'
                      ? 'text-[#E2E8F0]'
                      : 'text-[#475569]'
                  }`}
                >
                  Materi &amp; kuis terbit
                </span>
              </span>
            </button>

            {canManageTkaGrade6 && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'simulasi_tka'}
                onClick={() => handleSelectMenu('simulasi_tka')}
                className={`col-span-2 sm:col-span-1 flex min-w-0 min-h-[48px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  activeTab === 'simulasi_tka'
                    ? 'border-[#4338CA] bg-gradient-to-r from-[#4338CA] to-[#6D28D9] text-white shadow-xs'
                    : 'border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3] hover:bg-[#E0E7FF]'
                }`}
              >
                <span
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                    activeTab === 'simulasi_tka'
                      ? 'bg-white/20 text-white'
                      : 'bg-[#C7D2FE] text-[#3730A3]'
                  }`}
                >
                  6
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 text-xs sm:text-[13px] font-bold leading-tight truncate">
                    <ClipboardCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">UN-TKA</span>
                  </span>
                  <span
                    className={`block text-[10px] leading-tight truncate ${
                      activeTab === 'simulasi_tka'
                        ? 'text-[#E0E7FF]'
                        : 'text-[#4338CA]'
                    }`}
                  >
                    Khusus Kelas 6
                  </span>
                </span>
              </button>
            )}
          </div>
        </nav>
      </div>

      {/* Pengunci Alur: Wajib isi minimal 1 siswa di Input Siswa sebelum masuk ke menu 1–5 */}
      {isMasterStudentsRequiredBlocked && activeTab !== 'simulasi_tka' && (
        <section
          role="alert"
          aria-label="Input Siswa wajib diisi"
          className="mx-auto max-w-3xl rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-5 sm:p-6 text-center space-y-3 shadow-xs"
        >
          <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#B45309]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-sm sm:text-base font-bold text-[#0F2942]">
              Lengkapi Input Siswa Terlebih Dahulu
            </h2>
            <p className="mx-auto max-w-xl text-xs sm:text-sm leading-relaxed text-[#4B647D]">
              Masukkan minimal <strong className="text-[#0F2942]">1 nama siswa</strong>{' '}
              melalui menu <strong className="text-[#0F2942]">Input Siswa</strong> di atas
              (tambah langsung atau <strong className="text-[#0F2942]">Import Template CSV</strong>)
              agar Anda dapat melanjutkan ke <strong className="text-[#0F2942]">1. Sumber Materi</strong>{' '}
              dan menu berikutnya.
            </p>
          </div>
          {!inputSiswaOpen && (
            <button
              type="button"
              onClick={handleOpenMasterStudentPanel}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4D8E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163F75] cursor-pointer transition-colors"
            >
              <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Buka Input Siswa</span>
            </button>
          )}
        </section>
      )}

      {/* Menu 1: Sumber [MATERI_GURU] SD (Tema Biru Cobalt) */}
      {!isMasterStudentsRequiredBlocked && activeTab === 'materi' && (
        <section
          aria-label="Menu 1: Sumber Materi Guru SD"
          className="mx-auto max-w-4xl overflow-hidden rounded-2xl border border-[#93C5FD] bg-white shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-gradient-to-r from-[#1B4D8E] to-[#2563EB] px-4 py-3 text-white sm:px-6 sm:py-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="inline-flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
                <BookOpen className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-lg font-bold text-white truncate">
                  Sumber [MATERI_GURU] SD
                </h2>
                <p className="text-[11px] sm:text-xs text-[#DBEAFE]">
                  Susun, simpan, lalu aktifkan sebagai dasar buat kelas &amp; kuis
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleStartNewMaterial(false)}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer transition-colors"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Ganti Materi Baru</span>
            </button>
          </div>

          <div className="space-y-3.5 sm:space-y-4 bg-[#F8FBFF]/75 p-3.5 sm:p-6">
            {/* Status Materi Aktif vs Mode Tulis Baru */}
            <div
              className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between ${
                activeSavedMaterial
                  ? 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]'
                  : 'border-[#DBEAFE] bg-white text-[#1B4D8E]'
              }`}
            >
              <p className="min-w-0 break-words">
                {activeSavedMaterial ? (
                  <>
                    <span className="font-bold">Materi Aktif:</span>{' '}
                    <span className="font-semibold text-[#0F2942]">
                      {activeSavedMaterial.title}
                    </span>{' '}
                    <span className="text-[11px] text-[#0F766E]/90">
                      ({activeSavedMaterial.subject})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-bold">Mode Tulis Baru:</span>{' '}
                    <span>Simpan &amp; aktifkan materi agar bisa dipilih saat membuat kelas.</span>
                  </>
                )}
              </p>
              {editingSavedMaterialId && (
                <span className="inline-flex w-fit shrink-0 items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0F2942] border border-[#CFE2F3]">
                  <Pencil className="h-3 w-3 text-[#1B4D8E]" aria-hidden="true" />
                  <span>Mengedit Tersimpan</span>
                </span>
              )}
            </div>

          {/* Menu Pilihan Mata Pelajaran SD Kurikulum Merdeka */}
          <div className="space-y-3">
            <div ref={subjectMenuRef} className="relative">
              <label
                htmlFor="kurmer-subject-trigger"
                className="block text-xs font-medium text-[#4B647D]"
              >
                Mata Pelajaran SD (Kurikulum Merdeka)
              </label>
              <button
                id="kurmer-subject-trigger"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={subjectMenuOpen}
                onClick={() => setSubjectMenuOpen((prev) => !prev)}
                className="mt-1 flex w-full min-h-[42px] items-center justify-between gap-2 rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3.5 py-2 text-left text-sm font-semibold text-[#0F2942] hover:border-[#1B4D8E]/60 hover:bg-white focus:border-[#1B4D8E] focus:outline-none cursor-pointer"
              >
                <span className="truncate">
                  {materi.subject || 'Pilih Mata Pelajaran Kurikulum Merdeka'}
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#1B4D8E] transition-transform ${
                    subjectMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {subjectMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Pilihan Mata Pelajaran SD Kurikulum Merdeka"
                  className="absolute z-20 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-[#CFE2F3] bg-white p-1.5 shadow-lg"
                >
                  {KURIKULUM_MERDEKA_SD_SUBJECTS.map((item) => {
                    const isSelected = materi.subject === item.name;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onChangeMateri({ ...materi, subject: item.name });
                          setNewRombelSubject(item.name);
                          setCustomSubjectMode(false);
                          setSubjectMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#E0F2FE] font-bold text-[#1B4D8E]'
                            : 'text-[#0F2942] hover:bg-[#F8FBFE]'
                        }`}
                      >
                        <span>{item.name}</span>
                        <span className="text-[11px] text-[#4B647D] shrink-0">
                          {item.faseInfo}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setCustomSubjectMode(true);
                      setSubjectMenuOpen(false);
                    }}
                    className="mt-1 flex w-full items-center justify-between rounded-lg border-t border-[#D8E6F3] px-3 py-2 text-left text-xs font-semibold text-[#0D9488] hover:bg-[#F0FDFA] cursor-pointer"
                  >
                    <span>Lainnya (Tulis Mata Pelajaran Sendiri)</span>
                  </button>
                </div>
              )}

              {customSubjectMode && (
                <input
                  type="text"
                  value={materi.subject}
                  onChange={(e) => {
                    onChangeMateri({ ...materi, subject: e.target.value });
                    setNewRombelSubject(e.target.value);
                  }}
                  placeholder="Tulis nama mata pelajaran SD..."
                  className="mt-2 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                />
              )}
            </div>

            {(() => {
              const activeMateriPhase = inferPhaseFromGradeLevel(materi.gradeLevel);
              const phaseGrades = PHASE_GRADES_MAP[activeMateriPhase];
              const isGradeInPhase = phaseGrades.some(
                (g) => g.gradeLevel === materi.gradeLevel
              );

              return (
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#4B647D]">
                    Fase &amp; Kelas SD (Kurikulum Merdeka)
                  </span>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label htmlFor="materi-phase-select" className="sr-only">
                        Pilih Fase SD
                      </label>
                      <select
                        id="materi-phase-select"
                        value={activeMateriPhase}
                        onChange={(e) => {
                          const nextPhase = e.target
                            .value as KurikulumMerdekaPhaseId;
                          const defaultGrade =
                            PHASE_GRADES_MAP[nextPhase][0].gradeLevel;
                          onChangeMateri({ ...materi, gradeLevel: defaultGrade });
                          setNewRombelGrade(defaultGrade);
                        }}
                        className="w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                      >
                        {KURIKULUM_MERDEKA_SD_PHASES.map((phase) => (
                          <option key={phase.id} value={phase.id}>
                            {phase.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="materi-grade-select" className="sr-only">
                        Pilih Kelas SD
                      </label>
                      <select
                        id="materi-grade-select"
                        value={materi.gradeLevel}
                        onChange={(e) => {
                          onChangeMateri({ ...materi, gradeLevel: e.target.value });
                          setNewRombelGrade(e.target.value);
                        }}
                        className="w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                      >
                        {!isGradeInPhase && materi.gradeLevel && (
                          <option value={materi.gradeLevel}>
                            {materi.gradeLevel}
                          </option>
                        )}
                        {phaseGrades.map((grade) => (
                          <option key={grade.gradeLevel} value={grade.gradeLevel}>
                            {grade.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Topik & Materi diisi secara mandiri oleh guru */}
          <div className="space-y-3 rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="materi-title"
                className="block text-xs font-bold text-[#0F2942]"
              >
                Topik Pembahasan (Diisi Mandiri oleh Guru)
              </label>
              <button
                type="button"
                onClick={() => handleStartNewMaterial(false)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1B4D8E] hover:bg-[#EFF6FF] cursor-pointer"
              >
                <Eraser className="h-3 w-3" aria-hidden="true" />
                <span>Ganti Materi Baru</span>
              </button>
            </div>

            <input
              id="materi-title"
              type="text"
              value={materi.title}
              onChange={(e) =>
                onChangeMateri({ ...materi, id: 'custom', title: e.target.value })
              }
              placeholder="Contoh: Operasi Hitung Pecahan / Siklus Air / Pancasila..."
              className="w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
            />

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="materi-content"
                  className="block text-xs font-medium text-[#4B647D]"
                >
                  Materi yang Akan Dibahas [MATERI_GURU]
                </label>
                <button
                  type="button"
                  disabled={!materi.content.trim()}
                  onClick={() => {
                    onChangeMateri({ ...materi, id: 'custom', content: '' });
                    setStepError(null);
                  }}
                  aria-label="Hapus isi Materi yang Akan Dibahas"
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#FECACA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Hapus Materi</span>
                </button>
              </div>
              <textarea
                id="materi-content"
                rows={8}
                value={materi.content}
                onChange={(e) =>
                  onChangeMateri({ ...materi, id: 'custom', content: e.target.value })
                }
                placeholder="Tuliskan penjelasan materi, tujuan pembelajaran, atau poin-poin pembahasan hari ini secara mandiri..."
                className="mt-1.5 min-h-[180px] sm:min-h-[250px] w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2.5 text-sm leading-relaxed text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
              />
            </div>

            {/* Referensi contoh materi cepat (Hanya terbuka saat diklik agar ruang menulis lebih luas) */}
            {(() => {
              const phaseGradeOptions = PHASE_GRADES_MAP[quickRefPhase];
              const resolvedQuickGrade = phaseGradeOptions.some(
                (g) => g.gradeLevel === quickRefGrade
              )
                ? quickRefGrade
                : phaseGradeOptions[0].gradeLevel;

              const selectedQuickPreset = getPhaseClassSubjectPreset(
                resolvedQuickGrade,
                quickRefSubject
              );
              const isPresetActive = materi.id === selectedQuickPreset.id;

              return (
                <div className="overflow-hidden rounded-xl border border-[#DCEAF6] bg-white/90">
                  <button
                    type="button"
                    aria-expanded={showQuickRef}
                    onClick={() => setShowQuickRef((prev) => !prev)}
                    className="flex w-full min-h-[42px] items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[#EFF6FF]/70 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Lightbulb className="h-3.5 w-3.5 shrink-0 text-[#0D9488]" aria-hidden="true" />
                      <span className="text-[11px] sm:text-xs font-bold text-[#1B4D8E] truncate">
                        Referensi contoh materi cepat (opsional)
                      </span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#4B647D]">
                      <span>{showQuickRef ? 'Tutup' : 'Pilih Contoh'}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-[#1B4D8E] transition-transform ${
                          showQuickRef ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {showQuickRef && (
                    <div className="border-t border-[#DCEAF6] bg-white p-3 space-y-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="quick-ref-phase"
                            className="block text-[11px] font-medium text-[#4B647D] mb-1"
                          >
                            1. Pilih Fase
                          </label>
                          <select
                            id="quick-ref-phase"
                            value={quickRefPhase}
                            onChange={(e) => {
                              const nextPhase = e.target
                                .value as KurikulumMerdekaPhaseId;
                              setQuickRefPhase(nextPhase);
                              setQuickRefGrade(
                                PHASE_GRADES_MAP[nextPhase][0].gradeLevel
                              );
                            }}
                            className="w-full min-h-[38px] rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-2.5 py-1.5 text-xs font-medium text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                          >
                            {KURIKULUM_MERDEKA_SD_PHASES.map((phase) => (
                              <option key={phase.id} value={phase.id}>
                                {phase.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="quick-ref-grade"
                            className="block text-[11px] font-medium text-[#4B647D] mb-1"
                          >
                            2. Pilih Kelas
                          </label>
                          <select
                            id="quick-ref-grade"
                            value={resolvedQuickGrade}
                            onChange={(e) => setQuickRefGrade(e.target.value)}
                            className="w-full min-h-[38px] rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-2.5 py-1.5 text-xs font-medium text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                          >
                            {phaseGradeOptions.map((g) => (
                              <option key={g.gradeLevel} value={g.gradeLevel}>
                                {g.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="quick-ref-subject"
                          className="block text-[11px] font-medium text-[#4B647D] mb-1"
                        >
                          3. Mata Pelajaran
                        </label>
                        <select
                          id="quick-ref-subject"
                          value={quickRefSubject}
                          onChange={(e) => setQuickRefSubject(e.target.value)}
                          className="w-full min-h-[38px] rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-2.5 py-1.5 text-xs font-medium text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                        >
                          {KURIKULUM_MERDEKA_SD_SUBJECTS.map((subj) => (
                            <option key={subj.name} value={subj.name}>
                              {subj.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-col gap-2 rounded-xl border border-[#E5EFF8] bg-[#F8FBFE] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F2942] truncate">
                            {selectedQuickPreset.title}
                          </p>
                          <p className="text-[11px] text-[#4B647D] truncate">
                            {selectedQuickPreset.subject} · {selectedQuickPreset.gradeLevel}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeMateri({ ...selectedQuickPreset, attachment: null });
                            setNewRombelSubject(selectedQuickPreset.subject);
                            setNewRombelGrade(selectedQuickPreset.gradeLevel);
                            setCustomSubjectMode(false);
                            setShowQuickRef(false);
                          }}
                          className={`inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            isPresetActive
                              ? 'bg-[#0D9488] text-white'
                              : 'bg-[#1B4D8E] text-white hover:bg-[#163F75]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isPresetActive ? 'Sedang Dipakai' : 'Pakai Contoh'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="space-y-3 border-t border-[#DBEAFE] pt-3.5">
            {stepError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-medium text-[#92400E]"
              >
                {stepError}
              </div>
            )}

            {materialLibraryError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
              >
                {materialLibraryError}
              </div>
            )}

            {materialLibraryNotice && (
              <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2.5 text-xs font-medium text-[#0F766E]">
                {materialLibraryNotice}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  disabled={savingLibraryBusy || isPublishingMateri}
                  onClick={() => void handleSaveMaterialToLibrary(false)}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-4 py-2 text-xs font-semibold text-[#1B4D8E] hover:bg-[#EFF6FF] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{editingSavedMaterialId ? 'Simpan Perubahan' : 'Simpan Draf'}</span>
                </button>

                <button
                  type="button"
                  disabled={savingLibraryBusy || isPublishingMateri}
                  onClick={() => void handleSaveMaterialToLibrary(true)}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#0D9488] bg-[#F0FDFA] px-4 py-2 text-xs font-bold text-[#0F766E] hover:bg-[#CCFBF1] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {savingLibraryBusy || isPublishingMateri ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Simpan &amp; Aktifkan</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={handleGoToCreateClassStep}
                className="flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs hover:bg-[#0F766E] cursor-pointer transition-colors"
              >
                <span>Selanjutnya: Buat Kelas</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>

            {publishNotice && !materialLibraryNotice && (
              <p className="text-xs font-medium text-[#0D9488]">{publishNotice}</p>
            )}
          </div>

          {/* Pintasan ke Materi Tersimpan di Menu 5. Arsip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] px-3.5 py-2.5 text-xs text-[#334155]">
            <span>
              Menu ini khusus membuat <strong>materi baru</strong>. Daftar materi tersimpan ({savedMaterials.length}) berada di menu <strong>5. Arsip → Materi</strong>.
            </span>
            <button
              type="button"
              onClick={() => {
                setArchiveSection('materi');
                setShowSavedMaterialsList(true);
                handleSelectMenu('arsip');
              }}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <span>Buka Arsip Materi</span>
            </button>
          </div>
          </div>
        </section>
      )}

      {/* Menu 2, 3, 4, & 5: Buat Kelas (Teal), Buat Kuis (Indigo), Miskonsepsi (Amber), Arsip (Slate) */}
      {((!isMasterStudentsRequiredBlocked && activeTab !== 'materi') ||
        (activeTab === 'simulasi_tka' && canManageTkaGrade6)) && (
        <section
          aria-label={studioTheme.title}
          className={`min-w-0 overflow-hidden rounded-2xl border bg-white shadow-xs flex flex-col ${studioTheme.border}`}
        >
          {/* Header Berwarna Sesuai Menu Aktif */}
          <div className={`px-4 py-3.5 text-white sm:px-5 sm:py-4 ${studioTheme.header}`}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-bold text-white">
                  {studioTheme.title}
                </h2>
                <p className="text-xs text-white/90">{studioTheme.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => handleSelectMenu('materi')}
                className="inline-flex min-h-[40px] w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {activeTab === 'simulasi_tka'
                    ? 'Kembali ke Menu 1–5'
                    : 'Kembali ke Sumber Materi'}
                </span>
              </button>
            </div>
          </div>

          {/* Ringkasan Materi Aktif + Navigasi Cepat Antar Langkah (Hanya Menu 2–5, disembunyikan di Ruang Mandiri Simulasi & TKA) */}
          {activeTab !== 'simulasi_tka' && (
          <div className="flex flex-col gap-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                Materi Aktif
              </p>
              <p className="text-xs sm:text-sm font-bold text-[#0F2942] break-words sm:truncate">
                {materi.title || 'Belum ada judul'} ·{' '}
                <span className={studioTheme.summaryAccent}>
                  {materi.subject} · {materi.gradeLevel}
                </span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center shrink-0">
              <button
                type="button"
                onClick={() =>
                  handleSelectMenu(
                    activeTab === 'rombel'
                      ? 'materi'
                      : activeTab === 'kuis'
                      ? 'rombel'
                      : activeTab === 'miskonsepsi'
                      ? 'kuis'
                      : 'miskonsepsi'
                  )
                }
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {activeTab === 'rombel'
                    ? '1. Materi'
                    : activeTab === 'kuis'
                    ? '2. Buat Kelas'
                    : activeTab === 'miskonsepsi'
                    ? '3. Buat Kuis'
                    : '4. Miskonsepsi'}
                </span>
              </button>

              {activeTab !== 'arsip' && (
                <button
                  type="button"
                  onClick={() =>
                    handleSelectMenu(
                      activeTab === 'rombel'
                        ? 'kuis'
                        : activeTab === 'kuis'
                        ? 'miskonsepsi'
                        : 'arsip'
                    )
                  }
                  className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-white cursor-pointer ${
                    activeTab === 'rombel'
                      ? 'bg-[#4338CA] hover:bg-[#3730A3]'
                      : activeTab === 'kuis'
                      ? 'bg-[#B45309] hover:bg-[#92400E]'
                      : 'bg-[#334155] hover:bg-[#1E293B]'
                  }`}
                >
                  <span>
                    {activeTab === 'rombel'
                      ? '3. Buat Kuis'
                      : activeTab === 'kuis'
                      ? '4. Miskonsepsi'
                      : '5. Arsip'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          )}

          <div className={studioTheme.bodyTint}>

        {/* Menu 2: Buat Kelas (Rombel) & Daftar Siswa */}
        {activeTab === 'rombel' && (
          <div className="p-3.5 sm:p-5 space-y-4 sm:space-y-5">
            <div className="flex items-start gap-3 rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-4">
              <UserCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#0D9488]" aria-hidden="true" />
              <div className="text-xs text-[#0F2942]">
                {isInisiator ? (
                  <>
                    <p className="font-bold text-[#0F766E]">
                      Jenis Akun: Inisiator · Mengelola seluruh kelas/rombel SD terdaftar
                    </p>
                    <p className="mt-0.5 text-[#4B647D]">
                      Setiap akun Guru SD yang Anda daftarkan di Pengaturan Akses otomatis
                      memunculkan rombel kelasnya di sini dan di Ruang Belajar Siswa.
                    </p>
                  </>
                ) : isSubjectAllClassesTeacher ? (
                  <>
                    <p className="font-bold text-[#0F766E]">
                      Jenis Akun: {getTeacherRoleLabel(teacherRecord?.role)} ·{' '}
                      {assignedSchoolName || 'Sekolah Terdaftar'}
                    </p>
                    <p className="mt-0.5 text-[#4B647D]">
                      Anda dapat membuat kelas maupun menerapkan materi ke seluruh kelas
                      (Kelas 1 sampai Kelas 6) di sekolah Anda.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-bold text-[#0F766E]">
                      Jenis Akun: Guru SD · Terdaftar pada kelas:{' '}
                      {assignedClassName || 'Belum ditetapkan'}
                    </p>
                    <p className="mt-0.5 text-[#4B647D]">
                      Kelas Anda dikonfirmasi langsung dari pendaftaran Inisiator dan muncul
                      otomatis di Ruang Belajar Siswa.
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Form Tambah Kelas / Rombel Baru */}
            <form
              onSubmit={handleCreateRombel}
              className="space-y-3 rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] p-4"
            >
              <div className="space-y-2.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-[#0F2942]">
                      Tambah Kelas / Rombel SD Baru
                    </h3>
                    <p className="text-xs text-[#4B647D] break-words">
                      Dasar materi aktif:{' '}
                      <strong className="text-[#0F766E]">
                        {materi.title.trim() || 'Belum dipilih'}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStartNewMaterial(true)}
                    className="inline-flex min-h-[38px] w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#1B4D8E]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#EFF6FF] cursor-pointer transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Ganti Materi Baru</span>
                  </button>
                </div>

                {savedMaterials.length > 0 && (
                  <div className="rounded-xl border border-[#DCEAF6] bg-white p-2.5">
                    <label
                      htmlFor="rombel-active-material-select"
                      className="block text-[11px] font-semibold text-[#4B647D] mb-1"
                    >
                      Pilih dari Materi Tersimpan untuk Kelas Baru:
                    </label>
                    <select
                      id="rombel-active-material-select"
                      value={
                        savedMaterials.find((m) => m.id === materi.id || m.isActive)?.id || ''
                      }
                      onChange={(e) => {
                        const chosen = savedMaterials.find((m) => m.id === e.target.value);
                        if (chosen) {
                          void handleActivateSavedMaterial(chosen);
                        }
                      }}
                      className="w-full min-h-[40px] rounded-lg border border-[#CFE2F3] bg-[#F8FBFE] px-2.5 py-1.5 text-xs font-semibold text-[#0F2942] focus:border-[#0D9488] focus:bg-white focus:outline-none"
                    >
                      {!savedMaterials.some((m) => m.id === materi.id || m.isActive) && (
                        <option value="">
                          {materi.title.trim()
                            ? `Draf saat ini: ${materi.title}`
                            : '— Pilih materi tersimpan —'}
                        </option>
                      )}
                      {savedMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.isActive ? '[AKTIF] ' : ''}
                          {m.title} ({m.subject})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-rombel-school"
                    className="block text-[11px] font-medium text-[#4B647D]"
                  >
                    Sekolah / Nama Sekolah
                  </label>
                  <input
                    id="new-rombel-school"
                    type="text"
                    maxLength={100}
                    value={newRombelSchool}
                    onChange={(e) => setNewRombelSchool(e.target.value)}
                    placeholder="Contoh: SDN 01 Nusantara"
                    className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-rombel-name"
                    className="block text-[11px] font-medium text-[#4B647D]"
                  >
                    Nama Kelas / Rombel
                  </label>
                  <input
                    id="new-rombel-name"
                    type="text"
                    required
                    value={newRombelName}
                    onChange={(e) => {
                      setNewRombelNameEditedManually(true);
                      setNewRombelName(e.target.value);
                    }}
                    placeholder="Contoh: 1 A atau Kelas V A"
                    className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] leading-snug text-[#4B647D]">
                    {isInisiator
                      ? 'Akun Inisiator: bebas menentukan nama kelas/rombel.'
                      : isSubjectAllClassesTeacher
                      ? `Terisi otomatis sesuai Tingkat SD (${teacherRecord?.role === 'guru_pabp' ? 'Guru PABP' : 'Guru PJOK'} mengampu Kelas 1–6).`
                      : assignedClassName
                      ? `Terisi otomatis dari pendaftaran Inisiator (${assignedClassName}).`
                      : 'Isi nama kelas/rombel sesuai kelas yang diampu.'}
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="new-rombel-grade"
                    className="block text-[11px] font-medium text-[#4B647D]"
                  >
                    Tingkat SD (Kurikulum Merdeka)
                  </label>
                  <select
                    id="new-rombel-grade"
                    value={newRombelGrade}
                    onChange={(e) => setNewRombelGrade(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                  >
                    {!KURIKULUM_MERDEKA_SD_GRADES.includes(newRombelGrade) &&
                      newRombelGrade && (
                        <option value={newRombelGrade}>{newRombelGrade}</option>
                      )}
                    {KURIKULUM_MERDEKA_SD_GRADES.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="new-rombel-subject"
                    className="block text-[11px] font-medium text-[#4B647D]"
                  >
                    Mata Pelajaran SD
                  </label>
                  <select
                    id="new-rombel-subject"
                    value={newRombelSubject}
                    onChange={(e) => setNewRombelSubject(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                  >
                    {!KURIKULUM_MERDEKA_SD_SUBJECTS.some(
                      (s) => s.name === newRombelSubject
                    ) &&
                      newRombelSubject && (
                        <option value={newRombelSubject}>{newRombelSubject}</option>
                      )}
                    {KURIKULUM_MERDEKA_SD_SUBJECTS.map((subj) => (
                      <option key={subj.name} value={subj.name}>
                        {subj.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={rombelBusy || !activeUserUid}
                  className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#0D9488] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {rombelBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Buat Kelas</span>
                </button>
              </div>
            </form>

            {rombelError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]"
              >
                {rombelError}
              </div>
            )}

            {rombelNotice && (
              <div className="flex flex-col gap-2 rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-3 text-xs font-medium text-[#0F766E] sm:flex-row sm:items-center sm:justify-between">
                <span>{rombelNotice}</span>
                {rombelNotice.includes('berhasil diterbitkan') && (
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveSection('kelas');
                      handleSelectMenu('arsip');
                    }}
                    className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg bg-[#334155] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#1E293B] cursor-pointer"
                  >
                    Lihat di 5. Arsip
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/80 px-3.5 py-2.5 text-xs text-[#115E59]">
              <span>
                Buat kelas, tambahkan nama siswa, dan terbitkan di sini. Kelas yang sudah <strong>diterbitkan ({publishedRombels.length})</strong> otomatis pindah ke <strong>5. Arsip → Kelas</strong>.
              </span>
              <button
                type="button"
                onClick={() => {
                  setArchiveSection('kelas');
                  handleSelectMenu('arsip');
                }}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#5EEAD4] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F766E] hover:bg-[#CCFBF1]/60 cursor-pointer"
              >
                <span>Buka Arsip Kelas ({publishedRombels.length})</span>
              </button>
            </div>
          </div>
        )}

        {/* Sub-navigasi Arsip: Peringatan 3 Hari + Unduh 1 File + Tab Materi, Kelas, Kuis & Nilai */}
        {activeTab === 'arsip' && (
          <div className="px-3.5 pt-3.5 sm:px-5 sm:pt-5 space-y-3">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/60 bg-[#FFFBEB] px-3.5 py-3 text-xs text-[#92400E] shadow-xs"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-0.5 leading-relaxed">
                <p className="font-bold text-[#78350F]">
                  Peringatan Penghapusan Otomatis (3 Hari)
                </p>
                <p>
                  Seluruh <strong>materi, kelas, dan kuis</strong> yang diterbitkan otomatis
                  terhapus setelah <strong>3 hari</strong> (2 hari Materi Hari Ini + 1 hari
                  Materi Terdahulu), beserta <strong>rekap nilai siswa</strong> terkait.
                  Sebelum batas waktu berakhir, unduh cadangan melalui menu{' '}
                  <strong>Download PDF</strong> di bawah ini (mencakup{' '}
                  <strong>Arsip Materi, Kuis, Nilai dan Miskonsepsi</strong>).
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center">
                <UnifiedPdfDownloadButton
                  isOpen={pdfMenuOpen}
                  onToggleOpen={() => setPdfMenuOpen((prev) => !prev)}
                  disabled={!activeUserUid}
                />
              </div>

              <UnifiedPdfDownloadPanel
                activeUserUid={activeUserUid}
                activeTeacherName={activeTeacherName}
                isInisiator={isInisiator}
                publishedRombels={publishedRombels}
                savedMaterials={savedMaterials}
                isOpen={pdfMenuOpen}
                onClose={() => setPdfMenuOpen(false)}
                selectedScope={pdfSelectedScope}
                onChangeScope={setPdfSelectedScope}
              />
            </div>
            <div className="grid w-full grid-cols-3 gap-1.5 rounded-xl border border-[#CBD5E1] bg-white p-1.5 sm:flex sm:w-auto sm:inline-flex">
              <button
                type="button"
                onClick={() => setArchiveSection('materi')}
                className={`inline-flex min-w-0 min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  archiveSection === 'materi'
                    ? 'bg-[#1B4D8E] text-white shadow-xs'
                    : 'text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Materi ({savedMaterials.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setArchiveSection('kelas')}
                className={`inline-flex min-w-0 min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  archiveSection === 'kelas'
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Kelas ({publishedRombels.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setArchiveSection('kuis')}
                className={`inline-flex min-w-0 min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  archiveSection === 'kuis'
                    ? 'bg-[#4338CA] text-white shadow-xs'
                    : 'text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Kuis &amp; Nilai</span>
              </button>
            </div>
          </div>
        )}

        {/* Arsip -> Materi Tersimpan (Aktifkan, Edit ke Menu 1, Hapus) */}
        {activeTab === 'arsip' && archiveSection === 'materi' && (
          <div className="p-3.5 sm:p-5 space-y-3">
            {materialLibraryNotice && (
              <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-3 text-xs font-medium text-[#0F766E]">
                {materialLibraryNotice}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F2942]">
                  Materi Tersimpan ({savedMaterials.length})
                </h3>
                <p className="text-[11px] text-[#4B647D]">
                  Aktifkan materi sebagai dasar membuat kelas/kuis baru, atau klik Edit untuk memperbaikinya di menu 1. Sumber Materi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleStartNewMaterial(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1B4D8E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#163E73] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Buat Materi Baru</span>
              </button>
            </div>

            {loadingSavedMaterials ? (
              <p className="flex items-center gap-2 rounded-xl border border-[#D8E6F3] bg-white p-4 text-xs text-[#4B647D]">
                <Loader2 className="h-4 w-4 animate-spin text-[#1B4D8E]" aria-hidden="true" />
                <span>Memuat daftar materi tersimpan...</span>
              </p>
            ) : savedMaterials.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-5 text-center text-xs text-[#4B647D]">
                Belum ada materi tersimpan. Buat materi baru di menu <strong>1. Sumber Materi</strong> lalu klik <strong>Simpan &amp; Aktifkan</strong>.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {savedMaterials.map((item) => {
                  const isActivating = activatingMaterialId === item.id;
                  const isDeleting = deletingSavedMaterialId === item.id;
                  return (
                    <li
                      key={item.id}
                      className={`flex flex-col gap-2.5 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                        item.isActive
                          ? 'border-[#5EEAD4] bg-[#F0FDFA]/80'
                          : 'border-[#CBD5E1] bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.isActive ? (
                            <span className="rounded-md bg-[#0D9488] px-2 py-0.5 text-[10px] font-bold text-white">
                              Aktif Dipakai
                            </span>
                          ) : (
                            <span className="rounded-md bg-[#F8FAFC] border border-[#CBD5E1] px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                              Tersimpan
                            </span>
                          )}
                          <span className="text-[11px] font-medium text-[#475569] truncate">
                            {item.subject} · {item.gradeLevel}
                          </span>
                        </div>
                        <p className="mt-1 text-xs sm:text-sm font-bold text-[#0F2942] break-words">
                          {item.title}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {!item.isActive && (
                          <button
                            type="button"
                            disabled={isActivating || isDeleting}
                            onClick={() => void handleActivateSavedMaterial(item)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60 cursor-pointer transition-colors"
                          >
                            {isActivating ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>Aktifkan</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isActivating || isDeleting}
                          onClick={() => handleEditSavedMaterial(item)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#EFF6FF] disabled:opacity-50 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          disabled={isDeleting || isActivating}
                          onClick={() => void handleDeleteSavedMaterial(item)}
                          aria-label={`Hapus materi ${item.title}`}
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[#CFE2F3] bg-white px-2 py-1.5 text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:opacity-50 cursor-pointer"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Daftar Kelas Draf (di 2. Buat Kelas) & Kelas Diterbitkan (di 5. Arsip -> Kelas) */}
        {(activeTab === 'rombel' || (activeTab === 'arsip' && archiveSection === 'kelas')) && (() => {
          const isDraftMode = activeTab === 'rombel';
          const displayedRombels = isDraftMode ? draftRombels : publishedRombels;
          return (
          <div className={isDraftMode ? 'px-3.5 pb-4 sm:px-5 sm:pb-5 space-y-4' : 'p-3.5 sm:p-5 space-y-4'}>
            {!isDraftMode && rombelError && (
              <div
                role="alert"
                className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]"
              >
                {rombelError}
              </div>
            )}
            {!isDraftMode && rombelNotice && (
              <div className="flex flex-col gap-2 rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-3 text-xs font-medium text-[#0F766E] sm:flex-row sm:items-center sm:justify-between">
                <span>{rombelNotice}</span>
                {rombelNotice.includes('dikembalikan menjadi draf') && (
                  <button
                    type="button"
                    onClick={() => handleSelectMenu('rombel')}
                    className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-lg bg-[#0F766E] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#0D9488] cursor-pointer"
                  >
                    Buka 2. Buat Kelas
                  </button>
                )}
              </div>
            )}
            {/* Daftar Rombel Tersedia: Kelola Rombel, Riwayat Materi, Daftar Siswa, & Hapus langsung di masing-masing kelas */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0F2942]">
                    {isDraftMode
                      ? `Draf Kelas — Tambahkan Siswa & Terbitkan (${displayedRombels.length})`
                      : `Kelas Diterbitkan (${displayedRombels.length})`}
                  </h3>
                  <p className="text-[11px] text-[#4B647D]">
                    {isDraftMode
                      ? 'Klik kelas draf untuk menambahkan daftar siswa resmi, lalu klik "Terbitkan ke Kelas" agar tampil di Mode Siswa dan pindah ke 5. Arsip.'
                      : 'Kelas berikut sudah diterbitkan ke Ruang Belajar Siswa. Klik kelas untuk mengelola siswa, riwayat materi, atau mengembalikannya ke draf.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isDraftMode &&
                    (isSubjectAllClassesTeacher || isInisiator) &&
                    displayedRombels.filter((r) => canManageRombel(r)).length > 1 && (
                      <button
                        type="button"
                        disabled={rombelBusy}
                        onClick={() => void handleBatchSyncMaterialToAllClasses()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer transition-colors"
                      >
                        {rombelBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          Terapkan Materi ke Semua Kelas (
                          {displayedRombels.filter((r) => canManageRombel(r)).length})
                        </span>
                      </button>
                    )}
                  {isDraftMode && (
                    <span className="inline-flex items-center rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 text-[11px] font-semibold text-[#92400E]">
                      Belum terbit
                    </span>
                  )}
                  {isLoadingRombels && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#4B647D]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1B4D8E]" aria-hidden="true" />
                      <span>Memuat kelas...</span>
                    </span>
                  )}
                </div>
              </div>

              {displayedRombels.length === 0 ? (
                <div className="flex flex-col gap-2.5 rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-4 text-xs text-[#4B647D] sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    {isDraftMode
                      ? 'Belum ada kelas draf. Buat kelas baru melalui formulir di atas, lalu tambahkan siswa dan terbitkan.'
                      : 'Belum ada kelas yang diterbitkan. Buat kelas, tambahkan siswa, dan terbitkan di menu 2. Buat Kelas.'}
                  </span>
                  {!isDraftMode && (
                    <button
                      type="button"
                      onClick={() => handleSelectMenu('rombel')}
                      className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-lg bg-[#0F766E] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0D9488] cursor-pointer"
                    >
                      Buka 2. Buat Kelas
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {displayedRombels.map((rombel) => {
                    const isExpanded = expandedRombelId === rombel.id;
                    const canManage = canManageRombel(rombel);
                    const isOwn =
                      (activeUserUid && rombel.ownerUid === activeUserUid) ||
                      Boolean(
                        !isInisiator &&
                          !isSubjectAllClassesTeacher &&
                          assignedClassName &&
                          rombel.name.trim().toLowerCase() ===
                            assignedClassName.toLowerCase() &&
                          sameSchoolIfBothSet(rombel.schoolName, assignedSchoolName)
                      );

                    return (
                      <article
                        key={rombel.id}
                        className={`rounded-xl border transition-colors ${
                          isExpanded
                            ? 'border-[#1B4D8E] bg-white shadow-xs'
                            : 'border-[#D8E6F3] bg-[#F8FBFE] hover:border-[#1B4D8E]/50 hover:bg-white'
                        }`}
                      >
                        {/* Bar Ringkas Kelas + Tombol Hapus & Kelola di Masing-masing Daftar Kelas */}
                        <div className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleExpandRombel(rombel.id)}
                            className="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D8E] rounded-lg"
                          >
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-display text-sm font-bold text-[#0F2942] break-words">
                                {rombel.name}
                              </span>
                              {rombel.schoolName && (
                                <>
                                  <span className="text-[#94A3B8]" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-xs font-semibold text-[#1B4D8E] break-words">
                                    {rombel.schoolName}
                                  </span>
                                </>
                              )}
                              <span className="text-[#94A3B8]" aria-hidden="true">
                                ·
                              </span>
                              <span
                                className={`text-[11px] font-semibold ${
                                  rombel.isPublished
                                    ? 'text-[#0D9488]'
                                    : 'text-[#B45309]'
                                }`}
                              >
                                {rombel.isPublished ? 'Terbit' : 'Draf'}
                              </span>
                              {isOwn && (
                                <>
                                  <span className="text-[#94A3B8]" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-[11px] font-medium text-[#1B4D8E]">
                                    Kelas Anda
                                  </span>
                                </>
                              )}
                            </div>

                            <p className="mt-0.5 text-xs text-[#4B647D] break-words">
                              {rombel.subject} · {rombel.gradeLevel} · Guru:{' '}
                              <span className="font-medium text-[#0F2942]">
                                {rombel.teacherName}
                              </span>
                            </p>

                            <p className="mt-1 text-[11px] text-[#4B647D] tabular-nums break-words">
                              <span className="font-semibold text-[#0D9488]">
                                {rombel.students.length} siswa
                              </span>
                              {' · '}
                              <span className="font-semibold text-[#1B4D8E]">
                                {rombel.materials.length} materi
                              </span>
                              {' · '}
                              <span>
                                Terbit {formatMaterialDateTime(rombel.materialUpdatedAtMs)}
                              </span>
                            </p>
                          </button>

                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                            {canManage &&
                              (confirmDeleteRombelId === rombel.id ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={rombelBusy}
                                    onClick={() =>
                                      void handleConfirmDeleteRombel(rombel)
                                    }
                                    className="inline-flex min-h-[36px] items-center rounded-xl bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
                                  >
                                    Ya, Hapus
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRombelId(null)}
                                    className="inline-flex min-h-[36px] items-center rounded-xl border border-[#CFE2F3] bg-white px-2.5 py-1.5 text-xs text-[#4B647D] hover:text-[#0F2942] cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={rombelBusy}
                                  onClick={() => setConfirmDeleteRombelId(rombel.id)}
                                  aria-label={`Hapus kelas ${rombel.name}`}
                                  title="Hapus kelas / rombel beserta materinya"
                                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#FECACA] bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-50 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>Hapus</span>
                                </button>
                              ))}

                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => toggleExpandRombel(rombel.id)}
                              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                                isExpanded
                                  ? 'border-[#1B4D8E] bg-[#1B4D8E] text-white'
                                  : 'border-[#CFE2F3] bg-white text-[#1B4D8E] hover:bg-[#E0F2FE]/50'
                              }`}
                            >
                              <span>{isExpanded ? 'Tutup' : 'Kelola'}</span>
                              <ChevronDown
                                className={`h-3.5 w-3.5 transition-transform ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        </div>

                        {/* Seluruh Elemen Kelola Rombel, Riwayat Materi, & Daftar Nama Siswa Berada di Dalam Kelas Ini */}
                        {isExpanded && (
                          <div className="space-y-4 border-t border-[#D8E6F3] bg-[#F8FBFE] p-3.5 sm:p-4 rounded-b-xl">
                            <div className="flex flex-col gap-3 border-b border-[#D8E6F3] pb-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0">
                                <h4 className="font-display text-sm font-bold text-[#0F2942] break-words">
                                  Kelola Rombel: {rombel.name}
                                </h4>
                                <p className="mt-0.5 text-xs text-[#4B647D] break-words">
                                  Materi aktif:{' '}
                                  <span className="font-semibold text-[#1B4D8E]">
                                    {rombel.materials.length > 0
                                      ? rombel.materialTitle
                                      : 'Belum ada materi aktif'}
                                  </span>
                                  {' · '}
                                  <span
                                    className={
                                      rombel.isPublished
                                        ? 'font-semibold text-[#0D9488]'
                                        : 'font-semibold text-[#B45309]'
                                    }
                                  >
                                    {rombel.isPublished
                                      ? 'Sudah Terbit di Mode Siswa'
                                      : 'Draf Kelas (Belum Terbit)'}
                                  </span>
                                </p>
                                <p className="mt-0.5 text-[11px] font-medium text-[#0D9488] tabular-nums">
                                  Jam terbit materi: {formatMaterialDateTime(rombel.materialUpdatedAtMs)}
                                </p>
                              </div>

                              {canManage && (
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={rombelBusy}
                                    onClick={() =>
                                      editingRombelId === rombel.id
                                        ? setEditingRombelId(null)
                                        : handleStartEditRombel(rombel)
                                    }
                                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                                      editingRombelId === rombel.id
                                        ? 'border-[#1B4D8E] bg-[#E0F2FE] text-[#1B4D8E]'
                                        : 'border-[#CFE2F3] bg-white text-[#1B4D8E] hover:bg-[#E0F2FE]/40'
                                    }`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>
                                      {editingRombelId === rombel.id
                                        ? 'Tutup Edit'
                                        : 'Edit Kelas'}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={rombelBusy}
                                    onClick={() =>
                                      void handleSyncMaterialToRombel(rombel)
                                    }
                                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#0D9488] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA] disabled:opacity-50 cursor-pointer"
                                  >
                                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span className="sm:hidden">Terapkan Materi</span>
                                    <span className="hidden sm:inline">
                                      Terapkan Materi Aktif ke Kelas Ini
                                    </span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {canManage && editingRombelId === rombel.id && (
                              <form
                                onSubmit={(e) => void handleSaveRombelEdit(e, rombel)}
                                className="space-y-3 rounded-xl border border-[#BAE6FD] bg-white p-3.5"
                              >
                                <p className="text-xs font-bold text-[#1B4D8E]">
                                  Edit Data Kelas / Rombel
                                </p>
                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                  <div className="sm:col-span-2">
                                    <label
                                      htmlFor={`edit-rombel-school-${rombel.id}`}
                                      className="block text-[11px] font-medium text-[#4B647D]"
                                    >
                                      Sekolah / Nama Sekolah
                                    </label>
                                    <input
                                      id={`edit-rombel-school-${rombel.id}`}
                                      type="text"
                                      maxLength={100}
                                      value={editRombelSchool}
                                      onChange={(e) => setEditRombelSchool(e.target.value)}
                                      placeholder="contoh: SDN 01 Nusantara"
                                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor={`edit-rombel-name-${rombel.id}`}
                                      className="block text-[11px] font-medium text-[#4B647D]"
                                    >
                                      Nama Kelas / Rombel
                                    </label>
                                    <input
                                      id={`edit-rombel-name-${rombel.id}`}
                                      type="text"
                                      required
                                      value={editRombelName}
                                      onChange={(e) => setEditRombelName(e.target.value)}
                                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor={`edit-rombel-teacher-${rombel.id}`}
                                      className="block text-[11px] font-medium text-[#4B647D]"
                                    >
                                      Nama Guru Pengampu
                                    </label>
                                    <input
                                      id={`edit-rombel-teacher-${rombel.id}`}
                                      type="text"
                                      required
                                      value={editRombelTeacher}
                                      onChange={(e) => setEditRombelTeacher(e.target.value)}
                                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor={`edit-rombel-grade-${rombel.id}`}
                                      className="block text-[11px] font-medium text-[#4B647D]"
                                    >
                                      Tingkat SD
                                    </label>
                                    <select
                                      id={`edit-rombel-grade-${rombel.id}`}
                                      value={editRombelGrade}
                                      onChange={(e) => setEditRombelGrade(e.target.value)}
                                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                                    >
                                      {!KURIKULUM_MERDEKA_SD_GRADES.includes(
                                        editRombelGrade
                                      ) &&
                                        editRombelGrade && (
                                          <option value={editRombelGrade}>
                                            {editRombelGrade}
                                          </option>
                                        )}
                                      {KURIKULUM_MERDEKA_SD_GRADES.map((grade) => (
                                        <option key={grade} value={grade}>
                                          {grade}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label
                                      htmlFor={`edit-rombel-subject-${rombel.id}`}
                                      className="block text-[11px] font-medium text-[#4B647D]"
                                    >
                                      Mata Pelajaran SD
                                    </label>
                                    <select
                                      id={`edit-rombel-subject-${rombel.id}`}
                                      value={editRombelSubject}
                                      onChange={(e) => setEditRombelSubject(e.target.value)}
                                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                                    >
                                      {!KURIKULUM_MERDEKA_SD_SUBJECTS.some(
                                        (s) => s.name === editRombelSubject
                                      ) &&
                                        editRombelSubject && (
                                          <option value={editRombelSubject}>
                                            {editRombelSubject}
                                          </option>
                                        )}
                                      {KURIKULUM_MERDEKA_SD_SUBJECTS.map((subj) => (
                                        <option key={subj.name} value={subj.name}>
                                          {subj.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingRombelId(null)}
                                    className="rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-medium text-[#4B647D] cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={rombelBusy}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4D8E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163E73] disabled:opacity-50 cursor-pointer"
                                  >
                                    {rombelBusy && (
                                      <Loader2
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span>Simpan Perubahan Kelas</span>
                                  </button>
                                </div>
                              </form>
                            )}

                            {!canManage && (
                              <p className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-xs text-[#92400E]">
                                Rombel ini dikelola oleh {rombel.teacherName}. Anda hanya
                                dapat mengubah rombel yang sesuai dengan kelas Anda.
                              </p>
                            )}

                            {/* Riwayat Materi Kelas (0–2 Hari Ini, 2–3 Terdahulu, >3 Terhapus Otomatis) */}
                            {(() => {
                              const visibleHistoryMaterials = rombel.materials.filter(
                                (mat) => !isMaterialPermanentlyExpired(mat.createdAtMs)
                              );
                              return (
                            <div className="rounded-xl border border-[#DCEAF6] bg-white p-3.5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  <Calendar
                                    className="h-3.5 w-3.5 text-[#1B4D8E]"
                                    aria-hidden="true"
                                  />
                                  <h5 className="text-xs font-bold text-[#0F2942]">
                                    Riwayat Materi Kelas ({visibleHistoryMaterials.length})
                                  </h5>
                                </div>
                                <span className="text-[11px] text-[#4B647D]">
                                  0–2 hari Hari Ini · 2–3 hari Terdahulu · &gt; 3 hari Terhapus
                                </span>
                              </div>

                              {visibleHistoryMaterials.length === 0 ? (
                                <p className="rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-3 text-center text-xs text-[#4B647D]">
                                  Belum ada riwayat materi aktif di kelas ini. Klik &quot;Terapkan Materi&quot; untuk menambahkan materi baru.
                                </p>
                              ) : (
                                <ul className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                                  {visibleHistoryMaterials.map((mat) => {
                                    const isOld =
                                      getMaterialLifecycleStage(mat.createdAtMs) ===
                                      'terdahulu';
                                    const isConfirmingMatDelete =
                                      confirmDeleteMaterialId === mat.id;
                                    return (
                                      <li
                                        key={mat.id}
                                        className="flex flex-col gap-2 rounded-xl border border-[#E5EFF8] bg-[#F8FBFE] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                                      >
                                        <div className="min-w-0 space-y-0.5">
                                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                            <span className="text-xs font-bold text-[#0F2942] break-words">
                                              {mat.title}
                                            </span>
                                            <span
                                              className="text-[#94A3B8]"
                                              aria-hidden="true"
                                            >
                                              ·
                                            </span>
                                            <span
                                              className={`text-[11px] font-semibold ${
                                                isOld
                                                  ? 'text-[#B45309]'
                                                  : 'text-[#0D9488]'
                                              }`}
                                            >
                                              {isOld ? 'Terdahulu' : 'Hari Ini'}
                                            </span>
                                          </div>
                                          <p className="text-[11px] text-[#4B647D] tabular-nums break-words">
                                            {mat.subject} ·{' '}
                                            {formatMaterialDateTime(mat.createdAtMs)} ·
                                            Oleh: {mat.authorName}
                                          </p>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleUseRombelMaterialInEditor(rombel, mat)
                                            }
                                            className="min-h-[32px] rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer"
                                          >
                                            Pakai ke Editor
                                          </button>

                                          {canManage &&
                                            (isConfirmingMatDelete ? (
                                              <div className="flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  disabled={rombelBusy}
                                                  onClick={() =>
                                                    void handleDeleteRombelMaterial(
                                                      rombel,
                                                      mat
                                                    )
                                                  }
                                                  className="min-h-[32px] rounded-lg bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
                                                >
                                                  Ya, Hapus
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setConfirmDeleteMaterialId(null)
                                                  }
                                                  className="min-h-[32px] rounded-lg border border-[#CFE2F3] bg-white px-2 py-1 text-[11px] text-[#4B647D] cursor-pointer"
                                                >
                                                  Batal
                                                </button>
                                              </div>
                                            ) : (
                                              <button
                                                type="button"
                                                disabled={rombelBusy}
                                                onClick={() =>
                                                  setConfirmDeleteMaterialId(mat.id)
                                                }
                                                aria-label={`Hapus materi ${mat.title}`}
                                                title="Hapus materi yang sudah tidak digunakan"
                                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#FECACA] bg-white px-2 py-1 text-[11px] font-medium text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-50 cursor-pointer"
                                              >
                                                <Trash2
                                                  className="h-3.5 w-3.5"
                                                  aria-hidden="true"
                                                />
                                                <span>Hapus</span>
                                              </button>
                                            ))}
                                        </div>
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </div>
                              );
                            })()}

                            {canManage && (
                              <div className="space-y-3">
                                <div className="space-y-1">
                                  <p className="text-xs font-semibold text-[#0F2942]">
                                    Daftarkan Nama Siswa Resmi (Whitelist) di {rombel.name}
                                  </p>
                                  <p className="text-[11px] text-[#4B647D]">
                                    Ambil langsung dari <strong>Data Siswa</strong> (menu Input Siswa) atau ketik manual di bawah ini.
                                  </p>
                                </div>

                                <RombelMasterStudentPicker
                                  rombel={rombel}
                                  masterStudents={masterStudents}
                                  isLoadingMaster={loadingMasterStudents}
                                  rombelBusy={rombelBusy}
                                  onAddSelectedNames={(names) =>
                                    handleAddMasterStudentsToRombel(rombel, names)
                                  }
                                  onOpenMasterInput={handleOpenMasterStudentPanel}
                                />

                                <form
                                  onSubmit={(e) =>
                                    void handleAddStudentsToRombel(e, rombel)
                                  }
                                  className="space-y-2 rounded-xl border border-[#D8E6F3] bg-white p-3"
                                >
                                  <label
                                    htmlFor={`rombel-student-names-${rombel.id}`}
                                    className="block text-xs font-semibold text-[#0F2942]"
                                  >
                                    Input Manual Nama Siswa
                                  </label>
                                  <p className="text-[11px] text-[#4B647D]">
                                    Ketik satu nama atau beberapa nama sekaligus dipisahkan
                                    koma atau baris baru.
                                  </p>
                                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                                    <textarea
                                      id={`rombel-student-names-${rombel.id}`}
                                      rows={2}
                                      value={studentNamesInput}
                                      onChange={(e) =>
                                        setStudentNamesInput(e.target.value)
                                      }
                                      placeholder="Contoh: Raka Pratama, Sinta Wulandari, Budi Santoso"
                                      className="flex-1 rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                    />
                                    <button
                                      type="submit"
                                      disabled={rombelBusy}
                                      className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer transition-colors"
                                    >
                                      <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Daftarkan Siswa</span>
                                    </button>
                                  </div>
                                </form>
                              </div>
                            )}

                            {/* Daftar Siswa Terdaftar */}
                            <div>
                              <h5 className="text-xs font-bold text-[#0F2942]">
                                Daftar Siswa Resmi / Whitelist ({rombel.students.length})
                              </h5>
                              {rombel.students.length === 0 ? (
                                <p className="mt-2 rounded-xl border border-dashed border-[#BFD7ED] bg-white p-3.5 text-center text-xs text-[#4B647D]">
                                  Belum ada siswa terdaftar di {rombel.name}. Tambahkan nama
                                  siswa di atas agar siswa lolos validasi kelas.
                                </p>
                              ) : (
                                <ul className="mt-2 grid max-h-48 grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
                                  {rombel.students.map((stu, idx) => (
                                    <li
                                      key={stu.id}
                                      className="flex items-center justify-between gap-2 rounded-xl border border-[#D8E6F3] bg-white px-3 py-2 text-xs"
                                    >
                                      <span className="truncate font-medium text-[#0F2942]">
                                        <span className="mr-1.5 font-mono text-[11px] text-[#4B647D] tabular-nums">
                                          {idx + 1}.
                                        </span>
                                        {stu.studentName}
                                      </span>
                                      {canManage && (
                                        <button
                                          type="button"
                                          disabled={rombelBusy}
                                          onClick={() =>
                                            void handleDeleteStudent(
                                              rombel,
                                              stu.id,
                                              stu.studentName
                                            )
                                          }
                                          aria-label={`Hapus ${stu.studentName}`}
                                          className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer shrink-0"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>

                            {/* Terbitkan Materi & Kelas ke Mode Siswa tanpa harus menunggu kuis */}
                            {canManage && (() => {
                              const isPublishedWithEdits =
                                rombel.isPublished &&
                                editedPublishedRombelIds.includes(rombel.id);
                              const isPublishedAndLocked =
                                rombel.isPublished && !isPublishedWithEdits;
                              return (
                              <div className="flex flex-col gap-3 rounded-xl border border-[#BCE3E0] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0 space-y-0.5">
                                  <p className="text-xs font-bold text-[#0F2942]">
                                    Publikasikan Materi &amp; Kelas ke Mode Siswa
                                  </p>
                                  <p className="text-[11px] text-[#4B647D] break-words">
                                    {rombel.materials.length === 0
                                      ? 'Terapkan minimal 1 materi dari Sumber Materi untuk menerbitkan kelas ini.'
                                      : rombel.students.length === 0
                                      ? 'Tambahkan minimal 1 nama siswa resmi di atas untuk menerbitkan kelas ini ke Mode Siswa.'
                                      : isPublishedWithEdits
                                      ? `Ada perubahan elemen kelas atau materi pada ${rombel.name}. Klik "Terbitkan Pembaruan ke Kelas" untuk memperbarui tampilan siswa tanpa dobel materi.`
                                      : isPublishedAndLocked
                                      ? `Kelas ${rombel.name} dan materi "${rombel.materialTitle}" sudah diterbitkan 1 kali di Mode Siswa. Edit kelas atau materi terlebih dahulu bila ingin menerbitkan pembaruan.`
                                      : `Daftar siswa resmi siap (${rombel.students.length} siswa). Langsung terbitkan materi "${rombel.materialTitle}" ke kelas tanpa harus membuat kuis.`}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  {rombel.isPublished && (
                                    <button
                                      type="button"
                                      disabled={rombelBusy}
                                      onClick={() =>
                                        void handleTogglePublishRombel(rombel, false)
                                      }
                                      className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-1.5 text-xs font-semibold text-[#4B647D] hover:bg-white hover:text-[#0F2942] disabled:opacity-50 cursor-pointer"
                                    >
                                      Jadikan Draf
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={
                                      rombelBusy ||
                                      rombel.students.length === 0 ||
                                      rombel.materials.length === 0 ||
                                      isPublishedAndLocked
                                    }
                                    onClick={() =>
                                      void handleTogglePublishRombel(rombel, true)
                                    }
                                    className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed transition-colors ${
                                      isPublishedAndLocked
                                        ? 'bg-[#94A3B8] opacity-80'
                                        : isPublishedWithEdits
                                        ? 'bg-[#1B4D8E] hover:bg-[#163E73] disabled:opacity-50 cursor-pointer'
                                        : 'bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer'
                                    }`}
                                  >
                                    {isPublishedAndLocked ? (
                                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                    <span>
                                      {isPublishedAndLocked
                                        ? 'Sudah Diterbitkan'
                                        : isPublishedWithEdits
                                        ? 'Terbitkan Pembaruan ke Kelas'
                                        : 'Terbitkan ke Kelas'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                              );
                            })()}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          );
        })()}

        {/* Tab 4: Miskonsepsi Pertanyaan Siswa (Hanya Pertanyaan Siswa per Materi Terbit + Unduh PDF) */}
        {activeTab === 'miskonsepsi' && (() => {
          const studentQuestionLogs = rombelLogs.filter(
            (log) => log.source === 'Sesi Siswa'
          );
          const materialCountMap = new Map<string, number>();
          for (const log of studentQuestionLogs) {
            const label = extractMaterialLabelFromLog(log);
            materialCountMap.set(label, (materialCountMap.get(label) || 0) + 1);
          }
          const materialOptions = Array.from(materialCountMap.entries()).map(
            ([label, count]) => ({ label, count })
          );
          const effectiveSelectedMaterial =
            selectedQuestionMaterial !== 'ALL' &&
            materialCountMap.has(selectedQuestionMaterial)
              ? selectedQuestionMaterial
              : 'ALL';
          const filteredStudentQuestions =
            effectiveSelectedMaterial === 'ALL'
              ? studentQuestionLogs
              : studentQuestionLogs.filter(
                  (log) => extractMaterialLabelFromLog(log) === effectiveSelectedMaterial
                );

          return (
            <div className="p-3.5 sm:p-5 space-y-4 sm:space-y-5">
              {/* Filter Kelas Guru */}
              <div className="flex flex-col gap-3 rounded-xl border border-[#BAE6FD] bg-[#F0F7FC] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[#1B4D8E]">
                    Kelas &amp; Pertanyaan Siswa
                  </p>
                  {activeAnalysisRombel ? (
                    <p className="text-xs text-[#4B647D]">
                      Menampilkan pertanyaan siswa kelas{' '}
                      <strong className="text-[#0F2942]">
                        {activeAnalysisRombel.name}
                      </strong>{' '}
                      untuk dibahas bersama · Guru: {activeAnalysisRombel.teacherName}
                    </p>
                  ) : (
                    <p className="text-xs text-[#92400E]">
                      Belum ada kelas terdaftar untuk akun Anda. Buat kelas terlebih dahulu di menu 2. Buat Kelas.
                    </p>
                  )}
                </div>

                {visibleRombels.length > 0 && (
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center shrink-0">
                    {visibleRombels.length === 1 && activeAnalysisRombel ? (
                      <span className="inline-flex min-h-[40px] items-center rounded-lg border border-[#BAE6FD] bg-white px-3 py-1.5 text-xs font-bold text-[#0F2942]">
                        {activeAnalysisRombel.name}
                      </span>
                    ) : (
                      <select
                        aria-label="Pilih kelas untuk melihat pertanyaan siswa"
                        value={activeAnalysisRombel?.id || ''}
                        onChange={(e) => setSelectedAnalysisRombelId(e.target.value)}
                        className="w-full sm:w-auto min-h-[42px] rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] focus:border-[#B45309] focus:outline-none"
                      >
                        {visibleRombels.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({r.teacherName})
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      disabled={loadingRombelLogs || !activeAnalysisRombel}
                      onClick={() => void fetchAnalysisRombelLogs(activeAnalysisRombel)}
                      className="min-h-[42px] w-full sm:w-auto rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 disabled:opacity-50 cursor-pointer"
                    >
                      {loadingRombelLogs ? 'Memuat...' : 'Muat Ulang'}
                    </button>
                  </div>
                )}
              </div>

              {/* Filter Materi Terbit yang Memiliki Pertanyaan Siswa */}
              {materialOptions.length > 0 && (
                <div className="space-y-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/65 p-3.5">
                  <p className="text-xs font-bold text-[#92400E]">
                    Pilih Materi yang Ada Pertanyaan Siswa ({materialOptions.length} materi)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedQuestionMaterial('ALL')}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        effectiveSelectedMaterial === 'ALL'
                          ? 'border-[#B45309] bg-[#B45309] text-white'
                          : 'border-[#FDE68A] bg-white text-[#92400E] hover:bg-[#FEF3C7]'
                      }`}
                    >
                      <span>Semua Materi</span>
                      <span className="tabular-nums">({studentQuestionLogs.length})</span>
                    </button>

                    {materialOptions.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setSelectedQuestionMaterial(opt.label)}
                        className={`inline-flex min-h-[36px] max-w-full items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          effectiveSelectedMaterial === opt.label
                            ? 'border-[#B45309] bg-[#B45309] text-white'
                            : 'border-[#FDE68A] bg-white text-[#92400E] hover:bg-[#FEF3C7]'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        <span className="shrink-0 tabular-nums">({opt.count})</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0F2942]">
                    Pertanyaan Siswa untuk Dibahas di Kelas{' '}
                    {activeAnalysisRombel ? `${activeAnalysisRombel.name} ` : ''}
                    ({filteredStudentQuestions.length})
                  </h3>
                  <p className="text-xs text-[#4B647D]">
                    {effectiveSelectedMaterial === 'ALL'
                      ? 'Menampilkan seluruh pertanyaan siswa dari materi yang sudah diterbitkan.'
                      : `Menampilkan pertanyaan khusus materi: ${effectiveSelectedMaterial}`}
                  </p>
                </div>
              </div>

              {rombelLogsError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]"
                >
                  {rombelLogsError}
                </div>
              )}

              {loadingRombelLogs ? (
                <div className="flex items-center gap-2 rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] p-4 text-xs text-[#4B647D]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#1B4D8E]" aria-hidden="true" />
                  <span>Memuat pertanyaan siswa {activeAnalysisRombel?.name || ''}...</span>
                </div>
              ) : filteredStudentQuestions.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#BFD7ED] bg-[#F8FBFE] p-5 text-center text-xs text-[#4B647D]">
                  {activeAnalysisRombel
                    ? `Belum ada pertanyaan siswa yang dikirim untuk ${activeAnalysisRombel.name}. Pertanyaan yang dikirim siswa dari menu Tanya Co-Pilot · Kirim ke Guru akan otomatis muncul di sini.`
                    : 'Belum ada kelas yang dipilih untuk melihat pertanyaan siswa.'}
                </p>
              ) : (
                <ul className="max-h-96 overflow-y-auto divide-y divide-[#E5EFF8] rounded-xl border border-[#D8E6F3] bg-[#F8FBFE]">
                  {filteredStudentQuestions.map((log, idx) => {
                    const matLabel = extractMaterialLabelFromLog(log);
                    return (
                      <li key={log.id} className="flex items-start justify-between gap-3 p-3.5">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-mono text-[11px] font-bold text-[#1B4D8E] tabular-nums">
                              #{idx + 1}
                            </span>
                            <span className="font-bold text-[#0F2942]">{log.studentName}</span>
                            {log.rombelName ? (
                              <span className="font-semibold text-[#0D9488]">
                                ({log.rombelName})
                              </span>
                            ) : null}
                            <span className="text-[#64748B]">· {log.recordedAt}</span>
                          </div>
                          <p className="text-[11px] font-semibold text-[#B45309]">
                            Materi: {matLabel}
                          </p>
                          <p className="text-xs sm:text-sm leading-relaxed text-[#1E3A5F] break-words">
                            {log.question}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRombelLog(log.id)}
                          title="Hapus pertanyaan"
                          aria-label={`Hapus pertanyaan dari ${log.studentName}`}
                          className="rounded-lg p-1.5 text-[#64748B] hover:bg-white hover:text-[#DC2626] cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })()}

        {/* Tab 3: Buat Kuis Baru (susun soal, draf belum terbit, hingga penerbitan ke kelas) */}
        {activeTab === 'kuis' && (
          <QuizTokenManager
            materi={
              materi.content.trim().length >= 10 || materi.attachment
                ? materi
                : lastAppliedMateri || materi
            }
            activeUserUid={activeUserUid}
            activeTeacherName={activeTeacherName}
            isInisiator={isInisiator}
            visibleRombels={visibleRombels}
            viewScope="create"
            pendingEditQuiz={pendingEditQuiz}
            onConsumePendingEditQuiz={() => setPendingEditQuiz(null)}
            onGoToArchive={() => {
              setArchiveSection('kuis');
              handleSelectMenu('arsip');
            }}
          />
        )}

        {/* Tab 5: Arsip -> Kuis & Nilai (Bank Soal Terbit, Daftar Kuis per Kelas, dan Rekap Nilai) */}
        {activeTab === 'arsip' && archiveSection === 'kuis' && (
          <QuizTokenManager
            materi={
              materi.content.trim().length >= 10 || materi.attachment
                ? materi
                : lastAppliedMateri || materi
            }
            activeUserUid={activeUserUid}
            activeTeacherName={activeTeacherName}
            isInisiator={isInisiator}
            visibleRombels={visibleRombels}
            viewScope="archive"
            onRequestEditQuiz={(quiz) => {
              setPendingEditQuiz(quiz);
              handleSelectMenu('kuis');
            }}
            onGoToCreateQuiz={() => handleSelectMenu('kuis')}
          />
        )}

        {/* Tab 6: Kelola Simulasi & TKA (Hanya Guru Kelas 6 Terdaftar & Inisiator) */}
        {activeTab === 'simulasi_tka' && canManageTkaGrade6 && (
          <div className="p-3.5 sm:p-5">
            <TeacherSimulasiTkaPanel
              activeUserUid={activeUserUid}
              activeTeacherName={activeTeacherName}
              assignedSchoolName={assignedSchoolName}
              isInisiator={isInisiator}
              teacherRecord={teacherRecord}
            />
          </div>
        )}
          </div>
        </section>
      )}
    </div>
  );
}
