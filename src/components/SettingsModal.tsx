import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Building2,
  CheckCircle2,
  Loader2,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Settings,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  addTeacherAccess,
  BOOTSTRAPPED_INISIATOR_EMAIL,
  ensureRombelForTeacherAccess,
  getTeacherRoleLabel,
  isAllClassesSubjectRole,
  listRombelSummariesOnly,
  listTeacherAccessRecords,
  removeTeacherAccess,
  signInWithGoogle,
  signOutAccount,
  syncRombelFromTeacherEdit,
  toggleTeacherAccessActive,
  updateTeacherAccess,
} from '../services/accessService';
import type {
  MateriGuru,
  TeacherAccessRecord,
  TeacherRole,
} from '../types/kelasSaku';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  authReady: boolean;
  isAuthorizedTeacher: boolean;
  isInisiator: boolean;
  defaultMateri: MateriGuru;
  onRefreshRole: () => Promise<void>;
  onRombelsChanged?: () => Promise<void>;
}

interface TeacherDraftRow {
  rowId: string;
  email: string;
  displayName: string;
  classLevel: string;
  rombelName: string;
  role: TeacherRole;
}

function createEmptyTeacherRow(): TeacherDraftRow {
  return {
    rowId: `trow-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    email: '',
    displayName: '',
    classLevel: '',
    rombelName: '',
    role: 'guru',
  };
}

function normalizeGradeCore(raw: string): string {
  return raw.trim().replace(/^kelas\s+/i, '').trim();
}

function buildTeacherClassValue(
  classLevel: string,
  rombelName: string,
  role: TeacherRole
): string {
  const cleanKelas = classLevel.trim();
  const cleanRombel = rombelName.trim();

  if (role === 'inisiator') {
    return (cleanKelas || 'Inisiator Sekolah').slice(0, 80);
  }
  if (role === 'guru_pabp') {
    return 'Semua Kelas 1–6 (PABP)';
  }
  if (role === 'guru_pjok') {
    return 'Semua Kelas 1–6 (PJOK)';
  }

  if (cleanRombel) {
    if (
      cleanKelas &&
      normalizeGradeCore(cleanRombel).toLowerCase() ===
        normalizeGradeCore(cleanKelas).toLowerCase()
    ) {
      return /^kelas\b/i.test(cleanKelas)
        ? cleanKelas.slice(0, 80)
        : `Kelas ${cleanKelas}`.slice(0, 80);
    }
    if (/^[a-zA-Z]{1,3}$/.test(cleanRombel) && cleanKelas) {
      const core = normalizeGradeCore(cleanKelas);
      if (core) {
        return `${core} ${cleanRombel.toUpperCase()}`.slice(0, 80);
      }
    }
    if (cleanRombel.length === 1 && cleanKelas) {
      const core = normalizeGradeCore(cleanKelas);
      if (core) {
        return `${core} ${cleanRombel}`.slice(0, 80);
      }
    }
    return cleanRombel.slice(0, 80);
  }

  if (!cleanKelas) return '';
  if (/^kelas\b/i.test(cleanKelas)) {
    return cleanKelas.slice(0, 80);
  }
  return `Kelas ${cleanKelas}`.slice(0, 80);
}

function parseTeacherClassFields(
  schoolClass: string,
  role: TeacherRole
): { classLevel: string; rombelName: string } {
  const clean = (schoolClass || '').trim();
  if (role === 'inisiator') {
    return { classLevel: clean || 'Inisiator Sekolah', rombelName: '' };
  }
  if (role === 'guru_pabp') {
    return { classLevel: 'Semua Kelas 1–6 (PABP)', rombelName: '' };
  }
  if (role === 'guru_pjok') {
    return { classLevel: 'Semua Kelas 1–6 (PJOK)', rombelName: '' };
  }
  if (!clean) {
    return { classLevel: '', rombelName: '' };
  }

  const onlyClassMatch = clean.match(
    /^kelas\s+([1-6]|vi|iv|v|iii|ii|i)(?:\s+sd)?$/i
  );
  if (onlyClassMatch) {
    return {
      classLevel: onlyClassMatch[1].toUpperCase(),
      rombelName: '',
    };
  }

  const withRombelMatch = clean.match(
    /^(?:kelas\s+)?([1-6]|vi|iv|v|iii|ii|i)\s*[-./ ]?\s*([a-z0-9]{1,8})(?:\s+sd)?$/i
  );
  if (withRombelMatch) {
    return {
      classLevel: withRombelMatch[1].toUpperCase(),
      rombelName: clean,
    };
  }

  return { classLevel: clean, rombelName: clean };
}

export function SettingsModal({
  isOpen,
  onClose,
  user,
  authReady,
  isAuthorizedTeacher,
  isInisiator,
  defaultMateri,
  onRefreshRole,
  onRombelsChanged,
}: SettingsModalProps) {
  const [records, setRecords] = useState<TeacherAccessRecord[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Add school + teachers form state
  const [schoolName, setSchoolName] = useState('');
  const [teacherRows, setTeacherRows] = useState<TeacherDraftRow[]>(() => [
    createEmptyTeacherRow(),
  ]);

  // Inline edit teacher state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSchoolName, setEditSchoolName] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editClassLevel, setEditClassLevel] = useState('');
  const [editRombelName, setEditRombelName] = useState('');
  const [editRole, setEditRole] = useState<TeacherRole>('guru');
  const [editBusy, setEditBusy] = useState(false);

  const schoolInputRef = useRef<HTMLInputElement>(null);

  const loadList = async () => {
    if (!isInisiator) return;
    setIsLoadingList(true);
    setStatusError(null);
    try {
      const list = await listTeacherAccessRecords();
      setRecords(list);
    } catch {
      setStatusError('Gagal memuat daftar akses guru dari Firestore.');
    } finally {
      setIsLoadingList(false);
    }
  };

  useEffect(() => {
    if (isOpen && isInisiator) {
      void loadList();
    }
  }, [isOpen, isInisiator]);

  const existingSchoolNames = useMemo(() => {
    const seen = new Map<string, string>();
    for (const rec of records) {
      const clean = (rec.schoolName || '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, clean);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'id'));
  }, [records]);

  const groupedRecords = useMemo(() => {
    const groups = new Map<string, { schoolLabel: string; items: TeacherAccessRecord[] }>();
    for (const rec of records) {
      const cleanSchool = (rec.schoolName || '').trim();
      const label = cleanSchool || 'Sekolah Belum Diatur';
      const key = cleanSchool ? cleanSchool.toLowerCase() : '__unassigned__';
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(rec);
      } else {
        groups.set(key, { schoolLabel: label, items: [rec] });
      }
    }
    return Array.from(groups.values()).sort((a, b) => {
      if (a.schoolLabel === 'Sekolah Belum Diatur') return 1;
      if (b.schoolLabel === 'Sekolah Belum Diatur') return -1;
      return a.schoolLabel.localeCompare(b.schoolLabel, 'id');
    });
  }, [records]);

  if (!isOpen) return null;

  const handleSignIn = async () => {
    setAuthBusy(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      await signInWithGoogle();
      await onRefreshRole();
    } catch {
      setStatusError(
        'Gagal masuk dengan akun Google. Pastikan jendela pop-up tidak diblokir browser.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      await signOutAccount();
      setRecords([]);
      await onRefreshRole();
    } catch {
      setStatusError('Gagal keluar dari akun.');
    } finally {
      setAuthBusy(false);
    }
  };

  const updateTeacherRow = (
    rowId: string,
    patch: Partial<Omit<TeacherDraftRow, 'rowId'>>
  ) => {
    setTeacherRows((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row))
    );
  };

  const handleAddTeacherRow = () => {
    setTeacherRows((prev) => [...prev, createEmptyTeacherRow()]);
  };

  const handleRemoveTeacherRow = (rowId: string) => {
    setTeacherRows((prev) =>
      prev.length <= 1 ? prev : prev.filter((row) => row.rowId !== rowId)
    );
  };

  const handleAddTeacher = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !user.email || !isInisiator) return;

    const cleanSchool = schoolName.trim();
    if (cleanSchool.length < 2) {
      setStatusError(
        'Isi Sekolah / Nama Sekolah terlebih dahulu (minimal 2 karakter, misal: SDN 01 Nusantara).'
      );
      return;
    }

    const preparedRows: {
      email: string;
      displayName: string;
      schoolClass: string;
      role: TeacherRole;
    }[] = [];

    for (let i = 0; i < teacherRows.length; i++) {
      const row = teacherRows[i];
      const cleanEmail = row.email.trim().toLowerCase();
      const cleanName = row.displayName.trim();
      const cleanKelas = row.classLevel.trim();

      if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
        setStatusError(
          `Baris guru #${i + 1}: isi alamat email Google guru yang valid.`
        );
        return;
      }
      if (cleanName.length < 2) {
        setStatusError(
          `Baris guru #${i + 1}: isi nama lengkap guru (minimal 2 karakter).`
        );
        return;
      }
      if (row.role === 'guru' && cleanKelas.length < 1) {
        setStatusError(
          `Baris guru #${i + 1}: isi kolom Kelas (contoh: 6). Kolom Rombel tidak wajib diisi jika hanya ada 1 kelas.`
        );
        return;
      }

      const cleanClass = buildTeacherClassValue(
        row.classLevel,
        row.rombelName,
        row.role
      );
      if (cleanClass.length < 2) {
        setStatusError(
          `Baris guru #${i + 1}: isi kelas atau jabatan minimal 2 karakter.`
        );
        return;
      }

      preparedRows.push({
        email: cleanEmail,
        displayName: cleanName,
        schoolClass: cleanClass,
        role: row.role,
      });
    }

    setSubmitBusy(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      const existingEmailSet = new Set(records.map((r) => r.id.toLowerCase()));
      const hasGuruRow = preparedRows.some((item) => item.role === 'guru');
      const preloadedSummaries = hasGuruRow
        ? await listRombelSummariesOnly()
        : undefined;

      const savedRecords = await Promise.all(
        preparedRows.map(async (item) => {
          const savedRec = await addTeacherAccess({
            email: item.email,
            displayName: item.displayName,
            schoolName: cleanSchool,
            schoolClass: item.schoolClass,
            role: item.role,
            addedByUid: user.uid,
            addedByEmail: user.email!,
            knownExisting: existingEmailSet.has(item.email),
          });

          if (item.role === 'guru') {
            await ensureRombelForTeacherAccess({
              name: item.schoolClass,
              schoolName: cleanSchool,
              teacherName: item.displayName,
              ownerUid: user.uid,
              defaultMateri,
              preloadedSummaries,
            });
          }

          return savedRec;
        })
      );

      setRecords((prev) => {
        const byId = new Map(prev.map((rec) => [rec.id, rec]));
        for (const rec of savedRecords) {
          byId.set(rec.id, rec);
        }
        const newIds = new Set(savedRecords.map((r) => r.id));
        const untouched = prev.filter((r) => !newIds.has(r.id));
        return [...savedRecords, ...untouched];
      });

      setSchoolName('');
      setTeacherRows([createEmptyTeacherRow()]);
      setStatusNotice(
        preparedRows.length === 1
          ? `${preparedRows[0].displayName} (${cleanSchool} · ${preparedRows[0].schoolClass}) berhasil disimpan.`
          : `${preparedRows.length} akun guru di ${cleanSchool} berhasil disimpan.`
      );

      if (hasGuruRow) {
        void onRombelsChanged?.();
      }
      const selfUpdated = preparedRows.some(
        (r) => r.email === user.email?.trim().toLowerCase()
      );
      if (selfUpdated) {
        void onRefreshRole();
      }
    } catch {
      setStatusError(
        'Tidak dapat menyimpan akses guru. Periksa format email atau izin Inisiator.'
      );
    } finally {
      setSubmitBusy(false);
    }
  };

  const handleToggleActive = async (rec: TeacherAccessRecord) => {
    setStatusError(null);
    const nextActive = !rec.active;
    setRecords((prev) =>
      prev.map((item) =>
        item.id === rec.id ? { ...item, active: nextActive } : item
      )
    );
    try {
      await toggleTeacherAccessActive(rec.id, nextActive);
      if (rec.id === user?.email?.trim().toLowerCase()) {
        void onRefreshRole();
      }
    } catch {
      setRecords((prev) =>
        prev.map((item) =>
          item.id === rec.id ? { ...item, active: rec.active } : item
        )
      );
      setStatusError('Gagal memperbarui status akses guru.');
    }
  };

  const handleDelete = async (rec: TeacherAccessRecord) => {
    setStatusError(null);
    const prevSnapshot = records;
    setRecords((prev) => prev.filter((item) => item.id !== rec.id));
    if (editingId === rec.id) {
      setEditingId(null);
    }
    try {
      await removeTeacherAccess(rec.id);
      if (rec.id === user?.email?.trim().toLowerCase()) {
        void onRefreshRole();
      }
    } catch {
      setRecords(prevSnapshot);
      setStatusError('Gagal menghapus akses guru.');
    }
  };

  const handleStartEdit = (rec: TeacherAccessRecord) => {
    const parsed = parseTeacherClassFields(rec.schoolClass, rec.role);
    setEditingId(rec.id);
    setEditSchoolName(rec.schoolName || '');
    setEditDisplayName(rec.displayName);
    setEditClassLevel(parsed.classLevel);
    setEditRombelName(parsed.rombelName);
    setEditRole(rec.role);
    setStatusError(null);
    setStatusNotice(null);
  };

  const handleSaveEdit = async (e: FormEvent, rec: TeacherAccessRecord) => {
    e.preventDefault();
    if (!user || !isInisiator) return;

    const cleanSchool = editSchoolName.trim();
    const cleanName = editDisplayName.trim();

    if (cleanSchool.length < 2) {
      setStatusError('Nama sekolah minimal 2 karakter.');
      return;
    }
    if (cleanName.length < 2) {
      setStatusError('Nama lengkap guru minimal 2 karakter.');
      return;
    }
    if (editRole === 'guru' && editClassLevel.trim().length < 1) {
      setStatusError(
        'Kolom Kelas wajib diisi (contoh: 6). Rombel boleh dikosongkan jika hanya 1 kelas.'
      );
      return;
    }

    const cleanClass = buildTeacherClassValue(
      editClassLevel,
      editRombelName,
      editRole
    );
    if (cleanClass.length < 2) {
      setStatusError('Kelas atau jabatan minimal 2 karakter.');
      return;
    }

    setEditBusy(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      await updateTeacherAccess({
        emailId: rec.id,
        displayName: cleanName,
        schoolName: cleanSchool,
        schoolClass: cleanClass,
        role: editRole,
      });

      if (editRole === 'guru') {
        await syncRombelFromTeacherEdit({
          previousClassName: rec.schoolClass,
          previousSchoolName: rec.schoolName || '',
          nextClassName: cleanClass,
          nextSchoolName: cleanSchool,
          teacherName: cleanName,
          ownerUid: user.uid,
          defaultMateri,
        });
        void onRombelsChanged?.();
      }

      setRecords((prev) =>
        prev.map((item) =>
          item.id === rec.id
            ? {
                ...item,
                displayName: cleanName,
                schoolName: cleanSchool,
                schoolClass: cleanClass,
                role: editRole,
              }
            : item
        )
      );

      setEditingId(null);
      setStatusNotice(
        `Data guru ${cleanName} (${cleanSchool} · ${cleanClass}) berhasil diperbarui.`
      );
      if (rec.id === user.email?.trim().toLowerCase()) {
        void onRefreshRole();
      }
    } catch {
      setStatusError('Gagal memperbarui data guru. Coba lagi.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleQuickFillSchool = (selectedSchool: string) => {
    setSchoolName(selectedSchool);
    schoolInputRef.current?.focus();
    schoolInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/45 p-3 sm:p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#CFE2F3] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#D8E6F3] bg-gradient-to-r from-[#EFF6FF] via-[#F8FBFE] to-[#F0FDFA] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#1B4D8E]">
              <Settings className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="settings-modal-title"
                className="font-display text-base sm:text-lg font-bold text-[#0F2942]"
              >
                Pengaturan Akses Guru &amp; Inisiator
              </h2>
              <p className="text-xs text-[#4B647D]">
                Daftarkan nama sekolah dan guru SD yang diizinkan membuka Mode Guru
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="rounded-xl p-2 text-[#4B647D] hover:bg-[#E0F2FE]/60 hover:text-[#0F2942] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Account Card */}
          <section className="rounded-2xl border border-[#CFE2F3] bg-[#F8FBFE] p-4">
            {!authReady ? (
              <div className="flex items-center gap-2 text-xs text-[#4B647D]">
                <Loader2 className="h-4 w-4 animate-spin text-[#1B4D8E]" aria-hidden="true" />
                <span>Memeriksa status masuk akun...</span>
              </div>
            ) : !user ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-display text-sm font-bold text-[#0F2942]">
                    Masuk sebagai Inisiator atau Guru SD
                  </p>
                  <p className="mt-0.5 text-xs text-[#4B647D]">
                    Gunakan akun Google untuk mengelola akses sekolah &amp; guru atau membuka Mode Guru.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleSignIn}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#1B4D8E] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#163E73] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {authBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Masuk dengan Google</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-display text-sm font-bold text-[#0F2942]">
                    {user.displayName || user.email}
                  </p>
                  <p className="mt-0.5 text-xs text-[#4B647D]">
                    {user.email} ·{' '}
                    <span className="font-semibold text-[#1B4D8E]">
                      {isInisiator
                        ? 'Peran: Inisiator'
                        : isAuthorizedTeacher
                        ? 'Peran: Guru SD Terdaftar'
                        : 'Belum memiliki akses guru'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleSignOut}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3.5 py-2 text-xs font-medium text-[#4B647D] hover:text-[#0F2942] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              </div>
            )}
          </section>

          {statusError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]"
            >
              {statusError}
            </div>
          )}

          {statusNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] px-4 py-3 text-xs font-medium text-[#0F766E]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0D9488]" aria-hidden="true" />
              <span>{statusNotice}</span>
            </div>
          )}

          {/* Non-initiator notice */}
          {user && !isInisiator && (
            <div className="flex items-start gap-3 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-xs text-[#92400E]">
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">Menu penambahan akses khusus Inisiator</p>
                <p className="mt-1 leading-relaxed">
                  {isAuthorizedTeacher
                    ? 'Akun Anda sudah terdaftar sebagai Guru SD dan dapat langsung menggunakan Mode Guru. Penambahan daftar guru baru hanya dapat dilakukan oleh Inisiator.'
                    : `Email ${user.email} belum terdaftar sebagai Guru SD. Hubungi Inisiator (${BOOTSTRAPPED_INISIATOR_EMAIL}) untuk menambahkan email Anda.`}
                </p>
              </div>
            </div>
          )}

          {user && isInisiator && (
            <>
              <section aria-label="Formulir tambah sekolah dan guru" className="space-y-3">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-[#1B4D8E]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-[#0F2942]">
                    Daftarkan Sekolah &amp; Nama Guru SD
                  </h3>
                </div>

                <form
                  onSubmit={handleAddTeacher}
                  className="space-y-4 rounded-2xl border border-[#CFE2F3] bg-[#F8FBFE] p-4"
                >
                  {/* Baris Input Sekolah / Nama Sekolah */}
                  <div className="space-y-2">
                    <label
                      htmlFor="teacher-school-name-input"
                      className="flex items-center gap-1.5 text-xs font-bold text-[#0F2942]"
                    >
                      <Building2 className="h-3.5 w-3.5 text-[#1B4D8E]" aria-hidden="true" />
                      <span>Sekolah / Nama Sekolah</span>
                    </label>
                    <input
                      ref={schoolInputRef}
                      id="teacher-school-name-input"
                      type="text"
                      required
                      maxLength={100}
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      placeholder="contoh: SDN 01 Nusantara"
                      className="w-full min-h-[42px] rounded-xl border border-[#CFE2F3] bg-white px-3.5 py-2 text-sm font-medium text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                    />

                    {existingSchoolNames.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] text-[#4B647D]">
                          Pilih sekolah terdaftar:
                        </span>
                        {existingSchoolNames.map((sName) => {
                          const isSelected =
                            schoolName.trim().toLowerCase() === sName.toLowerCase();
                          return (
                            <button
                              key={sName}
                              type="button"
                              onClick={() => setSchoolName(sName)}
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-[#1B4D8E] bg-[#1B4D8E] text-white'
                                  : 'border-[#CFE2F3] bg-white text-[#1B4D8E] hover:bg-[#E0F2FE]/60'
                              }`}
                            >
                              {sName}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Di Dalam Sekolah: Daftar Input Nama-Nama Guru */}
                  <div className="space-y-3 border-t border-[#D8E6F3] pt-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#0F2942]">
                          Nama-Nama Guru di Sekolah Ini ({teacherRows.length})
                        </p>
                        <p className="text-[11px] text-[#4B647D]">
                          Isi nama guru, email Google, Kelas (contoh: 6), dan Rombel (contoh: 6 A — opsional jika hanya 1 kelas).
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleAddTeacherRow}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tambah Baris Guru</span>
                      </button>
                    </div>

                    <div className="space-y-3">
                      {teacherRows.map((row, idx) => (
                        <div
                          key={row.rowId}
                          className="rounded-xl border border-[#DCEAF6] bg-white p-3.5 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#1B4D8E]">
                              Guru #{idx + 1}
                            </span>
                            {teacherRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveTeacherRow(row.rowId)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Hapus Baris</span>
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <div>
                              <label
                                htmlFor={`teacher-name-${row.rowId}`}
                                className="block text-[11px] font-medium text-[#4B647D]"
                              >
                                Nama Lengkap Guru
                              </label>
                              <input
                                id={`teacher-name-${row.rowId}`}
                                type="text"
                                required
                                value={row.displayName}
                                onChange={(e) =>
                                  updateTeacherRow(row.rowId, {
                                    displayName: e.target.value,
                                  })
                                }
                                placeholder="contoh: Ibu Sari Dewi"
                                className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`teacher-email-${row.rowId}`}
                                className="block text-[11px] font-medium text-[#4B647D]"
                              >
                                Email Akun Google Guru
                              </label>
                              <input
                                id={`teacher-email-${row.rowId}`}
                                type="email"
                                required
                                value={row.email}
                                onChange={(e) =>
                                  updateTeacherRow(row.rowId, {
                                    email: e.target.value,
                                  })
                                }
                                placeholder="contoh: ibu.sari@sdn.sch.id"
                                className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`teacher-role-${row.rowId}`}
                                className="block text-[11px] font-medium text-[#4B647D]"
                              >
                                Jenis Akun / Peran
                              </label>
                              <select
                                id={`teacher-role-${row.rowId}`}
                                value={row.role}
                                onChange={(e) => {
                                  const nextRole = e.target.value as TeacherRole;
                                  const patch: Partial<TeacherDraftRow> = {
                                    role: nextRole,
                                  };
                                  if (
                                    nextRole === 'inisiator' &&
                                    (!row.classLevel.trim() ||
                                      row.classLevel.startsWith('Semua Kelas'))
                                  ) {
                                    patch.classLevel = 'Inisiator Sekolah';
                                    patch.rombelName = '';
                                  } else if (nextRole === 'guru_pabp') {
                                    patch.classLevel = 'Semua Kelas 1–6 (PABP)';
                                    patch.rombelName = '';
                                  } else if (nextRole === 'guru_pjok') {
                                    patch.classLevel = 'Semua Kelas 1–6 (PJOK)';
                                    patch.rombelName = '';
                                  } else if (
                                    nextRole === 'guru' &&
                                    (row.classLevel.trim() === 'Inisiator Sekolah' ||
                                      row.classLevel.startsWith('Semua Kelas'))
                                  ) {
                                    patch.classLevel = '';
                                  }
                                  updateTeacherRow(row.rowId, patch);
                                }}
                                className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                              >
                                <option value="guru">Guru SD (Wali Kelas / 1 Rombel)</option>
                                <option value="guru_pabp">Guru PABP (Semua Kelas 1–6)</option>
                                <option value="guru_pjok">Guru PJOK (Semua Kelas 1–6)</option>
                                <option value="inisiator">Inisiator (Kelola Semua)</option>
                              </select>
                            </div>

                            {row.role === 'guru' ? (
                              <div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label
                                      htmlFor={`teacher-kelas-${row.rowId}`}
                                      className="block text-[11px] font-medium text-[#4B647D]"
                                    >
                                      Kelas
                                    </label>
                                    <input
                                      id={`teacher-kelas-${row.rowId}`}
                                      type="text"
                                      required
                                      maxLength={30}
                                      value={row.classLevel}
                                      onChange={(e) =>
                                        updateTeacherRow(row.rowId, {
                                          classLevel: e.target.value,
                                        })
                                      }
                                      placeholder="contoh: 6"
                                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                                    />
                                  </div>

                                  <div>
                                    <label
                                      htmlFor={`teacher-rombel-${row.rowId}`}
                                      className="block text-[11px] font-medium text-[#4B647D]"
                                    >
                                      Rombel (Opsional)
                                    </label>
                                    <input
                                      id={`teacher-rombel-${row.rowId}`}
                                      type="text"
                                      maxLength={40}
                                      value={row.rombelName}
                                      onChange={(e) =>
                                        updateTeacherRow(row.rowId, {
                                          rombelName: e.target.value,
                                        })
                                      }
                                      placeholder="contoh: 6 A"
                                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                                    />
                                  </div>
                                </div>
                                <p className="mt-1 text-[10px] leading-snug text-[#64748B]">
                                  Kosongkan Rombel jika di sekolah hanya tersedia 1 kelas tanpa rombel (cukup isi Kelas saja).
                                </p>
                              </div>
                            ) : isAllClassesSubjectRole(row.role) ? (
                              <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-2.5">
                                <p className="text-[11px] font-bold text-[#0F766E]">
                                  Akses Semua Kelas 1–6 ({row.role === 'guru_pabp' ? 'PABP' : 'PJOK'})
                                </p>
                                <p className="mt-0.5 text-[10px] leading-snug text-[#4B647D]">
                                  Guru mapel ini otomatis dapat menambahkan kelas &amp; menerapkan materi ke seluruh kelas 1–6 di sekolah ini.
                                </p>
                              </div>
                            ) : (
                              <div>
                                <label
                                  htmlFor={`teacher-kelas-${row.rowId}`}
                                  className="block text-[11px] font-medium text-[#4B647D]"
                                >
                                  Jabatan / Unit
                                </label>
                                <input
                                  id={`teacher-kelas-${row.rowId}`}
                                  type="text"
                                  required
                                  value={row.classLevel}
                                  onChange={(e) =>
                                    updateTeacherRow(row.rowId, {
                                      classLevel: e.target.value,
                                    })
                                  }
                                  placeholder="contoh: Inisiator / Kepala Sekolah"
                                  className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-2 text-xs sm:text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:bg-white focus:outline-none"
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-[11px] text-[#4B647D]">
                      Kelas guru otomatis tampil di Ruang Belajar Siswa sesuai nama sekolah &amp; kelasnya.
                    </p>
                    <button
                      type="submit"
                      disabled={submitBusy}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#1B4D8E] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#163E73] disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      {submitBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>
                        {teacherRows.length > 1
                          ? `Simpan ${teacherRows.length} Akses Guru`
                          : 'Tambahkan Akses Guru'}
                      </span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Teacher List Grouped by School */}
              <section aria-label="Daftar sekolah dan guru terdaftar" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#0F2942]">
                    Daftar Sekolah &amp; Guru Terdaftar ({records.length})
                  </h3>
                  <span className="text-xs text-[#4B647D]">
                    Inisiator utama: {BOOTSTRAPPED_INISIATOR_EMAIL}
                  </span>
                </div>

                {isLoadingList ? (
                  <div className="space-y-2">
                    {[1, 2].map((i) => (
                      <div key={i} className="h-16 animate-pulse rounded-xl bg-[#E0F2FE]/40" />
                    ))}
                  </div>
                ) : records.length === 0 ? (
                  <div className="rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] p-4 text-center text-xs text-[#4B647D]">
                    Belum ada akun guru tambahan yang didaftarkan. Isi Nama Sekolah dan nama guru SD di formulir di atas.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {groupedRecords.map((group) => (
                      <div
                        key={group.schoolLabel}
                        className="overflow-hidden rounded-2xl border border-[#CFE2F3] bg-white"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EFF8] bg-[#F8FBFE] px-4 py-2.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <Building2
                              className="h-4 w-4 shrink-0 text-[#1B4D8E]"
                              aria-hidden="true"
                            />
                            <span className="font-display text-xs sm:text-sm font-bold text-[#0F2942] truncate">
                              {group.schoolLabel}
                            </span>
                            <span className="text-xs text-[#4B647D] tabular-nums">
                              · {group.items.length} akun
                            </span>
                          </div>

                          {group.schoolLabel !== 'Sekolah Belum Diatur' && (
                            <button
                              type="button"
                              onClick={() => handleQuickFillSchool(group.schoolLabel)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#CFE2F3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer"
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                              <span>Tambah Guru</span>
                            </button>
                          )}
                        </div>

                        <ul className="divide-y divide-[#E5EFF8]">
                          {group.items.map((rec) => {
                            const isEditing = editingId === rec.id;
                            return (
                              <li key={rec.id} className="p-3.5 sm:p-4 space-y-3">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                  <div className="min-w-0">
                                    <p className="font-display text-sm font-bold text-[#0F2942]">
                                      {rec.displayName}
                                    </p>
                                    <p className="mt-0.5 truncate text-xs text-[#4B647D]">
                                      {rec.email} · {rec.schoolClass} ·{' '}
                                      <span
                                        className={`font-semibold ${
                                          isAllClassesSubjectRole(rec.role)
                                            ? 'text-[#0F766E]'
                                            : 'text-[#1B4D8E]'
                                        }`}
                                      >
                                        {getTeacherRoleLabel(rec.role)}
                                      </span>
                                      {' · '}
                                      <span
                                        className={
                                          rec.active
                                            ? 'font-medium text-[#0D9488]'
                                            : 'font-medium text-[#B45309]'
                                        }
                                      >
                                        {rec.active ? 'Aktif' : 'Nonaktif'}
                                      </span>
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        isEditing
                                          ? setEditingId(null)
                                          : handleStartEdit(rec)
                                      }
                                      className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                                        isEditing
                                          ? 'border-[#1B4D8E] bg-[#E0F2FE] text-[#1B4D8E]'
                                          : 'border-[#CFE2F3] bg-white text-[#1B4D8E] hover:bg-[#F8FBFE]'
                                      }`}
                                    >
                                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>{isEditing ? 'Tutup Edit' : 'Edit'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleActive(rec)}
                                      className="rounded-xl border border-[#CFE2F3] bg-[#F8FBFE] px-3 py-1.5 text-xs font-semibold text-[#1B4D8E] hover:bg-[#E0F2FE]/60 cursor-pointer"
                                    >
                                      {rec.active ? 'Nonaktifkan' : 'Aktifkan'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDelete(rec)}
                                      aria-label={`Hapus akses ${rec.displayName}`}
                                      className="rounded-xl p-2 text-[#64748B] hover:bg-[#FEF3C7]/60 hover:text-[#DC2626] cursor-pointer"
                                    >
                                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>

                                {isEditing && (
                                  <form
                                    onSubmit={(e) => handleSaveEdit(e, rec)}
                                    className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#BAE6FD] bg-[#F8FBFE] p-3.5 sm:grid-cols-2"
                                  >
                                    <div>
                                      <label
                                        htmlFor={`edit-school-${rec.id}`}
                                        className="block text-[11px] font-medium text-[#4B647D]"
                                      >
                                        Sekolah / Nama Sekolah
                                      </label>
                                      <input
                                        id={`edit-school-${rec.id}`}
                                        type="text"
                                        required
                                        maxLength={100}
                                        value={editSchoolName}
                                        onChange={(e) => setEditSchoolName(e.target.value)}
                                        placeholder="contoh: SDN 01 Nusantara"
                                        className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                      />
                                    </div>

                                    <div>
                                      <label
                                        htmlFor={`edit-name-${rec.id}`}
                                        className="block text-[11px] font-medium text-[#4B647D]"
                                      >
                                        Nama Lengkap Guru
                                      </label>
                                      <input
                                        id={`edit-name-${rec.id}`}
                                        type="text"
                                        required
                                        value={editDisplayName}
                                        onChange={(e) => setEditDisplayName(e.target.value)}
                                        className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                      />
                                    </div>

                                    <div>
                                      <label
                                        htmlFor={`edit-role-${rec.id}`}
                                        className="block text-[11px] font-medium text-[#4B647D]"
                                      >
                                        Peran Akses
                                      </label>
                                      <select
                                        id={`edit-role-${rec.id}`}
                                        value={editRole}
                                        onChange={(e) => {
                                          const nextRole = e.target.value as TeacherRole;
                                          setEditRole(nextRole);
                                          if (nextRole === 'guru_pabp') {
                                            setEditClassLevel('Semua Kelas 1–6 (PABP)');
                                            setEditRombelName('');
                                          } else if (nextRole === 'guru_pjok') {
                                            setEditClassLevel('Semua Kelas 1–6 (PJOK)');
                                            setEditRombelName('');
                                          } else if (
                                            nextRole === 'guru' &&
                                            editClassLevel.startsWith('Semua Kelas')
                                          ) {
                                            setEditClassLevel('');
                                          }
                                        }}
                                        className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                      >
                                        <option value="guru">Guru SD (Wali Kelas)</option>
                                        <option value="guru_pabp">Guru PABP (Semua Kelas 1–6)</option>
                                        <option value="guru_pjok">Guru PJOK (Semua Kelas 1–6)</option>
                                        <option value="inisiator">Inisiator</option>
                                      </select>
                                    </div>

                                    {editRole === 'guru' ? (
                                      <div className="grid grid-cols-2 gap-2">
                                        <div>
                                          <label
                                            htmlFor={`edit-kelas-${rec.id}`}
                                            className="block text-[11px] font-medium text-[#4B647D]"
                                          >
                                            Kelas
                                          </label>
                                          <input
                                            id={`edit-kelas-${rec.id}`}
                                            type="text"
                                            required
                                            maxLength={30}
                                            value={editClassLevel}
                                            onChange={(e) =>
                                              setEditClassLevel(e.target.value)
                                            }
                                            placeholder="contoh: 6"
                                            className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                          />
                                        </div>
                                        <div>
                                          <label
                                            htmlFor={`edit-rombel-${rec.id}`}
                                            className="block text-[11px] font-medium text-[#4B647D]"
                                          >
                                            Rombel (Opsional)
                                          </label>
                                          <input
                                            id={`edit-rombel-${rec.id}`}
                                            type="text"
                                            maxLength={40}
                                            value={editRombelName}
                                            onChange={(e) =>
                                              setEditRombelName(e.target.value)
                                            }
                                            placeholder="contoh: 6 A"
                                            className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                          />
                                        </div>
                                      </div>
                                    ) : isAllClassesSubjectRole(editRole) ? (
                                      <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA] p-2.5">
                                        <p className="text-[11px] font-bold text-[#0F766E]">
                                          Akses Semua Kelas 1–6 ({editRole === 'guru_pabp' ? 'PABP' : 'PJOK'})
                                        </p>
                                        <p className="mt-0.5 text-[10px] leading-snug text-[#4B647D]">
                                          Dapat menerapkan materi &amp; menambah kelas 1–6 di sekolah ini.
                                        </p>
                                      </div>
                                    ) : (
                                      <div>
                                        <label
                                          htmlFor={`edit-kelas-${rec.id}`}
                                          className="block text-[11px] font-medium text-[#4B647D]"
                                        >
                                          Jabatan / Unit
                                        </label>
                                        <input
                                          id={`edit-kelas-${rec.id}`}
                                          type="text"
                                          required
                                          value={editClassLevel}
                                          onChange={(e) =>
                                            setEditClassLevel(e.target.value)
                                          }
                                          className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                        />
                                      </div>
                                    )}

                                    <div className="sm:col-span-2 flex items-center justify-end gap-2 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => setEditingId(null)}
                                        className="rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs font-medium text-[#4B647D] hover:text-[#0F2942] cursor-pointer"
                                      >
                                        Batal
                                      </button>
                                      <button
                                        type="submit"
                                        disabled={editBusy}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F766E] disabled:opacity-50 cursor-pointer"
                                      >
                                        {editBusy && (
                                          <Loader2
                                            className="h-3.5 w-3.5 animate-spin"
                                            aria-hidden="true"
                                          />
                                        )}
                                        <span>Simpan Perubahan</span>
                                      </button>
                                    </div>
                                  </form>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
