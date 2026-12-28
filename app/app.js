const $ = (s, r = document) => r.querySelector(s);
const state = { games: [], base: "", user: null, lib: {}, view: "store", game: "", shot: 0, busy: {} };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const remote = (p) => (window.AG_IMAGES && window.AG_IMAGES[p]) || (state.base ? state.base + p : "../" + p);
/* pictures come from GitHub when online (so new games show up without an update), otherwise from the copy inside the app */
const pic = (g, i = 0, extra = "") => {
  const path = i === -1 ? g.cover : g.screens && g.screens[i];
  if (!path) return `style="background:linear-gradient(${(g.color || ["#2f86c8", "#f2c98a"]).join(",")});${extra}"`;
  return `style="background-image:url('${remote(path)}');${extra}"`;
};
const noPic = (g) => !(g.cover || (g.screens && g.screens.length));
const label = (g) => (noPic(g) ? esc(g.name) : "");
const pegi = (g, small) => g.pegi ? `<span class="pegi a${g.pegi.age}" title="${esc(g.pegi.why || "")}"><small>PEGI</small><b>${g.pegi.age}</b></span>` : "";
const hours = (m) => (m < 60 ? `${m} min` : `${(m / 60).toFixed(1).replace(".", ",")} h`);
const lastText = (t) => (t ? new Date(t).toLocaleDateString("pl-PL") : "jeszcze nie grano");

function toast(text) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

const dunes = "";

/* ---------- login gate ---------- */
async function showGate(mode = "login") {
  const gate = $("#gate");
  const saved = window.ag.accounts ? await window.ag.accounts() : [];
  gate.innerHTML = `<div class="gate">
    <form class="box" id="gform">
      <img src="lizard.png" alt="">
      <h1>AGgames</h1>
      <p class="s">Wszystkie gry są za darmo. Potrzebujesz tylko konta.</p>
      <div class="tabs"><button type="button" data-m="login" class="${mode === "login" ? "on" : ""}">Zaloguj</button><button type="button" data-m="register" class="${mode === "register" ? "on" : ""}">Załóż konto</button></div>
      ${saved.length && mode === "login" ? `<div class="saved">${saved.map((n) => `<button type="button" data-pick="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}
      <label>Nazwa konta</label><input id="gname" maxlength="16" autocomplete="username">
      <label>Hasło</label><input id="gpass" type="password" maxlength="64" autocomplete="${mode === "login" ? "current-password" : "new-password"}">
      <label class="check"><input type="checkbox" id="grem" checked> Zapamiętaj mnie na tym komputerze</label>
      <div id="gerr"></div>
      <button class="btn go" type="submit">${mode === "login" ? "Wchodzę" : "Załóż konto i wejdź"}</button>
      <p class="note">Konta zapisują się na tym komputerze. Kopię możesz zrobić w zakładce Konto.</p>
    </form></div>`;
  gate.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => showGate(b.dataset.m)));
  gate.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => { $("#gname").value = b.dataset.pick; $("#gpass").focus(); }));
  $("#gname").focus();
  $("#gform").onsubmit = async (e) => {
    e.preventDefault();
    const fn = mode === "login" ? window.ag.login : window.ag.register;
    const res = await fn($("#gname").value, $("#gpass").value, $("#grem").checked);
    if (res.error) {
      $("#gerr").innerHTML = `<div class="err">${esc(res.error)}</div>`;
      return;
    }
    gate.innerHTML = "";
    await refreshUser();
    go("store");
  };
}

async function refreshUser() {
  state.user = await window.ag.account();
  state.lib = state.user ? await window.ag.library() : {};
  $("#me").innerHTML = state.user ? `<b>${esc(state.user.name)}</b>${Object.keys(state.lib).length} w bibliotece` : "";
}

/* ---------- views ---------- */
function go(view, game = "") {
  state.view = view;
  state.game = game;
  state.shot = 0;
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.v === (view === "game" ? "store" : view)));
  render();
  $("#main").scrollTop = 0;
}

