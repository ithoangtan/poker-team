import { $, confirmBox, money } from './parts.js';

const needsSheet = () => matchMedia('(max-width: 640px)').matches;

let shownKey = '';
export const resetActions = () => { shownKey = ''; };
const EMOTES = ['😂', '🔥', '😭', '👏', '🤔', '😎'];

const emotesHtml = `<div class="emotes" aria-label="Gửi cảm xúc">${EMOTES.map((e) => `<button data-emote="${e}" aria-label="Gửi ${e}">${e}</button>`).join('')}</div>`;

const choiceHtml = (me) => (me.cards?.length && me.inHand && !me.shown && !me.mucked
  ? '<button class="btn" id="showBtn">Cho xem bài</button><button class="btn" id="muckBtn">Úp bài</button>' : '');

export function renderActions(view, { isHost, send, share }) {
  const me = view.seats[view.mySeat];
  const seated = view.seats.filter(Boolean);
  const waitingStart = !view.running;
  const key = JSON.stringify([view.turnNo, view.legal, view.street, view.champion, waitingStart, seated.length, me?.chips, me?.away, me?.folded, me?.inHand, view.mySeat, isHost, me?.shown, me?.mucked, me?.ready, view.waitingFor]);
  if (key === shownKey) return;
  shownKey = key;
  const root = $('actions');
  root.classList.toggle('my-turn', Boolean(view.legal));
  root.classList.remove('raising', 'talk');
  if (view.legal) return renderTurn(root, view, send);
  if (!me) {
    root.innerHTML = '<p class="status">Bạn đang xem. Bàn tối đa 8 người.</p>';
    return;
  }
  if (view.champion) {
    root.innerHTML = choiceHtml(me) + (isHost ? '<button class="btn primary grow" id="againBtn">Chơi trận mới</button>' : `<p class="status">Chờ chủ bàn mở trận mới.</p>`);
    if (me.chips === 0) root.insertAdjacentHTML('beforeend', '<button class="btn" id="rebuyBtn"></button>');
  } else if (waitingStart) {
    const enough = seated.length >= 2;
    root.innerHTML = isHost
      ? `<button class="btn" id="inviteBtn">Mời</button><button class="btn" id="botBtn" ${seated.length >= 8 ? 'disabled' : ''}>Thêm máy</button>
         <button class="btn primary grow" id="startBtn" ${enough ? '' : 'disabled'}>${enough ? `Bắt đầu, ${seated.length} người` : 'Cần ít nhất 2 người'}</button>`
      : '<p class="status">Đã vào bàn. Chờ chủ bàn bấm bắt đầu.</p>';
  } else if (me.away) {
    root.innerHTML = '<p class="status">Bạn đang tạm vắng vì bỏ lỡ 2 lượt.</p><button class="btn primary" id="backBtn">Tôi quay lại</button>';
  } else if (me.chips === 0 && !(me.inHand && view.street !== 'showdown')) {
    root.innerHTML = `${view.street === 'showdown' ? choiceHtml(me) : '<p class="status">Bạn hết chip.</p>'}<button class="btn primary grow" id="rebuyBtn"></button>`;
  } else if (view.street === 'showdown' && !me.ready) {
    root.innerHTML = `${choiceHtml(me)}<button class="btn primary grow" id="nextBtn">Ván mới</button>`;
  } else if (view.street === 'showdown') {
    root.classList.add('talk');
    const names = view.waitingFor.map((id) => view.seats.find((p) => p?.id === id)?.name).filter(Boolean);
    root.innerHTML = `<p class="status"><span id="waitingFor"></span></p><div class="talk-row">${emotesHtml}${isHost && names.length ? '<button class="btn small" id="dealBtn">Chia luôn</button>' : ''}</div>`;
    $('waitingFor').textContent = names.length ? `Chờ ${names.join(', ')} bấm "Ván mới".` : 'Mọi người đã sẵn sàng, đang chia bài.';
  } else {
    const acting = view.seats[view.toAct];
    const text = view.street === 'waiting' ? 'Sắp chia bài.' : !me.inHand ? 'Bạn sẽ được chia bài từ ván sau.' : '';
    root.classList.add('talk');
    root.innerHTML = `<p class="status">${text || '<span id="waitingFor"></span>'}</p>${emotesHtml}`;
    if (!text && acting) $('waitingFor').textContent = `Đang chờ ${acting.name}${me.folded ? '. Bạn đã bỏ bài ván này' : ''}.`;
  }
  const readyAt = Date.now() + (view.street === 'showdown' ? 450 : 0);
  const on = (id, handler) => { if ($(id)) $(id).onclick = () => { if (Date.now() >= readyAt) handler(); }; };
  if ($('rebuyBtn')) $('rebuyBtn').textContent = `Nhận lại ${money(view.startChips)} chip`;
  on('rebuyBtn', () => send({ t: 'rebuy' }));
  on('showBtn', () => send({ t: 'show' }));
  on('muckBtn', () => send({ t: 'muck' }));
  on('nextBtn', () => send({ t: 'ready' }));
  on('dealBtn', () => send({ t: 'deal' }));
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
  root.classList.remove('raising');
  const readyAt = Date.now() + 350;
  root.innerHTML = `
    ${canRaise ? `<div class="raise-row">
      <button class="btn small sheet-close" id="raiseClose" type="button">Thôi, không cược thêm</button>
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
  const tap = (handler) => () => { if (Date.now() >= readyAt) handler(); };
  $('foldBtn').onclick = tap(async () => {
    if (canCheck && !await confirmBox('Bạn đang được Xem miễn phí, không cần bỏ bài. Vẫn bỏ?', 'Vẫn bỏ', 'Không bỏ')) return;
    go({ type: 'fold' });
  });
  $('callBtn').onclick = tap(() => go({ type: canCheck ? 'check' : 'call' }));
  if (!canRaise) return;
  const range = $('raiseRange');
  const show = (value) => {
    range.value = value;
    const all = Number(range.value) >= maxTo;
    const choosing = needsSheet() && !root.classList.contains('raising');
    $('raiseBtn').firstElementChild.textContent = choosing ? (view.currentBet ? 'Tố' : 'Cược') : all ? `Tất tay ${money(maxTo)}` : `${verb} ${money(range.value)}`;
    $('raiseBtn').lastElementChild.textContent = choosing ? 'chọn mức' : all ? 'đặt hết chip' : 'đặt cao hơn';
    root.querySelectorAll('[data-to]').forEach((b) => b.classList.toggle('on', b.dataset.to === range.value));
  };
  range.oninput = () => {
    const raw = Number(range.value);
    show(raw >= maxTo || raw <= minTo ? raw : clamp(Math.round(raw / step) * step));
  };
  $('less').onclick = () => show(clamp(Number(range.value) - view.bigBlind));
  $('more').onclick = () => show(clamp(Number(range.value) + view.bigBlind));
  root.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { root.classList.add('raising'); show(Number(b.dataset.to)); }; });
  $('raiseClose').onclick = () => { root.classList.remove('raising'); show(minTo); };
  $('raiseBtn').onclick = tap(() => {
    if (needsSheet() && !root.classList.contains('raising')) {
      root.classList.add('raising');
      show(range.value);
      return;
    }
    go({ type: 'raise', to: Number(range.value) });
  });
  show(minTo);
}
