import { useEffect, useState } from 'react';
import { CheckCircle2, CloudOff, Loader2 } from 'lucide-react';
import { submitStudentExamApi } from '../services/kelasSakuApi';
import {
  flushPendingExamSubmissions,
  listPendingSubmissions,
  PENDING_SYNC_EVENT,
} from '../utils/offlineExamQueue';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState(
    () => listPendingSubmissions().length
  );
  const [syncState, setSyncState] = useState<
    'idle' | 'syncing' | 'synced'
  >('idle');

  useEffect(() => {
    const syncQueue = () => {
      const count = listPendingSubmissions().length;
      setPendingCount(count);
      if (count > 0 && navigator.onLine !== false) {
        void flushPendingExamSubmissions(submitStudentExamApi);
      }
    };

    const handleOnline = () => {
      setIsOnline(true);
      syncQueue();
    };

    const handleOffline = () => {
      setIsOnline(false);
      setPendingCount(listPendingSubmissions().length);
    };

    const handlePendingEvent = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          status?: 'queued' | 'syncing' | 'synced' | 'error';
          count?: number;
        }>
      ).detail;
      if (typeof detail?.count === 'number') {
        setPendingCount(detail.count);
      } else {
        setPendingCount(listPendingSubmissions().length);
      }

      if (detail?.status === 'syncing') {
        setSyncState('syncing');
      } else if (detail?.status === 'synced') {
        setSyncState('synced');
        window.setTimeout(() => setSyncState('idle'), 4500);
      } else {
        setSyncState('idle');
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(PENDING_SYNC_EVENT, handlePendingEvent);

    // Percobaan kirim ulang berkala saat ada jawaban kuis yang tertunda
    const interval = window.setInterval(syncQueue, 10_000);
    syncQueue();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(PENDING_SYNC_EVENT, handlePendingEvent);
      window.clearInterval(interval);
    };
  }, []);

  if (isOnline && pendingCount === 0 && syncState !== 'synced') {
    return null;
  }

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 left-3 right-3 sm:right-auto sm:max-w-sm z-[9990] flex items-start gap-2.5 rounded-2xl border border-[#F59E0B]/40 bg-[#92400E] px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
      >
        <CloudOff className="h-4 w-4 shrink-0 mt-0.5 text-[#FDE68A]" aria-hidden="true" />
        <span className="leading-snug">
          Mode Offline aktif — Pengerjaan tetap bisa dilanjutkan.
          {pendingCount > 0
            ? ` ${pendingCount} jawaban kuis tersimpan aman & akan dikirim otomatis saat sinyal kembali.`
            : ' Progres tersimpan otomatis di perangkat ini.'}
        </span>
      </div>
    );
  }

  if (syncState === 'synced') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 left-3 right-3 sm:right-auto sm:max-w-sm z-[9990] flex items-center gap-2.5 rounded-2xl border border-[#99F6E4] bg-[#0F766E] px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#99F6E4]" aria-hidden="true" />
        <span>Jawaban kuis yang tertunda berhasil terkirim ke guru!</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-3 right-3 sm:right-auto sm:max-w-sm z-[9990] flex items-center gap-2.5 rounded-2xl border border-[#BAE6FD] bg-[#1B4D8E] px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
    >
      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#BAE6FD]" aria-hidden="true" />
      <span>Mengirim {pendingCount} jawaban kuis yang tersimpan...</span>
    </div>
  );
}
