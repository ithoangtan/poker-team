import { categoryOf, scoreHand } from '../engine/cards.js';
import { loadIdentity, randomCode, roomSecrets } from '../net/crypto.js';
import { connectRelay } from '../net/relay.js';
import { Host, NearHost, RelayHost } from '../net/host.js';
import { NearGuest, RelayGuest } from '../net/client.js';
import { closeNear, openInvite, openJoin, openNearMenu, prepareNear } from './near.js';
import { $, AVATARS, confirmBox, escapeHtml, money, toast } from './parts.js';
import { openHistory, receiveHistory, refreshHistory } from './history.js';
import { sound, soundsBetween } from './sound.js';
import { openGuide } from './guide.js';
import { analyse, coachHtml } from './coach-panel.js';
import { drawMotif, renderTable, resetTable, updateTurnClock } from './table.js';
import { renderActions, resetActions } from './actions.js';

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const profile = { name: '', avatar: Math.floor(Math.random() * 8), ...read('poker.profile') };
const session = { mode: null, code: '', host: null, link: null, view: null, viewAt: 0, stopTimer: null, release: null, links: 0, startedAt: 0 };
let coachOn = localStorage.getItem('poker.coach') !== 'off';

const codeFromHash = () => location.hash.slice(1).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const hostKey = (code) => `poker.table.${code}`;
const linkFor = (code) => `${location.origin}${location.pathname}#${code}`;

function steadyTimer(callback, ms) {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = callback;
    return () => { worker.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const id = setInterval(callback, ms);
    return () => clearInterval(id);
  }
}

async function claimHosting(code) {
  if (!navigator.locks) return true;
  return new Promise((resolve) => {
    navigator.locks.request(`poker-host-${code}`, { ifAvailable: true }, (lock) => {
      if (!lock) { resolve(false); return undefined; }
      resolve(true);
      return new Promise((release) => { session.release = release; });
    });
  });
}

function nearToken() {
  let token = localStorage.getItem('poker.token');
  if (!token) {
    token = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('poker.token', token);
  }
  return token;
}

function saveProfile() {
  profile.name = $('nameInput').value.trim();
  if (!profile.name) {
    $('nameInput').focus();
    toast('Nhập tên để mọi người nhận ra bạn.');
    return false;
  }
  write('poker.profile', profile);
  return true;
}

function showLobby() {
  document.body.classList.remove('in-room');
  $('room').hidden = true;
  $('lobby').hidden = false;
  $('nameInput').value = profile.name;
  const code = codeFromHash();
  $('joinBox').hidden = !code;
  $('createBox').hidden = Boolean(code);
  $('joinCode').textContent = code;
}

function enterRoom(mode, code) {
  Object.assign(session, { mode, code, view: null, viewAt: 0, startedAt: Date.now() });
  document.body.classList.add('in-room');
  $('lobby').hidden = true;
  $('room').hidden = false;
  resetTable();
  resetActions();
  $('coach').innerHTML = '';
  $('actions').innerHTML = '<p class="status">Đang kết nối tới bàn…</p>';
  $('shareBtn').hidden = mode === 'solo' || mode === 'near-guest';
  $('shareBtn').innerHTML = `Mời<span class="long">${code ? `: ${code}` : ' bằng mã QR'}</span>`;
  session.stopTimer = steadyTimer(beat, 250);
  keepScreenOn();
}

const isNear = () => session.mode === 'near-host' || session.mode === 'near-guest';

function startSolo() {
  enterRoom('solo', '');
  session.host = new Host({ myId: 'solo', settings: { ...readSettings(), turnSeconds: 600 }, onView: showView });
  session.host.sitDown(profile);
  for (let i = 0; i < 3; i++) send({ t: 'bot' });
  send({ t: 'start' });
}

function openRelay() {
  session.relay = connectRelay(window.mqtt, {
    onStatus: (n) => {
      if (n > session.links && session.mode === 'online-guest' && session.link) session.link.lastBeat = 0;
      session.links = n;
    },
  });
  return session.relay;
}

function canPlayOnline() {
  if (globalThis.CompressionStream && globalThis.crypto?.subtle) return true;
  toast('Trình duyệt này quá cũ. Cập nhật iOS lên 16.4 trở lên, hoặc dùng Chrome mới.');
  history.replaceState(null, '', location.pathname);
  showLobby();
  return false;
}

function hintInAppBrowser() {
  const inApp = /Zalo|FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|MicroMessenger|TeamsMobile/i.test(navigator.userAgent);
  $('appHint').hidden = !inApp;
}

