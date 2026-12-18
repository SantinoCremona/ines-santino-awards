import { initializeApp } from 'firebase/app';
import {
  initializeFirestore, connectFirestoreEmulator, doc, onSnapshot, runTransaction,
  setDoc, serverTimestamp, deleteField,
} from 'firebase/firestore';
import qrcode from 'qrcode-generator';
import { firebaseConfig } from './config.js';
import { confettiBurst, confettiRain } from './confetti.js';

/* ───────────────────────── Datos fijos ───────────────────────── */

const CATS = [
  { name: 'Más gracioso', icon: '😂' },
  { name: 'Mejor cocinero', icon: '🍳' },
  { name: 'El que más sigue la joda', icon: '🎉' },
  { name: 'El mejor tenista', icon: '🎾' },
  { name: 'Al que más le cuesta levantarse', icon: '😴' },
  { name: 'El más expresivo/cariñoso', icon: '💞' },
  { name: 'El que más distrae viendo película', icon: '🎬' },
  { name: 'El más suelto con flia del otro', icon: '👨‍👩‍👧' },
  { name: 'El que propone mejores planes', icon: '🗺️' },
  { name: 'El más pene', icon: '🙃' },
  { name: 'Mejores chistes', icon: '🃏' },
  { name: 'Mejor carta', icon: '💌' },
  { name: 'El que más se enoja', icon: '😤' },
  { name: 'El que más se zarpa con los stickers', icon: '🤪' },
  { name: 'El que más resuelve', icon: '🛠️' },
];
const N = CATS.length;
const IDS = ['ines', 'santino'];
const PEOPLE = { ines: { name: 'Inés', initial: 'I' }, santino: { name: 'Santino', initial: 'S' } };
const other = (id) => (id === 'ines' ? 'santino' : 'ines');
const ck = (i) => 'c' + i; // clave de categoría en el mapa results

/* ───────────────────────── Firebase ───────────────────────── */

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const useEmu = isLocal && !new URLSearchParams(location.search).has('prod');
const configured = !String(firebaseConfig.apiKey).startsWith('REEMPLAZAR');
let db = null;
if (configured || useEmu) {
  const app = initializeApp(useEmu ? { apiKey: 'demo', projectId: 'demo-awards', appId: 'demo' } : firebaseConfig);
  db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  if (useEmu) connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

/* ───────────────────────── Estado local ───────────────────────── */

const LS = {
  get: (k) => { try { return localStorage.getItem('isa:' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('isa:' + k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem('isa:' + k); } catch {} },
};
let deviceId = LS.get('device');
if (!deviceId) { deviceId = Math.random().toString(36).slice(2, 10); LS.set('device', deviceId); }

const S = {
  code: null, gala: null, photos: { ines: null, santino: null },
  view: 'home', me: null, loading: false, notFound: false, connError: false,
  detail: null, // índice de categoría abierta en el historial
};
const drafts = {}; // valores de formularios que sobreviven a los re-render
let unsubs = [];
let lastKey = '';
let prevIndex = null, prevPhase = null, firstSnap = true;

const $app = document.getElementById('app');

/* ───────────────────────── Utilidades ───────────────────────── */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isAdmin = () => !!(S.gala && LS.get(S.code + ':pin') === S.gala.adminPin);
const res = (i) => (S.gala?.results?.[ck(i)]) || {};
const votesOf = (i) => res(i).votes || {};

function toast(msg, kind = '') {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast show ' + kind;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.className = 'toast'), 3200);
}

function confirmDialog(title, text, okLabel = 'Confirmar', danger = false) {
  return new Promise((resolve) => {
    const m = document.getElementById('modal');
    m.innerHTML = `<div class="modal-card">
      <h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="row"><button class="btn ghost" data-r="0">Cancelar</button>
      <button class="btn ${danger ? 'danger' : 'gold'}" data-r="1">${esc(okLabel)}</button></div></div>`;
    m.className = 'modal show';
    m.onclick = (e) => {
      const r = e.target.closest('[data-r]');
      if (!r && e.target !== m) return;
      m.className = 'modal'; m.innerHTML = '';
      resolve(r ? r.dataset.r === '1' : false);
    };
  });
}

function photoHTML(id, cls = '') {
  const src = S.photos[id];
  if (src) return `<div class="ph ${cls}"><img src="${src}" alt="${PEOPLE[id].name}"></div>`;
  return `<div class="ph ph-empty ${cls}"><span>${PEOPLE[id].initial}</span></div>`;
}

const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  gala: svg('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 17v4M17 19h4"/>'),
  trophy: svg('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.1.5 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0z"/>'),
  image: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>'),
  sliders: svg('<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>'),
};

const TROPHY = `<svg class="trophy" viewBox="0 0 120 150" aria-hidden="true">
  <defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#7d93c8"/><stop offset=".35" stop-color="#ffffff"/><stop offset=".6" stop-color="#c9d7f7"/><stop offset="1" stop-color="#6f86bd"/></linearGradient></defs>
  <path d="M30 14h60v30c0 22-13 38-30 38S30 66 30 44z" fill="url(#tg)"/>
  <path d="M30 22H14c0 18 8 28 20 30M90 22h16c0 18-8 28-20 30" fill="none" stroke="url(#tg)" stroke-width="6" stroke-linecap="round"/>
  <path d="M52 80h16v22H52z" fill="url(#tg)"/><path d="M38 102h44l6 14H32z" fill="url(#tg)"/><rect x="26" y="116" width="68" height="18" rx="3" fill="url(#tg)"/>
  <path d="M60 30l4.5 9.2 10.1 1.5-7.3 7.1 1.7 10-9-4.7-9 4.7 1.7-10-7.3-7.1 10.1-1.5z" fill="#2b4da3" opacity=".9"/>
</svg>`;

/* ───────────────────────── Sincronización ───────────────────────── */

function subscribe(code) {
  unsubs.forEach((u) => u()); unsubs = [];
  S.code = code; S.gala = null; S.loading = true; S.notFound = false; S.connError = false;
  firstSnap = true; prevIndex = null; prevPhase = null;
  LS.set('last', code);
  S.me = LS.get(code + ':me');
  const timer = setTimeout(() => { if (S.loading) { S.connError = true; render(true); } }, 12000);
  unsubs.push(onSnapshot(doc(db, 'galas', code), (snap) => {
    clearTimeout(timer);
    S.loading = false; S.connError = false;
    if (!snap.exists()) { S.notFound = true; S.gala = null; render(true); return; }
    S.notFound = false;
    S.gala = snap.data();
    onGalaChange();
  }, (err) => { console.error(err); S.connError = true; S.loading = false; render(true); }));
  for (const id of IDS) {
    unsubs.push(onSnapshot(doc(db, 'galas', 'FOTOS', 'photos', id), (snap) => {
      S.photos[id] = snap.exists() ? snap.data().data : null;
      render();
    }, (err) => console.error(err)));
  }
}

function onGalaChange() {
  const g = S.gala;
  // Animación de nueva categoría
  if (!firstSnap && g.phase === 'voting' && (g.index !== prevIndex || prevPhase !== 'voting') && prevPhase !== 'tie') {
    showCategoryIntro(g.index);
  }
  // Revelación sincronizada
  if (g.phase === 'revealed') {
    const r = res(g.index);
    const key = `${S.code}:seen:${g.index}:${r.revealNonce}`;
    if (!LS.get(key)) {
      LS.set(key, '1');
      const at = g.revealAt?.toMillis ? g.revealAt.toMillis() : Date.now();
      if (Date.now() - at < 45000) playReveal(g.index);
    }
  }
  if (g.phase === 'final' && prevPhase && prevPhase !== 'final' && !firstSnap) {
    S.view = 'live';
    setTimeout(() => confettiRain(5000), 400);
  }
  prevIndex = g.index; prevPhase = g.phase; firstSnap = false;
  if (!S.me) S.view = 'pick';
  else if (S.view === 'pick' || S.view === 'home') S.view = 'live';
  render();
}

async function mutate(fn) {
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'galas', S.code);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('La gala no existe');
      const upd = fn(snap.data());
      if (upd) tx.update(ref, upd);
    });
    return true;
  } catch (e) {
    console.error(e);
    toast(e.message && !e.code ? e.message : 'Error de conexión. Probá de nuevo.', 'err');
    return false;
  }
}

