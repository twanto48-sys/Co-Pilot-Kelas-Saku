import { LogIn, RotateCcw, Shield, UserRoundCheck } from 'lucide-react';
import type { AppMode } from '../types/kelasSaku';
import { APP_LOGO_SRC, PWAInstallButton } from './PWAInstallButton';

interface HeaderBarProps {
  portalView: AppMode;
  isAuthorizedTeacher: boolean;
  teacherLabel: string | null;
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
  onResetStudentChat,
  onEnterGuruPortal,
  onLockToStudentMode,
  onOpenRules,
  onOpenSettings,
  onOpenLogin,
}: HeaderBarProps) {
  // Tampilan Mode Siswa murni: tidak menampilkan Mode Guru, Pengaturan, Aturan AI, atau tombol Login.
  if (portalView === 'siswa') {
    return (
      <header className="sticky top-0 z-30 border-b border-[#E4E4DF] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 sm:gap-8 px-4 py-2.5 sm:px-6 lg:px-8">
          {/* Zone 1: Logo & wordmark (triple-click tersembunyi untuk akses cepat guru) */}
          <div
            onClick={(e) => {
              if (e.detail === 3) {
                onEnterGuruPortal();
              }
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none"
          >
            <img
              src={APP_LOGO_SRC}
              alt="Logo Co-Pilot Kelas Saku"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-xl border border-[#DCE7E5] object-contain bg-[#E9EDEE]"
            />
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#132A2E]">
              Co-Pilot Kelas Saku
            </span>
          </div>

          {/* Zone 2: Navigasi ringkas khusus siswa */}
          <nav
            aria-label="Navigasi siswa"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475569]"
          >
            <a
              href="#materi-siswa"
              className="whitespace-nowrap shrink-0 py-1 hover:text-[#0F766E] hover:underline underline-offset-4 transition-colors"
            >
              Materi Hari Ini
            </a>
            <a
              href="#tanya-saku"
              className="whitespace-nowrap shrink-0 py-1 hover:text-[#0F766E] hover:underline underline-offset-4 transition-colors"
            >
              Tanya Saku
            </a>
          </nav>

          {/* Zone 3: Tombol Pasang Aplikasi & Sesi Baru untuk siswa */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onResetStudentChat}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-[#334155] hover:border-[#0F766E]/40 hover:text-[#0F766E] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Sesi Baru</span>
            </button>
          </div>
        </div>
      </header>
    );
  }

  // Tampilan Portal Guru: hanya aktif saat guru mengakses portal (/guru atau pintasan)
  return (
    <header className="sticky top-0 z-30 border-b border-[#E4E4DF] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 sm:gap-8 px-4 py-2.5 sm:px-6 lg:px-8">
        {/* Zone 1: Logo & wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2.5 font-display text-base sm:text-lg font-bold tracking-tight text-[#132A2E] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-md"
        >
          <img
            src={APP_LOGO_SRC}
            alt="Logo Co-Pilot Kelas Saku"
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-xl border border-[#DCE7E5] object-contain bg-[#E9EDEE]"
          />
          <span>Co-Pilot Kelas Saku</span>
        </a>

        {/* Zone 2: Navigasi Portal Guru */}
        <nav
          aria-label="Navigasi portal guru"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475569]"
        >
          <button
            type="button"
            onClick={onLockToStudentMode}
            className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer hover:text-[#0F766E] hover:underline underline-offset-4"
          >
            Mode Siswa
          </button>

          {isAuthorizedTeacher && (
            <>
              <button
                type="button"
                onClick={onOpenSettings}
                className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer hover:text-[#0F766E] hover:underline underline-offset-4"
              >
                Pengaturan
              </button>
              <button
                type="button"
                onClick={onOpenRules}
                className="whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer hover:text-[#0F766E] hover:underline underline-offset-4"
              >
                Aturan AI
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1 text-[#0F766E] transition-colors cursor-pointer hover:underline underline-offset-4"
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Portal Guru</span>
          </button>
        </nav>

        {/* Zone 3: Tombol Pasang Aplikasi & Login / Akun Guru */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenLogin}
            className={`inline-flex min-h-[40px] max-w-[190px] items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 ${
              teacherLabel
                ? 'border border-[#DCE7E5] bg-[#F0FDFA] text-[#0F766E] hover:bg-[#CCFBF1]'
                : 'bg-[#0F766E] text-white shadow-xs hover:bg-[#115E59]'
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
