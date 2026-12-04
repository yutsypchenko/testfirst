# Разом — загальний чат

Адаптивний груповий чат на **React, TypeScript, CSS, Vite та Firebase Realtime Database**.

## Можливості

- Одна спільна розмова для всіх учасників
- Вхід за нікнеймом без аватарів
- Повідомлення в реальному часі
- Час надсилання та розділення історії за датами
- Статуси прочитання повідомлень
- Адаптивний інтерфейс для комп'ютерів і телефонів

## Встановлення та запуск

Потрібен Node.js 18 або новіший.

1. Встановіть залежності:

   ```bash
   npm install
   ```

2. Створіть файл конфігурації Firebase у папці `public`:

   Скопіюйте `public/firebase-config.example.json` у `public/firebase-config.json` та заповніть значеннями Web App configuration з Firebase Console.

3. Запустіть режим розробки:

   ```bash
   npm run dev
   ```

4. Для production-збірки:

   ```bash
   npm run build
   ```

   Готові файли будуть у папці `dist`.

## Firebase

Проєкт використовує Firebase Realtime Database. Налаштуйте правила доступу до бази даних перед публікацією. Конфігурація Firebase Web App є клієнтською, а не серверним секретом; захист даних забезпечується Firebase Authentication та правилами Realtime Database. Не залишайте необмежений публічний запис у production.

Файл `public/firebase-config.json` не додається до Git. Для нього є шаблон `public/firebase-config.example.json`.