/* ───────────────────────── Acciones ───────────────────────── */

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');

async function createGala(me) {
  const btns = $app.querySelectorAll('button'); btns.forEach((b) => (b.disabled = true));
  try {
    let code;
    for (let tries = 0; tries < 5; tries++) {
      code = randCode();
      const pin = String(Math.floor(1000 + Math.random() * 9000));
      const ok = await runTransaction(db, async (tx) => {
        const ref = doc(db, 'galas', code);
        if ((await tx.get(ref)).exists()) return false;
        tx.set(ref, {
          code, adminPin: pin, createdAt: serverTimestamp(), phase: 'lobby', index: 0, rev: 0,
          players: { [me]: { device: deviceId, at: serverTimestamp() } }, results: {},
        });
        return true;
      });
      if (ok) { LS.set(code + ':pin', pin); LS.set(code + ':me', me); break; }
      code = null;
    }
    if (!code) throw new Error('No se pudo crear');
    history.replaceState(null, '', '?g=' + code + (isLocal && !useEmu ? '&prod' : ''));
    S.view = 'live';
    subscribe(code);
  } catch (e) {
    console.error(e); toast('No se pudo crear la gala. Revisá la conexión.', 'err');
    btns.forEach((b) => (b.disabled = false));
  }
}

async function pickIdentity(me) {
  const p = S.gala?.players?.[me];
  if (p && p.device !== deviceId) {
    const ok = await confirmDialog(`¿Sos ${PEOPLE[me].name}?`,
      `${PEOPLE[me].name} ya ingresó desde otro dispositivo. Si sos vos (por ejemplo, cambiaste de navegador), continuá.`, `Sí, soy ${PEOPLE[me].name}`);
    if (!ok) return;
  }
  const done = await mutate(() => ({ [`players.${me}`]: { device: deviceId, at: serverTimestamp() } }));
  if (!done) return;
  LS.set(S.code + ':me', me); S.me = me; S.view = 'live'; render(true);
}

async function castVote(choice) {
  const i = S.gala.index;
  const ok = await confirmDialog('Confirmar voto',
    `Votás a ${PEOPLE[choice].name} en "${CATS[i].name}". Una vez emitido, el voto no se puede cambiar.`, `Votar a ${PEOPLE[choice].name}`);
  if (!ok) return;
  const done = await mutate((g) => {
    if (g.phase !== 'voting' || g.index !== i) throw new Error('La votación de esta categoría ya no está abierta.');
    if (g.results?.[ck(i)]?.votes?.[S.me]) throw new Error('Ya votaste en esta categoría.');
    return { [`results.${ck(i)}.votes.${S.me}`]: choice };
  });
  if (done) { toast('Voto registrado', 'ok'); navigator.vibrate?.(30); }
}

const closeVoting = () => mutate((g) => {
  const i = g.index; const v = g.results?.[ck(i)]?.votes || {};
  if (g.phase !== 'voting') throw new Error('La votación no está abierta.');
  if (!v.ines || !v.santino) throw new Error('Todavía falta que voten los dos.');
  if (v.ines === v.santino) {
    return { phase: 'ready', [`results.${ck(i)}.winner`]: v.ines, [`results.${ck(i)}.method`]: 'votes' };
  }
  return { phase: 'tie' };
});

const submitVerdict = (winner, justification) => mutate((g) => {
  if (g.phase !== 'tie') throw new Error('No hay un empate pendiente.');
  if (!IDS.includes(winner)) throw new Error('Elegí un ganador.');
  return {
    phase: 'ready',
    [`results.${ck(g.index)}.winner`]: winner,
    [`results.${ck(g.index)}.method`]: 'jury',
    [`results.${ck(g.index)}.justification`]: justification.trim().slice(0, 3000),
  };
});

const revealWinner = () => mutate((g) => {
  if (g.phase !== 'ready') throw new Error('Todavía no se puede revelar.');
  const rev = (g.rev || 0) + 1;
  return {
    phase: 'revealed', rev, revealAt: serverTimestamp(),
    [`results.${ck(g.index)}.revealed`]: true, [`results.${ck(g.index)}.revealNonce`]: rev,
  };
});

