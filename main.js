const { app, BrowserWindow, ipcMain, shell, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { autoUpdater } = require("electron-updater");

const REMOTE_GAMES = "https://raw.githubusercontent.com/Agama12345/epository/main/games.json";
const REMOTE_BASE = "https://raw.githubusercontent.com/Agama12345/epository/main/";

if (!app.requestSingleInstanceLock()) app.quit();

let win;
const dataDir = () => app.getPath("userData");
const accountsFile = () => path.join(dataDir(), "accounts.json");

/* ---------- accounts (kept on this computer) ---------- */
function readAccounts() {
  try {
    return JSON.parse(fs.readFileSync(accountsFile(), "utf8"));
  } catch {
    return { users: {}, current: "" };
  }
}
function writeAccounts(data) {
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(accountsFile(), JSON.stringify(data, null, 2));
}
const hash = (password, salt) => crypto.scryptSync(password, salt, 32).toString("hex");
const keyOf = (name) => name.trim().toLowerCase();

function current() {
  const data = readAccounts();
  const user = data.current ? data.users[data.current] : null;
  return { data, user };
}

ipcMain.handle("acc:state", () => {
  const { user } = current();
  return user ? { name: user.name, created: user.created } : null;
});

ipcMain.handle("acc:register", (_e, name, password, remember) => {
  name = String(name || "").trim();
  password = String(password || "");
  if (!/^[\p{L}0-9_-]{3,16}$/u.test(name)) return { error: "Nazwa: 3 do 16 znaków (litery, cyfry, _ lub -)." };
  if (password.length < 4) return { error: "Hasło musi mieć co najmniej 4 znaki." };
  const data = readAccounts();
  if (data.users[keyOf(name)]) return { error: "Takie konto już jest na tym komputerze." };
  const salt = crypto.randomBytes(16).toString("hex");
  data.users[keyOf(name)] = { name, salt, hash: hash(password, salt), created: Date.now(), library: {} };
  data.current = keyOf(name);
  data.remember = remember !== false;
  writeAccounts(data);
  return { ok: true, name };
});

ipcMain.handle("acc:list", () => Object.values(readAccounts().users).map((u) => u.name));

ipcMain.handle("acc:export", async () => {
  const data = readAccounts();
  const { filePath, canceled } = await dialog.showSaveDialog(win, {
    title: "Zapisz kopię kont",
    defaultPath: "AGgames-konta.json",
    filters: [{ name: "Kopia kont AGgames", extensions: ["json"] }],
  });
  if (canceled || !filePath) return { canceled: true };
  fs.writeFileSync(filePath, JSON.stringify({ aggames: 1, users: data.users }, null, 2));
  return { ok: true, count: Object.keys(data.users).length };
});

ipcMain.handle("acc:import", async () => {
  const { filePaths, canceled } = await dialog.showOpenDialog(win, {
    title: "Wczytaj kopię kont",
    properties: ["openFile"],
    filters: [{ name: "Kopia kont AGgames", extensions: ["json"] }],
  });
  if (canceled || !filePaths[0]) return { canceled: true };
  try {
    const incoming = JSON.parse(fs.readFileSync(filePaths[0], "utf8"));
    if (!incoming || incoming.aggames !== 1 || typeof incoming.users !== "object") throw new Error();
    const data = readAccounts();
    let added = 0;
    for (const [key, user] of Object.entries(incoming.users)) {
      if (!user || !user.name || !user.salt || !user.hash) continue;
      const mine = data.users[key];
      if (!mine) {
        data.users[key] = { ...user, library: user.library || {} };
        added++;
      } else if (mine.hash === user.hash) {
        // same account: keep the longer play time for every game
        for (const [id, entry] of Object.entries(user.library || {})) {
          const cur = mine.library[id];
          if (!cur) mine.library[id] = entry;
          else if ((entry.minutes || 0) > cur.minutes) mine.library[id] = { ...cur, minutes: entry.minutes, last: Math.max(cur.last || 0, entry.last || 0) };
        }
      }
    }
    writeAccounts(data);
    return { ok: true, added };
  } catch {
    return { error: "To nie jest kopia kont z AGgames." };
  }
});

ipcMain.handle("acc:login", (_e, name, password, remember) => {
  const data = readAccounts();
  const user = data.users[keyOf(String(name || ""))];
  if (!user) return { error: "Zła nazwa albo hasło." };
  const a = Buffer.from(hash(String(password || ""), user.salt), "hex");
  const b = Buffer.from(user.hash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { error: "Zła nazwa albo hasło." };
  data.current = keyOf(name);
  data.remember = remember !== false;
  writeAccounts(data);
  return { ok: true, name: user.name };
});

ipcMain.handle("acc:logout", () => {
  const data = readAccounts();
  data.current = "";
  writeAccounts(data);
  return true;
});

/* ---------- library ---------- */
ipcMain.handle("lib:get", () => {
  const { user } = current();
  return user ? user.library : {};
});
ipcMain.handle("lib:add", (_e, id) => {
  const { data, user } = current();
  if (!user) return false;
  if (!user.library[id]) user.library[id] = { added: Date.now(), minutes: 0, last: 0 };
  writeAccounts(data);
  return true;
});
ipcMain.handle("lib:remove", (_e, id) => {
  const { data, user } = current();
  if (!user) return false;
  delete user.library[id];
  writeAccounts(data);
  return true;
});

/* ---------- game list: newest from GitHub, the bundled copy when offline ---------- */
const bundled = () => JSON.parse(fs.readFileSync(path.join(__dirname, "games.json"), "utf8"));
async function timedFetch(url, ms = 4000, options = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: ctl.signal, headers: { "User-Agent": "AGgames", ...(options.headers || {}) } });
  } finally {
    clearTimeout(timer);
  }
}
ipcMain.handle("games:list", async () => {
  try {
    const res = await timedFetch(REMOTE_GAMES);
    if (res.ok) {
      const json = await res.json();
      if (json && Array.isArray(json.games)) return { games: json.games, base: REMOTE_BASE };
    }
  } catch {}
  return { games: bundled().games, base: "" };
});

