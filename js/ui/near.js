import { $, escapeHtml } from './parts.js';
import { hasAddress } from '../net/rtc.js';
import { closeCamera, openCamera, qrSvg, scanCodes } from './scan.js';

const TIMEOUT_TEXT = 'Hai máy chưa nối được với nhau. Kiểm tra đang chung một Wi-Fi hoặc hotspot, tắt VPN nếu có, rồi làm lại từ đầu.';
let camera = null;
let stopScan = null;
let round = 0;

function draw({ step = '', title, text, body = '', buttons = [] }) {
  stopScan?.();
  stopScan = null;
  $('nearBody').innerHTML = `
    <header><h2>${title}</h2><button class="btn small" id="nearClose">Đóng</button></header>
    ${step ? `<p class="near-step">${step}</p>` : ''}<p>${text}</p>${body}
    <p class="near-error" id="nearError" role="alert"></p>
    <div class="near-buttons">${buttons.map(([label, , tone = ''], i) => `<button class="btn wide ${tone}" data-near="${i}">${label}</button>`).join('')}</div>`;
  $('nearClose').onclick = closeNear;
  $('nearBody').querySelectorAll('[data-near]').forEach((b) => { b.onclick = buttons[b.dataset.near][1]; });
  if (!$('near').open) $('near').showModal();
  $('near').scrollTop = 0;
}

export function closeNear() {
  round++;
  stopScan?.();
  stopScan = null;
  closeCamera(camera);
  camera = null;
  if ($('near').open) $('near').close();
}

const showError = (text) => { if ($('nearError')) $('nearError').textContent = text; };

const copyRow = (code) => `<details class="near-text"><summary>Không quét được? Gửi mã bằng chữ</summary>
  <textarea readonly id="nearMine" rows="3" aria-label="Mã của bạn">${escapeHtml(code)}</textarea><button class="btn small" id="nearCopy" type="button">Chép mã</button></details>`;
const pasteRow = `<details class="near-text" id="nearPasteBox"><summary>Không quét được? Dán mã bằng chữ</summary>
  <textarea id="nearTheirs" rows="3" aria-label="Mã nhận được"></textarea><button class="btn small" id="nearPaste" type="button">Dùng mã này</button></details>`;

function bindCopy(code) {
  $('nearCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      $('nearCopy').textContent = 'Đã chép';
    } catch {
      $('nearMine').select();
    }
  };
}

function listen(accept) {
  let busy = false;
  const use = async (text) => {
    if (busy) return;
    busy = true;
    busy = await accept(text) !== false;
  };
  $('nearPaste').onclick = () => use($('nearTheirs').value);
  if (camera) stopScan = scanCodes($('nearVideo'), camera, use);
  else {
    $('nearVideo').hidden = true;
    $('nearPasteBox').open = true;
    showError('Chưa mở được camera. Cho phép camera trong cài đặt trình duyệt, hoặc dán mã bằng chữ.');
  }
}

const videoBox = '<video id="nearVideo" class="near-video" playsinline muted></video>';

export function openNearMenu({ onHost, onJoin }) {
  draw({
    title: 'Chơi không cần internet',
    text: 'Các máy nối thẳng với nhau, cả nhóm ngồi gần nhau là chơi được.',
    body: `<ol class="near-prep">
      <li><b>Chung mạng.</b> Một người bật điểm truy cập cá nhân (hotspot), mọi người nối vào. Hoặc cùng dùng một Wi-Fi.</li>
      <li><b>Mở trang này</b> khi còn internet, ít nhất một lần trên mỗi máy. Sau đó mất internet vẫn mở được.</li>
      <li><b>Một người mở bàn,</b> người khác vào bàn bằng cách quét mã QR của nhau.</li></ol>
      <p class="near-ready" id="nearReady"></p>`,
    buttons: [['Mở bàn, tôi làm chủ bàn', onHost, 'primary'], ['Vào bàn của bạn tôi', onJoin]],
  });
  const ready = Boolean(navigator.serviceWorker?.controller);
  $('nearReady').textContent = ready ? '✓ Máy này đã sẵn sàng chơi khi mất internet.' : 'Máy này đang tải bản dùng khi mất internet. Tải lại trang một lần cho chắc.';
}