const firstPending = (g) => { for (let i = 0; i < N; i++) if (!g.results?.[ck(i)]?.revealed) return i; return -1; };

const startGala = () => mutate((g) => {
  if (g.phase !== 'lobby') throw new Error('La gala ya empezó.');
  const i = firstPending(g);
  return i < 0 ? { phase: 'final' } : { phase: 'voting', index: i };
});

const nextCategory = () => mutate((g) => {
  if (g.phase !== 'revealed') throw new Error('Primero hay que revelar al ganador.');
  const i = firstPending(g);
  return i < 0 ? { phase: 'final' } : { phase: 'voting', index: i };
});

const resetCategory = (i) => mutate(() => ({ [`results.${ck(i)}`]: deleteField(), index: i, phase: 'voting' }));
const resetGala = () => mutate(() => ({ results: {}, index: 0, phase: 'lobby' }));

/* ───────────────────────── Fotos ───────────────────────── */

async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const max = 720; const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    let q = 0.82, out = c.toDataURL('image/jpeg', q);
    while (out.length > 700000 && q > 0.4) { q -= 0.12; out = c.toDataURL('image/jpeg', q); }
    return out;
  } finally { URL.revokeObjectURL(url); }
}

async function uploadPhoto(id, file) {
  try {
    toast('Subiendo foto…');
    const data = await compressImage(file);
    await setDoc(doc(db, 'galas', 'FOTOS', 'photos', id), { data, at: serverTimestamp() });
    toast('Foto actualizada', 'ok');
  } catch (e) { console.error(e); toast('No se pudo cargar la foto. Probá con otra imagen.', 'err'); }
}

/* ───────────────────────── Desempate: contexto para Claude ───────────────────────── */

function tieContext(i) {
  const v = votesOf(i);
  return `🏆 INÉS & SANTINO AWARDS — JURADO SUPREMO

Claude, sos el JURADO SUPREMO de los "Inés & Santino Awards", una entrega de premios entre Inés y Santino. En esta categoría hubo un EMPATE 1 a 1 y necesitamos tu veredicto.

CATEGORÍA EMPATADA: #${i + 1} de ${N} — "${CATS[i].name}"
• Inés votó a: ${PEOPLE[v.ines]?.name ?? '—'}
• Santino votó a: ${PEOPLE[v.santino]?.name ?? '—'}

EVIDENCIA: la conversación de WhatsApp entre Inés y Santino (exportada como archivo, adjunta o pegada en esta conversación).

Reglas para tu veredicto:
1. Basate únicamente en los mensajes de WhatsApp proporcionados. No inventes conversaciones, anécdotas ni antecedentes.
2. Buscá los mensajes relevantes para esta categoría y tené en cuenta el contexto, las bromas, las anécdotas y la forma en que interactúan.
3. No favorezcas a quien escribió más mensajes: importa la calidad y la pertinencia de la evidencia, no la cantidad.
4. Si no hay evidencia suficiente, reconocelo con honestidad y explicá en qué indicios te basás para decidir igual.
5. Citá brevemente de 1 a 3 mensajes o situaciones concretas que respalden tu decisión (con fecha si está disponible).

Respondé EXACTAMENTE con este formato:
GANADOR: Inés o Santino
JUSTIFICACIÓN: 2 a 4 frases, con tono de ceremonia de premios: elegante y divertido.
EVIDENCIA: citas breves de los mensajes.`;
}

function parseVerdict(text) {
  const out = {};
  const g = text.match(/GANADOR\s*[:：]\s*\**\s*(in[eé]s|santino)/i);
  if (g) out.winner = /santino/i.test(g[1]) ? 'santino' : 'ines';
  const j = text.match(/JUSTIFICACI[OÓ]N\s*[:：]\s*\**\s*([\s\S]*?)(?:\n\s*\**\s*EVIDENCIA\s*[:：]|$)/i);
  const e = text.match(/EVIDENCIA\s*[:：]\s*\**\s*([\s\S]*)$/i);
  if (j) out.justification = j[1].trim() + (e ? '\n\nEvidencia: ' + e[1].trim() : '');
  return out;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(ta);
    ta.select(); ta.setSelectionRange(0, text.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch {}
    ta.remove(); return ok;
  }
}

/* ───────────────────────── Animaciones ───────────────────────── */

let introTimer;
function showCategoryIntro(i) {
  const el = document.getElementById('intro');
  el.innerHTML = `<div class="intro-inner">
    <div class="intro-num">CATEGORÍA ${i + 1} DE ${N}</div>
    <div class="intro-icon">${CATS[i].icon}</div>
    <div class="intro-name">${esc(CATS[i].name)}</div>
    <div class="intro-line"></div></div>`;
  el.className = 'intro show';
  clearTimeout(introTimer);
  introTimer = setTimeout(() => (el.className = 'intro'), 2800);
  el.onclick = () => { clearTimeout(introTimer); el.className = 'intro'; };
}

let revealTimers = [];
function playReveal(i) {
  revealTimers.forEach(clearTimeout); revealTimers = [];
  document.getElementById('intro').className = 'intro';
  const r = res(i); const w = r.winner; if (!w) return;
  const el = document.getElementById('reveal');
  el.innerHTML = `
    <div class="rv-spot rv-l"></div><div class="rv-spot rv-r"></div>
    <div class="rv-stage">
      <div class="rv-pre">
        <div class="rv-cat">CATEGORÍA ${i + 1} DE ${N}</div>
        <div class="rv-catname">${CATS[i].icon} ${esc(CATS[i].name)}</div>
      </div>
      <div class="rv-awt"><span>AND THE</span> <span>WINNER</span> <span>IS…</span></div>
      <div class="rv-dots"><i></i><i></i><i></i></div>
      <div class="rv-win">
        <div class="rv-rays"></div>
        ${photoHTML(w, 'ph-xl')}
        <div class="rv-trophy">${TROPHY}</div>
        <div class="rv-name">${PEOPLE[w].name}</div>
        <div class="rv-catsmall">${esc(CATS[i].name)}</div>
        ${resultBadge(i)}
        ${r.method === 'jury' && r.justification ? `<div class="rv-just"><div class="lbl">Fallo del Jurado Supremo</div><p>${esc(r.justification)}</p></div>` : ''}
        <button class="btn gold rv-close">Continuar</button>
      </div>
    </div>`;
  el.className = 'reveal show';
  const T = (ms, fn) => revealTimers.push(setTimeout(fn, ms));
  T(150, () => el.classList.add('s1'));
  T(2600, () => el.classList.add('s2'));
  T(4400, () => el.classList.add('s3'));
  T(6400, () => { el.classList.add('s4'); navigator.vibrate?.([60, 40, 120]); confettiBurst(); });
  T(7600, () => confettiBurst(0.6));
  el.querySelector('.rv-close').onclick = closeReveal;
}
function closeReveal() {
  revealTimers.forEach(clearTimeout);
  const el = document.getElementById('reveal');
  el.className = 'reveal'; setTimeout(() => { if (!el.classList.contains('show')) el.innerHTML = ''; }, 600);
}

