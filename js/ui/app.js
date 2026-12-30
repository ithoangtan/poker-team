import { categoryOf, scoreHand } from '../engine/cards.js';
import { loadIdentity, randomCode, roomSecrets } from '../net/crypto.js';
import { connectRelay } from '../net/relay.js';
import { Host } from '../net/host.js';
import { Client } from '../net/client.js';
import { $, AVATARS, confirmBox, escapeHtml, money, sound, toast } from './parts.js';
import { openGuide } from './guide.js';
import { analyse, coachHtml } from './coach-panel.js';
import { drawMotif, renderTable, resetTable, updateTurnClock } from './table.js';
import { renderActions, resetActions } from './actions.js';

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const profile = { name: '', avatar: Math.floor(Math.random() * 8), ...read('poker.profile') };
const session = { mode: null, code: '', host: null, client: null, relay: null, view: null, viewAt: 0, stopTimer: null, release: null, links: 0, startedAt: 0 };
let coachOn = localStorage.getItem('poker.coach') !== 'off';

const codeFromHash = () => location.hash.slice(1).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const hostKey = (code) => `poker.host.${code}`;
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
  $('shareBtn').hidden = mode === 'solo';
  $('shareBtn').textContent = `Mời: ${code}`;
  session.stopTimer = steadyTimer(beat, 250);
  keepScreenOn();
}

function openRelay() {
  session.relay = connectRelay(window.mqtt, { onStatus: (n) => {
    if (n > session.links && session.client) session.client.lastBeat = 0;
    session.links = n;
  } });
  return session.relay;
}

async function startHosting(code, saved, settings) {
  if (!await claimHosting(code)) {
    toast('Bàn này đang mở ở một tab khác của bạn.');
    history.replaceState(null, '', location.pathname);
    showLobby();
    return;
  }
  const identity = await loadIdentity(localStorage);
  const secrets = await roomSecrets(code);
  enterRoom('host', code);
  if (codeFromHash() !== code) history.replaceState(null, '', `#${code}`);
  session.host = new Host({
    identity, secrets, relay: openRelay(), settings, saved, onView: showView,
    onSave: (state) => write(hostKey(code), { ...state, at: Date.now() }),
  });
  session.host.sitDown(profile.name, profile.avatar);
}

async function startSolo() {
  const identity = await loadIdentity(localStorage);
  enterRoom('solo', '');
  session.host = new Host({ identity, secrets: { base: '' }, settings: { ...readSettings(), turnSeconds: 600 }, onView: showView });
  session.host.sitDown(profile.name, profile.avatar);
  for (let i = 0; i < 3; i++) session.host.addBot();
  session.host.start();
}

async function joinRoom(code) {
  const identity = await loadIdentity(localStorage);
  const secrets = await roomSecrets(code);
  enterRoom('client', code);
  session.client = new Client({
    identity, secrets, relay: openRelay(), name: profile.name, avatar: profile.avatar, onView: showView,
    onFull: () => { $('actions').innerHTML = '<p class="status">Bàn đã đủ 8 người. Nhờ chủ bàn mở bàn khác nhé.</p>'; },
  });
}

function readSettings() {
  const [startChips, bigBlind, growEvery] = $('setLength').value.split(',').map(Number);
  return { startChips, bigBlind, growEvery, turnSeconds: Number($('setTurn').value) };
}

function send(message) {
  if (session.host) session.host.local(message);
  else session.client?.send(message);
}

