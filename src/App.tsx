
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  BookOpen, Plus, Search, Sun, Moon, Eye, EyeOff,
  Pencil, Trash2, Folder, BriefcaseBusiness, Lightbulb,
  ListChecks, Bookmark, LogIn, LogOut, X, Save, ShieldCheck
} from "lucide-react";
import { supabase, isSupabaseConfigured } from "./supabase";

type Note = {
  id: string;
  title: string;
  content: string;
  category: string;
  created_at: string;
};

const categories = [
  { name: "Работа и проекты", icon: BriefcaseBusiness },
  { name: "Мои задачи", icon: ListChecks },
  { name: "Идеи", icon: Lightbulb },
  { name: "Важное", icon: Bookmark },
  { name: "Разное", icon: Folder }
];

const mask = (value: string) =>
  value ? "*".repeat(Math.min(value.length, 50)) : "********";

async function hashPin(pin: string) {
  const data = new TextEncoder().encode(pin);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map(x => x.toString(16).padStart(2, "0"))
    .join("");
}

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [dark, setDark] = useState(
    () => localStorage.getItem("bix-theme") === "dark"
  );
  const [hidden, setHidden] = useState(true);
  const [pin, setPin] = useState("");
  const [pinHash, setPinHash] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [pinReady, setPinReady] = useState(false);
  const [pinError, setPinError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Все заметки");
  const [editing, setEditing] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Разное");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        setSession(newSession);
        setHidden(true);
        setPinReady(false);
      }
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user?.id) {
      setNotes([]);
      return;
    }

    const load = async () => {
      if (!supabase) return;
      setLoading(true);

      const { data, error } = await supabase
        .from("notes")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        alert("Не удалось загрузить заметки: " + error.message);
      } else {
        setNotes((data || []) as Note[]);
      }
      setLoading(false);
    };

    load();

    const stored = localStorage.getItem(
      "bix-pin-" + session.user.id
    );

    setPinHash(stored || "");
    setPinReady(false);
    setHidden(true);
  }, [session?.user?.id]);

  const visibleNotes = useMemo(() => {
    return notes.filter(note => {
      const matchesSearch =
        note.title.toLowerCase().includes(search.toLowerCase()) ||
        note.content.toLowerCase().includes(search.toLowerCase());

      const matchesCategory =
        category === "Все заметки" || note.category === category;

      return matchesSearch && matchesCategory;
    });
  }, [notes, search, category]);

  function changeTheme() {
    const next = !dark;
    setDark(next);
    localStorage.setItem("bix-theme", next ? "dark" : "light");
  }

  async function login() {
    if (!supabase) return;

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin + window.location.pathname
      }
    });

    if (error) alert(error.message);
  }

  async function logout() {
    if (!supabase) return;
    setHidden(true);
    setPinReady(false);
    await supabase.auth.signOut();
  }

  async function setupPin(e: FormEvent) {
    e.preventDefault();

    if (!/^\d{6}$/.test(pin)) {
      setPinError("Введите ровно 6 цифр.");
      return;
    }

    if (!session) return;

    const hash = await hashPin(pin);
    localStorage.setItem("bix-pin-" + session.user.id, hash);
    setPinHash(hash);
    setPin("");
    setPinInput("");
    setPinReady(true);
    setHidden(false);
    setPinError("");
  }

  async function unlock(e: FormEvent) {
    e.preventDefault();

    if (!/^\d{6}$/.test(pinInput)) {
      setPinError("Введите шестизначный код.");
      return;
    }

    const hash = await hashPin(pinInput);

    if (hash === pinHash) {
      setHidden(false);
      setPinReady(true);
      setPinInput("");
      setPinError("");
    } else {
      setPinError("Неверный код. Попробуйте ещё раз.");
      setPinInput("");
    }
  }

  function startNewNote() {
    setEditing(null);
    setTitle("");
    setContent("");
    setSelectedCategory("Разное");
  }

  function editNote(note: Note) {
    setEditing(note);
    setTitle(note.title);
    setContent(note.content);
    setSelectedCategory(note.category);
  }

  async function saveNote(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !session || !title.trim()) return;

    setSaving(true);

    const values = {
      title: title.trim(),
      content,
      category: selectedCategory,
      user_id: session.user.id
    };

    const result = editing
      ? await supabase.from("notes")
          .update(values).eq("id", editing.id)
          .select().single()
      : await supabase.from("notes")
          .insert(values).select().single();

    if (result.error) {
      alert("Ошибка сохранения: " + result.error.message);
    } else if (result.data) {
      if (editing) {
        setNotes(old => old.map(n =>
          n.id === editing.id ? result.data as Note : n
        ));
      } else {
        setNotes(old => [result.data as Note, ...old]);
      }
      setEditing(null);
    }

    setSaving(false);
  }

  async function deleteNote(id: string) {
    if (!supabase || !confirm("Удалить эту заметку?")) return;

    const { error } = await supabase.from("notes").delete().eq("id", id);

    if (error) {
      alert("Не удалось удалить заметку: " + error.message);
    } else {
      setNotes(old => old.filter(n => n.id !== id));
    }
  }

  if (loading) {
    return <div className="app"><div className="container empty">Загрузка BIX Notes...</div></div>;
  }

  return (
    <div className={`app ${dark ? "dark" : ""}`}>
      <div className="container">

        <header className="header">
          <div>
            <div className="logo">
              <BookOpen size={27} style={{ verticalAlign: "middle" }} /> BIX Notes
            </div>
            <div className="subtitle">Твоё личное пространство</div>
          </div>

          <div className="actions">
            <button className="btn" onClick={changeTheme}>
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            {session && (
              <button className="btn" onClick={logout}>
                <LogOut size={17} /> Выход
              </button>
            )}
          </div>
        </header>

        {!isSupabaseConfigured ? (
          <div className="panel empty">
            <ShieldCheck size={40} />
            <h2>Настройка BIX Notes</h2>
            <p>Сначала необходимо подключить базу Supabase.</p>
          </div>
        ) : !session ? (
          <div className="panel empty">
            <BookOpen size={48} />
            <h2>Добро пожаловать в BIX Notes</h2>
            <p>Твои личные заметки всегда под рукой.</p>
            <button className="btn primary" onClick={login}>
              <LogIn size={18} /> Войти через Google
            </button>
          </div>
        ) : (
          <>
            <div className="panel">
              <div className="actions" style={{ justifyContent: "space-between" }}>
                <div>
                  <h2 style={{ margin: "0 0 5px" }}>Мои заметки</h2>
                  <div className="subtitle">
                    Всего записей: {notes.length}
                  </div>
                </div>

                <div className="actions">
                  <button
                    className="btn"
                    onClick={() => {
                      if (hidden) {
                        setPinError("");
                      } else {
                        setHidden(true);
                        setPinReady(false);
                      }
                    }}
                  >
                    <EyeOff size={17} /> Скрыть
                  </button>

                  <button
                    className="btn primary"
                    onClick={() => {
                      setPinError("");
                      setPinInput("");
                    }}
                  >
                    <Eye size={17} /> Показать
                  </button>
                </div>
              </div>

              {hidden && (
                <div className="subtitle" style={{ marginTop: 15 }}>
                  <ShieldCheck size={15} /> Тексты заметок скрыты
                </div>
              )}
            </div>

            <div className="categories">
              <button
                className={`category ${category === "Все заметки" ? "active" : ""}`}
                onClick={() => setCategory("Все заметки")}
              >
                <BookOpen size={21} />
                <strong>Все заметки</strong>
                <small>{notes.length} записей</small>
              </button>

              {categories.map(item => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.name}
                    className={`category ${category === item.name ? "active" : ""}`}
                    onClick={() => setCategory(item.name)}
                  >
                    <Icon size={21} />
                    <strong>{item.name}</strong>
                    <small>
                      {notes.filter(n => n.category === item.name).length} записей
                    </small>
                  </button>
                );
              })}
            </div>

            <div className="panel">
              <div className="actions">
                <input
                  className="search"
                  placeholder="Поиск по заметкам..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
                <button className="btn gold" onClick={startNewNote}>
                  <Plus size={18} /> Новая заметка
                </button>
              </div>
            </div>

            <div className="notes-grid">
              {visibleNotes.map(note => (
                <article className="note" key={note.id}>
                  <div className="subtitle">{hidden ? "********" : note.category}</div>

                  <h3>{hidden ? mask(note.title) : note.title}</h3>

                  <p>
                    {hidden
                      ? mask(note.content)
                      : note.content || "Нет текста"}
                  </p>

                  <div className="note-actions">
                    <button
                      className="btn"
                      disabled={hidden}
                      onClick={() => editNote(note)}
                    >
                      <Pencil size={16} /> Изменить
                    </button>
                    <button
                      className="btn"
                      disabled={hidden}
                      onClick={() => deleteNote(note.id)}
                    >
                      <Trash2 size={16} /> Удалить
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {!visibleNotes.length && (
              <div className="panel empty">
                <BookOpen size={35} />
                <h3>Заметок пока нет</h3>
                <p>Создай первую запись.</p>
              </div>
            )}

            {editing !== null || title !== "" || content !== "" ? (
              <div className="panel modal">
                <div className="actions" style={{ justifyContent: "space-between" }}>
                  <h2>{editing ? "Редактировать" : "Новая заметка"}</h2>
                  <button className="btn" onClick={startNewNote}>
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={saveNote}>
                  <label>Название</label>
                  <input
                    className="field"
                    required
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="Название заметки"
                  />

                  <label>Категория</label>
                  <select
                    className="field"
                    value={selectedCategory}
                    onChange={e => setSelectedCategory(e.target.value)}
                  >
                    {categories.map(c => (
                      <option key={c.name}>{c.name}</option>
                    ))}
                  </select>

                  <label>Содержание</label>
                  <textarea
                    className="editor"
                    value={content}
                    onChange={e => setContent(e.target.value)}
                    placeholder="Запиши здесь свои мысли..."
                  />

                  <div className="actions">
                    <button className="btn primary" disabled={saving}>
                      <Save size={17} />
                      {saving ? "Сохранение..." : "Сохранить"}
                    </button>
                    <button type="button" className="btn" onClick={startNewNote}>
                      Отмена
                    </button>
                  </div>
                </form>
              </div>
            ) : null}
          </>
        )}
      </div>

      {session && hidden && (
        <div className="lock-screen">
          <div className="lock-card">
            <ShieldCheck size={42} />
            <h2>Заметки скрыты</h2>
            <p>Введи шестизначный код, чтобы показать записи.</p>

            {!pinHash ? (
              <form onSubmit={setupPin}>
                <input
                  className="field"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={e => setPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••••"
                />
                <button className="btn primary" type="submit">
                  Установить код
                </button>
              </form>
            ) : (
              <form onSubmit={unlock}>
                <input
                  className="field"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={e => setPinInput(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••••"
                />
                <button className="btn primary" type="submit">
                  <Eye size={17} /> Показать заметки
                </button>
              </form>
            )}

            {pinError && <p style={{ color: "red" }}>{pinError}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