function resultBadge(i) {
  const r = res(i); const v = r.votes || {};
  if (r.method === 'jury') {
    return `<div class="score"><div class="score-big">1 – 1</div><div class="score-sub">Empate · Desempate del Jurado Supremo (Claude)</div>
      <div class="score-votes">Inés votó a ${PEOPLE[v.ines]?.name ?? '—'} · Santino votó a ${PEOPLE[v.santino]?.name ?? '—'}</div></div>`;
  }
  return `<div class="score"><div class="score-big">2 – 0</div><div class="score-sub">Votación unánime</div></div>`;
}

/* ───────────────────────── Render ───────────────────────── */

function render(force = false) {
  const g = S.gala;
  const key = JSON.stringify([S.view, S.code, S.me, S.loading, S.notFound, S.connError, S.detail, g, isAdmin(),
    (S.photos.ines || '').length, (S.photos.santino || '').length, S.photos.ines?.slice(-40), S.photos.santino?.slice(-40)]);
  if (!force && key === lastKey) return;
  lastKey = key;
  saveDrafts();
  let html;
  if (!db) html = viewSetup();
  else if (!S.code) html = viewHome();
  else if (S.connError) html = viewMessage('Sin conexión', 'No pudimos conectarnos con la gala. Revisá tu conexión a internet.', true);
  else if (S.loading) html = viewMessage('Cargando la gala…', '', false, true);
  else if (S.notFound) html = viewMessage('Gala no encontrada', `No existe una gala con el código ${esc(S.code)}.`, true);
  else if (S.view === 'pick' || !S.me) html = viewPick();
  else if (S.view === 'history') html = shell(viewHistory());
  else if (S.view === 'photos') html = shell(viewPhotos());
  else if (S.view === 'admin') html = shell(viewAdmin());
  else html = shell(viewLive());
  $app.innerHTML = html;
  restoreDrafts();
}

function saveDrafts() {
  $app.querySelectorAll('[data-draft]').forEach((el) => (drafts[el.dataset.draft] = el.type === 'radio' ? el.checked : el.value));
}
function restoreDrafts() {
  $app.querySelectorAll('[data-draft]').forEach((el) => {
    const d = drafts[el.dataset.draft]; if (d == null) return;
    if (el.type === 'radio') el.checked = !!d; else el.value = d;
  });
}

function brand(size = '') {
  return `<div class="brand ${size}"><div class="brand-stars">✦ ✦ ✦</div><div class="brand-title">INÉS <span>&amp;</span> SANTINO</div><div class="brand-sub">AWARDS</div></div>`;
}

function viewSetup() {
  return `<div class="center-screen">${brand('lg')}<div class="card"><h3>Falta configurar Firebase</h3>
  <p class="muted">Completá <code>src/config.js</code> con los datos de tu proyecto de Firebase y volvé a publicar.</p></div></div>`;
}

function viewMessage(title, text, retry, spinner) {
  return `<div class="center-screen">${brand()}<div class="card center">
    ${spinner ? '<div class="spinner"></div>' : ''}<h3>${esc(title)}</h3>${text ? `<p class="muted">${text}</p>` : ''}
    ${retry ? `<div class="stack"><button class="btn gold" data-act="retry">Reintentar</button><button class="btn ghost" data-act="go-home">Ir al inicio</button></div>` : ''}
  </div></div>`;
}

function viewHome() {
  const last = LS.get('last');
  const step = drafts._homeStep || 'menu';
  if (step === 'create') {
    return `<div class="center-screen">${brand()}<div class="card">
      <h3 class="center">¿Quién sos?</h3><p class="muted center">Quien crea la gala queda como administrador de la ceremonia.</p>
      <div class="pick-grid">${IDS.map((id) => `<button class="pick" data-act="create-as" data-id="${id}">${photoHTML(id, 'ph-md')}<span>${PEOPLE[id].name}</span></button>`).join('')}</div>
      <button class="btn ghost" data-act="home-back">Volver</button></div></div>`;
  }
  if (step === 'join') {
    return `<div class="center-screen">${brand()}<div class="card">
      <h3 class="center">Unirme a la gala</h3><p class="muted center">Ingresá el código de acceso de 5 caracteres.</p>
      <input class="code-input" data-draft="joincode" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC12">
      <button class="btn gold" data-act="join">Entrar</button><button class="btn ghost" data-act="home-back">Volver</button></div></div>`;
  }
  return `<div class="center-screen home">
    ${brand('lg')}
    <p class="tagline">La noche más esperada del año.<br>${N} categorías. 2 nominados. 1 jurado supremo.</p>
    <div class="stack">
      ${last ? `<button class="btn gold" data-act="continue" data-code="${esc(last)}">Continuar gala ${esc(last)}</button>` : ''}
      <button class="btn ${last ? 'outline' : 'gold'}" data-act="home-create">Crear nueva gala</button>
      <button class="btn outline" data-act="home-join">Unirme con un código</button>
    </div></div>`;
}

