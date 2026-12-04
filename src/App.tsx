import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  GoogleAuthProvider, onAuthStateChanged, signInWithPopup,
  type Auth, type User as FirebaseUser,
} from "firebase/auth";
import {
  onDisconnect, onValue, push, ref, remove, serverTimestamp, set, update,
  type Database,
} from "firebase/database";
import { connectFirebase } from "./firebase";
import type { ChatMessage, ChatUser, OnlineUser } from "./types";

const USER_KEY = "razom-user";

function getSavedUser(): ChatUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === "object" && "id" in value && "name" in value &&
      typeof value.id === "string" && typeof value.name === "string") {
      return {
        id: value.id, name: value.name,
        photoURL: "photoURL" in value && typeof value.photoURL === "string" ? value.photoURL : undefined,
        authType: "authType" in value && value.authType === "google" ? "google" : "guest",
      };
    }
  } catch { localStorage.removeItem(USER_KEY); }
  return null;
}

function fromFirebaseUser(value: FirebaseUser): ChatUser {
  return {
    id: value.uid,
    name: value.displayName?.trim() || value.email?.split("@")[0] || "Користувач",
    photoURL: value.photoURL || undefined,
    authType: "google",
  };
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] || "?").slice(0, 2)).toLocaleUpperCase("uk-UA");
}

function Avatar({ name, photoURL, size = "normal" }: { name: string; photoURL?: string; size?: "normal" | "small" }) {
  return <span className={`avatar avatar-${size}`} aria-label={name}>
    {photoURL ? <img src={photoURL} alt="" referrerPolicy="no-referrer" /> : initials(name)}
  </span>;
}

function formatTime(timestamp: number) {
  return new Intl.DateTimeFormat("uk-UA", { hour: "2-digit", minute: "2-digit" }).format(new Date(timestamp));
}

function formatDay(timestamp: number) {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Сьогодні";
  if (date.toDateString() === yesterday.toDateString()) return "Вчора";
  return new Intl.DateTimeFormat("uk-UA", {
    day: "numeric", month: "long",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  }).format(date);
}