async function hostOnline(code, saved = null) {
  if (!canPlayOnline()) return;
  if (!await claimHosting(code)) {
    history.replaceState(null, '', location.pathname);
    showLobby();
    toast('Bàn này đang mở ở một tab khác của bạn.');
    return;
  }
  const [identity, secrets] = await Promise.all([loadIdentity(localStorage), roomSecrets(code)]);
  enterRoom('online-host', code);
  if (codeFromHash() !== code) history.replaceState(null, '', `#${code}`);
  session.host = new RelayHost({
    identity, secrets, relay: openRelay(), settings: readSettings(), saved: saved?.table, pubs: saved?.pubs, onView: showView,
    onSave: (state) => write(hostKey(code), { ...state, at: Date.now() }),
  });
  session.host.sitDown(profile);
}

async function joinOnline(code) {
  if (!canPlayOnline()) return;
  sessionStorage.setItem('poker.joined', code);
  const [identity, secrets] = await Promise.all([loadIdentity(localStorage), roomSecrets(code)]);
  enterRoom('online-guest', code);
  session.link = new RelayGuest({ identity, secrets, relay: openRelay(), ...profile, onView: showView, onFull: tableFull });
}

function openRoom(code) {
  const saved = read(hostKey(code));
  if (saved) hostOnline(code, saved);
  else joinOnline(code);
}

function hostNear(saved = null) {
  enterRoom('near-host', '');
  sessionStorage.setItem('poker.near', 'host');
  session.host = new NearHost({
    myId: 'near-host', saved: saved?.table, settings: readSettings(), onView: showView,
    onSave: (state) => write('poker.near', { ...state, at: Date.now() }),
  });
  session.host.sitDown(profile);
  if (!saved) openInvite(session.host);
}

function joinNear() {
  session.link?.peer?.close();
  const guest = new NearGuest({ token: nearToken(), ...profile, onView: (view) => { if (session.link === guest) showView(view); }, onFull: tableFull });
  openJoin(guest, () => {});
  guest.enter = () => {
    if (session.mode !== 'near-guest') enterRoom('near-guest', '');
    session.link = guest;
  };
  const { answer } = guest;
  guest.answer = async (text) => {
    const code = await answer.call(guest, text);
    if (code) guest.joined.then(guest.enter);
    return code;
  };
}

function tableFull() {
  leaveRoom();
  toast('Bàn đã đủ 8 người. Nhờ chủ bàn mở bàn khác nhé.');
}

const numberIn = (id, low, high, fallback) => {
  const n = Math.floor(Number($(id).value));
  return Number.isFinite(n) && $(id).value !== '' ? Math.max(low, Math.min(high, n)) : fallback;
};

function readSettings() {
  const startChips = numberIn('setChips', 100, 1000000, 1000);
  const smallBlind = Math.min(numberIn('setBlind', 1, 50000, 10), Math.floor(startChips / 4));
  return { startChips, bigBlind: smallBlind * 2, growEvery: Number($('setGrow').value), turnSeconds: Number($('setTurn').value) };
}

function explainSettings() {
  const { startChips, bigBlind } = readSettings();
  $('blindHint').textContent = `Mỗi người vào ${money(startChips)}, mù ${money(bigBlind / 2)}/${money(bigBlind)}, tức ${money(Math.floor(startChips / bigBlind))} lần mù lớn.`;
}

function prepareSettings() {
  const ids = ['setLength', 'setChips', 'setBlind', 'setGrow', 'setTurn'];
  const saved = read('poker.settings') ?? {};
  for (const id of ids) if (saved[id] !== undefined) $(id).value = saved[id];
  const changed = () => {
    write('poker.settings', Object.fromEntries(ids.map((id) => [id, $(id).value])));
    explainSettings();
  };
  $('setLength').onchange = () => {
    if ($('setLength').value !== 'custom') {
      const [chips, bigBlind, grow] = $('setLength').value.split(',').map(Number);
      $('setChips').value = chips;
      $('setBlind').value = bigBlind / 2;
      $('setGrow').value = grow;
    }
    changed();
  };
  for (const id of ['setChips', 'setBlind', 'setGrow']) $(id).oninput = () => { $('setLength').value = 'custom'; changed(); };
  for (const id of ['setChips', 'setBlind']) $(id).onchange = () => {
    const { startChips, bigBlind } = readSettings();
    $('setChips').value = startChips;
    $('setBlind').value = bigBlind / 2;
    changed();
  };
  $('setTurn').onchange = changed;
  explainSettings();
}

function send(message) {
  if (session.host) session.host.local(message);
  else session.link?.send(message);
}

function askHistory() {
  if (session.host) receiveHistory(session.host.historyOf());
  else if (session.link) {
    session.link.onHistory = receiveHistory;
    session.link.send({ t: 'history' });
  }
}