function viewPick() {
  return `<div class="center-screen">${brand()}<div class="card">
    <div class="chip-code">Gala ${esc(S.code)}</div>
    <h3 class="center">¿Quién sos?</h3><p class="muted center">Elegí tu nombre para entrar a la ceremonia.</p>
    <div class="pick-grid">${IDS.map((id) => `<button class="pick" data-act="pick" data-id="${id}">${photoHTML(id, 'ph-md')}<span>${PEOPLE[id].name}</span>
      ${S.gala?.players?.[id] ? '<small>ya ingresó</small>' : '<small>&nbsp;</small>'}</button>`).join('')}</div>
  </div></div>`;
}

function shell(inner) {
  const g = S.gala; const admin = isAdmin();
  const nav = [['live', 'gala', 'Gala'], ['history', 'trophy', 'Resultados'], ['photos', 'image', 'Fotos'], ['admin', 'sliders', 'Admin']];
  const showProg = g.phase !== 'lobby' && g.phase !== 'final';
  return `<header class="top">
      <div class="top-row"><div class="logo">I<span>&amp;</span>S <b>AWARDS</b></div>
      <div class="top-right"><span class="me">${PEOPLE[S.me].name}${admin ? ' · admin' : ''}</span><span class="chip-code sm">${esc(S.code)}</span></div></div>
      ${showProg ? `<div class="prog"><div class="prog-lbl">CATEGORÍA ${g.index + 1} DE ${N}</div><div class="prog-dots" style="grid-template-columns:repeat(${N},1fr)">${CATS.map((_, i) => `<i class="${res(i).revealed ? 'done' : ''} ${i === g.index ? 'cur' : ''}"></i>`).join('')}</div></div>` : ''}
    </header>
    <main class="main">${inner}</main>
    <nav class="tabbar"><div class="tabbar-in">${nav.map(([v, ic, l]) => `<button class="${S.view === v ? 'on' : ''}" data-act="nav" data-view="${v}" aria-label="${l}">${ICON[ic]}<span>${l}</span></button>`).join('')}</div></nav>`;
}

function voteStatus(i) {
  const v = votesOf(i);
  return `<div class="vstatus">${IDS.map((id) => `<div class="vs ${v[id] ? 'yes' : ''}">
    ${photoHTML(id, 'ph-xs')}<div><b>${PEOPLE[id].name}${id === S.me ? ' (vos)' : ''}</b><span>${v[id] ? 'Votó' : 'Falta votar'}</span></div></div>`).join('')}</div>`;
}

function viewLive() {
  const g = S.gala; const i = g.index; const c = CATS[i]; const admin = isAdmin(); const v = votesOf(i); const r = res(i);
  const head = `<div class="cat-head"><div class="cat-num">CATEGORÍA ${i + 1} DE ${N}</div><div class="cat-icon">${c.icon}</div><h1 class="cat-name">${esc(c.name)}</h1></div>`;

  if (g.phase === 'lobby') {
    const link = location.origin + location.pathname + '?g=' + S.code;
    const qr = qrcode(0, 'M'); qr.addData(link); qr.make();
    const both = IDS.every((id) => g.players?.[id]);
    return `<section class="lobby">
      <div class="eyebrow">SALA DE ESPERA</div><h1 class="title">La alfombra roja está lista</h1>
      <div class="qr-card"><div class="qr">${qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true })}</div>
        <div class="code-big">${esc(S.code)}</div><div class="muted small">Código de acceso</div>
        <div class="row"><button class="btn outline sm" data-act="share" data-link="${esc(link)}">Compartir link</button><button class="btn outline sm" data-act="copy" data-text="${esc(link)}">Copiar link</button></div></div>
      <div class="vstatus">${IDS.map((id) => `<div class="vs ${g.players?.[id] ? 'yes' : ''}">${photoHTML(id, 'ph-xs')}<div><b>${PEOPLE[id].name}</b><span>${g.players?.[id] ? 'Conectado' : 'Esperando…'}</span></div></div>`).join('')}</div>
      ${admin ? `<button class="btn gold xl" data-act="start">${both ? 'Iniciar la gala' : 'Iniciar la gala igualmente'}</button>${both ? '' : '<p class="muted small center">Esperá a que la otra persona escanee el QR o ingrese el código.</p>'}`
        : '<p class="muted center">Esperando a que el administrador inicie la ceremonia…</p>'}
      <p class="muted small center">Las fotos de los nominados se cambian desde la pestaña Fotos.</p>
    </section>`;
  }

  if (g.phase === 'final') return viewFinal();

  if (g.phase === 'voting') {
    const mine = v[S.me];
    const both = v.ines && v.santino;
    return `<section>${head}
      ${mine ? `<div class="voted-card"><div class="big-check">✓</div><h3>Tu voto fue registrado</h3>
          <p class="muted">${both ? 'Los dos ya votaron. El ganador se revelará cuando el administrador cierre la votación.' : `Esperando el voto de ${PEOPLE[other(S.me)].name}…`}</p></div>`
        : `<p class="vote-q">¿Quién merece este premio?</p>
          <div class="nominees">${IDS.map((id) => `<button class="nominee" data-act="vote" data-id="${id}">${photoHTML(id, 'ph-lg')}<span class="nom-name">${PEOPLE[id].name}</span><span class="nom-cta">Votar</span></button>`).join('')}</div>`}
      ${voteStatus(i)}
      ${admin ? `<div class="admin-box"><div class="lbl">Administrador</div>
        <button class="btn gold" data-act="close" ${both ? '' : 'disabled'}>Cerrar votación</button>
        ${both ? '' : '<p class="muted small">Se habilita cuando votaron los dos.</p>'}</div>` : ''}
    </section>`;
  }

  if (g.phase === 'tie') {
    return `<section class="tie">${head}
      <div class="tie-banner"><div class="tie-score">1 – 1</div><h2>¡TENEMOS UN EMPATE!</h2><p>El jurado supremo deberá decidir…</p></div>
      <div class="tie-grid">
        <div class="tie-item"><span class="lbl">Categoría empatada</span><b>#${i + 1} · ${esc(c.name)}</b></div>
        <div class="tie-item"><span class="lbl">Voto de Inés</span><b>${PEOPLE[v.ines]?.name}</b></div>
        <div class="tie-item"><span class="lbl">Voto de Santino</span><b>${PEOPLE[v.santino]?.name}</b></div>
        <div class="tie-item"><span class="lbl">Resultado</span><b>1 – 1</b></div>
      </div>
      <button class="btn gold" data-act="copy-tie">Copiar contexto del desempate</button>
      <details class="howto"><summary>¿Cómo se resuelve?</summary><ol>
        <li>Tocá <b>Copiar contexto del desempate</b>.</li>
        <li>Abrí una conversación con Claude y adjuntá el chat de WhatsApp exportado (en WhatsApp: abrí el chat → menú ⋮ o nombre del contacto → <i>Más</i> → <i>Exportar chat</i> → <i>Sin archivos</i>).</li>
        <li>Pegá el contexto copiado y enviá. Si ya subiste el chat antes en esa conversación, alcanza con pegar el contexto.</li>
        <li>El administrador carga el veredicto acá abajo (podés pegar la respuesta completa de Claude y se completa sola).</li></ol></details>
      ${admin ? `<div class="admin-box"><div class="lbl">Fallo del Jurado Supremo</div>
        <textarea data-draft="paste${i}" class="ta" rows="3" placeholder="(Opcional) Pegá acá la respuesta completa de Claude para completar automáticamente"></textarea>
        <div class="seg">${IDS.map((id) => `<label><input type="radio" name="jw" value="${id}" data-draft="jw${i}${id}"><span>${PEOPLE[id].name}</span></label>`).join('')}</div>
        <textarea data-draft="just${i}" class="ta" rows="5" placeholder="Justificación de Claude"></textarea>
        <button class="btn gold" data-act="verdict">Registrar el fallo</button></div>`
        : '<p class="muted center">El administrador está consultando al Jurado Supremo…</p>'}
    </section>`;
  }

  if (g.phase === 'ready') {
    return `<section>${head}
      <div class="ready-card"><div class="env">✉️</div><h3>Votación cerrada</h3>
      <p class="muted">${r.method === 'jury' ? 'El Jurado Supremo ya emitió su fallo. ' : ''}El sobre está sellado. El ganador se revelará en ambos celulares al mismo tiempo.</p></div>
      ${voteStatus(i)}
      ${admin ? `<div class="admin-box"><div class="lbl">Administrador</div><button class="btn gold xl pulse" data-act="reveal">Revelar ganador</button></div>`
        : '<p class="muted center">Esperando que el administrador abra el sobre…</p>'}
    </section>`;
  }

  if (g.phase === 'revealed') {
    const w = r.winner; const pending = firstPending(g);
    return `<section>${head}
      <div class="winner-card"><div class="lbl gold-t">GANADOR</div>${photoHTML(w, 'ph-lg glow')}<div class="w-name">${PEOPLE[w].name}</div>${resultBadge(i)}
        ${r.method === 'jury' && r.justification ? `<div class="rv-just"><div class="lbl">Fallo del Jurado Supremo</div><p>${esc(r.justification)}</p></div>` : ''}
        <button class="btn ghost sm" data-act="replay" data-i="${i}">Ver la revelación otra vez</button></div>
      ${admin ? `<div class="admin-box"><div class="lbl">Administrador</div>
        <button class="btn gold xl" data-act="next">${pending < 0 ? 'Ir a la ceremonia de cierre' : 'Siguiente categoría →'}</button></div>`
        : `<p class="muted center">${pending < 0 ? 'Se viene la ceremonia de cierre…' : 'Esperando la siguiente categoría…'}</p>`}
    </section>`;
  }
  return '';
}