export default function App() {
  const [user, setUser] = useState<ChatUser | null>(getSavedUser);
  const [nickname, setNickname] = useState("");
  const [database, setDatabase] = useState<Database | null>(null);
  const [auth, setAuth] = useState<Auth | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [error, setError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const feedRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const stickToBottom = useRef(true);
  const sessionId = useRef(crypto.randomUUID());

  useEffect(() => {
    let active = true;
    connectFirebase().then(({ db, auth: firebaseAuth }) => {
      if (!active) return;
      setDatabase(db);
      setAuth(firebaseAuth);
      onAuthStateChanged(firebaseAuth, firebaseUser => {
        if (firebaseUser) {
          const next = fromFirebaseUser(firebaseUser);
          localStorage.setItem(USER_KEY, JSON.stringify(next));
          setUser(next);
        } else {
          const saved = getSavedUser();
          if (saved?.authType === "google") {
            localStorage.removeItem(USER_KEY);
            setUser(null);
          }
        }
      });
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Не вдалося підключитися до Firebase.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!database || !user) return;
    const unsubscribe = onValue(ref(database, "messages"), snapshot => {
      const raw = snapshot.val() as Record<string, Omit<ChatMessage, "id">> | null;
      const next = Object.entries(raw ?? {}).map(([id, message]) => ({ id, ...message }))
        .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
      setMessages(next);
      const updates: Record<string, boolean> = {};
      next.forEach(message => {
        if (message.senderId !== user.id && !message.readBy?.[user.id]) updates[`messages/${message.id}/readBy/${user.id}`] = true;
      });
      if (Object.keys(updates).length) void update(ref(database), updates).catch(reason => console.error("Read receipt update failed", reason));
    }, reason => setError(reason.message));
    return unsubscribe;
  }, [database, user]);

  useEffect(() => {
    if (!database || !user) return;
    const onlineRef = ref(database, "online");
    const unsubscribe = onValue(onlineRef, snapshot => {
      const all = snapshot.val() as Record<string, Record<string, OnlineUser>> | null;
      const unique = new Map<string, OnlineUser>();
      Object.entries(all ?? {}).forEach(([id, sessions]) => {
        const firstSession = Object.values(sessions ?? {})[0];
        if (firstSession) unique.set(id, { id, name: firstSession.name, photoURL: firstSession.photoURL });
      });
      setOnlineUsers([...unique.values()].sort((a, b) => a.name.localeCompare(b.name, "uk")));
    }, reason => console.error("Online list failed", reason));
    const connectedRef = ref(database, ".info/connected");
    const unsubscribeConnection = onValue(connectedRef, snapshot => {
      if (snapshot.val() !== true) return;
      const sessionRef = ref(database, `online/${user.id}/${sessionId.current}`);
      void onDisconnect(sessionRef).remove().then(() =>
        set(sessionRef, { name: user.name, photoURL: user.photoURL || null, connectedAt: serverTimestamp() })
      ).catch(reason => console.error("Presence setup failed", reason));
    });
    return () => {
      unsubscribe();
      unsubscribeConnection();
      void remove(ref(database, `online/${user.id}/${sessionId.current}`));
    };
  }, [database, user]);

  useEffect(() => {
    const feed = feedRef.current;
    if (feed && stickToBottom.current) feed.scrollTop = feed.scrollHeight;
  }, [messages]);

  function handleScroll() {
    const feed = feedRef.current;
    if (feed) stickToBottom.current = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 140;
  }

  function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = nickname.trim().replace(/\s+/g, " ").slice(0, 24);
    if (!name) return;
    const next: ChatUser = { id: getSavedUser()?.id ?? crypto.randomUUID(), name, authType: "guest" };
    localStorage.setItem(USER_KEY, JSON.stringify(next));
    setUser(next);
  }

  async function signInGoogle() {
    if (!auth || authLoading) return;
    setAuthLoading(true);
    setError("");
    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      const next = fromFirebaseUser(result.user);
      localStorage.setItem(USER_KEY, JSON.stringify(next));
      setUser(next);
    } catch (reason) {
      console.error("Google sign-in failed", reason);
      const code = typeof reason === "object" && reason !== null && "code" in reason
        ? String((reason as { code?: unknown }).code || "")
        : "";
      const messages: Record<string, string> = {
        "auth/operation-not-allowed": "Вхід через Google вимкнено. У Firebase Console відкрийте Authentication → Sign-in method і ввімкніть Google.",
        "auth/unauthorized-domain": "Домен цього сайту не дозволений у Firebase. Додайте його в Authentication → Settings → Authorized domains.",
        "auth/popup-blocked": "Браузер заблокував спливаюче вікно Google. Дозвольте спливаючі вікна для цього сайту та спробуйте ще раз.",
        "auth/popup-closed-by-user": "Вікно входу Google було закрито до завершення авторизації.",
        "auth/cancelled-popup-request": "Попередній запит входу ще обробляється. Спробуйте ще раз за мить.",
        "auth/network-request-failed": "Не вдалося зв’язатися із сервісом авторизації. Перевірте інтернет-з’єднання та спробуйте ще раз.",
        "auth/invalid-api-key": "Firebase відхилив API key. Перевірте VITE_FIREBASE_API_KEY у змінних середовища Vercel.",
        "auth/unauthorized-continue-uri": "Firebase відхилив адресу повернення. Перевірте домен сайту та налаштування Firebase Authentication.",
      };
      setError(messages[code] || `Не вдалося увійти через Google.${code ? ` Код помилки: ${code}.` : " Перевірте налаштування Firebase Authentication та Authorized domains."}`);
    } finally { setAuthLoading(false); }
  }

  async function signOut() {
    if (auth && user?.authType === "google") await (await import("firebase/auth")).signOut(auth);
    localStorage.removeItem(USER_KEY);
    setUser(null);
    setMessages([]);
  }

  async function send(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || !user || !database || sending || error) return;
    setSending(true);
    try {
      await push(ref(database, "messages"), {
        text, senderId: user.id, senderName: user.name, senderPhotoURL: user.photoURL || null,
        createdAt: serverTimestamp(), readBy: { [user.id]: true },
      });
      setDraft("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      stickToBottom.current = true;
      textareaRef.current?.focus();
    } catch (reason) {
      console.error(reason);
      setError("Повідомлення не надіслано. Перевірте підключення та правила Firebase.");
    } finally { setSending(false); }
  }

  function composerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); }
  }

  if (!user) {
    return <main className="welcome-screen">
      <form className="welcome-card" onSubmit={enter}>
        <div className="brand-mark">✉</div>
        <p className="eyebrow">ПРОСТІР ДЛЯ СПІЛКУВАННЯ</p>
        <h1>Усі на зв’язку.<br /><span>Усе просто.</span></h1>
        <p className="welcome-copy">Увійдіть через Google або приєднайтеся за нікнеймом.</p>
        <button className="google-button" type="button" onClick={() => void signInGoogle()} disabled={!auth || authLoading}>
          <span className="google-g">G</span>{authLoading ? "Виконуємо вхід…" : "Продовжити з Google"}
        </button>
        <div className="login-divider"><span>або за нікнеймом</span></div>
        <label htmlFor="nickname">Як до вас звертатися?</label>
        <input id="nickname" maxLength={24} placeholder="Ваш нікнейм" value={nickname} onChange={event => setNickname(event.target.value)} />
        {error && <p className="error-text">{error}</p>}
        <button className="primary-button" type="submit" disabled={!nickname.trim()}>Увійти до чату <span>→</span></button>
        <p className="privacy-note">Нікнейм зберігається на цьому пристрої</p>
      </form>
    </main>;
  }

  return <main className="chat-shell">
    <header className="chat-header">
      <div className="brand-mark small">✉</div>
      <div className="header-copy">
        <h1>Загальний чат</h1>
        <p><span className={database && !error ? "status-dot" : "status-dot offline"} />{error ? "Проблема з підключенням" : database ? "Спільна розмова · наживо" : "Підключення до Firebase…"}</p>
      </div>
      <div className="current-user"><Avatar name={user.name} photoURL={user.photoURL} size="small" /><span className="current-user-name">{user.name}</span></div>
      <button className="logout-button" onClick={() => void signOut()} title="Вийти" aria-label="Вийти">↪</button>
    </header>
    {error && <div className="connection-alert">{error}</div>}
    <div className="chat-layout">
      <section className="message-feed" ref={feedRef} onScroll={handleScroll} aria-live="polite">
        {messages.length === 0 ? <div className="empty-state">
          <div className="empty-icon">✦</div><h2>Почніть розмову</h2>
          <p>Тут з’являтимуться повідомлення всіх учасників. Напишіть перше!</p>
        </div> : messages.map((message, index) => {
          const mine = message.senderId === user.id;
          const previous = messages[index - 1];
          const showDay = !previous || formatDay(previous.createdAt || 0) !== formatDay(message.createdAt || 0);
          const read = Object.keys(message.readBy ?? {}).some(id => id !== message.senderId);
          return <div className={`message-group ${mine ? "mine" : ""}`} key={message.id}>
            {showDay && <div className="date-divider"><span>{formatDay(message.createdAt || Date.now())}</span></div>}
            <article className={`message-row ${mine ? "own-message" : ""}`}>
              {!mine && <Avatar name={message.senderName || "Учасник"} photoURL={message.senderPhotoURL} size="small" />}
              <div className="message-bubble">
                {!mine && <div className="message-author">{message.senderName || "Учасник"}</div>}
                <p>{message.text}</p>
                <div className="message-meta"><time>{formatTime(message.createdAt || Date.now())}</time>
                  {mine && <span className={read ? "read-status is-read" : "read-status"}>{read ? "✓✓ Прочитано" : "✓ Надіслано"}</span>}
                </div>
              </div>
            </article>
          </div>;
        })}
      </section>
      <aside className="online-panel">
        <div className="online-heading"><h2>Зараз онлайн</h2><span>{onlineUsers.length}</span></div>
        {onlineUsers.length ? <ul className="online-list">{onlineUsers.map(person => <li key={person.id}>
          <Avatar name={person.name} photoURL={person.photoURL} size="small" />
          <span className="online-name">{person.name}{person.id === user.id ? " (ви)" : ""}</span><i className="online-dot" />
        </li>)}</ul> : <p className="online-empty">Поки нікого немає</p>}
      </aside>
    </div>
    <footer className="composer-area">
      <form className="composer" onSubmit={event => void send(event)}>
        <textarea ref={textareaRef} rows={1} maxLength={4000} placeholder="Написати повідомлення…" aria-label="Текст повідомлення"
          value={draft} onChange={event => {
            setDraft(event.target.value); event.target.style.height = "auto";
            event.target.style.height = `${Math.min(event.target.scrollHeight, 140)}px`;
          }} onKeyDown={composerKeyDown} disabled={!database || Boolean(error)} />
        <button className="send-button" type="submit" disabled={!draft.trim() || sending || !database || Boolean(error)} aria-label="Надіслати повідомлення">{sending ? "…" : "➤"}</button>
      </form>
      <p className="composer-hint">Enter — надіслати <span>·</span> Shift + Enter — новий рядок</p>
    </footer>
  </main>;
}