/* ---------- playing: the web version is kept on disk, then opened in its own window ---------- */
const gameDir = (id) => path.join(dataDir(), "games", id);
const progress = (id, state, text) => win && !win.isDestroyed() && win.webContents.send("game:progress", { id, state, text });

async function ensureGame(game) {
  const dir = gameDir(game.id);
  const file = path.join(dir, "index.html");
  const metaFile = path.join(dir, "meta.json");
  fs.mkdirSync(dir, { recursive: true });
  let meta = {};
  try {
    meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
  } catch {}
  let tag = "";
  try {
    const res = await timedFetch(`https://api.github.com/repos/${game.web.repo}/releases/latest`, 6000, { headers: { Accept: "application/vnd.github+json" } });
    if (res.ok) tag = (await res.json()).tag_name || "";
  } catch {}
  if (fs.existsSync(file) && (!tag || tag === meta.tag)) return file;
  progress(game.id, "download", fs.existsSync(file) ? "Pobieram nową wersję…" : "Pobieram grę…");
  try {
    const res = await timedFetch(`https://github.com/${game.web.repo}/releases/latest/download/${game.web.asset}`, 120000);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(file + ".part", buf);
    fs.renameSync(file + ".part", file);
    fs.writeFileSync(metaFile, JSON.stringify({ tag, size: buf.length, at: Date.now() }));
  } catch (error) {
    if (fs.existsSync(file)) return file; // offline: play the copy that is already here
    throw new Error("Nie udało się pobrać gry (" + error.message + "). Sprawdź internet i spróbuj jeszcze raz.");
  }
  return file;
}

