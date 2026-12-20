import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { APP_UPDATING_EVENT } from '../utils/autoUpdate';

export function AutoUpdateBanner() {
  const [updatingVersion, setUpdatingVersion] = useState<string | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const handleUpdating = (event: Event) => {
      const detail = (event as CustomEvent<{ version?: string }>).detail;
      setUpdatingVersion(detail?.version || null);
      setIsVisible(true);
    };

    window.addEventListener(APP_UPDATING_EVENT, handleUpdating);
    return () => {
      window.removeEventListener(APP_UPDATING_EVENT, handleUpdating);
    };
  }, []);

  if (!isVisible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-4 z-[9999] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-[#1B4D8E]/25 bg-[#0F2942] px-4 py-3 text-xs sm:text-sm font-semibold text-white shadow-lg"
    >
      <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[#5EEAD4]" aria-hidden="true" />
      <span className="min-w-0 leading-snug">
        Pembaruan aplikasi{updatingVersion ? ` (v${updatingVersion})` : ''} tersedia — memuat ulang otomatis...
      </span>
    </div>
  );
}
