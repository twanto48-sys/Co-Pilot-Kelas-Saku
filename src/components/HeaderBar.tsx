import { LogIn, RotateCcw, Shield, UserRoundCheck } from 'lucide-react';
import type { AppMode } from '../types/kelasSaku';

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
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-4 py-3 sm:px-6 lg:px-8">
          {/* Zone 1: Brand wordmark (triple-click tersembunyi untuk akses cepat guru) */}
          <span
            onClick={(e) => {
              if (e.detail === 3) {
                onEnterGuruPortal();
              }
            }}
            className="font-display text-lg font-bold tracking-tight text-[#132A2E] whitespace-nowrap shrink-0 select-none"
          >
            Co-Pilot Kelas Saku
          </span>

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

          {/* Zone 3: Satu aksi utama untuk siswa */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onResetStudentChat}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-4 py-2 text-xs sm:text-sm font-medium text-[#334155] hover:border-[#0F766E]/40 hover:text-[#0F766E] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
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
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-4 py-3 sm:px-6 lg:px-8">
        {/* Zone 1: Brand wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="font-display text-lg font-bold tracking-tight text-[#132A2E] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-md"
        >
          Co-Pilot Kelas Saku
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

        {/* Zone 3: Tombol Login / Akun Guru */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenLogin}
            className={`inline-flex min-h-[40px] max-w-[190px] items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 ${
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