function showView(view) {
  const before = session.view;
  session.view = view;
  session.viewAt = Date.now();
  if (session.link && before?.mySeat >= 0 && view.mySeat < 0) {
    leaveRoom();
    toast('Bạn đã rời khỏi bàn.');
    return;
  }
  const isHost = view.mySeat >= 0 && view.seats[view.mySeat].id === view.ownerId;
  renderTable(view, { canKick: (p) => isHost && p.id !== view.ownerId && (!view.running || Boolean(view.champion) || !p.online || p.away) });
  renderActions(view, { isHost, send, share });
  renderCoach();
  $('historyBtn').hidden = !view.handNo && view.matchNo < 2;
  $('blindInfo').innerHTML = view.handNo ? `<span>Ván ${view.handNo} ·</span> <span><span class="long">Mù </span>${money(view.bigBlind / 2)}/${money(view.bigBlind)}</span>` : '';
  const myTurn = Boolean(view.legal);
  if (myTurn && before?.turnNo !== view.turnNo) {
    navigator.vibrate?.(60);
  }
  for (const [name, delay] of soundsBetween(before, view)) sound.play(name, delay);
  document.title = myTurn ? 'Tới lượt bạn! · Poker Team' : 'Poker Team';
}

function renderCoach() {
  const { view } = session;
  $('coach').hidden = !coachOn;
  $('coachBtn').setAttribute('aria-pressed', String(coachOn));
  if (!coachOn || !view || view.mySeat < 0) return;
  const html = coachHtml(view, analyse(view));
  if ($('coach').dataset.html !== html) {
    $('coach').innerHTML = html;
    $('coach').dataset.html = html;
  }
}

function comeBack(away) {
  if (!session.mode) return;
  keepScreenOn();
  sound.unlock();
  if (away > 8000) session.relay?.wake();
  if (session.link) session.link.lastBeat = 0;
  beat();
}

let lastHurry = '';
function tickWhenHurried(view) {
  if (!view?.legal || !view.timeLeft) return;
  const seconds = Math.ceil((view.timeLeft - (Date.now() - session.viewAt)) / 1000);
  const mark = `${view.turnNo}:${seconds}`;
  if (seconds < 1 || seconds > 5 || mark === lastHurry) return;
  lastHurry = mark;
  sound.play('hurry');
}

function noticeText(waited) {
  const { mode, view, link, links } = session;
  if (mode === 'near-guest' && link?.lost) return 'Mất kết nối với chủ bàn. Chỗ ngồi vẫn giữ, bấm "Quét lại" để vào tiếp.';
  if (!mode?.startsWith('online')) return '';
  if (!navigator.onLine || (!links && waited > 5000)) return 'Máy bạn đang mất mạng, có mạng lại sẽ tự vào tiếp.';
  if (mode === 'online-guest' && !view && waited > 9000) return 'Chưa thấy chủ bàn. Kiểm tra lại mã, hoặc nhờ chủ bàn mở lại trang.';
  if (mode === 'online-guest' && link?.lost) return 'Chưa liên lạc được với chủ bàn. Nhờ chủ bàn mở lại trang, ván sẽ tự chơi tiếp.';
  return '';
}

function beat() {
  session.host?.tick();
  session.link?.tick();
  const { view } = session;
  if (view?.timeLeft) updateTurnClock(view, view.timeLeft - (Date.now() - session.viewAt));
  tickWhenHurried(view);
  refreshHistory();
  const notice = noticeText(Date.now() - session.startedAt);
  $('rescanBtn').hidden = !(session.mode === 'near-guest' && session.link?.lost);
  $('notice').hidden = !notice;
  if ($('notice').textContent !== notice) $('notice').textContent = notice;
}

async function share() {
  if (session.mode === 'near-host') { openInvite(session.host); return; }
  const url = linkFor(session.code);
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.share) {
    try { await navigator.share({ title: 'Poker Team', text: 'Vào bàn poker chơi cùng mình', url }); return; } catch (error) { if (error.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Đã chép link bàn. Dán vào nhóm chat cho mọi người.');
  } catch {
    prompt('Chép link này gửi mọi người:', url);
  }
}

function leaveRoom({ keepSaved = false } = {}) {
  session.stopTimer?.();
  session.release?.();
  closeNear();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  if (session.host && !keepSaved) localStorage.removeItem(session.mode === 'near-host' ? 'poker.near' : hostKey(session.code));
  session.link?.leave();
  session.host?.close();
  Object.assign(session, { mode: null, code: '', host: null, link: null, relay: null, view: null, stopTimer: null, release: null, links: 0 });
  sessionStorage.removeItem('poker.joined');
  sessionStorage.removeItem('poker.near');
  document.title = 'Poker Team';
  history.replaceState(null, '', location.pathname);
  showLobby();
}

async function askLeave() {
  const text = session.mode === 'solo' ? 'Thoát ván tập này?'
    : session.host ? 'Bạn là chủ bàn. Bạn rời thì bàn đóng, mọi người không chơi tiếp được.'
      : 'Rời bàn thì bạn bỏ ván đang chơi và mất chỗ ngồi.';
  if (await confirmBox(text, 'Rời bàn')) leaveRoom();
}

let wakeLock = null;
async function keepScreenOn() {
  if (!session.mode || (wakeLock && !wakeLock.released)) return;
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
}

function route() {
  const code = codeFromHash();
  if (session.mode && code === session.code) return;
  if (session.mode) {
    leaveRoom({ keepSaved: true });
    history.replaceState(null, '', code ? `#${code}` : location.pathname);
  }
  const known = code && profile.name && (read(hostKey(code)) || sessionStorage.getItem('poker.joined') === code);
  if (known) openRoom(code);
  else if (!code && profile.name && sessionStorage.getItem('poker.near') === 'host' && read('poker.near')) hostNear(read('poker.near'));
  else showLobby();
}

async function keepOfflineCopy() {
  if (!navigator.serviceWorker || !window.isSecureContext) return;
  const hadCopy = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCopy && !session.mode && !$('near').open && document.activeElement !== $('nameInput')) location.reload(); });
  try { await navigator.serviceWorker.register('sw.js'); } catch { return; }
}

