import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut,
  type Auth, type User as FirebaseUser,
} from "firebase/auth";
import {
  get, onDisconnect, onValue, push, ref, remove, serverTimestamp, set, update,
  type Database,
} from "firebase/database";
import { connectFirebase } from "./firebase";
import type { ChatMessage, ChatUser, OnlineUser } from "./types";

const USER_KEY = "razom-user";
const GENERAL_CHAT = "general";
const GENERAL_MESSAGE_RETENTION_MS = 24 * 60 * 60 * 1000;
const GENERAL_MESSAGE_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
type ChatSummary = { peerId: string; peerName: string; peerPhotoURL?: string; lastMessage?: string; updatedAt?: number };
type ChatSelection = { id: string; kind: "general" | "direct"; peer?: ChatUser };

function getSavedUser(): ChatUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === "object" && "id" in value && "name" in value &&
      typeof value.id === "string" && typeof value.name === "string" && "authType" in value && value.authType === "google") {
      return { id: value.id, name: value.name,
        photoURL: "photoURL" in value && typeof value.photoURL === "string" ? value.photoURL : undefined,
        authType: "google" };
    }
  } catch { localStorage.removeItem(USER_KEY); }
  return null;
}

function fromFirebaseUser(value: FirebaseUser): ChatUser {
  return { id: value.uid, name: value.displayName?.trim() || value.email?.split("@")[0] || "Користувач",
    photoURL: value.photoURL || undefined, authType: "google" };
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
  const date = new Date(timestamp); const today = new Date(); const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Сьогодні";
  if (date.toDateString() === yesterday.toDateString()) return "Вчора";
  return new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" }).format(date);
}

function directChatId(first: string, second: string) {
  return `dm_${[first, second].sort().map(encodeURIComponent).join("__")}`;
}

