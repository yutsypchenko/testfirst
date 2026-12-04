import { getApp, getApps, initializeApp, type FirebaseOptions } from "firebase/app";
import { getDatabase } from "firebase/database";

export async function connectFirebase() {
  const response = await fetch(`${import.meta.env.BASE_URL}firebase-config.json`);
  if (!response.ok) {
    throw new Error("Не знайдено public/firebase-config.json. Створіть його на основі public/firebase-config.example.json та додайте налаштування Firebase.");
  }

  const config = (await response.json()) as Partial<FirebaseOptions>;
  if (
    typeof config.apiKey !== "string" ||
    typeof config.authDomain !== "string" ||
    typeof config.databaseURL !== "string" ||
    typeof config.projectId !== "string" ||
    typeof config.appId !== "string"
  ) {
    throw new Error("Файл public/firebase-config.json має некоректний формат або неповні налаштування.");
  }

  // Reuse the default app: React StrictMode may run effects twice in development.
  const app = getApps().length > 0 ? getApp() : initializeApp(config as FirebaseOptions);
  return getDatabase(app);
}
