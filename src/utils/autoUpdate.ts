import { registerSW } from 'virtual:pwa-register';

export const APP_UPDATING_EVENT = 'ks:app-updating';

const RELOAD_STATE_KEY = 'ks_reloaded_build_state';
const CACHE_BUST_PARAM = '_ks_v';
const RELOAD_COOLDOWN_MS = 5 * 60 * 1000;
const SW_CHECK_INTERVAL_MS = 45_000;
const VERSION_CHECK_INTERVAL_MS = 30_000;
const INITIAL_VERSION_CHECK_DELAY_MS = 3_000;
const REFRESH_NOTICE_DELAY_MS = 1_100;

interface ReloadState {
  id: string;
  at: number;
}

interface RemoteVersionPayload {
  version?: unknown;
  buildId?: unknown;
}

let isStarted = false;
let isReloading = false;
let isDeferredByActiveQuiz = false;
let pendingRefreshOptions: {
  targetId: string;
  version?: string;
  unregisterSw?: boolean;
  immediate?: boolean;
} | null = null;

/**
 * Menunda reload pembaruan otomatis selama siswa aktif mengerjakan kuis
 * agar jawaban tidak hilang, lalu otomatis menerapkannya setelah kuis selesai.
 */
export function setAutoUpdateDeferred(deferred: boolean): void {
  isDeferredByActiveQuiz = deferred;
  if (!deferred && pendingRefreshOptions && !isReloading) {
    const next = pendingRefreshOptions;
    pendingRefreshOptions = null;
    void triggerAutoRefresh(next);
  }
}

function getCurrentBuildId(): string {
  return typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__.trim() : '';
}

function getCurrentVersion(): string {
  return typeof __APP_VERSION__ === 'string' ? __APP_VERSION__.trim() : '';
}

