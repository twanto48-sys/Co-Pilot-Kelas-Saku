import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Gunakan auto-detect long polling agar tetap terhubung saat WebChannel diblokir proxy/jaringan sekolah
export const db = initializeFirestore(
  app,
  {
    experimentalAutoDetectLongPolling: true,
  },
  firebaseConfig.firestoreDatabaseId
);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export function isFirestoreOfflineError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();
  return (
    code === 'unavailable' ||
    normalized.includes('the client is offline') ||
    normalized.includes('client is offline') ||
    normalized.includes('could not reach cloud firestore')
  );
}

export async function ensureFirestoreOnline(): Promise<void> {
  try {
    await enableNetwork(db);
  } catch {
    // Abaikan jika SDK belum siap atau browser benar-benar tidak ada koneksi
  }
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      await ensureFirestoreOnline();
      try {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (isFirestoreOfflineError(retryError)) {
          console.warn(
            'Koneksi Firestore sedang offline sementara. Aplikasi akan mencoba terhubung kembali saat jaringan pulih.'
          );
        }
      }
    }
  }
}
