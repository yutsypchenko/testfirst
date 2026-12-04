import { initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";

export async function connectFirebase() {
  const response = await fetch(`${import.meta.env.BASE_URL}firebase-config.json`);
  if (!response.ok) {
    throw new Error("Не знайдено firebase-config.json. Створіть файл на основі firebase-config.example.json та додайте налаштування Firebase.");
  }
  const config: unknown = await response.json();
  if (!config || typeof config !== "object" || !("apiKey" in config) || !("databaseURL" in config) || !("projectId" in config)) {
    throw new Error("Файл firebase-config.json має некоректний формат.");
  }
  return getDatabase(initializeApp(config));
}
