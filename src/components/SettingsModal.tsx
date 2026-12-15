import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Loader2,
  LogIn,
  LogOut,
  Pencil,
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

  // Add teacher form state
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [schoolClass, setSchoolClass] = useState('');
  const [role, setRole] = useState<TeacherRole>('guru');

  // Inline edit teacher state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editSchoolClass, setEditSchoolClass] = useState('');
  const [editRole, setEditRole] = useState<TeacherRole>('guru');
  const [editBusy, setEditBusy] = useState(false);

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

  if (!isOpen) return null;

  const handleSignIn = async () => {
    setAuthBusy(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      await signInWithGoogle();
      await onRefreshRole();
    } catch {
      setStatusError('Gagal masuk dengan akun Google. Pastikan pop-up tidak diblokir browser.');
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

  const handleAddTeacher = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !user.email || !isInisiator) return;

    const cleanEmail = email.trim().toLowerCase();
    const cleanClass =
      schoolClass.trim() || (role === 'inisiator' ? 'Inisiator Sekolah' : '');

    if (!cleanEmail.includes('@') || displayName.trim().length < 2) {
      setStatusError('Isi email Google guru dan nama lengkap dengan benar.');
      return;
    }

    if (cleanClass.length < 2) {
      setStatusError('Isi nama kelas/rombel yang diampu (minimal 2 karakter, misal: Kelas V A).');
      return;
    }

    setSubmitBusy(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      await addTeacherAccess({
        email: cleanEmail,
        displayName: displayName.trim(),
        schoolClass: cleanClass,
        role,
        addedByUid: user.uid,
        addedByEmail: user.email,
      });

      if (role === 'guru') {
        await ensureRombelForTeacherAccess({
          name: cleanClass,
          teacherName: displayName.trim(),
          ownerUid: user.uid,
          defaultMateri,
        });
        await onRombelsChanged?.();
      }

      setEmail('');
      setDisplayName('');
      setSchoolClass('');
      setRole('guru');
      setStatusNotice(
        role === 'guru'
          ? `Akses guru ${cleanEmail} ditambahkan dan rombel "${cleanClass}" otomatis dibuat.`
          : `Akses inisiator untuk ${cleanEmail} berhasil ditambahkan.`
      );
      await loadList();
      await onRefreshRole();
    } catch {
      setStatusError('Tidak dapat menyimpan akses guru. Periksa format email atau izin Inisiator.');
    } finally {
      setSubmitBusy(false);
    }
  };

  const handleToggleActive = async (rec: TeacherAccessRecord) => {
    setStatusError(null);
    try {
      await toggleTeacherAccessActive(rec.id, !rec.active);
      await loadList();
      await onRefreshRole();
    } catch {
      setStatusError('Gagal memperbarui status akses guru.');
    }
  };

  const handleDelete = async (rec: TeacherAccessRecord) => {
    setStatusError(null);
    try {
      await removeTeacherAccess(rec.id);
      if (editingId === rec.id) {
        setEditingId(null);
      }
      await loadList();
      await onRefreshRole();
    } catch {
      setStatusError('Gagal menghapus akses guru.');
    }
  };

  const handleStartEdit = (rec: TeacherAccessRecord) => {
    setEditingId(rec.id);
    setEditDisplayName(rec.displayName);
    setEditSchoolClass(rec.schoolClass);
    setEditRole(rec.role);
    setStatusError(null);
    setStatusNotice(null);
  };

  const handleSaveEdit = async (e: FormEvent, rec: TeacherAccessRecord) => {
    e.preventDefault();
    if (!user || !isInisiator) return;

    const cleanName = editDisplayName.trim();
    const cleanClass =
      editSchoolClass.trim() ||
      (editRole === 'inisiator' ? 'Inisiator Sekolah' : '');

    if (cleanName.length < 2) {
      setStatusError('Nama lengkap guru minimal 2 karakter.');
      return;
    }
    if (cleanClass.length < 2) {
      setStatusError('Nama kelas/rombel minimal 2 karakter.');
      return;
    }

    setEditBusy(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      await updateTeacherAccess({
        emailId: rec.id,
        displayName: cleanName,
        schoolClass: cleanClass,
        role: editRole,
      });

      if (editRole === 'guru') {
        await syncRombelFromTeacherEdit({
          previousClassName: rec.schoolClass,
          nextClassName: cleanClass,
          teacherName: cleanName,
          ownerUid: user.uid,
          defaultMateri,
        });
        await onRombelsChanged?.();
      }

      setEditingId(null);
      setStatusNotice(`Data akses guru ${rec.email} berhasil diperbarui.`);
      await loadList();
      await onRefreshRole();
    } catch {
      setStatusError('Gagal memperbarui data guru. Coba lagi.');
    } finally {
      setEditBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#CFE2F3] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#D8E6F3] bg-gradient-to-r from-[#EFF6FF] via-[#F8FBFE] to-[#F0FDFA] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#1B4D8E]">
              <Settings className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="settings-modal-title"
                className="font-display text-lg font-bold text-[#0F2942]"
              >
                Pengaturan Akses Guru &amp; Inisiator
              </h2>
              <p className="text-xs text-[#4B647D]">
                Kelola akun guru SD yang diizinkan membuka Mode Guru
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
        <div className="overflow-y-auto p-6 space-y-6">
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
                    Gunakan akun Google untuk mengelola akses guru atau membuka Mode Guru.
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

          {/* Initiator Section: Add Teacher Access */}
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
              <section aria-label="Formulir tambah akses guru" className="space-y-3">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-[#1B4D8E]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-[#0F2942]">
                    Tambah Akses Guru SD Baru
                  </h3>
                </div>

                <form
                  onSubmit={handleAddTeacher}
                  className="grid grid-cols-1 gap-3 rounded-2xl border border-[#CFE2F3] bg-[#F8FBFE] p-4 sm:grid-cols-2"
                >
                  <div>
                    <label
                      htmlFor="teacher-email-input"
                      className="block text-xs font-medium text-[#4B647D]"
                    >
                      Email Akun Google Guru
                    </label>
                    <input
                      id="teacher-email-input"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="contoh: ibu.sari@sdn.sch.id"
                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-name-input"
                      className="block text-xs font-medium text-[#4B647D]"
                    >
                      Nama Lengkap Guru
                    </label>
                    <input
                      id="teacher-name-input"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="contoh: Ibu Sari Dewi"
                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-role-select"
                      className="block text-xs font-medium text-[#4B647D]"
                    >
                      Jenis Akun / Peran
                    </label>
                    <select
                      id="teacher-role-select"
                      value={role}
                      onChange={(e) => {
                        const nextRole = e.target.value as TeacherRole;
                        setRole(nextRole);
                        if (nextRole === 'inisiator' && !schoolClass.trim()) {
                          setSchoolClass('Inisiator Sekolah');
                        } else if (
                          nextRole === 'guru' &&
                          schoolClass.trim() === 'Inisiator Sekolah'
                        ) {
                          setSchoolClass('');
                        }
                      }}
                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                    >
                      <option value="guru">Guru SD (Terhubung ke Rombel)</option>
                      <option value="inisiator">Inisiator (Kelola Guru &amp; Semua Rombel)</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-class-input"
                      className="block text-xs font-medium text-[#4B647D]"
                    >
                      {role === 'guru' ? 'Kelas / Rombel yang Diampu' : 'Jabatan / Unit Sekolah'}
                    </label>
                    <input
                      id="teacher-class-input"
                      type="text"
                      required
                      value={schoolClass}
                      onChange={(e) => setSchoolClass(e.target.value)}
                      placeholder={
                        role === 'guru'
                          ? 'contoh: Kelas V A'
                          : 'contoh: Inisiator / Kepala Sekolah'
                      }
                      className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-2 text-sm text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                    />
                    {role === 'guru' && (
                      <p className="mt-1 text-[11px] text-[#4B647D]">
                        Kelas ini otomatis muncul di Ruang Belajar Siswa dan terkonfirmasi langsung saat guru masuk.
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2 flex justify-end pt-1">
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
                      <span>Tambahkan Akses Guru</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Teacher List */}
              <section aria-label="Daftar guru terdaftar" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-[#0F2942]">
                    Daftar Akses Guru SD ({records.length})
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
                    Belum ada akun guru tambahan yang didaftarkan. Tambahkan email guru SD di
                    formulir di atas.
                  </div>
                ) : (
                  <ul className="divide-y divide-[#E5EFF8] rounded-2xl border border-[#CFE2F3] bg-white">
                    {records.map((rec) => {
                      const isEditing = editingId === rec.id;
                      return (
                        <li key={rec.id} className="p-4 space-y-3">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <p className="font-display text-sm font-bold text-[#0F2942]">
                                {rec.displayName}
                              </p>
                              <p className="mt-0.5 truncate text-xs text-[#4B647D]">
                                {rec.email} · {rec.schoolClass} ·{' '}
                                <span className="font-semibold text-[#1B4D8E]">
                                  {rec.role === 'inisiator' ? 'Inisiator' : 'Guru SD'}
                                </span>
                                {' · '}
                                <span
                                  className={
                                    rec.active ? 'font-medium text-[#0D9488]' : 'font-medium text-[#B45309]'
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
                                  isEditing ? setEditingId(null) : handleStartEdit(rec)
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
                              className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#BAE6FD] bg-[#F8FBFE] p-3.5 sm:grid-cols-3"
                            >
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
                                  onChange={(e) => setEditRole(e.target.value as TeacherRole)}
                                  className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                >
                                  <option value="guru">Guru SD</option>
                                  <option value="inisiator">Inisiator</option>
                                </select>
                              </div>

                              <div>
                                <label
                                  htmlFor={`edit-class-${rec.id}`}
                                  className="block text-[11px] font-medium text-[#4B647D]"
                                >
                                  {editRole === 'guru' ? 'Kelas / Rombel' : 'Jabatan / Unit'}
                                </label>
                                <input
                                  id={`edit-class-${rec.id}`}
                                  type="text"
                                  required
                                  value={editSchoolClass}
                                  onChange={(e) => setEditSchoolClass(e.target.value)}
                                  className="mt-1 w-full rounded-xl border border-[#CFE2F3] bg-white px-3 py-1.5 text-xs text-[#0F2942] focus:border-[#1B4D8E] focus:outline-none"
                                />
                              </div>

                              <div className="sm:col-span-3 flex items-center justify-end gap-2 pt-1">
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
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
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
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
