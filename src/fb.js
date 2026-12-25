import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator } from 'firebase/firestore';
export * from 'firebase/firestore';
export { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, getIdTokenResult } from 'firebase/auth';
export const cfg = window.OTBASY_CONFIG || {};
export const ready = !!(cfg.firebase && cfg.firebase.apiKey);
export let auth, db;
if (ready) {
  const app = initializeApp(cfg.firebase);
  auth = initializeAuth(app, { persistence: indexedDBLocalPersistence });
  db = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ cacheSizeBytes: 150 * 1048576, tabManager: persistentMultipleTabManager() }) });
  if (cfg.emulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
}