function cleanupCacheBustParam(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(CACHE_BUST_PARAM)) return;
    url.searchParams.delete(CACHE_BUST_PARAM);
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`
    );
  } catch {
    // Abaikan jika browser membatasi history.replaceState
  }
}

function readReloadState(): ReloadState | null {
  try {
    const raw = sessionStorage.getItem(RELOAD_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReloadState>;
    if (typeof parsed.id === 'string' && typeof parsed.at === 'number') {
      return { id: parsed.id, at: parsed.at };
    }
    return null;
  } catch {
    return null;
  }
}

function writeReloadState(id: string): void {
  try {
    const state: ReloadState = { id, at: Date.now() };
    sessionStorage.setItem(RELOAD_STATE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
}

function clearReloadStateIfUpToDate(): void {
  const currentId = getCurrentBuildId();
  if (!currentId) return;
  const saved = readReloadState();
  if (saved && saved.id === currentId) {
    try {
      sessionStorage.removeItem(RELOAD_STATE_KEY);
    } catch {
      // Abaikan
    }
  }
}

function wasRecentlyReloadedFor(targetId: string): boolean {
  const saved = readReloadState();
  if (!saved || saved.id !== targetId) return false;
  return Date.now() - saved.at < RELOAD_COOLDOWN_MS;
}

function notifyUpdating(version?: string): void {
  try {
    window.dispatchEvent(
      new CustomEvent(APP_UPDATING_EVENT, {
        detail: { version: version || undefined },
      })
    );
  } catch {
    // Abaikan
  }
}

async function clearAppCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch {
    // Abaikan jika gagal membersihkan cache
  }
}

async function unregisterServiceWorkers(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((reg) => reg.unregister().catch(() => false)));
  } catch {
    // Abaikan jika registrasi SW dibatasi
  }
}

function performCacheBustedReload(targetBuildId?: string): void {
  const cacheBustValue = targetBuildId || String(Date.now());
  try {
    const url = new URL(window.location.href);
    url.searchParams.set(CACHE_BUST_PARAM, cacheBustValue);
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

async function triggerAutoRefresh(options: {
  targetId: string;
  version?: string;
  unregisterSw?: boolean;
  immediate?: boolean;
}): Promise<void> {
  const { targetId, version, unregisterSw = false, immediate = false } = options;
  if (isReloading) return;
  if (wasRecentlyReloadedFor(targetId)) return;

  // Jangan memutus koneksi atau menghapus cache saat perangkat offline
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    pendingRefreshOptions = options;
    return;
  }

  // Jangan memuat ulang saat siswa sedang aktif mengerjakan kuis
  if (isDeferredByActiveQuiz) {
    pendingRefreshOptions = options;
    return;
  }

  isReloading = true;
  writeReloadState(targetId);
  notifyUpdating(version);

  await clearAppCaches();
  if (unregisterSw) {
    await unregisterServiceWorkers();
  }

  if (immediate) {
    performCacheBustedReload(targetId);
  } else {
    window.setTimeout(() => {
      performCacheBustedReload(targetId);
    }, REFRESH_NOTICE_DELAY_MS);
  }
}

async function checkRemoteVersion(
  registration?: ServiceWorkerRegistration
): Promise<void> {
  const currentBuildId = getCurrentBuildId();
  const currentVersion = getCurrentVersion();
  if (!currentBuildId && !currentVersion) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  try {
    const response = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!response.ok) return;

    const data = (await response.json()) as RemoteVersionPayload;
    const remoteBuildId = typeof data?.buildId === 'string' ? data.buildId.trim() : '';
    const remoteVersion = typeof data?.version === 'string' ? data.version.trim() : '';

    const hasNewBuild = Boolean(remoteBuildId && currentBuildId && remoteBuildId !== currentBuildId);
    const hasNewVersion = Boolean(remoteVersion && currentVersion && remoteVersion !== currentVersion);

    if (!hasNewBuild && !hasNewVersion) return;

    const targetId = remoteBuildId || `ver-${remoteVersion}`;
    if (wasRecentlyReloadedFor(targetId)) return;

    if (registration) {
      await registration.update().catch(() => {});
    }

    await triggerAutoRefresh({
      targetId,
      version: remoteVersion || currentVersion,
      unregisterSw: true,
    });
  } catch {
    // Abaikan kegagalan jaringan sementara saat mengecek pembaruan
  }
}

/**
 * Mengaktifkan auto-refresh lintas tab, PWA, dan browser mobile ketika
 * ada pembaruan aplikasi atau tampilan terbaru.
 */
export function setupAutoUpdate(): void {
  if (isStarted || typeof window === 'undefined') return;
  isStarted = true;

  cleanupCacheBustParam();
  clearReloadStateIfUpToDate();

  let swRegistration: ServiceWorkerRegistration | undefined;
  let hadController = Boolean(navigator.serviceWorker?.controller);
  let lastCheckAt = 0;

  const checkForUpdates = (force = false) => {
    if (isReloading) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const now = Date.now();
    if (!force && now - lastCheckAt < 4_000) return;
    lastCheckAt = now;

    void swRegistration?.update().catch(() => {});
    void checkRemoteVersion(swRegistration);
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      void triggerAutoRefresh({
        targetId: `sw-${getCurrentBuildId() || Date.now()}`,
        unregisterSw: false,
      });
    });
  }

  // Tangani chunk JS/CSS lama yang gagal dimuat setelah deploy baru
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void triggerAutoRefresh({
      targetId: `chunk-${Date.now()}`,
      unregisterSw: true,
      immediate: true,
    });
  });

  if (import.meta.env.PROD) {
    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          void updateSW(true)
            .catch(() => {})
            .finally(() => {
              void triggerAutoRefresh({
                targetId: `need-refresh-${Date.now()}`,
                unregisterSw: false,
              });
            });
        },
        onRegisteredSW(_swUrl, registration) {
          swRegistration = registration;
          if (registration) {
            void registration.update().catch(() => {});
          }
        },
        onRegisterError() {
          // Aplikasi tetap berjalan normal dan mengandalkan pemeriksaan /version.json
        },
      });
    } catch {
      // Abaikan jika browser/iframe membatasi registrasi SW
    }
  } else if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }

  // Cek cepat setelah halaman siap
  window.setTimeout(() => {
    if (document.visibilityState === 'visible') {
      checkForUpdates(true);
    }
  }, INITIAL_VERSION_CHECK_DELAY_MS);

  // Pemeriksaan berkala ringan hanya saat tab aktif & online
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine !== false) {
      void swRegistration?.update().catch(() => {});
    }
  }, SW_CHECK_INTERVAL_MS);

  window.setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine !== false) {
      void checkRemoteVersion(swRegistration);
    }
  }, VERSION_CHECK_INTERVAL_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForUpdates();
    }
  });

  window.addEventListener('focus', () => {
    checkForUpdates();
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      checkForUpdates(true);
    }
  });

  window.addEventListener('online', () => {
    checkForUpdates(true);
  });
}
