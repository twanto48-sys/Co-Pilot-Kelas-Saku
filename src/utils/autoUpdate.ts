import { registerSW } from 'virtual:pwa-register';

const RELOADED_BUILD_KEY = 'ks_reloaded_build_id';
const SW_CHECK_INTERVAL_MS = 60_000;
const VERSION_CHECK_INTERVAL_MS = 90_000;

let isStarted = false;
let isReloading = false;

function reloadSafely(buildId?: string): void {
  if (isReloading) return;

  if (buildId) {
    try {
      if (sessionStorage.getItem(RELOADED_BUILD_KEY) === buildId) {
        return;
      }
      sessionStorage.setItem(RELOADED_BUILD_KEY, buildId);
    } catch {
      // Abaikan jika sessionStorage tidak tersedia
    }
  }

  isReloading = true;
  window.location.reload();
}

async function clearAppCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch {
    // Abaikan jika gagal membersihkan cache
  }
}

async function checkRemoteVersion(registration?: ServiceWorkerRegistration): Promise<void> {
  if (!import.meta.env.PROD || typeof __APP_BUILD_ID__ !== 'string' || !__APP_BUILD_ID__) {
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  try {
    const response = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
      },
    });
    if (!response.ok) return;

    const data = (await response.json()) as { buildId?: unknown };
    const remoteBuildId = typeof data?.buildId === 'string' ? data.buildId.trim() : '';

    if (!remoteBuildId || remoteBuildId === __APP_BUILD_ID__) {
      return;
    }

    try {
      if (sessionStorage.getItem(RELOADED_BUILD_KEY) === remoteBuildId) {
        return;
      }
    } catch {
      // Lanjutkan pembaruan
    }

    if (registration) {
      await registration.update().catch(() => {});
    }
    await clearAppCaches();
    reloadSafely(remoteBuildId);
  } catch {
    // Abaikan kegagalan jaringan sementara saat mengecek pembaruan
  }
}

/**
 * Mengaktifkan auto-update service worker dan pemeriksaan versi berkala
 * agar aplikasi otomatis segar ulang ketika ada pembaruan terbaru.
 */
export function setupAutoUpdate(): void {
  if (isStarted || typeof window === 'undefined') return;
  isStarted = true;

  let swRegistration: ServiceWorkerRegistration | undefined;
  let hadController = Boolean(navigator.serviceWorker?.controller);

  const checkForUpdates = () => {
    void swRegistration?.update().catch(() => {});
    void checkRemoteVersion(swRegistration);
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      reloadSafely();
    });
  }

  try {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        void updateSW(true).finally(() => {
          reloadSafely();
        });
      },
      onRegisteredSW(_swUrl, registration) {
        swRegistration = registration;
        if (registration) {
          void registration.update().catch(() => {});
        }
      },
      onRegisterError() {
        // Biarkan aplikasi tetap berjalan normal jika SW gagal terdaftar
      },
    });
  } catch {
    // Abaikan jika browser/iframe membatasi registrasi SW
  }

  // Pemeriksaan berkala hanya saat tab aktif & online agar ringan di perangkat
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine !== false) {
      void swRegistration?.update().catch(() => {});
    }
  }, SW_CHECK_INTERVAL_MS);

  if (import.meta.env.PROD) {
    window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void checkRemoteVersion(swRegistration);
      }
    }, VERSION_CHECK_INTERVAL_MS);

    window.setTimeout(() => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void checkRemoteVersion(swRegistration);
      }
    }, 5_000);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForUpdates();
    }
  });

  window.addEventListener('online', () => {
    checkForUpdates();
  });
}
