import { Lock, LogIn, RotateCcw, Shield, UserRoundCheck } from 'lucide-react';
import type { AppMode, StudentPortalTab } from '../types/kelasSaku';
import { APP_LOGO_SRC, PWAInstallButton } from './PWAInstallButton';

interface HeaderBarProps {
  portalView: AppMode;
  isAuthorizedTeacher: boolean;
  teacherLabel: string | null;
  studentTab?: StudentPortalTab;
  isFocusLocked?: boolean;
  onFocusLockBlocked?: () => void;
  onSelectStudentTab?: (tab: StudentPortalTab) => void;
  onResetStudentChat: () => void;
  onEnterGuruPortal: () => void;
  onLockToStudentMode: () => void;
  onOpenRules: () => void;
  onOpenSettings: () => void;
  onOpenLogin: () => void;
}

export function HeaderBar({
  portalView,
  isAuthorizedTeacher,
  teacherLabel,
  studentTab = 'hari_ini',
  isFocusLocked = false,
  onFocusLockBlocked,
  onSelectStudentTab,
  onResetStudentChat,
  onEnterGuruPortal,
  onLockToStudentMode,
  onOpenRules,
  onOpenSettings,
  onOpenLogin,
}: HeaderBarProps) {
  // Mode Siswa: hanya menampilkan ruang siswa + pintu masuk Portal Guru SD (terkunci login guru).
  // Workspace Mode Guru, Pengaturan, dan Aturan AI tetap disembunyikan dari siswa.
  if (portalView === 'siswa') {
    return (
      <header className="sticky top-0 z-30 border-b border-[#BFDBFE]/75 bg-white/90 backdrop-blur-md shadow-[0_2px_12px_-6px_rgba(37,99,235,0.18)]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-[#06B6D4] via-45% via-[#10B981] to-[#F59E0B]" />
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-2 sm:gap-6 px-3 py-2 sm:px-6 sm:py-2.5 lg:px-8">
          {/* Zone 1: Logo & wordmark dwifungsi selaras warna logo */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex min-w-0 items-center gap-2 sm:gap-2.5 whitespace-nowrap select-none rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D8E]"
          >
            <img
              src={APP_LOGO_SRC}
              alt="Logo Co-Pilot Kelas Saku"
              referrerPolicy="no-referrer"
              className="h-8 w-8 sm:h-10 sm:w-10 shrink-0 rounded-xl border border-[#CFE2F3] object-contain bg-[#F0F7FC] p-0.5"
            />
            <span className="flex flex-col font-display leading-[1.08] tracking-tight">
              <span className="text-[13px] sm:text-[15px] font-extrabold text-[#1B4D8E]">
                Co-Pilot
              </span>
              <span className="text-[13px] sm:text-[15px] font-extrabold text-[#0D9488]">
                Kelas Saku
              </span>
            </span>
          </a>

          {/* Zone 2: Navigasi ringkas khusus siswa (desktop; di HP memakai tab utama di bawah) */}
          <nav
            aria-label="Navigasi siswa"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4B647D]"
          >
            <button
              type="button"
              onClick={() => {
                if (isFocusLocked) {
                  onFocusLockBlocked?.();
                  return;
                }
                onSelectStudentTab?.('hari_ini');
              }}
              className={`whitespace-nowrap shrink-0 py-1 hover:text-[#1B4D8E] hover:underline underline-offset-4 transition-colors cursor-pointer ${
                isFocusLocked ? 'opacity-50' : ''
              } ${
                studentTab === 'hari_ini' ? 'text-[#1B4D8E] font-semibold underline' : ''
              }`}
            >
              Materi Hari Ini
            </button>
            <button
              type="button"
              onClick={() => {
                if (isFocusLocked) {
                  onFocusLockBlocked?.();
                  return;
                }
                onSelectStudentTab?.('terdahulu');
              }}
              className={`whitespace-nowrap shrink-0 py-1 hover:text-[#B45309] hover:underline underline-offset-4 transition-colors cursor-pointer ${
                isFocusLocked ? 'opacity-50' : ''
              } ${
                studentTab === 'terdahulu' ? 'text-[#B45309] font-semibold underline' : ''
              }`}
            >
              Materi Terdahulu
            </button>
          </nav>

          {/* Zone 3: Pasang Aplikasi, Sesi Baru, dan Menu Portal Guru SD */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isFocusLocked ? (
              <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#F59E0B]/60 bg-[#FFFBEB] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#92400E] whitespace-nowrap">
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#D97706]" aria-hidden="true" />
                <span>Mode Fokus Aktif</span>
              </span>
            ) : (
              <>
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={onResetStudentChat}
                  aria-label="Mulai Sesi Tanya Jawab Baru"
                  title="Sesi Baru"
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#D8E6F3] bg-[#F8FBFE] px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-medium text-[#0F2942] hover:border-[#0D9488]/50 hover:bg-[#E6FAF7] hover:text-[#0D9488] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Sesi Baru</span>
                </button>
                <button
                  type="button"
                  onClick={onEnterGuruPortal}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1B4D8E] px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-white shadow-xs hover:bg-[#163E73] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D8E] focus-visible:ring-offset-2"
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">Portal Guru</span>
                  <span className="hidden sm:inline">Portal Guru SD</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>
    );
  }

  // Tampilan Portal Guru: 1 baris ringkas di HP, 3 zona lengkap di desktop
  return (
    <header className="sticky top-0 z-30 border-b border-[#D8E6F3] bg-white/95 backdrop-blur-sm">
      <div className="h-1 w-full bg-gradient-to-r from-[#1B4D8E] via-[#0EA5E9] via-55% to-[#0D9488]" />
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-2 sm:gap-6 px-3 py-2 sm:px-6 sm:py-2.5 lg:px-8">
        {/* Zone 1: Logo & wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex min-w-0 items-center gap-2 sm:gap-2.5 font-display text-sm sm:text-lg font-extrabold tracking-tight whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D8E] rounded-md"
        >
          <img
            src={APP_LOGO_SRC}
            alt="Logo Co-Pilot Kelas Saku"
            referrerPolicy="no-referrer"
            className="h-8 w-8 sm:h-10 sm:w-10 shrink-0 rounded-xl border border-[#CFE2F3] object-contain bg-[#F0F7FC] p-0.5"
          />
          <span className="flex flex-col font-display leading-[1.08] tracking-tight">
            <span className="text-[13px] sm:text-[15px] font-extrabold text-[#1B4D8E]">
              Co-Pilot
            </span>
            <span className="text-[13px] sm:text-[15px] font-extrabold text-[#0D9488]">
              Kelas Saku
            </span>
          </span>
        </a>

        {/* Zone 2: Navigasi Portal Guru (desktop; di HP menu Pengaturan, Aturan AI, & Mode Siswa langsung di panel Portal Guru) */}
        <nav
          aria-label="Navigasi portal guru"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4B647D]"
        >
          <button
            type="button"
            onClick={onLockToStudentMode}
            className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer hover:text-[#0D9488] hover:underline underline-offset-4"
          >
            Mode Siswa
          </button>

          {isAuthorizedTeacher && (
            <>
              <button
                type="button"
                onClick={onOpenSettings}
                className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer hover:text-[#1B4D8E] hover:underline underline-offset-4"
              >
                Pengaturan
              </button>
              <button
                type="button"
                onClick={onOpenRules}
                className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer hover:text-[#1B4D8E] hover:underline underline-offset-4"
              >
                Aturan AI
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1 text-[#1B4D8E] transition-colors cursor-pointer hover:underline underline-offset-4"
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Portal Guru SD</span>
          </button>
        </nav>

        {/* Zone 3: Tombol Pasang Aplikasi & Login / Akun Guru */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenLogin}
            className={`inline-flex min-h-[40px] max-w-[140px] sm:max-w-[190px] items-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D8E] focus-visible:ring-offset-2 ${
              teacherLabel
                ? 'border border-[#BAE6FD] bg-[#E0F2FE] text-[#1B4D8E] hover:bg-[#BAE6FD]/70'
                : 'bg-[#1B4D8E] text-white shadow-xs hover:bg-[#163E73]'
            }`}
          >
            {teacherLabel ? (
              <>
                <UserRoundCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{teacherLabel}</span>
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Login Guru</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