const running = new Map();
ipcMain.handle("game:play", async (_e, id) => {
  const { games } = bundled();
  let list = games;
  try {
    const res = await timedFetch(REMOTE_GAMES, 2500);
    if (res.ok) list = (await res.json()).games || games;
  } catch {}
  const game = list.find((g) => g.id === id);
  if (!game || !game.web) return { error: "Tej gry jeszcze nie można uruchomić." };
  if (running.has(id)) {
    const w = running.get(id);
    if (!w.isDestroyed()) {
      w.focus();
      return { ok: true };
    }
  }
  const { data, user } = current();
  if (!user) return { error: "Najpierw zaloguj się na konto." };
  try {
    const file = await ensureGame(game);
    const started = Date.now();
    const w = new BrowserWindow({
      width: 1280,
      height: 760,
      title: game.name,
      icon: path.join(__dirname, "build", "icon.png"),
      autoHideMenuBar: true,
      backgroundColor: "#000000",
      webPreferences: { partition: `persist:game-${id}`, contextIsolation: true, sandbox: true },
    });
    w.setMenuBarVisibility(false);
    w.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) shell.openExternal(url);
      return { action: "deny" };
    });
    w.loadFile(file);
    running.set(id, w);
    progress(id, "playing", "Grasz…");
    w.on("closed", () => {
      running.delete(id);
      const fresh = readAccounts();
      const u = fresh.users[keyOf(user.name)];
      if (u) {
        const entry = u.library[id] || (u.library[id] = { added: Date.now(), minutes: 0, last: 0 });
        entry.minutes += Math.max(1, Math.round((Date.now() - started) / 60000));
        entry.last = Date.now();
        writeAccounts(fresh);
      }
      progress(id, "idle", "");
      win && !win.isDestroyed() && win.webContents.send("lib:changed");
    });
    // make sure the game is in the library
    if (!user.library[id]) {
      user.library[id] = { added: Date.now(), minutes: 0, last: 0 };
      writeAccounts(data);
    }
    return { ok: true };
  } catch (error) {
    progress(id, "idle", "");
    return { error: error.message };
  }
});

ipcMain.handle("open:external", (_e, url) => {
  if (/^https:\/\//.test(String(url))) shell.openExternal(url);
});
ipcMain.handle("app:version", () => app.getVersion());

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 740,
    minWidth: 900,
    minHeight: 600,
    title: "AGgames",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    backgroundColor: "#f4d9a6",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: false },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, "app", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
}

/* ---------- updates: new launcher versions download in the background from GitHub Releases ---------- */
const logUpdate = (text) => {
  try { fs.appendFileSync(path.join(dataDir(), "update.log"), new Date().toISOString() + " " + text + "\n"); } catch {}
};
const sendUpdate = (data) => win && !win.isDestroyed() && win.webContents.send("upd:state", data);
function setupUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-available", (info) => sendUpdate({ state: "downloading", version: info.version, percent: 0 }));
  autoUpdater.on("download-progress", (p) => sendUpdate({ state: "downloading", percent: Math.round(p.percent) }));
  autoUpdater.on("update-downloaded", (info) => sendUpdate({ state: "ready", version: info.version }));
  autoUpdater.logger = { info: (t) => logUpdate("info " + t), warn: (t) => logUpdate("warn " + t), error: (t) => logUpdate("error " + t), debug: () => {} };
  autoUpdater.on("update-not-available", () => sendUpdate({ state: "none" }));
  autoUpdater.on("error", (e) => sendUpdate({ state: "error", message: String((e && e.message) || e).split("\n")[0].slice(0, 140) }));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 4000);
  setInterval(check, 30 * 60 * 1000);
}
ipcMain.handle("upd:check", async () => {
  if (!app.isPackaged) return { state: "dev" };
  try {
    const r = await autoUpdater.checkForUpdates();
    return r && r.updateInfo && r.updateInfo.version !== app.getVersion() ? { state: "found", version: r.updateInfo.version } : { state: "none" };
  } catch (e) {
    return { state: "error", message: String((e && e.message) || e).split("\n")[0].slice(0, 140) };
  }
});
ipcMain.handle("upd:install", () => autoUpdater.quitAndInstall(true, true));

app.whenReady().then(() => {
  createWindow();
  setupUpdates();
});
app.on("second-instance", () => win && (win.isMinimized() && win.restore(), win.focus()));
app.on("before-quit", () => {
  // "zapamiętaj mnie" off: the next start asks for the password again
  const data = readAccounts();
  if (data.current && data.remember === false) {
    data.current = "";
    writeAccounts(data);
  }
});
app.on("window-all-closed", () => app.quit());