function showView(view) {
  const before = session.view;
  session.view = view;
  session.viewAt = Date.now();
  if (session.mode === 'client' && before?.mySeat >= 0 && view.mySeat < 0) {
    leaveRoom();
    toast('Bạn đã rời khỏi bàn.');
    return;
  }
  const isHost = Boolean(session.host);
  renderTable(view, { canKick: (p) => isHost && p.id !== view.hostId && (!view.running || Boolean(view.champion) || !p.online || p.away) });
  renderActions(view, { isHost, send, host: session.host, share });
  renderCoach();
  $('blindInfo').textContent = view.handNo ? `Ván ${view.handNo} · Mù ${money(view.bigBlind / 2)}/${money(view.bigBlind)}` : '';
  const myTurn = Boolean(view.legal);
  if (myTurn && before?.turnNo !== view.turnNo) {
    sound.play('turn');
    navigator.vibrate?.(60);
  }
  if (view.street === 'showdown' && before?.street !== 'showdown' && view.result?.gains[view.seats[view.mySeat]?.id]) sound.play('win');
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

function beat() {
  session.host?.tick();
  session.client?.tick();
  const { view } = session;
  if (view?.timeLeft) updateTurnClock(view, view.timeLeft - (Date.now() - session.viewAt));
  const waited = Date.now() - session.startedAt;
  let notice = '';
  if (session.mode !== 'solo' && !session.links && waited > 5000) notice = 'Mất kết nối mạng, đang tự nối lại…';
  else if (session.mode === 'client' && !view && waited > 9000) notice = 'Chưa thấy chủ bàn. Kiểm tra lại mã, hoặc nhờ chủ bàn mở lại trang.';
  else if (session.mode === 'client' && view && session.client.silentFor() > 12000) notice = 'Máy chủ bàn đang mất liên lạc. Ván sẽ chơi tiếp khi chủ bàn mở lại trang.';
  $('notice').hidden = !notice;
  if ($('notice').textContent !== notice) $('notice').textContent = notice;
}

async function share() {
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

function leaveRoom() {
  session.stopTimer?.();
  session.release?.();
  const { relay } = session;
  setTimeout(() => relay?.close(), 700);
  Object.assign(session, { mode: null, host: null, client: null, relay: null, view: null, release: null, stopTimer: null, links: 0 });
  document.title = 'Poker Team';
  history.replaceState(null, '', location.pathname);
  showLobby();
}

async function askLeave() {
  const text = { host: 'Bạn là chủ bàn. Bạn rời thì bàn đóng, mọi người không chơi tiếp được.', client: 'Rời bàn thì bạn bỏ ván đang chơi và mất chỗ ngồi.', solo: 'Thoát ván tập này?' }[session.mode];
  if (!await confirmBox(text, 'Rời bàn')) return;
  if (session.mode === 'host') localStorage.removeItem(hostKey(session.code));
  if (session.mode === 'client') await session.client.send({ t: 'leave' });
  leaveRoom();
}

let wakeLock = null;
async function keepScreenOn() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
}

function route() {
  const code = codeFromHash();
  if (session.mode && code === session.code) return;
  if (session.mode) leaveRoomSilently();
  const saved = code && read(hostKey(code));
  if (saved && profile.name) startHosting(code, saved);
  else if (code && profile.name && sessionStorage.getItem('poker.joined') === code) joinRoom(code);
  else showLobby();
}

function leaveRoomSilently() {
  const { hash } = location;
  leaveRoom();
  history.replaceState(null, '', location.pathname + hash);
}

function setup() {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key.startsWith('poker.host.') && Date.now() - (read(key)?.at ?? 0) > 2 * 864e5) localStorage.removeItem(key);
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
    if (code) {
      sessionStorage.setItem('poker.joined', code);
      const saved = read(hostKey(code));
      if (saved) startHosting(code, saved); else joinRoom(code);
    } else {
      startHosting(randomCode(), null, readSettings());
    }
  };
  $('soloBtn').onclick = () => saveProfile() && startSolo();
  $('codeBtn').onclick = () => {
    const code = $('codeInput').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 8) { toast('Mã bàn có 8 ký tự.'); return; }
    location.hash = code;
  };
  $('codeInput').onkeydown = (event) => { if (event.key === 'Enter') { event.preventDefault(); $('codeBtn').click(); } };
  $('notThisRoom').onclick = () => { history.replaceState(null, '', location.pathname); showLobby(); };
  $('leaveBtn').onclick = askLeave;
  $('shareBtn').onclick = share;
  $('coachBtn').onclick = () => {
    coachOn = !coachOn;
    localStorage.setItem('poker.coach', coachOn ? 'on' : 'off');
    renderCoach();
  };
  const drawSound = () => { $('soundBtn').textContent = sound.on ? '🔊' : '🔇'; };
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
    if (!id || !session.host) return;
    const name = session.view.seats.find((p) => p?.id === id)?.name;
    if (await confirmBox(`Mời ${name} ra khỏi bàn?`, 'Mời ra', 'Thôi')) session.host.kick(id);
  };
  addEventListener('hashchange', route);
  addEventListener('resize', () => session.view && showView(session.view));
  addEventListener('beforeunload', (event) => { if (session.mode === 'host' && session.view?.running) event.preventDefault(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && session.mode) keepScreenOn(); });
  route();
}

setup();