function render() {
  const main = $("#main");
  if (state.view === "store") main.innerHTML = storeView();
  else if (state.view === "game") main.innerHTML = gameView();
  else if (state.view === "library") main.innerHTML = libraryView();
  else main.innerHTML = accountView();
  bind(main);
}

function hero() {
  const g = state.games.find((x) => !x.soon && x.web) || state.games[0];
  if (!g) return "";
  return `<div class="hero" data-game="${g.id}"><div class="big" ${pic(g, 0)}></div><div class="info"><h3>${esc(g.name)}</h3><p>${esc(g.tagline)}</p><div class="chips">${(g.tags || []).map((t) => `<span>${esc(t)}</span>`).join("")}</div>${g.pegi ? `<div class="pegirow">${pegi(g)}<span>${esc(g.pegi.why || "")}</span></div>` : ""}<div class="btn go">Zobacz grę</div></div></div>`;
}

function card(g) {
  return `<button class="card" data-game="${g.id}"><div class="pic" ${pic(g, -1)}>${label(g)}</div>${pegi(g)}<div class="in"><b>${esc(g.name)}</b><div class="tagline">${esc(g.tagline)}</div><span class="free ${g.soon ? "soon" : ""}">${g.soon ? "wkrótce" : "za darmo"}</span></div></button>`;
}

function storeView() {
  return `<div class="view"><div class="banner"><div class="walk"></div></div>
    ${hero()}
    <h2>Wszystkie gry</h2><div class="grid">${state.games.map(card).join("")}</div></div>`;
}

function actionButtons(g) {
  if (g.soon || !g.web) return `<button class="btn" disabled>Jeszcze nie ma</button>`;
  const busy = state.busy[g.id];
  const inLib = !!state.lib[g.id];
  if (busy) return `<button class="btn go" disabled>${esc(busy.text || "Chwila…")}</button><div class="bar"><i></i></div>`;
  return (inLib ? "" : `<button class="btn" data-add="${g.id}">Dodaj do biblioteki</button>`) + `<button class="btn go" data-play="${g.id}">Zagraj</button>`;
}

