import { useEffect, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';

interface StudentSplashScreenProps {
  onFinish: () => void;
}

const MASCOT_SRC = `${import.meta.env.BASE_URL}assets/splash-mascot.webp`;

// Pure CSS polygon clip-path (kompatibel di semua browser tanpa SVG url(#...) / evenodd)
// Memotong sayap kanan maskot (sisi kiri layar) tepat di celah putih pipi & manset jaket.
const WING_CLIP_PATH =
  'polygon(0% 43.2%, 19.5% 43.2%, 20.5% 46.4%, 22.2% 48.8%, 24.2% 50.6%, 25.8% 53.0%, 26.8% 55.6%, 26.4% 57.8%, 24.8% 60.0%, 23.2% 62.5%, 21.4% 65.4%, 23.8% 69.2%, 17.6% 70.6%, 0% 70.6%)';

// Notch sisi kiri pada layer tubuh statis agar tidak ada bayangan sayap ganda saat sayap berayun.
const BODY_CLIP_PATH =
  'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 70.6%, 17.6% 70.6%, 23.8% 69.2%, 21.4% 65.4%, 23.2% 62.5%, 24.8% 60.0%, 26.4% 57.8%, 26.8% 55.6%, 25.8% 53.0%, 24.2% 50.6%, 22.2% 48.8%, 20.5% 46.4%, 19.5% 43.2%, 0% 43.2%)';

// Durasi tampil ~2,4 detik lalu fade-out ~0,5 detik
const SPLASH_HOLD_MS = 2400;
const SPLASH_FADE_MS = 500;

export function StudentSplashScreen({ onFinish }: StudentSplashScreenProps) {
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [imageError, setImageError] = useState(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const finishedRef = useRef(false);
  const fadeTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);

  const triggerDismiss = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setIsFadingOut(true);

    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    finishTimerRef.current = window.setTimeout(() => {
      onFinishRef.current();
    }, SPLASH_FADE_MS);
  };

  useEffect(() => {
    fadeTimerRef.current = window.setTimeout(() => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setIsFadingOut(true);
      finishTimerRef.current = window.setTimeout(() => {
        onFinishRef.current();
      }, SPLASH_FADE_MS);
    }, SPLASH_HOLD_MS);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        triggerDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
      }
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Selamat datang di Co-Pilot Kelas Saku"
      onClick={triggerDismiss}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden px-5 py-8 select-none transition-[opacity,transform] duration-500 ease-out ${
        isFadingOut
          ? 'opacity-0 scale-[1.015] pointer-events-none'
          : 'opacity-100 scale-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 90% 8%, rgba(56,189,248,0.14) 0%, rgba(56,189,248,0) 36%), radial-gradient(circle at 10% 92%, rgba(20,184,166,0.14) 0%, rgba(20,184,166,0) 38%), radial-gradient(circle at 50% 42%, #F7F7F7 0%, #F7F7F7 42%, #EAF4FC 74%, #DCECFB 100%)',
      }}
    >
      <div className="relative z-10 flex w-full max-w-sm sm:max-w-md flex-col items-center text-center">
        {/* Area Maskot + Balon Ucapan */}
        <div className="relative mx-auto w-[236px] sm:w-[272px] splash-mascot-enter">
          {/* Balon Ucapan "Halo! Selamat datang" di ruang kosong atas maskot */}
          <div className="splash-bubble-pop pointer-events-none absolute top-[5%] sm:top-[7%] left-1/2 -translate-x-1/2 sm:left-[2%] sm:translate-x-0 z-30">
            <div className="relative rounded-2xl border border-[#BAE6FD] bg-white px-4 py-2 shadow-[0_8px_20px_-10px_rgba(27,77,142,0.24)] whitespace-nowrap">
              <p className="font-display text-sm sm:text-[15px] font-bold tracking-tight text-[#0F2942]">
                Halo! Selamat datang
              </p>
              {/* Ekor balon ucapan mengarah ke maskot */}
              <span
                aria-hidden="true"
                className="absolute -bottom-[7px] left-1/2 sm:left-[38%] -translate-x-1/2 h-3.5 w-3.5 rotate-45 border-r border-b border-[#BAE6FD] bg-white"
              />
            </div>
          </div>

          {!imageError ? (
            <div className="splash-mascot-bob relative -mt-8 sm:-mt-10 aspect-[3/4] w-full mix-blend-multiply">
              {/* Layer Bawah: Tubuh, topi toga, buku, dan manset jaket dengan notch sayap terpotong */}
              <img
                src={MASCOT_SRC}
                width={480}
                height={640}
                decoding="sync"
                fetchPriority="high"
                alt="Maskot burung hantu Co-Pilot Kelas Saku melambaikan tangan menyambut siswa"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() => setImageError(true)}
                className="relative z-10 h-full w-full object-contain"
                style={{
                  clipPath: BODY_CLIP_PATH,
                  WebkitClipPath: BODY_CLIP_PATH,
                }}
              />

              {/* Layer Atas: Sayap kanan (sisi kiri layar) berputar bebas dari poros manset jaket */}
              <div
                aria-hidden="true"
                className="splash-wing-wave pointer-events-none absolute inset-0 z-20 mix-blend-multiply"
                style={{
                  transformOrigin: '25.0% 59.5%',
                }}
              >
                <img
                  src={MASCOT_SRC}
                  width={480}
                  height={640}
                  decoding="sync"
                  fetchPriority="high"
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="h-full w-full object-contain"
                  style={{
                    clipPath: WING_CLIP_PATH,
                    WebkitClipPath: WING_CLIP_PATH,
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="mx-auto mt-16 mb-6 flex h-36 w-36 items-center justify-center rounded-3xl border border-[#BAE6FD] bg-gradient-to-br from-[#E0F2FE] to-[#CCFBF1] text-[#1B4D8E] shadow-sm">
              <BookOpen className="h-14 w-14" aria-hidden="true" />
            </div>
          )}
        </div>

        {/* Tipografi Identitas Aplikasi */}
        <div className="splash-fade-in-up -mt-1 space-y-1.5">
          <h2 className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#0F2942] leading-tight text-balance">
            Co-Pilot Kelas Saku
          </h2>
          <p className="text-xs sm:text-sm font-medium text-[#4B647D]">
            Ruang Belajar Siswa
          </p>
        </div>

        {/* Bilah progres tipis compositor-only */}
        <div
          aria-hidden="true"
          className="mt-6 h-1 w-40 sm:w-44 overflow-hidden rounded-full bg-[#CBD5E1]/70"
        >
          <div className="splash-progress-fill h-full w-full origin-left rounded-full bg-gradient-to-r from-[#1B4D8E] via-[#0EA5E9] to-[#0D9488]" />
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerDismiss();
          }}
          className="mt-5 inline-flex min-h-[40px] items-center justify-center px-4 py-1.5 text-xs font-semibold text-[#4B647D] hover:text-[#1B4D8E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B4D8E] rounded-lg transition-colors cursor-pointer"
        >
          Lewati
        </button>
      </div>
    </div>
  );
}
