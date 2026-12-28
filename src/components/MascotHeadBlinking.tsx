import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';

interface MascotHeadBlinkingProps {
  className?: string;
}

const MASCOT_SRC = `${import.meta.env.BASE_URL}assets/splash-mascot.webp`;

// Koordinat mata terverifikasi pada kanvas asli splash-mascot.webp (480 x 640)
const LEFT_EYE = { cx: 195, cy: 309, rx: 27, ry: 28, rot: -4 };
const RIGHT_EYE = { cx: 284, cy: 320, rx: 30, ry: 29, rot: 3 };

export function MascotHeadBlinking({ className = '' }: MascotHeadBlinkingProps) {
  const [imageError, setImageError] = useState(false);

  if (imageError) {
    return (
      <div
        className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#D97706] ${className}`}
      >
        <AlertTriangle className="h-8 w-8" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`relative mx-auto flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full border-4 border-[#FCD34D] bg-[radial-gradient(circle_at_50%_40%,#FFFFFF_0%,#E0F2FE_65%,#FEF3C7_100%)] shadow-[0_10px_24px_-10px_rgba(217,119,6,0.45)] overflow-hidden ${className}`}
    >
      <svg
        viewBox="116 144 268 252"
        className="mascot-head-bob h-[106%] w-[106%] shrink-0 mix-blend-multiply select-none"
        role="img"
        aria-label="Kepala maskot burung hantu Co-Pilot Kelas Saku berkedip mengingatkan mode fokus"
      >
        <defs>
          <linearGradient id="ks-owl-lid-grad-l" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#A9CFC8" />
            <stop offset="50%" stopColor="#CBE1DA" />
            <stop offset="100%" stopColor="#E1EEE4" />
          </linearGradient>
          <linearGradient id="ks-owl-lid-grad-r" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#A8CCC7" />
            <stop offset="50%" stopColor="#CAE0D9" />
            <stop offset="100%" stopColor="#E0ECE2" />
          </linearGradient>
          <clipPath id="ks-owl-eye-clip-l">
            <ellipse
              cx={LEFT_EYE.cx}
              cy={LEFT_EYE.cy}
              rx={LEFT_EYE.rx}
              ry={LEFT_EYE.ry}
              transform={`rotate(${LEFT_EYE.rot} ${LEFT_EYE.cx} ${LEFT_EYE.cy})`}
            />
          </clipPath>
          <clipPath id="ks-owl-eye-clip-r">
            <ellipse
              cx={RIGHT_EYE.cx}
              cy={RIGHT_EYE.cy}
              rx={RIGHT_EYE.rx}
              ry={RIGHT_EYE.ry}
              transform={`rotate(${RIGHT_EYE.rot} ${RIGHT_EYE.cx} ${RIGHT_EYE.cy})`}
            />
          </clipPath>
        </defs>

        {/* Foto asli maskot aplikasi yang ter-crop rapi pada kepala & topi toga */}
        <image
          href={MASCOT_SRC}
          x="0"
          y="0"
          width="480"
          height="640"
          onError={() => setImageError(true)}
        />

        {/* Kelopak mata kiri berkedip */}
        <g clipPath="url(#ks-owl-eye-clip-l)">
          <rect
            className="mascot-eyelid"
            x={LEFT_EYE.cx - LEFT_EYE.rx - 4}
            y={LEFT_EYE.cy - LEFT_EYE.ry - 4}
            width={(LEFT_EYE.rx + 4) * 2}
            height={(LEFT_EYE.ry + 4) * 2}
            fill="url(#ks-owl-lid-grad-l)"
          />
          <path
            className="mascot-eyelash"
            d={`M ${LEFT_EYE.cx - 21} ${LEFT_EYE.cy + 1} Q ${LEFT_EYE.cx} ${LEFT_EYE.cy + 15} ${LEFT_EYE.cx + 21} ${LEFT_EYE.cy + 1}`}
            fill="none"
            stroke="#16384F"
            strokeWidth="4.4"
            strokeLinecap="round"
          />
        </g>

        {/* Kelopak mata kanan berkedip */}
        <g clipPath="url(#ks-owl-eye-clip-r)">
          <rect
            className="mascot-eyelid"
            x={RIGHT_EYE.cx - RIGHT_EYE.rx - 4}
            y={RIGHT_EYE.cy - RIGHT_EYE.ry - 4}
            width={(RIGHT_EYE.rx + 4) * 2}
            height={(RIGHT_EYE.ry + 4) * 2}
            fill="url(#ks-owl-lid-grad-r)"
          />
          <path
            className="mascot-eyelash"
            d={`M ${RIGHT_EYE.cx - 23} ${RIGHT_EYE.cy + 1} Q ${RIGHT_EYE.cx} ${RIGHT_EYE.cy + 16} ${RIGHT_EYE.cx + 23} ${RIGHT_EYE.cy + 2}`}
            fill="none"
            stroke="#16384F"
            strokeWidth="4.4"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  );
}