function gameView() {
  const g = state.games.find((x) => x.id === state.game);
  if (!g) return storeView();
  const shots = g.screens || [];
  const entry = state.lib[g.id];
  return `<div class="view"><button class="back" data-go="store">‹ wszystkie gry</button><h2 style="margin-top:0">${esc(g.name)}</h2>
    <div class="gp"><div>
      <div class="shot" id="shot" ${shots.length ? `data-zoom="${remote(shots[state.shot])}"` : ""} ${pic(g, state.shot)}>${shots.length ? "" : esc(g.name)}</div>
      ${shots.length > 1 ? `<div class="thumbs">${shots.map((s, i) => `<div data-shot="${i}" class="${i === state.shot ? "on" : ""}" style="background-image:url('${remote(s)}')"></div>`).join("")}</div>` : ""}
      <div class="desc">${(g.desc || []).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
      ${(g.features || []).length ? `<h3 class="sec">Co w niej jest</h3><div class="feats">${g.features.map((f) => `<div class="feat"><b>${esc(f.title)}</b><span>${esc(f.text)}</span></div>`).join("")}</div>` : ""}
      ${(g.news || []).length ? `<h3 class="sec">Co nowego</h3><ul class="news">${g.news.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
    </div>
    <div class="panel"><span class="free ${g.soon ? "soon" : ""}">${g.soon ? "wkrótce" : "za darmo"}</span>
      <p style="margin-top:10px">${esc(g.tagline)}</p>
      <p><span class="k">Stan:</span> ${esc(g.status || "")}</p>
      ${entry ? `<p><span class="k">Twój czas gry:</span> ${hours(entry.minutes)}</p>` : ""}
      <div class="chips">${(g.tags || []).map((t) => `<span>${esc(t)}</span>`).join("")}</div>
      ${g.pegi ? `<div class="pegirow">${pegi(g)}<span>${esc(g.pegi.why || "")}</span></div>` : ""}
      ${actionButtons(g)}
      ${g.page ? `<p class="note"><a href="#" data-ext="${esc(g.page)}" style="color:var(--clay2);font-weight:800">Pobierz też wersję instalacyjną</a></p>` : ""}
    </div></div></div>`;
}

function libraryView() {
  const owned = state.games.filter((g) => state.lib[g.id]);
  return `<div class="view"><h2 style="margin-top:26px">Biblioteka</h2>${
    owned.length
      ? owned
          .map((g) => {
            const e = state.lib[g.id];
            const busy = state.busy[g.id];
            return `<div class="row"><div class="pic" ${pic(g, -1)}>${label(g)}</div>
        <div class="nm"><b>${esc(g.name)}</b><span>Grano: ${hours(e.minutes)} · ostatnio: ${lastText(e.last)}</span>${busy ? `<div class="bar"><i></i></div>` : ""}</div>
        <div class="acts"><button class="btn sm go" data-play="${g.id}" ${busy ? "disabled" : ""}>${busy ? esc(busy.text || "…") : "Zagraj"}</button><button class="btn sm alt" data-go-game="${g.id}">Strona gry</button><button class="btn sm alt" data-remove="${g.id}">Usuń z biblioteki</button></div></div>`;
          })
          .join("")
      : `<div class="empty">Biblioteka jest pusta.<br>Wejdź do sklepu i dodaj pierwszą grę.<br><br><button class="btn sm" data-go="store">Do sklepu</button></div>`
  }</div>`;
}

async function version() {
  return window.ag.version();
}

function accountView() {
  const total = Object.values(state.lib).reduce((s, e) => s + e.minutes, 0);
  return `<div class="view acc"><h2 style="margin-top:26px">Konto</h2>
    <p style="font:400 28px Rye">${esc(state.user ? state.user.name : "")}</p>
    <p class="note">Założone: ${state.user ? new Date(state.user.created).toLocaleDateString("pl-PL") : ""}</p>
    <div class="stat"><div><b>${Object.keys(state.lib).length}</b><span>gier w bibliotece</span></div><div><b>${hours(total)}</b><span>łącznie grano</span></div></div>
    <h2 style="font-size:18px;margin:22px 0 8px">Kopia kont</h2>
    <p class="note" style="margin:0 0 10px">Zapisz konta i bibliotekę do pliku. Dzięki temu nie stracisz ich po przeinstalowaniu Windowsa i przeniesiesz je na inny komputer.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn sm" data-export="1">Zapisz kopię kont</button><button class="btn sm alt" data-import="1">Wczytaj kopię</button></div>
    <div style="margin-top:22px"><button class="btn sm alt" data-logout="1">Wyloguj</button></div>
    <h2 style="font-size:18px;margin:22px 0 8px">Aktualizacje</h2>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn sm" data-upd="1">Sprawdź aktualizacje</button><span id="updres" class="note" style="margin:0"></span></div>
    <p class="note" style="margin-top:22px">AGgames ${esc(state.version || "")} · konta i biblioteka są zapisane na tym komputerze.</p></div>`;
}

/* ---------- actions ---------- */
function bind(root) {
  root.querySelectorAll("[data-game]").forEach((el) => (el.onclick = () => go("game", el.dataset.game)));
  root.querySelectorAll("[data-go]").forEach((el) => (el.onclick = () => go(el.dataset.go)));
  root.querySelectorAll("[data-go-game]").forEach((el) => (el.onclick = () => go("game", el.dataset.goGame)));
  root.querySelectorAll("[data-shot]").forEach((el) => (el.onclick = () => { state.shot = +el.dataset.shot; render(); }));
  root.querySelectorAll("[data-ext]").forEach((el) => (el.onclick = (e) => { e.preventDefault(); window.ag.open(el.dataset.ext); }));
  root.querySelectorAll("[data-add]").forEach((el) => (el.onclick = async () => {
    await window.ag.addToLibrary(el.dataset.add);
    await refreshUser();
    toast("Dodane do biblioteki.");
    render();
  }));
  root.querySelectorAll("[data-remove]").forEach((el) => (el.onclick = async () => {
    await window.ag.removeFromLibrary(el.dataset.remove);
    await refreshUser();
    render();
  }));
  root.querySelectorAll("[data-play]").forEach((el) => (el.onclick = async () => {
    const id = el.dataset.play;
    state.busy[id] = { text: "Przygotowuję…" };
    render();
    const res = await window.ag.play(id);
    if (res && res.error) {
      delete state.busy[id];
      toast(res.error);
    }
    await refreshUser();
    render();
  }));
  root.querySelectorAll("[data-upd]").forEach((el) => (el.onclick = async () => {
    const out = $("#updres");
    out.textContent = "Sprawdzam…";
    const r = await window.ag.checkUpdate();
    out.textContent = r.state === "found" ? `Jest wersja ${r.version}. Pobieram w tle.` : r.state === "none" ? "Masz najnowszą wersję." : r.state === "dev" ? "Nie dotyczy wersji deweloperskiej." : `Błąd: ${r.message || "nieznany"}`;
  }));
  root.querySelectorAll("[data-export]").forEach((el) => (el.onclick = async () => {
    const r = await window.ag.exportAccounts();
    if (r && r.ok) toast(`Zapisano kopię (konta: ${r.count}).`);
  }));
  root.querySelectorAll("[data-import]").forEach((el) => (el.onclick = async () => {
    const r = await window.ag.importAccounts();
    if (r && r.error) toast(r.error);
    else if (r && r.ok) { toast(r.added ? `Dodano kont: ${r.added}.` : "Kopia wczytana."); await refreshUser(); render(); }
  }));
  root.querySelectorAll("[data-zoom]").forEach((el) => (el.onclick = () => {
    const box = document.createElement("div");
    box.className = "zoom";
    box.innerHTML = `<img src="${el.dataset.zoom}" alt="">`;
    box.onclick = () => box.remove();
    document.body.appendChild(box);
  }));
  root.querySelectorAll("[data-logout]").forEach((el) => (el.onclick = async () => {
    await window.ag.logout();
    state.user = null;
    state.lib = {};
    $("#me").innerHTML = "";
    showGate("login");
  }));
}

document.querySelectorAll("#nav button").forEach((b) => (b.onclick = () => go(b.dataset.v)));

window.ag.onProgress(({ id, state: s, text }) => {
  if (s === "download") state.busy[id] = { text };
  else if (s === "playing") state.busy[id] = { text: "Grasz…" };
  else delete state.busy[id];
  render();
});
if (window.ag.onUpdate) {
  window.ag.onUpdate((u) => {
    const box = $("#upd");
    if (u.state === "error") toast("Aktualizacja: " + u.message);
    else if (u.state === "downloading") box.innerHTML = `<div class="updbox">Pobieram nową wersję${u.version ? " " + esc(u.version) : ""}…<div class="bar"><i style="width:${u.percent || 3}%"></i></div></div>`;
    else if (u.state === "ready") {
      box.innerHTML = `<div class="updbox">Nowa wersja ${esc(u.version || "")} gotowa.<button id="updgo">Zainstaluj i uruchom ponownie</button></div>`;
      $("#updgo").onclick = () => window.ag.installUpdate();
    }
  });
}
window.ag.onLibrary(async () => { await refreshUser(); render(); });

(async function start() {
  const list = await window.ag.games();
  state.games = list.games;
  state.base = list.base;
  state.version = await version();
  await refreshUser();
  go("store");
  if (!state.user) showGate("login");
})();