function tally() {
  const t = { ines: [], santino: [] };
  for (let i = 0; i < N; i++) { const r = res(i); if (r.revealed && r.winner) t[r.winner].push(i); }
  return t;
}

function viewFinal() {
  const t = tally(); const a = t.ines.length, b = t.santino.length;
  const ranking = IDS.slice().sort((x, y) => t[y].length - t[x].length);
  const tieAll = a === b;
  return `<section class="final">
    
    <div class="eyebrow">CEREMONIA DE CIERRE</div>
    <h1 class="final-title">LOS GRANDES GANADORES DE LA NOCHE</h1>
    <div class="podium">${ranking.map((id, k) => `<div class="pod ${!tieAll && k === 0 ? 'first' : ''}">
        <div class="pod-place">${tieAll ? '1.º · empate' : k === 0 ? '1.º puesto' : '2.º puesto'}</div>
        ${photoHTML(id, k === 0 || tieAll ? 'ph-lg glow' : 'ph-md')}<div class="pod-name">${PEOPLE[id].name}</div>
        <div class="pod-count"><b>${t[id].length}</b> ${t[id].length === 1 ? 'premio' : 'premios'}</div></div>`).join('')}</div>
    ${tieAll ? '<p class="center gold-t">¡Empate histórico! Los dos se llevan la noche.</p>' : `<p class="center gold-t">¡${PEOPLE[ranking[0]].name} es la gran estrella de la noche!</p>`}
    <div class="final-cols">${IDS.map((id) => `<div class="fcol"><h3>${PEOPLE[id].name} · ${t[id].length}</h3>
      ${t[id].length ? `<ul>${t[id].map((i) => `<li>${CATS[i].icon} ${esc(CATS[i].name)}</li>`).join('')}</ul>` : '<p class="muted small">Ningún premio esta vez.</p>'}</div>`).join('')}</div>
    <h2 class="sec-title">Los ${N} premios</h2>
    <div class="wgrid">${CATS.map((c, i) => { const w = res(i).winner; return `<div class="wcell" style="animation-delay:${i * 90}ms" data-act="detail" data-i="${i}">
        ${w ? photoHTML(w, 'ph-sm') : '<div class="ph ph-empty ph-sm"><span>?</span></div>'}
        <div><div class="wc-num">#${i + 1}</div><div class="wc-name">${esc(c.name)}</div><div class="wc-win">${w ? PEOPLE[w].name : '—'}${res(i).method === 'jury' ? ' ⚖️' : ''}</div></div></div>`; }).join('')}</div>
    <div class="stack"><button class="btn gold" data-act="nav" data-view="history">Ver todos los resultados</button>
    <button class="btn outline" data-act="celebrate">Celebrar otra vez</button></div>
  </section>`;
}

function viewHistory() {
  const g = S.gala;
  if (S.detail != null) {
    const i = S.detail; const r = res(i);
    if (!r.revealed) { S.detail = null; return viewHistory(); }
    return `<section>${`<div class="cat-head"><div class="cat-num">CATEGORÍA ${i + 1} DE ${N}</div><div class="cat-icon">${CATS[i].icon}</div><h1 class="cat-name">${esc(CATS[i].name)}</h1></div>`}
      <div class="winner-card"><div class="lbl gold-t">GANADOR</div>${photoHTML(r.winner, 'ph-lg glow')}<div class="w-name">${PEOPLE[r.winner].name}</div>${resultBadge(i)}
      ${r.method === 'jury' && r.justification ? `<div class="rv-just"><div class="lbl">Fallo del Jurado Supremo</div><p>${esc(r.justification)}</p></div>` : ''}
      <button class="btn ghost sm" data-act="replay" data-i="${i}">Ver la revelación otra vez</button></div>
      <button class="btn outline" data-act="detail-close">← Volver a resultados</button></section>`;
  }
  const t = tally();
  return `<section><div class="eyebrow">PALMARÉS</div><h1 class="title">Resultados</h1>
    <div class="score-row">${IDS.map((id) => `<div class="sr">${photoHTML(id, 'ph-sm')}<div><b>${PEOPLE[id].name}</b><span>${t[id].length} ${t[id].length === 1 ? 'premio' : 'premios'}</span></div></div>`).join('')}</div>
    <div class="hist">${CATS.map((c, i) => {
      const r = res(i); const cur = i === g.index && g.phase !== 'final' && g.phase !== 'lobby';
      let status = '<span class="st">Pendiente</span>';
      if (r.revealed) status = `<span class="st win">${PEOPLE[r.winner].name}${r.method === 'jury' ? ' ⚖️' : ''}</span>`;
      else if (cur) status = `<span class="st live">● En curso</span>`;
      return `<button class="hrow ${r.revealed ? 'rev' : ''}" ${r.revealed ? `data-act="detail" data-i="${i}"` : ''}>
        <span class="hnum">${i + 1}</span><span class="hico">${c.icon}</span><span class="hname">${esc(c.name)}</span>${status}</button>`;
    }).join('')}</div>
    ${g.phase === 'final' ? '<button class="btn gold" data-act="nav" data-view="live">Ver la ceremonia de cierre</button>' : ''}</section>`;
}

function viewPhotos() {
  return `<section><div class="eyebrow">NOMINADOS</div><h1 class="title">Fotos</h1>
    <p class="muted">Las fotos se ven en los dos celulares: en la votación, en las revelaciones y en el resumen final. Se comprimen automáticamente.</p>
    <div class="photo-grid">${IDS.map((id) => `<div class="photo-slot">${photoHTML(id, 'ph-lg')}<b>${PEOPLE[id].name}</b>
      <label class="btn outline sm">${S.photos[id] ? 'Cambiar foto' : 'Cargar foto'}<input type="file" accept="image/*" data-act="photo" data-id="${id}" hidden></label>
      ${S.photos[id] ? `<button class="btn ghost sm" data-act="photo-del" data-id="${id}">Quitar</button>` : ''}</div>`).join('')}</div></section>`;
}

function viewAdmin() {
  const g = S.gala;
  if (!isAdmin()) {
    return `<section><div class="eyebrow">CONTROL</div><h1 class="title">Panel de administración</h1>
      <div class="card"><p class="muted">El panel es exclusivo de quien creó la gala. Si sos el administrador y estás en otro dispositivo, ingresá el PIN de administración.</p>
      <input class="code-input" data-draft="pin" inputmode="numeric" maxlength="4" placeholder="PIN">
      <button class="btn gold" data-act="unlock">Desbloquear</button></div></section>`;
  }
  const phaseLbl = { lobby: 'Sala de espera', voting: 'Votación abierta', tie: 'Empate: esperando fallo', ready: 'Lista para revelar', revealed: 'Ganador revelado', final: 'Ceremonia de cierre' }[g.phase];
  const v = votesOf(g.index);
  let main = '';
  if (g.phase === 'lobby') main = `<button class="btn gold" data-act="start">Iniciar la gala</button>`;
  else if (g.phase === 'voting') main = `<button class="btn gold" data-act="close" ${v.ines && v.santino ? '' : 'disabled'}>Cerrar votación</button>`;
  else if (g.phase === 'tie') main = `<button class="btn gold" data-act="nav" data-view="live">Resolver empate</button>`;
  else if (g.phase === 'ready') main = `<button class="btn gold" data-act="reveal">Revelar ganador</button>`;
  else if (g.phase === 'revealed') main = `<button class="btn gold" data-act="next">${firstPending(g) < 0 ? 'Ir a la ceremonia de cierre' : 'Siguiente categoría →'}</button>`;
  return `<section><div class="eyebrow">CONTROL</div><h1 class="title">Panel de administración</h1>
    <div class="card"><div class="kv"><span>Estado</span><b>${phaseLbl}</b></div>
      ${g.phase !== 'lobby' && g.phase !== 'final' ? `<div class="kv"><span>Categoría actual</span><b>${g.index + 1}. ${esc(CATS[g.index].name)}</b></div>` : ''}
      <div class="kv"><span>PIN de administración</span><b>${esc(g.adminPin)}</b></div>
      ${g.phase !== 'lobby' && g.phase !== 'final' ? voteStatus(g.index) : ''}
      ${main}</div>
    <h2 class="sec-title">Categorías</h2>
    <div class="hist">${CATS.map((c, i) => {
      const r = res(i); const cur = i === g.index && !['lobby', 'final'].includes(g.phase);
      const st = r.revealed ? `Ganó ${PEOPLE[r.winner].name}` : cur ? phaseLbl : 'Pendiente';
      const canReset = r.revealed || (cur && (r.votes || g.phase !== 'voting'));
      return `<div class="hrow adm"><span class="hnum">${i + 1}</span><span class="hname">${esc(c.name)}<small>${st}</small></span>
        ${canReset ? `<button class="btn ghost xs" data-act="reset-cat" data-i="${i}">Reiniciar</button>` : ''}</div>`;
    }).join('')}</div>
    <div class="danger-zone"><div class="lbl">Zona de peligro</div>
      <button class="btn danger" data-act="reset-gala">Reiniciar toda la gala</button>
      <p class="muted small">Borra todos los votos y resultados. Se conservan las fotos y los participantes.</p></div>
  </section>`;
}

/* ───────────────────────── Eventos ───────────────────────── */

$app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  if (el.tagName === 'INPUT') return;
  const act = el.dataset.act; const id = el.dataset.id; const i = el.dataset.i != null ? +el.dataset.i : null;
  switch (act) {
    case 'home-create': drafts._homeStep = 'create'; render(true); break;
    case 'home-join': drafts._homeStep = 'join'; render(true); break;
    case 'home-back': drafts._homeStep = 'menu'; render(true); break;
    case 'create-as': await createGala(id); break;
    case 'continue': openGala(el.dataset.code); break;
    case 'join': {
      saveDrafts();
      const code = (drafts.joincode || '').trim().toUpperCase();
      if (code.length < 4) { toast('Ingresá el código completo', 'err'); return; }
      openGala(code); break;
    }
    case 'retry': subscribe(S.code); render(true); break;
    case 'go-home': goHome(); break;
    case 'pick': await pickIdentity(id); break;
    case 'nav': S.view = el.dataset.view; S.detail = null; render(true); window.scrollTo(0, 0); break;
    case 'vote': await castVote(id); break;
    case 'start': await startGala(); break;
    case 'close': el.disabled = true; await closeVoting(); break;
    case 'reveal': el.disabled = true; await revealWinner(); break;
    case 'next': el.disabled = true; await nextCategory(); break;
    case 'replay': playReveal(i); break;
    case 'detail': S.view = 'history'; S.detail = i; render(true); window.scrollTo(0, 0); break;
    case 'detail-close': S.detail = null; render(true); break;
    case 'celebrate': confettiRain(4000); break;
    case 'copy': toast((await copyText(el.dataset.text)) ? 'Link copiado' : 'No se pudo copiar', ''); break;
    case 'share': {
      const link = el.dataset.link;
      if (navigator.share) { try { await navigator.share({ title: 'Inés & Santino Awards', text: '¡Entrá a la gala! 🏆', url: link }); } catch {} }
      else toast((await copyText(link)) ? 'Link copiado' : 'No se pudo copiar');
      break;
    }
    case 'copy-tie': toast((await copyText(tieContext(S.gala.index))) ? 'Contexto copiado. Pegalo en tu chat con Claude' : 'No se pudo copiar', 'ok'); break;
    case 'verdict': {
      saveDrafts();
      const ix = S.gala.index;
      const w = IDS.find((x) => $app.querySelector(`input[name="jw"][value="${x}"]`)?.checked);
      const just = drafts['just' + ix] || '';
      if (!w) { toast('Elegí al ganador del desempate', 'err'); return; }
      if (!just.trim()) { toast('Cargá la justificación de Claude', 'err'); return; }
      const ok = await confirmDialog('Registrar fallo', `Ganador por desempate: ${PEOPLE[w].name}. ¿Confirmás?`, 'Registrar');
      if (ok) await submitVerdict(w, just);
      break;
    }
    case 'photo-del': if (await confirmDialog('Quitar foto', `¿Quitar la foto de ${PEOPLE[id].name}?`, 'Quitar', true)) {
      try { await setDoc(doc(db, 'galas', 'FOTOS', 'photos', id), { data: null }); } catch { toast('Error de conexión', 'err'); }
    } break;
    case 'unlock': {
      saveDrafts();
      if ((drafts.pin || '').trim() === S.gala.adminPin) { LS.set(S.code + ':pin', S.gala.adminPin); toast('Panel desbloqueado', 'ok'); render(true); }
      else toast('PIN incorrecto', 'err');
      break;
    }
    case 'reset-cat':
      if (await confirmDialog('Reiniciar categoría', `Se borrarán los votos y el resultado de "${CATS[i].name}" y la gala volverá a esa categoría. ¿Seguro?`, 'Reiniciar', true)) {
        if (await resetCategory(i)) { toast('Categoría reiniciada'); S.view = 'live'; render(true); }
      }
      break;
    case 'reset-gala':
      if (await confirmDialog('Reiniciar TODA la gala', `Se borrarán todos los votos y resultados de las ${N} categorías. Esta acción no se puede deshacer.`, 'Sí, reiniciar todo', true)) {
        if (await confirmDialog('¿Estás completamente seguro?', 'Última confirmación: la gala vuelve a la sala de espera.', 'Reiniciar', true)) {
          if (await resetGala()) { toast('Gala reiniciada'); S.view = 'live'; render(true); }
        }
      }
      break;
  }
});

$app.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.act === 'photo' && el.files?.[0]) uploadPhoto(el.dataset.id, el.files[0]);
});

$app.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.draft && el.type !== 'radio') drafts[el.dataset.draft] = el.value;
  if (el.dataset.draft?.startsWith('paste')) {
    const p = parseVerdict(el.value);
    if (p.winner) { const r = $app.querySelector(`input[name="jw"][value="${p.winner}"]`); if (r) { r.checked = true; saveDrafts(); } }
    if (p.justification) { const ta = $app.querySelector(`[data-draft="just${S.gala.index}"]`); if (ta) { ta.value = p.justification; drafts['just' + S.gala.index] = ta.value; } }
    if (p.winner || p.justification) toast('Veredicto detectado', 'ok');
  }
  if (el.dataset.draft === 'joincode') el.value = el.value.toUpperCase();
});

function openGala(code) {
  code = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  history.replaceState(null, '', '?g=' + code + (isLocal && !useEmu ? '&prod' : ''));
  S.view = 'live'; S.detail = null;
  subscribe(code); render(true);
}
function goHome() {
  unsubs.forEach((u) => u()); unsubs = [];
  S.code = null; S.gala = null; drafts._homeStep = 'menu';
  history.replaceState(null, '', location.pathname);
  render(true);
}

/* ───────────────────────── Inicio ───────────────────────── */

const startCode = new URLSearchParams(location.search).get('g');
if (db && startCode) openGala(startCode);
else render(true);

if ('serviceWorker' in navigator && !isLocal) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
