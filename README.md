# Разом — месенджер

Адаптивний вебмесенджер на **React, TypeScript, CSS, Vite та Firebase Realtime Database**.

## Можливості

- Вхід через Google
- Пошук Google-користувачів за іменем
- Особисті чати та список останніх розмов
- Загальний чат із повідомленнями в реальному часі
- Автоматичне очищення загального чату від повідомлень старших за 24 години
- Перелік користувачів онлайн
- Час надсилання, розділення історії за датами та статуси прочитання
- Адаптивний інтерфейс для комп'ютерів і телефонів

## Встановлення та запуск

Потрібен Node.js 18 або новіший.

1. Встановіть залежності:

   ```bash
   npm install
   ```

2. Створіть файл `.env.local` у корені проєкту та додайте Firebase Web App configuration:

   ```env
   VITE_FIREBASE_API_KEY=your-api-key
   VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
   VITE_FIREBASE_DATABASE_URL=https://your-project-default-rtdb.firebaseio.com
   VITE_FIREBASE_PROJECT_ID=your-project
   VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
   VITE_FIREBASE_APP_ID=your-app-id
   ```

   У Vercel додайте ті самі змінні в Project Settings → Environment Variables і виконайте новий deployment.

3. У Firebase Console відкрийте **Authentication → Sign-in method** та ввімкніть **Google**. У **Authentication → Settings → Authorized domains** додайте домен сайту та localhost для локальної розробки.

4. У **Realtime Database → Rules** додайте правила з `database.rules.json` і натисніть **Publish**. Правила дозволяють Google-користувачам знаходити профілі, читати лише ті особисті чати, учасниками яких вони є, та оновлювати власний список чатів. Профілі зберігають ім'я, аватар і час оновлення для каталогу пошуку.

5. Запустіть режим розробки:

   ```bash
   npm run dev
   ```

6. Для production-збірки:

   ```bash
   npm run build
   ```

   Готові файли будуть у папці `dist`.

## Структура даних і безпека

Профілі для пошуку зберігаються в `users/{uid}`, приватні повідомлення — у `chats/{chatId}/messages`, а короткий перелік розмов — у `userChats/{uid}`. Повідомлення загального чату зберігаються окремо в `messages`.

Коли користувач відкриває сайт, застосунок видаляє з загального чату повідомлення старші за 24 години, а під час активного сеансу повторює перевірку кожні п'ять хвилин. Якщо сайт ніхто не відкриває, видалення відбудеться під час наступного відвідування.

Firebase Web configuration використовується у клієнтському застосунку й не є серверним секретом. Захист даних забезпечують Firebase Authentication та правила Realtime Database. Не залишайте необмежений публічний запис у production.

