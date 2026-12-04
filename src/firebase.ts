import { getApp, getApps, initializeApp, type FirebaseOptions } from "firebase/app";
import { getDatabase } from "firebase/database";

async function loadFirebaseConfig(): Promise<Partial<FirebaseOptions>> {
  const configPaths = [
    `${import.meta.env.BASE_URL}firebase-config.json`,
    `${import.meta.env.BASE_URL}firebase-config.example.json`,
  ];

  for (const path of configPaths) {
    const response = await fetch(path);
    if (!response.ok) continue;

    const config = (await response.json()) as Partial<FirebaseOptions>;
    if (
      typeof config.apiKey === "string" &&
      typeof config.authDomain === "string" &&
      typeof config.databaseURL === "string" &&
      typeof config.projectId === "string" &&
      typeof config.appId === "string"
    ) {
      return config;
    }
  }

  throw new Error(
    "Не вдалося завантажити налаштування Firebase. Перевірте public/firebase-config.json або public/firebase-config.example.json."
  );
}

export async function connectFirebase() {
  const config = await loadFirebaseConfig();

  // Reuse the default app: React StrictMode may run effects twice in development.
  const app = getApps().length > 0 ? getApp() : initializeApp(config as FirebaseOptions);
  return getDatabase(app);
}
