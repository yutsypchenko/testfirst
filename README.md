# Разом — загальний чат

Адаптивний груповий чат на **React, TypeScript, CSS, Vite та Firebase**.

## Можливості

- Вхід через Google або за нікнеймом
- Аватар користувача з Google або автоматичні ініціали
- Перелік користувачів онлайн у реальному часі
- Одна спільна розмова для всіх учасників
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

3. У Firebase Console відкрийте **Authentication → Sign-in method** та ввімкніть **Google**. У **Authentication → Settings → Authorized domains** додайте домен розгорнутого сайту та localhost для локальної розробки.

4. У Firebase Console перевірте правила Realtime Database. Для авторизованого чату потрібно дозволити читання/запис повідомлень і presence лише автентифікованим користувачам. Наприклад, як базовий орієнтир (узгодьте правила з вашою структурою даних):

   ```json
   {
     "rules": {
       "messages": {
         ".read": "auth != null",
         ".write": "auth != null"
       },
       "online": {
         ".read": "auth != null",
         "$uid": {
           ".write": "auth != null && auth.uid === $uid"
         }
       }
     }
   }
   ```

   Зверніть увагу: режим входу за нікнеймом є гостьовим і не проходить Firebase Authentication. Якщо застосувати наведені правила без змін, гостьовий режим не зможе читати/надсилати повідомлення та публікувати online-статус. Для повністю захищеного production-чату рекомендується вимкнути гостьовий вхід або реалізувати Firebase Anonymous Authentication.

5. Запустіть режим розробки:

   ```bash
   npm run dev
   ```

6. Для production-збірки:

   ```bash
   npm run build
   ```

   Готові файли будуть у папці `dist`.

## Firebase та безпека

Firebase Web configuration використовується у клієнтському застосунку й не є серверним секретом. Захист даних забезпечують Firebase Authentication та правила Realtime Database. Не залишайте необмежений публічний запис у production.
