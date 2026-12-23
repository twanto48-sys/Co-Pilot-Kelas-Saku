import { useEffect, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';

interface StudentSplashScreenProps {
  onFinish: () => void;
}

const MASCOT_SRC =
  '/assets/aistudio/WhatsApp_Image_2026-12-23_at_00.02.50_8de272b9.jpeg';

// Poligon klip sayap kanan (sisi kiri layar) berdasarkan koordinat normalized 0..1 gambar 864x1152
// Batas kanan melewati celah putih antara sayap & pipi, lalu terkunci tepat di manset jaket.
const WING_POLYGON_POINTS =
  '0,0.432 0.195,0.432 0.205,0.464 0.222,0.488 0.242,0.506 0.258,0.530 0.268,0.556 0.264,0.578 0.248,0.600 0.232,0.625 0.214,0.654 0.238,0.692 0.176,0.706 0,0.706';

// Versi sayap dengan sedikit perluasan ke bawah manset jaket agar tidak muncul celah saat berayun.
const WING_LAYER_CLIP_POINTS =
  '0,0.432 0.195,0.432 0.205,0.464 0.222,0.488 0.242,0.506 0.258,0.530 0.268,0.556 0.278,0.578 0.266,0.606 0.246,0.632 0.224,0.660 0.238,0.692 0.176,0.706 0,0.706';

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
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden px-5 py-8 select-none transition-all duration-500 ease-out ${
        isFadingOut
          ? 'opacity-0 scale-[1.015] pointer-events-none'
          : 'opacity-100 scale-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #F7F7F7 0%, #F7F7F7 36%, #EAF4FC 72%, #DCECFB 100%)',
      }}
    >
      {/* Definisi SVG clipPath untuk memisahkan sayap yang melambai dari tubuh secara presisi */}
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        className="absolute pointer-events-none"
      >
        <defs>
          <clipPath id="ks-splash-wing-clip" clipPathUnits="objectBoundingBox">
            <polygon points={WING_LAYER_CLIP_POINTS} />
          </clipPath>
          <clipPath
            id="ks-splash-body-clip"
            clipPathUnits="objectBoundingBox"
            clipRule="evenodd"
          >
            <path
              clipRule="evenodd"
              fillRule="evenodd"
              d={`M 0,0 L 1,0 L 1,1 L 0,1 Z M ${WING_POLYGON_POINTS.split(' ')
                .map((pt, idx) => `${idx === 0 ? '' : 'L '}${pt}`)
                .join(' ')} Z`}
            />
          </clipPath>
        </defs>
      </svg>

      {/* Dekorasi lingkaran atmosfer lembut */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#38BDF8]/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-[#14B8A6]/12 blur-3xl"
      />

      <div className="relative z-10 flex w-full max-w-sm sm:max-w-md flex-col items-center text-center">
        {/* Area Maskot + Balon Ucapan */}
        <div className="relative mx-auto w-[236px] sm:w-[272px] splash-mascot-enter">
          {/* Balon Ucapan "Halo! Selamat datang" di ruang kosong atas maskot */}
          <div className="splash-bubble-pop pointer-events-none absolute top-[5%] sm:top-[7%] left-1/2 -translate-x-1/2 sm:left-[2%] sm:translate-x-0 z-30">
            <div className="relative rounded-2xl border border-[#BAE6FD] bg-white px-4 py-2 shadow-[0_10px_28px_-10px_rgba(27,77,142,0.28)] whitespace-nowrap">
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
              {/* Layer Belakang: Sayap kanan (sisi kiri layar) yang melambai dari manset jaket */}
              <img
                src={MASCOT_SRC}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                draggable={false}
                className="splash-wing-wave pointer-events-none absolute inset-0 h-full w-full object-contain"
                style={{
                  clipPath: 'url(#ks-splash-wing-clip)',
                  transformOrigin: '25.5% 59.5%',
                }}
              />

              {/* Layer Depan: Tubuh, topi toga, buku, dan manset jaket yang mengunci pangkal sayap */}
              <img
                src={MASCOT_SRC}
                alt="Maskot burung hantu Co-Pilot Kelas Saku melambaikan tangan menyambut siswa"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() => setImageError(true)}
                className="relative z-10 h-full w-full object-contain"
                style={{
                  clipPath: 'url(#ks-splash-body-clip)',
                }}
              />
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
