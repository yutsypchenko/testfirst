import { getApp, getApps, initializeApp, type FirebaseOptions } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";

function getEnvironmentConfig(): Partial<FirebaseOptions> | null {
  const config: Partial<FirebaseOptions> = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };

  if (
    typeof config.apiKey === "string" &&
    typeof config.authDomain === "string" &&
    typeof config.databaseURL === "string" &&
    typeof config.projectId === "string" &&
    typeof config.appId === "string"
  ) return config;

  return null;
}

async function loadFirebaseConfig(): Promise<Partial<FirebaseOptions>> {
  const environmentConfig = getEnvironmentConfig();
  if (environmentConfig) return environmentConfig;

  for (const path of [
    `${import.meta.env.BASE_URL}firebase-config.json`,
    `${import.meta.env.BASE_URL}firebase-config.example.json`,
  ]) {
    const response = await fetch(path);
    if (!response.ok) continue;
    const config = (await response.json()) as Partial<FirebaseOptions>;
    if (typeof config.apiKey === "string" && typeof config.authDomain === "string" &&
      typeof config.databaseURL === "string" && typeof config.projectId === "string" &&
      typeof config.appId === "string") return config;
  }

  throw new Error("Не вдалося завантажити налаштування Firebase. Перевірте VITE_FIREBASE_* у Vercel Environment Variables.");
}

export async function connectFirebase() {
  const config = await loadFirebaseConfig();
  const app = getApps().length > 0 ? getApp() : initializeApp(config as FirebaseOptions);
  return { db: getDatabase(app), auth: getAuth(app) };
}