function setup() {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (/^poker\.(host|table)\./.test(key) && Date.now() - (read(key)?.at ?? 0) > 2 * 864e5) localStorage.removeItem(key);
  }
  drawMotif();
  $('avatars').innerHTML = AVATARS.slice(0, 8).map((a, i) => `<button type="button" role="radio" aria-checked="${i === profile.avatar}" data-avatar="${i}" aria-label="Hình ${i + 1}">${a}</button>`).join('');
  $('avatars').onclick = (event) => {
    const picked = event.target.closest('[data-avatar]');
    if (!picked) return;
    profile.avatar = Number(picked.dataset.avatar);
    $('avatars').querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === picked)));
  };
  $('lobbyForm').onsubmit = (event) => {
    event.preventDefault();
    if (!saveProfile()) return;
    const code = codeFromHash();
    if (code) openRoom(code);
    else hostOnline(randomCode());
  };
  $('soloBtn').onclick = () => saveProfile() && startSolo();
  $('nearBtn').onclick = () => saveProfile() && openNearMenu({ onHost: () => { closeNear(); hostNear(); }, onJoin: joinNear });
  $('rescanBtn').onclick = joinNear;
  $('codeBtn').onclick = () => {
    const code = $('codeInput').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 8) { toast('Mã bàn có 8 ký tự.'); return; }
    location.hash = code;
  };
  $('codeInput').onkeydown = (event) => { if (event.key === 'Enter') { event.preventDefault(); $('codeBtn').click(); } };
  $('notThisRoom').onclick = () => { history.replaceState(null, '', location.pathname); showLobby(); };
  $('leaveBtn').onclick = askLeave;
  $('shareBtn').onclick = share;
  $('historyBtn').onclick = () => openHistory({ ask: askHistory, view: () => session.view });
  $('coachBtn').onclick = () => {
    coachOn = !coachOn;
    localStorage.setItem('poker.coach', coachOn ? 'on' : 'off');
    renderCoach();
  };
  const drawSound = () => {
    $('soundBtn').textContent = sound.on ? '🔊' : '🔇';
    $('soundBtn').setAttribute('aria-label', sound.on ? 'Tắt âm thanh' : 'Bật âm thanh');
  };
  $('soundBtn').onclick = () => { sound.toggle(); drawSound(); };
  drawSound();
  document.querySelectorAll('[data-guide]').forEach((b) => {
    b.onclick = () => {
      const { view } = session;
      const mine = view?.seats[view.mySeat]?.cards;
      openGuide(mine?.length && view.board.length ? categoryOf(scoreHand([...mine, ...view.board])) : -1);
    };
  });
  $('guide').onclick = (event) => { if (event.target === $('guide')) $('guide').close(); };
  $('seats').onclick = async (event) => {
    const id = event.target.closest('[data-kick]')?.dataset.kick;
    if (!id) return;
    const name = session.view.seats.find((p) => p?.id === id)?.name;
    if (await confirmBox(`Mời ${name} ra khỏi bàn?`, 'Mời ra', 'Thôi')) send({ t: 'kick', id });
  };
  addEventListener('hashchange', route);
  addEventListener('beforeunload', (event) => { if (session.mode?.endsWith('-host') && session.view?.running) event.preventDefault(); });
  addEventListener('resize', () => session.view && showView(session.view));
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else comeBack(Date.now() - hiddenAt);
  });
  addEventListener('online', () => comeBack(Infinity));
  for (const gesture of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(gesture, () => { sound.unlock(); keepScreenOn(); }, { passive: true, capture: true });
  prepareSettings();
  prepareNear();
  hintInAppBrowser();
  route();
  keepOfflineCopy();
}

setup();