export default function App() {
  const [user, setUser] = useState<ChatUser | null>(getSavedUser);
  const [database, setDatabase] = useState<Database | null>(null);
  const [auth, setAuth] = useState<Auth | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [directory, setDirectory] = useState<ChatUser[]>([]);
  const [chatSummaries, setChatSummaries] = useState<Record<string, ChatSummary>>({});
  const [selection, setSelection] = useState<ChatSelection>({ id: GENERAL_CHAT, kind: "general" });
  const [mobileListOpen, setMobileListOpen] = useState(true);
  const [search, setSearch] = useState("");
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
      setDatabase(db); setAuth(firebaseAuth);
      onAuthStateChanged(firebaseAuth, firebaseUser => {
        const hasGoogleProvider = firebaseUser?.providerData.some(provider => provider.providerId === "google.com");
        if (firebaseUser && hasGoogleProvider) {
          const next = fromFirebaseUser(firebaseUser);
          localStorage.setItem(USER_KEY, JSON.stringify(next)); setUser(next);
        } else {
          if (firebaseUser) { localStorage.removeItem(USER_KEY); void firebaseSignOut(firebaseAuth); }
          const saved = getSavedUser();
          if (saved) localStorage.removeItem(USER_KEY);
          setUser(null);
        }
      });
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Не вдалося підключитися до Firebase."); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!database || !user) return;
    const path = selection.kind === "general" ? "messages" : `chats/${selection.id}/messages`;
    const unsubscribe = onValue(ref(database, path), snapshot => {
      const raw = snapshot.val() as Record<string, Omit<ChatMessage, "id">> | null;
      const cutoff = Date.now() - GENERAL_MESSAGE_RETENTION_MS;
      const next = Object.entries(raw ?? {}).filter(([, message]) => selection.kind !== "general" ||
        typeof message.createdAt !== "number" || message.createdAt >= cutoff)
        .map(([id, message]) => ({ id, ...message }))
        .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
      setMessages(next);
      if (selection.kind === "direct") {
        const latest = next[next.length - 1];
        if (latest) void update(ref(database), {
          [`userChats/${user.id}/${selection.id}/lastMessage`]: latest.text.slice(0, 120),
          [`userChats/${user.id}/${selection.id}/updatedAt`]: latest.createdAt || Date.now(),
        }).catch(reason => console.error("Chat preview update failed", reason));
      }
      const updates: Record<string, boolean> = {};
      next.forEach(message => {
        if (message.senderId !== user.id && !message.readBy?.[user.id]) updates[`${path}/${message.id}/readBy/${user.id}`] = true;
      });
      if (Object.keys(updates).length) void update(ref(database), updates).catch(reason => console.error("Read receipt update failed", reason));
    }, reason => setError(reason.message));
    return unsubscribe;
  }, [database, user, selection]);

  useEffect(() => {
    if (!database || !user) return;
    let running = false;
    const cleanupExpiredMessages = async () => {
      if (running) return;
      running = true;
      try {
        const [snapshot, offsetSnapshot] = await Promise.all([
          get(ref(database, "messages")),
          get(ref(database, ".info/serverTimeOffset")),
        ]);
        const serverNow = Date.now() + (Number(offsetSnapshot.val()) || 0);
        const cutoff = serverNow - GENERAL_MESSAGE_RETENTION_MS;
        const raw = snapshot.val() as Record<string, Pick<ChatMessage, "createdAt">> | null;
        const updates: Record<string, null> = {};
        Object.entries(raw ?? {}).forEach(([id, message]) => {
          if (typeof message.createdAt === "number" && message.createdAt < cutoff) updates[`messages/${id}`] = null;
        });
        if (Object.keys(updates).length) await update(ref(database), updates);
      } catch (reason) {
        console.warn("Expired group messages cleanup failed", reason);
      } finally {
        running = false;
      }
    };
    void cleanupExpiredMessages();
    const timer = window.setInterval(() => void cleanupExpiredMessages(), GENERAL_MESSAGE_CLEANUP_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [database, user]);

  useEffect(() => {
    const feed = feedRef.current;
    if (feed && stickToBottom.current) feed.scrollTop = feed.scrollHeight;
  }, [messages, selection]);

  useEffect(() => {
    if (!database || !user) { setDirectory([]); return; }
    const profile = ref(database, `users/${user.id}`);
    void update(profile, { id: user.id, name: user.name, photoURL: user.photoURL || null, updatedAt: serverTimestamp() })
      .catch(reason => setError(`Не вдалося зберегти профіль для пошуку: ${reason.message}`));
    const unsubscribeDirectory = onValue(ref(database, "users"), snapshot => {
      const raw = snapshot.val() as Record<string, ChatUser> | null;
      setDirectory(Object.values(raw ?? {}).filter(person => person.id !== user.id)
        .map(person => ({ ...person, authType: "google" as const }))
        .sort((a, b) => a.name.localeCompare(b.name, "uk")));
    }, reason => console.error("User directory failed", reason));
    const unsubscribeChats = onValue(ref(database, `userChats/${user.id}`), snapshot => {
      setChatSummaries((snapshot.val() as Record<string, ChatSummary> | null) ?? {});
    }, reason => console.error("Chat list failed", reason));
    return () => { unsubscribeDirectory(); unsubscribeChats(); };
  }, [database, user]);

  useEffect(() => {
    if (!database || !user) return;
    const unsubscribe = onValue(ref(database, "online"), snapshot => {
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
      void onDisconnect(sessionRef).remove().then(() => set(sessionRef, { name: user.name, photoURL: user.photoURL || null, connectedAt: serverTimestamp() }))
        .catch(reason => console.error("Presence setup failed", reason));
    });
    return () => { unsubscribe(); unsubscribeConnection(); void remove(ref(database, `online/${user.id}/${sessionId.current}`)); };
  }, [database, user]);

  function handleScroll() {
    const feed = feedRef.current;
    if (feed) stickToBottom.current = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 140;
  }

  async function signInGoogle() {
    if (!auth || authLoading) return;
    setAuthLoading(true); setError("");
    try { const result = await signInWithPopup(auth, new GoogleAuthProvider()); const next = fromFirebaseUser(result.user); localStorage.setItem(USER_KEY, JSON.stringify(next)); setUser(next); }
    catch (reason) {
      console.error("Google sign-in failed", reason);
      const code = typeof reason === "object" && reason !== null && "code" in reason ? String((reason as { code?: unknown }).code || "") : "";
      const messages: Record<string, string> = {
        "auth/operation-not-allowed": "Вхід через Google вимкнено. Увімкніть його у Firebase Console → Authentication → Sign-in method.",
        "auth/unauthorized-domain": "Додайте домен сайту до Firebase Authentication → Authorized domains.",
        "auth/popup-blocked": "Браузер заблокував вікно Google. Дозвольте спливаючі вікна та спробуйте ще раз.",
        "auth/popup-closed-by-user": "Вікно входу Google було закрито до завершення авторизації.",
        "auth/network-request-failed": "Немає зв’язку із сервісом авторизації. Перевірте інтернет-з’єднання.",
      };
      setError(messages[code] || `Не вдалося увійти через Google.${code ? ` Код помилки: ${code}.` : " Перевірте налаштування Firebase Authentication."}`);
    } finally { setAuthLoading(false); }
  }

  async function signOut() {
    if (auth) await firebaseSignOut(auth);
    localStorage.removeItem(USER_KEY); setUser(null); setMessages([]);
  }

  async function openDirectChat(person: ChatUser) {
    if (!user || !database) return;
    const id = directChatId(user.id, person.id);
    try {
      const chatRef = ref(database, `chats/${id}`);
      const ownIndex = await get(ref(database, `userChats/${user.id}/${id}`));
      if (!ownIndex.exists()) {
        try {
          await set(chatRef, { members: { [user.id]: true, [person.id]: true }, createdAt: serverTimestamp() });
        } catch (reason) {
          const existing = await get(chatRef);
          const members = existing.val()?.members as Record<string, boolean> | undefined;
          if (!members?.[user.id]) throw reason;
        }
      }
      await update(ref(database), {
        [`userChats/${user.id}/${id}/peerId`]: person.id,
        [`userChats/${user.id}/${id}/peerName`]: person.name,
        [`userChats/${user.id}/${id}/peerPhotoURL`]: person.photoURL || null,
        [`userChats/${person.id}/${id}/peerId`]: user.id,
        [`userChats/${person.id}/${id}/peerName`]: user.name,
        [`userChats/${person.id}/${id}/peerPhotoURL`]: user.photoURL || null,
      });
      setSelection({ id, kind: "direct", peer: person }); setSearch(""); setDraft(""); setMobileListOpen(false); stickToBottom.current = true;
    } catch (reason) { setError(`Не вдалося відкрити особистий чат: ${reason instanceof Error ? reason.message : "перевірте правила Firebase"}`); }
  }

  async function send(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault(); const text = draft.trim();
    if (!text || !user || !database || sending || error) return;
    setSending(true);
    try {
      const path = selection.kind === "general" ? "messages" : `chats/${selection.id}/messages`;
      const messageRef = push(ref(database, path));
      await set(messageRef, { text, senderId: user.id, senderName: user.name, senderPhotoURL: user.photoURL || null,
        createdAt: serverTimestamp(), readBy: { [user.id]: true } });
      if (selection.kind === "direct" && selection.peer) {
        const peer = selection.peer;
        await update(ref(database), {
          [`userChats/${user.id}/${selection.id}/peerId`]: peer.id,
          [`userChats/${user.id}/${selection.id}/peerName`]: peer.name,
          [`userChats/${user.id}/${selection.id}/peerPhotoURL`]: peer.photoURL || null,
          [`userChats/${user.id}/${selection.id}/lastMessage`]: text.slice(0, 120),
          [`userChats/${user.id}/${selection.id}/updatedAt`]: serverTimestamp(),
          [`userChats/${peer.id}/${selection.id}/peerId`]: user.id,
          [`userChats/${peer.id}/${selection.id}/peerName`]: user.name,
          [`userChats/${peer.id}/${selection.id}/peerPhotoURL`]: user.photoURL || null,
          [`userChats/${peer.id}/${selection.id}/lastMessage`]: text.slice(0, 120),
          [`userChats/${peer.id}/${selection.id}/updatedAt`]: serverTimestamp(),
        });
      }
      setDraft(""); if (textareaRef.current) textareaRef.current.style.height = "auto"; stickToBottom.current = true; textareaRef.current?.focus();
    } catch (reason) { console.error(reason); setError("Повідомлення не надіслано. Перевірте підключення та правила Firebase."); }
    finally { setSending(false); }
  }

  function composerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); }
  }

  if (!user) {
    return <main className="welcome-screen"><section className="welcome-card">
      <div className="brand-mark">✉</div><p className="eyebrow">ПРОСТІР ДЛЯ СПІЛКУВАННЯ</p>
      <h1>Усі на зв’язку.<br /><span>Усе просто.</span></h1>
      <p className="welcome-copy">Увійдіть через Google, щоб спілкуватися в загальному та особистих чатах.</p>
      <button className="google-button" type="button" onClick={() => void signInGoogle()} disabled={!auth || authLoading}><span className="google-g">G</span>{authLoading ? "Виконуємо вхід…" : "Продовжити з Google"}</button>
      {error && <p className="error-text">{error}</p>}
      <p className="privacy-note">Ваші розмови доступні після входу до акаунта Google</p>
    </section></main>;
  }

  const currentTitle = selection.kind === "general" ? "Загальний чат" : selection.peer?.name || chatSummaries[selection.id]?.peerName || "Особистий чат";
  const normalizedSearch = search.trim().toLocaleLowerCase("uk-UA");
  const foundUsers = directory.filter(person => person.name.toLocaleLowerCase("uk-UA").includes(normalizedSearch)).slice(0, 8);
  const directChats = Object.entries(chatSummaries).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));

  return <main className="chat-shell">
    <header className="chat-header"><div className="brand-mark small">✉</div><div className="header-copy"><h1>Разом</h1><p><span className={database && !error ? "status-dot" : "status-dot offline"} />{error ? "Проблема з підключенням" : database ? "Повідомлення наживо" : "Підключення до Firebase…"}</p></div>
      <div className="current-user"><Avatar name={user.name} photoURL={user.photoURL} size="small" /><span className="current-user-name">{user.name}</span></div>
      <button className="logout-button" onClick={() => void signOut()} title="Вийти" aria-label="Вийти">↪</button>
    </header>
    {error && <div className="connection-alert">{error}<button onClick={() => setError("")} aria-label="Закрити повідомлення">×</button></div>}
    <div className="chat-layout">
      <aside className={`conversation-sidebar ${mobileListOpen ? "" : "mobile-hidden"}`}>
        <div className="sidebar-title"><h2>Повідомлення</h2><span>{directChats.length + 1}</span></div>
        <label className="search-box"><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Пошук людей" aria-label="Пошук людей" /></label>
        {search.trim() && <div className="search-results"><p className="list-caption">КОРИСТУВАЧІ</p>{foundUsers.length ? foundUsers.map(person => <button className="conversation-item" key={person.id} onClick={() => void openDirectChat(person)}><Avatar name={person.name} photoURL={person.photoURL} size="small" /><span className="conversation-copy"><strong>{person.name}</strong><small>Почати особисту розмову</small></span><span className="item-arrow">›</span></button>) : <p className="search-note">Нікого не знайдено</p>}</div>}
        <p className="list-caption">ЧАТИ</p>
        <button className={`conversation-item ${selection.kind === "general" ? "selected" : ""}`} onClick={() => { setSelection({ id: GENERAL_CHAT, kind: "general" }); setMessages([]); setMobileListOpen(false); }}><span className="group-avatar">✦</span><span className="conversation-copy"><strong>Загальний чат</strong><small>Спільна розмова для всіх</small></span><span className="item-arrow">›</span></button>
        {directChats.map(([id, summary]) => <button key={id} className={`conversation-item ${selection.id === id ? "selected" : ""}`} onClick={() => { const peer = directory.find(person => person.id === summary.peerId) || { id: summary.peerId, name: summary.peerName, photoURL: summary.peerPhotoURL, authType: "google" as const }; setSelection({ id, kind: "direct", peer }); setMessages([]); setMobileListOpen(false); }}><Avatar name={summary.peerName || "Користувач"} photoURL={summary.peerPhotoURL} size="small" /><span className="conversation-copy"><strong>{summary.peerName || "Користувач"}</strong><small>{summary.lastMessage || "Нова розмова"}</small></span>{onlineUsers.some(person => person.id === summary.peerId) && <i className="online-dot" />}</button>)}
      </aside>
      <div className={`conversation-main ${mobileListOpen ? "mobile-hidden" : ""}`}>
        <header className="active-chat-header"><button className="back-button" onClick={() => setMobileListOpen(true)} aria-label="До списку чатів">‹</button>
          {selection.kind === "direct" ? <Avatar name={currentTitle} photoURL={selection.peer?.photoURL} size="small" /> : <span className="group-avatar small-group">✦</span>}
          <div className="header-copy"><h2>{currentTitle}</h2><p>{selection.kind === "general" ? `${onlineUsers.length} користувачів онлайн` : onlineUsers.some(person => person.id === selection.peer?.id) ? "У мережі" : "Особистий чат"}</p></div>
        </header>
        <div className="chat-layout-inner">
          <section className="message-feed" ref={feedRef} onScroll={handleScroll} aria-live="polite">
            {messages.length === 0 ? <div className="empty-state"><div className="empty-icon">✦</div><h2>{selection.kind === "general" ? "Почніть розмову" : `Напишіть ${currentTitle}`}</h2><p>{selection.kind === "general" ? "Тут з’являтимуться повідомлення всіх учасників. Напишіть перше!" : "Це початок вашої особистої розмови."}</p></div> : messages.map((message, index) => {
              const mine = message.senderId === user.id; const previous = messages[index - 1];
              const showDay = !previous || formatDay(previous.createdAt || 0) !== formatDay(message.createdAt || 0);
              const read = Object.keys(message.readBy ?? {}).some(id => id !== message.senderId);
              return <div className={`message-group ${mine ? "mine" : ""}`} key={message.id}>{showDay && <div className="date-divider"><span>{formatDay(message.createdAt || Date.now())}</span></div>}
                <article className={`message-row ${mine ? "own-message" : ""}`}>{!mine && <Avatar name={message.senderName || "Учасник"} photoURL={message.senderPhotoURL} size="small" />}
                  <div className="message-bubble">{!mine && selection.kind === "general" && <div className="message-author">{message.senderName || "Учасник"}</div>}<p>{message.text}</p>
                    <div className="message-meta"><time>{formatTime(message.createdAt || Date.now())}</time>{mine && <span className={read ? "read-status is-read" : "read-status"}>{read ? "✓✓ Прочитано" : "✓ Надіслано"}</span>}</div>
                  </div>
                </article></div>;
            })}
          </section>
          <aside className="online-panel"><div className="online-heading"><h2>Зараз онлайн</h2><span>{onlineUsers.length}</span></div>
            {onlineUsers.length ? <ul className="online-list">{onlineUsers.map(person => <li key={person.id}><Avatar name={person.name} photoURL={person.photoURL} size="small" /><span className="online-name">{person.name}{person.id === user.id ? " (ви)" : ""}</span><i className="online-dot" /></li>)}</ul> : <p className="online-empty">Поки нікого немає</p>}
          </aside>
        </div>
        <footer className="composer-area"><form className="composer" onSubmit={event => void send(event)}>
          <textarea ref={textareaRef} rows={1} maxLength={4000} placeholder="Написати повідомлення…" aria-label="Текст повідомлення" value={draft} onChange={event => { setDraft(event.target.value); event.target.style.height = "auto"; event.target.style.height = `${Math.min(event.target.scrollHeight, 140)}px`; }} onKeyDown={composerKeyDown} disabled={!database || Boolean(error)} />
          <button className="send-button" type="submit" disabled={!draft.trim() || sending || !database || Boolean(error)} aria-label="Надіслати повідомлення">{sending ? "…" : "➤"}</button>
        </form><p className="composer-hint">Enter — надіслати <span>·</span> Shift + Enter — новий рядок</p></footer>
      </div>
    </div>
  </main>;
}

