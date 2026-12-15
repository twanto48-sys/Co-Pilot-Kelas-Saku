import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Settings,
  ShieldAlert,
  UserRoundCheck,
  X,
} from 'lucide-react';
import {
  BOOTSTRAPPED_INISIATOR_EMAIL,
  signInWithGoogle,
  signOutAccount,
} from '../services/accessService';
import type { TeacherAccessRecord } from '../types/kelasSaku';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  authReady: boolean;
  isAuthorizedTeacher: boolean;
  isInisiator: boolean;
  teacherRecord: TeacherAccessRecord | null;
  onRefreshRole: () => Promise<void>;
  onStartTeacherWork: () => void;
  onOpenSettings: () => void;
}

export function LoginModal({
  isOpen,
  onClose,
  user,
  authReady,
  isAuthorizedTeacher,
  isInisiator,
  teacherRecord,
  onRefreshRole,
  onStartTeacherWork,
  onOpenSettings,
}: LoginModalProps) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const displayName =
    teacherRecord?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Guru SD';

  const schoolClass =
    teacherRecord?.schoolClass ||
    (isInisiator ? 'Inisiator Utama' : 'Guru SD');

  const handleLogin = async (selectAccount = false) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await signInWithGoogle(selectAccount);
      await onRefreshRole();
    } catch {
      setErrorMsg(
        'Gagal masuk dengan akun Google. Pastikan jendela pop-up tidak diblokir browser.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await signOutAccount();
      await onRefreshRole();
    } catch {
      setErrorMsg('Gagal keluar dari akun.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#132A2E]/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E4E4DF] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EFEFE9] bg-[#FAF9F6] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0FDFA] text-[#0F766E]">
              <UserRoundCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="login-modal-title"
                className="font-display text-base font-semibold text-[#132A2E]"
              >
                Login Mode Guru SD
              </h2>
              <p className="text-xs text-[#64748B]">
                Masuk untuk membuka ruang kerja pribadi Anda
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu login"
            className="rounded-xl p-2 text-[#64748B] hover:bg-[#E4E4DF]/50 hover:text-[#132A2E] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {!authReady ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-[#64748B]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0F766E]" aria-hidden="true" />
              <span>Memeriksa sesi akun...</span>
            </div>
          ) : !user ? (
            <>
              <div className="space-y-2">
                <p className="text-sm leading-relaxed text-[#334155]">
                  Masuk dengan akun Google yang telah didaftarkan oleh Inisiator agar
                  Anda dapat menyimpan materi SD pribadi, memeriksa log miskonsepsi kelas,
                  dan menyusun kuis bertahap.
                </p>
                <ul className="space-y-1.5 rounded-xl bg-[#FAF9F6] p-3.5 text-xs text-[#475569] list-disc pl-7">
                  <li>Setiap guru memiliki ruang kerja materi SD tersendiri.</li>
                  <li>Dapat berganti akun Google jika memakai perangkat kelas bersama.</li>
                </ul>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => handleLogin(true)}
                className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-[#115E59] disabled:opacity-50 cursor-pointer transition-colors"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Masuk dengan Akun Google Guru</span>
              </button>
            </>
          ) : (
            <>
              {/* Signed-in Teacher Card */}
              <div className="rounded-2xl border border-[#E4E4DF] bg-[#FAF9F6] p-4">
                <div className="flex items-center gap-3">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 shrink-0 rounded-xl border border-[#DCE7E5] object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#CCFBF1] font-display text-sm font-bold text-[#0F766E]">
                      {displayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-semibold text-[#132A2E]">
                      {displayName}
                    </p>
                    <p className="truncate text-xs text-[#475569]">{user.email}</p>
                    <p className="mt-0.5 text-xs font-medium text-[#0F766E]">
                      {schoolClass} ·{' '}
                      {isInisiator
                        ? 'Inisiator'
                        : isAuthorizedTeacher
                        ? 'Akses Guru Aktif'
                        : 'Menunggu Izin Inisiator'}
                    </p>
                  </div>
                </div>
              </div>

              {isAuthorizedTeacher ? (
                <div className="flex items-center gap-2 rounded-xl border border-[#CCFBF1] bg-[#F0FDFA] px-3.5 py-2.5 text-xs font-medium text-[#0F766E]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {isInisiator
                      ? 'Akun Inisiator terverifikasi dan siap mengelola seluruh guru & rombel SD.'
                      : teacherRecord?.schoolClass
                      ? `Akun Guru SD terkonfirmasi pada kelas: ${teacherRecord.schoolClass}.`
                      : 'Akun Anda terverifikasi dan siap bekerja di Mode Guru SD.'}
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-relaxed">
                    Email <strong>{user.email}</strong> belum didaftarkan oleh Inisiator (
                    {BOOTSTRAPPED_INISIATOR_EMAIL}). Silakan hubungi Inisiator atau ganti ke
                    akun Google yang sudah terdaftar.
                  </p>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]"
                >
                  {errorMsg}
                </div>
              )}

              <div className="space-y-2.5">
                {isAuthorizedTeacher && (
                  <button
                    type="button"
                    onClick={() => {
                      onStartTeacherWork();
                      onClose();
                    }}
                    className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#115E59] cursor-pointer transition-colors"
                  >
                    <span>Mulai Bekerja di Mode Guru</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}

                {isInisiator && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSettings();
                    }}
                    className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-4 py-2 text-xs sm:text-sm font-medium text-[#0F766E] hover:bg-[#F0FDFA] cursor-pointer transition-colors"
                  >
                    <Settings className="h-4 w-4" aria-hidden="true" />
                    <span>Kelola Akses Guru (Menu Inisiator)</span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLogin(true)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE7E5] bg-white px-3 py-2 text-xs font-medium text-[#334155] hover:border-[#0F766E]/40 hover:text-[#0F766E] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ganti Akun</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleLogout}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE7E5] bg-white px-3 py-2 text-xs font-medium text-[#475569] hover:text-[#DC2626] disabled:opacity-50 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