export async function openInvite(host) {
  const mine = ++round;
  draw({ title: 'Mời người vào bàn', text: 'Đang chuẩn bị mã. Trình duyệt hỏi camera thì bấm cho phép, để quét mã và để hai máy tìm thấy nhau.' });
  camera ??= await openCamera();
  if (mine !== round) return closeStray();
  const code = await host.invite();
  if (mine !== round) return undefined;
  if (!hasAddress(code)) { drawNoNetwork(() => openInvite(host)); return undefined; }
  draw({
    step: 'Bước 1/2', title: 'Mời người vào bàn',
    text: 'Bạn kia bấm "Chơi không cần internet", chọn "Vào bàn của bạn tôi", rồi quét mã này.',
    body: `<div class="qr" id="nearQr">${qrSvg(code)}</div>${copyRow(code)}`,
    buttons: [['Bạn kia quét xong, tới lượt tôi quét', () => scanAnswer(host), 'primary']],
  });
  bindCopy(code);
  return undefined;
}

const drawNoNetwork = (again) => draw({ title: 'Máy này chưa nối mạng nào', text: 'Bật Wi-Fi rồi nối vào hotspot hoặc Wi-Fi chung của nhóm. Không cần có internet.', buttons: [['Đã nối, thử lại', again, 'primary']] });

function closeStray() {
  closeCamera(camera);
  camera = null;
}

function scanAnswer(host) {
  const mine = ++round;
  draw({
    step: 'Bước 2/2', title: 'Mời người vào bàn', text: 'Quét mã đang hiện trên máy bạn kia.',
    body: videoBox + pasteRow, buttons: [['Quay lại mã của tôi', () => openInvite(host)]],
  });
  listen(async (text) => {
    showError('');
    const pending = host.accept(text);
    const quick = await Promise.race([pending, new Promise((r) => { setTimeout(r, 60, 'nối'); })]);
    if (mine !== round) return true;
    if (quick === 'wrong') { showError('Đây không phải mã trả lời của bạn kia. Quét mã trên máy bạn kia nhé.'); return false; }
    if (quick === 'old') { showError('Mã này của lần mời trước. Bạn kia cần quét lại mã mới của bạn.'); return false; }
    draw({ title: 'Đang nối…', text: 'Giữ hai máy ở gần nhau, thường mất vài giây.' });
    const result = quick === 'nối' ? await pending : quick;
    if (mine !== round) return true;
    if (result.startsWith('ok:')) {
      draw({
        title: `${escapeHtml(result.slice(3))} đã vào bàn`, text: 'Mời tiếp người khác, hoặc đóng lại để bắt đầu chơi.',
        buttons: [['Mời người tiếp theo', () => openInvite(host), 'primary'], ['Xong', closeNear]],
      });
    } else {
      draw({ title: 'Chưa nối được', text: TIMEOUT_TEXT, buttons: [['Làm lại', () => openInvite(host), 'primary']] });
    }
    return true;
  });
}

export async function openJoin(guest, onJoined) {
  const mine = ++round;
  draw({ title: 'Vào bàn', text: 'Trình duyệt hỏi camera thì bấm cho phép, để quét mã và để hai máy tìm thấy nhau.' });
  camera ??= await openCamera();
  if (mine !== round) { closeStray(); return; }
  draw({ step: 'Bước 1/2', title: 'Vào bàn', text: 'Quét mã QR trên máy chủ bàn.', body: videoBox + pasteRow });
  listen(async (text) => {
    showError('');
    const code = await guest.answer(text);
    if (mine !== round) return true;
    if (!code) { showError('Đây không phải mã mời của bàn poker. Quét mã trên máy chủ bàn nhé.'); return false; }
    if (!hasAddress(code)) { drawNoNetwork(() => openJoin(guest, onJoined)); return true; }
    draw({
      step: 'Bước 2/2', title: 'Vào bàn', text: 'Đưa mã này cho chủ bàn quét. Giữ màn hình sáng tới khi vào được bàn.',
      body: `<div class="qr" id="nearQr">${qrSvg(code)}</div>${copyRow(code)}`,
      buttons: [['Làm lại từ đầu', () => openJoin(guest, onJoined)]],
    });
    bindCopy(code);
    guest.joined.then(() => {
      if (mine !== round) return;
      closeNear();
      onJoined();
    });
    return true;
  });
}

export const prepareNear = () => { $('near').addEventListener('cancel', (event) => { event.preventDefault(); closeNear(); }); };
