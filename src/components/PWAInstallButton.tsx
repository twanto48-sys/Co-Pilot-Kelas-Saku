import { useState } from 'react';
import { Download, Laptop, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const APP_LOGO_SRC = `${import.meta.env.BASE_URL}assets/aistudio/Gemini_Generated_Image_iza477iza477iza4_cb376944.jpeg`;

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
        aria-label="Pasang Aplikasi Co-Pilot Kelas Saku"
        title="Pasang Co-Pilot Kelas Saku di Laptop atau HP"
        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#BAE6FD] bg-[#E0F2FE] px-2.5 sm:px-3 py-2 text-xs font-medium text-[#0369A1] hover:bg-[#BAE6FD]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7]"
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Pasang Aplikasi</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/45 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D8E6F3] bg-white p-5 sm:p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={APP_LOGO_SRC}
                  alt="Logo Co-Pilot Kelas Saku"
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 rounded-xl border border-[#CFE2F3] object-contain bg-[#F0F7FC] p-0.5"
                />
                <div>
                  <h2
                    id="pwa-guide-title"
                    className="font-display text-base font-bold text-[#0F2942]"
                  >
                    Pasang Co-Pilot Kelas Saku
                  </h2>
                  <p className="text-xs text-[#4B647D]">
                    Logo aplikasi siap tampil di layar utama Laptop &amp; HP
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan instalasi"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4B647D] hover:bg-[#F4F8FB] hover:text-[#0F2942] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-[#334155]">
              {!isIOS ? (
                <>
                  <div className="rounded-xl border border-[#D8E6F3] bg-[#F4F8FB] p-3.5">
                    <p className="flex items-center gap-1.5 font-semibold text-[#1B4D8E]">
                      <Laptop className="h-4 w-4 text-[#0284C7]" aria-hidden="true" />
                      <span>Di Laptop (Chrome / Edge)</span>
                    </p>
                    <p className="mt-1 text-[#4B647D]">
                      Klik ikon <strong>Instal Aplikasi</strong> di pojok kanan bilah alamat browser
                      atau buka menu <strong>⋮ &rarr; Simpan dan bagikan &rarr; Instal Co-Pilot Kelas Saku</strong>.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#D8E6F3] bg-[#F4F8FB] p-3.5">
                    <p className="flex items-center gap-1.5 font-semibold text-[#0D9488]">
                      <Smartphone className="h-4 w-4 text-[#0D9488]" aria-hidden="true" />
                      <span>Di HP Android (Chrome)</span>
                    </p>
                    <p className="mt-1 text-[#4B647D]">
                      Ketuk menu <strong>⋮</strong> di kanan atas browser lalu pilih{' '}
                      <strong>Tambahkan ke layar utama</strong> atau <strong>Instal aplikasi</strong>.
                    </p>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-[#D8E6F3] bg-[#F4F8FB] p-3.5">
                  <p className="flex items-center gap-1.5 font-semibold text-[#1B4D8E]">
                    <Smartphone className="h-4 w-4 text-[#0284C7]" aria-hidden="true" />
                    <span>Di iPhone / iPad (Safari)</span>
                  </p>
                  <p className="mt-1 text-[#4B647D]">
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
              className="mt-5 w-full min-h-[42px] rounded-xl bg-[#1B4D8E] px-4 py-2 text-xs font-medium text-white hover:bg-[#163E73] cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
