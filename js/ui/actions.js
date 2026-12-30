import { $, money } from './parts.js';

let shownKey = '';
export const resetActions = () => { shownKey = ''; };
const EMOTES = ['😂', '🔥', '😭', '👏', '🤔', '😎'];

const emotesHtml = `<div class="emotes" aria-label="Gửi cảm xúc">${EMOTES.map((e) => `<button data-emote="${e}" aria-label="Gửi ${e}">${e}</button>`).join('')}</div>`;

export function renderActions(view, { isHost, send, share }) {
  const me = view.seats[view.mySeat];
  const seated = view.seats.filter(Boolean);
  const waitingStart = !view.running;
  const key = JSON.stringify([view.turnNo, view.legal, view.street, view.champion, waitingStart, seated.length, me?.chips, me?.away, me?.folded, me?.inHand, view.mySeat, isHost]);
  if (key === shownKey) return;
  shownKey = key;
  const root = $('actions');
  root.classList.toggle('my-turn', Boolean(view.legal));
  if (view.legal) return renderTurn(root, view, send);
  if (!me) {
    root.innerHTML = '<p class="status">Bạn đang xem. Bàn tối đa 8 người.</p>';
    return;
  }
  if (view.champion) {
    root.innerHTML = isHost ? '<button class="btn primary wide" id="againBtn">Chơi trận mới</button>' : '<p class="status">Trận đã xong. Chờ chủ bàn mở trận mới.</p>';
    if (me.chips === 0) root.insertAdjacentHTML('beforeend', '<button class="btn" id="rebuyBtn"></button>');
  } else if (waitingStart) {
    const enough = seated.length >= 2;
    root.innerHTML = isHost
      ? `<button class="btn" id="inviteBtn">Mời team</button><button class="btn" id="botBtn" ${seated.length >= 8 ? 'disabled' : ''}>Thêm máy</button>
         <button class="btn primary grow" id="startBtn" ${enough ? '' : 'disabled'}>${enough ? `Bắt đầu, ${seated.length} người` : 'Cần ít nhất 2 người'}</button>`
      : '<p class="status">Đã vào bàn. Chờ chủ bàn bấm bắt đầu.</p>';
  } else if (me.away) {
    root.innerHTML = '<p class="status">Bạn đang tạm vắng vì 2 lượt liền không bấm.</p><button class="btn primary" id="backBtn">Tôi quay lại</button>';
  } else if (me.chips === 0 && !(me.inHand && view.street !== 'showdown')) {
    root.innerHTML = '<p class="status">Bạn hết chip.</p><button class="btn primary" id="rebuyBtn"></button>';
  } else {
    const acting = view.seats[view.toAct];
    const text = view.street === 'showdown' ? 'Ván mới sắp chia bài.' : !me.inHand ? 'Bạn sẽ được chia bài từ ván sau.' : '';
    root.innerHTML = `<p class="status">${text || '<span id="waitingFor"></span>'}</p>${emotesHtml}`;
    if (!text && acting) $('waitingFor').textContent = `Đang chờ ${acting.name}${me.folded ? '. Bạn đã bỏ bài ván này' : ''}.`;
  }
  const on = (id, handler) => { if ($(id)) $(id).onclick = handler; };
  if ($('rebuyBtn')) $('rebuyBtn').textContent = `Nhận lại ${money(view.startChips)} chip`;
  on('rebuyBtn', () => send({ t: 'rebuy' }));
  on('backBtn', () => send({ t: 'back' }));
  on('againBtn', () => send({ t: 'restart' }));
  on('startBtn', () => send({ t: 'start' }));
  on('botBtn', () => send({ t: 'bot' }));
  on('inviteBtn', share);
  root.querySelectorAll('[data-emote]').forEach((b) => { b.onclick = () => send({ t: 'emote', e: b.dataset.emote }); });
}

function renderTurn(root, view, send) {
  const { toCall, canCheck, canRaise, minTo, maxTo } = view.legal;
  const step = Math.max(1, view.bigBlind / 2);
  const verb = view.currentBet ? 'Tố lên' : 'Cược';
  const clamp = (n) => Math.max(minTo, Math.min(maxTo, Math.round(n)));
  const afterCall = view.pot + toCall;
  const presets = [['Ít nhất', minTo], ['½ hũ', clamp(view.currentBet + afterCall / 2)], ['Bằng hũ', clamp(view.currentBet + afterCall)], ['Tất tay', maxTo]];
  const callAll = !canCheck && toCall === view.seats[view.mySeat].chips;
  root.innerHTML = `
    ${canRaise ? `<div class="raise-row">
      <div class="presets">${presets.map(([label, to]) => `<button class="btn small" data-to="${to}">${label}</button>`).join('')}</div>
      <div class="slide"><button class="btn small icon" id="less" aria-label="Bớt">−</button>
      <input type="range" id="raiseRange" min="${minTo}" max="${maxTo}" step="1" value="${minTo}" aria-label="Mức cược"><button class="btn small icon" id="more" aria-label="Thêm">+</button></div></div>` : ''}
    <div class="main-row">
      <button class="act fold" id="foldBtn"><b>Bỏ bài</b><small>nghỉ ván này</small></button>
      ${canCheck ? '<button class="act call" id="callBtn"><b>Xem</b><small>không tốn chip</small></button>'
    : `<button class="act call" id="callBtn"><b>${callAll ? 'Tất tay' : 'Theo'} ${money(toCall)}</b><small>để chơi tiếp</small></button>`}
      ${canRaise ? '<button class="act raise" id="raiseBtn"><b></b><small></small></button>' : ''}
    </div>`;
  let done = false;
  const go = (action) => {
    if (done) return;
    done = true;
    root.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    send({ t: 'act', turn: view.turnNo, action });
    setTimeout(() => {
      if (!document.contains($('foldBtn')) || !done) return;
      done = false;
      root.querySelectorAll('button').forEach((b) => { b.disabled = false; });
    }, 2500);
  };
  $('foldBtn').onclick = () => go({ type: 'fold' });
  $('callBtn').onclick = () => go({ type: canCheck ? 'check' : 'call' });
  if (!canRaise) return;
  const range = $('raiseRange');
  const show = (value) => {
    range.value = value;
    const all = Number(range.value) >= maxTo;
    $('raiseBtn').firstElementChild.textContent = all ? `Tất tay ${money(maxTo)}` : `${verb} ${money(range.value)}`;
    $('raiseBtn').lastElementChild.textContent = all ? 'đặt hết chip' : 'đặt cao hơn';
    root.querySelectorAll('[data-to]').forEach((b) => b.classList.toggle('on', b.dataset.to === range.value));
  };
  range.oninput = () => {
    const raw = Number(range.value);
    show(raw >= maxTo || raw <= minTo ? raw : clamp(Math.round(raw / step) * step));
  };
  $('less').onclick = () => show(clamp(Number(range.value) - view.bigBlind));
  $('more').onclick = () => show(clamp(Number(range.value) + view.bigBlind));
  root.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => show(Number(b.dataset.to)); });
  $('raiseBtn').onclick = () => go({ type: 'raise', to: Number(range.value) });
  show(minTo);
}
