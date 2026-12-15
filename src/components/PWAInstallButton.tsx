import { useState } from 'react';
import { Download, Laptop, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const APP_LOGO_SRC =
  '/assets/aistudio/Gemini_Generated_Image_iza477iza477iza4_cb376944.jpeg';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Pasang Co-Pilot Kelas Saku di Laptop atau HP"
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE7E5] bg-[#F0FDFA] px-3 py-2 text-xs font-medium text-[#0F766E] hover:bg-[#CCFBF1] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Pasang Aplikasi</span>
        <span className="sm:hidden">Pasang</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#132A2E]/45 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E4E4DF] bg-white p-5 sm:p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={APP_LOGO_SRC}
                  alt="Logo Co-Pilot Kelas Saku"
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 rounded-xl border border-[#E4E4DF] object-contain bg-[#E9EDEE]"
                />
                <div>
                  <h2
                    id="pwa-guide-title"
                    className="font-display text-base font-bold text-[#132A2E]"
                  >
                    Pasang Co-Pilot Kelas Saku
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Logo aplikasi siap tampil di layar utama Laptop &amp; HP
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan instalasi"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#FAF9F6] hover:text-[#132A2E] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-[#334155]">
              {!isIOS ? (
                <>
                  <div className="rounded-xl border border-[#E4E4DF] bg-[#FAF9F6] p-3.5">
                    <p className="flex items-center gap-1.5 font-semibold text-[#132A2E]">
                      <Laptop className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                      <span>Di Laptop (Chrome / Edge)</span>
                    </p>
                    <p className="mt-1 text-[#475569]">
                      Klik ikon <strong>Instal Aplikasi</strong> di pojok kanan bilah alamat browser
                      atau buka menu <strong>⋮ &rarr; Simpan dan bagikan &rarr; Instal Co-Pilot Kelas Saku</strong>.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E4E4DF] bg-[#FAF9F6] p-3.5">
                    <p className="flex items-center gap-1.5 font-semibold text-[#132A2E]">
                      <Smartphone className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                      <span>Di HP Android (Chrome)</span>
                    </p>
                    <p className="mt-1 text-[#475569]">
                      Ketuk menu <strong>⋮</strong> di kanan atas browser lalu pilih{' '}
                      <strong>Tambahkan ke layar utama</strong> atau <strong>Instal aplikasi</strong>.
                    </p>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-[#E4E4DF] bg-[#FAF9F6] p-3.5">
                  <p className="flex items-center gap-1.5 font-semibold text-[#132A2E]">
                    <Smartphone className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                    <span>Di iPhone / iPad (Safari)</span>
                  </p>
                  <p className="mt-1 text-[#475569]">
                    1. Ketuk tombol <strong>Bagikan (Share)</strong> pada bilah Safari.
                    <br />
                    2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[42px] rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59] cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
