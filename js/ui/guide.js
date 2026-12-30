import { parseCards, HAND_NAMES } from '../engine/cards.js';
import { $, cardHtml, chipStack } from './parts.js';

const HANDS = [
  ['Thùng phá sảnh', '5 lá liền nhau, cùng chất', '9h 8h 7h 6h 5h', 5],
  ['Tứ quý', '4 lá cùng số', 'Ks Kh Kd Kc 4s', 4],
  ['Cù lũ', '3 lá cùng số và 1 đôi', 'Js Jh Jd 8c 8s', 5],
  ['Thùng', '5 lá cùng chất, không cần liền nhau', 'Ad 10d 7d 4d 2d', 5],
  ['Sảnh', '5 lá liền nhau, khác chất', '10s 9h 8d 7c 6s', 5],
  ['Sám cô', '3 lá cùng số', '7s 7h 7d Kc 2s', 3],
  ['Hai đôi', '2 cặp cùng số', 'Qs Qh 5d 5c 9s', 4],
  ['Đôi', '1 cặp cùng số', 'As Ah 9d 6c 3s', 2],
  ['Mậu thầu', 'Không có gì, so lá cao nhất', 'As Jh 8d 5c 2s', 1],
];

const TERMS = [
  ['Bài tẩy', '2 lá riêng của bạn, người khác không thấy.'],
  ['Bài chung', '5 lá ở giữa bàn, ai cũng dùng được.'],
  ['Hũ', 'Tổng chip mọi người đã bỏ ra trong ván.'],
  ['Mù nhỏ, mù lớn', 'Tiền bắt buộc hai người phải đặt trước khi chia bài, xoay vòng mỗi ván.'],
  ['D (nút chia)', 'Đánh dấu người chia bài. Người ngồi sau nút D đi trước.'],
  ['Đầu lâu 💀', 'Số lần một người hết chip rồi bấm nhận lại chip trong trận này. Ví dụ 2💀 là đã nhận lại 2 lần.'],
  ['Hũ phụ', 'Người tất tay với ít chip chỉ thắng được phần chip tương ứng. Phần dư thành hũ phụ cho những người còn lại.'],
];

const MARKS = [
  [66, 39.2, 'Hũ', 'Tổng chip đang tranh nhau. Thắng ván là lấy hết.'],
  [30, 31.8, 'Bài chung', 'Ai cũng dùng được. Mở dần tới đủ 5 lá.'],
  [77, 69, 'Bài của bạn', '2 lá riêng, chỉ mình bạn thấy.'],
  [23, 72.5, 'Chip của bạn', 'Số chip còn lại. Vòng vàng quanh hình là thời gian còn lại của lượt.'],
  [2.5, 76.5, 'Chỉ cách chơi', 'Bạn đang có bài gì, dễ thắng cỡ nào, nên đi nước nào và vì sao. Tắt mở bằng nút "Gợi ý".'],
  [2.5, 90, 'Các nút hành động', 'Bỏ bài, Theo (hoặc Xem), Tố. Chỉ hiện khi tới lượt bạn.'],
  [97, 90, 'Tố', 'Bấm một lần để chọn mức cược, bấm lần nữa để đặt.'],
];

const MINE = 'Ks Kh';
const RIVAL = 'Qd Qc';
const BOARD = 'Kd 7s Qh 2c 9d';
const WINNING = new Set(parseCards('Ks Kh Kd Qh 9d'));
const row = (text, count, best) => parseCards(text).slice(0, count).map((c) => cardHtml(c, best ? (WINNING.has(c) ? 'best' : 'dim') : '')).join('');
const slots = (count) => '<span class="card slot"></span>'.repeat(count);
const chips = (amount, label) => `<span class="g-chip">${chipStack(amount, 20)}${label}</span>`;

function scene({ open = 0, reveal = false, pot = 0, mine = '', rival = '' }) {
  return `<div class="g-scene" aria-hidden="true">
    <div class="g-side"><span class="g-face">🦊</span><span class="g-cards">${reveal ? row(RIVAL, 2) : cardHtml(null) + cardHtml(null)}</span><small>Lan</small>${rival}</div>
    <div class="g-mid"><span class="g-cards">${row(BOARD, open, reveal)}${slots(5 - open)}</span>${pot ? chips(pot, `Hũ ${pot}`) : ''}</div>
    <div class="g-side"><span class="g-face">🐯</span><span class="g-cards">${row(MINE, 2, reveal)}</span><small>Bạn</small>${mine}</div>
  </div>`;
}

const STEPS = [
  ['Chia bài', 'Mỗi người nhận 2 lá riêng. Hai người đặt tiền mù để hũ có sẵn chip.', { mine: chips(10, 'Mù nhỏ 10'), rival: chips(20, 'Mù lớn 20') }],
  ['Cược vòng 1', 'Nhìn 2 lá của mình rồi chọn chơi tiếp hay bỏ. Bạn có đôi K, rất mạnh, nên tố.', { mine: chips(60, 'Tố lên 60'), rival: chips(60, 'Theo') }],
  ['Mở 3 lá chung (Flop)', 'Có thêm lá K ở giữa: bạn đã có Sám cô K. Mọi người cược vòng 2.', { open: 3, pot: 120 }],
  ['Mở lá thứ 4 (Turn)', 'Lá 2 không giúp ai. Cược vòng 3.', { open: 4, pot: 240 }],
  ['Mở lá thứ 5 (River)', 'Đủ 5 lá chung. Cược vòng cuối.', { open: 5, pot: 480 }],
  ['Lật bài', 'Máy tự ghép 5 lá mạnh nhất của từng người. Sám cô K của bạn (viền vàng) hơn Sám cô Q của Lan, bạn lấy hũ 480.', { open: 5, reveal: true, mine: '<span class="g-win">+480</span>' }],
];

export function handRowsHtml(current = -1) {
  return HANDS.map(([name, note, cards, lit], i) => `
    <li class="${HAND_NAMES.indexOf(name) === current ? 'current' : ''}">
      <span class="rank-no">${i + 1}</span>
      <span class="rank-text"><b>${name}</b><small>${note}</small></span>
      <span class="mini">${parseCards(cards).map((c, k) => cardHtml(c, k < lit ? '' : 'dim')).join('')}</span>
    </li>`).join('');
}

export function openGuide(currentCategory = -1) {
  $('guideBody').innerHTML = `
    <header><h2>Luật chơi trong 2 phút</h2><button class="btn small" id="guideClose">Đóng</button></header>
    <p>Mục tiêu: giành chip trong hũ. Có 2 cách: có tay bài mạnh nhất khi lật bài, hoặc cược để mọi người khác bỏ bài.</p>
    <h3>Màn hình chơi có gì</h3>
    <div class="g-screen">
      <div class="g-shot"><img src="img/ban-choi.jpg" width="780" height="1400" alt="Ảnh bàn chơi trên điện thoại, đánh số từ 1 tới 7">
        ${MARKS.map(([x, y], i) => `<span class="g-mark" style="left:${x}%;top:${y}%">${i + 1}</span>`).join('')}</div>
      <ol class="g-legend">${MARKS.map(([, , name, note], i) => `<li><span class="g-mark">${i + 1}</span><span><b>${name}.</b> ${note}</span></li>`).join('')}</ol>
    </div>
    <h3>Một ván diễn ra thế nào</h3>
    <ol class="g-steps">${STEPS.map(([name, note, picture], i) => `<li>${scene(picture)}<p><b>${i + 1}. ${name}.</b> ${note}</p></li>`).join('')}</ol>
    <h3>Các nút khi tới lượt</h3>
    <ul class="g-moves">
      <li><span class="act fold">Bỏ bài</span><span>Nghỉ ván này. Mất số chip đã đặt trước đó.</span></li>
      <li><span class="act call">Xem</span><span>Không đặt thêm, nhường lượt. Chỉ được khi chưa ai cược hơn bạn.</span></li>
      <li><span class="act call">Theo 20</span><span>Đặt bằng người cược cao nhất để chơi tiếp.</span></li>
      <li><span class="act raise">Tố lên 40</span><span>Đặt cao hơn. Người khác phải theo, tố lại hoặc bỏ.</span></li>
      <li><span class="act raise">Tất tay</span><span>Đặt hết chip rồi chờ lật bài, không phải quyết định gì nữa.</span></li>
    </ul>
    <h3>Khi ván kết thúc</h3>
    <ul class="g-moves">
      <li><span class="act fold">Cho xem bài</span><span>Lật 2 lá của bạn cho cả bàn xem. Người thắng lúc lật bài thì máy lật sẵn.</span></li>
      <li><span class="act fold">Úp bài</span><span>Giữ kín, không ai biết bạn cầm gì.</span></li>
      <li><span class="act raise">Ván mới</span><span>Mọi người cùng bấm thì mới chia ván tiếp. Chủ bàn có nút "Chia luôn" nếu ai đó bận.</span></li>
    </ul>
    <h3>Tay bài mạnh tới yếu</h3>
    <ul class="ranks">${handRowsHtml(currentCategory)}</ul>
    <p class="hint">Trùng loại thì so số lớn hơn, rồi so lá lẻ. Chất ♠ ♥ ♦ ♣ ngang nhau. A lớn nhất, cũng dùng được trong sảnh A 2 3 4 5.</p>
    <h3>Từ hay gặp</h3>
    <dl class="terms">${TERMS.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
    <h3>Chơi khi không có internet</h3>
    <ol class="steps">
      <li>Một người bật hotspot, cả nhóm nối vào. Hoặc dùng chung một Wi-Fi.</li>
      <li>Mỗi máy đã mở trang này ít nhất một lần lúc còn internet.</li>
      <li>Một người chọn "Chơi không cần internet" rồi "Mở bàn". Người khác chọn "Vào bàn của bạn tôi" và quét mã QR của chủ bàn.</li>
      <li>Chủ bàn quét lại mã trên máy người vào. Làm lần lượt từng người.</li>
    </ol>
    <h3>Mẹo cho người mới</h3>
    <ul class="tips">
      <li>Bỏ bài nhiều là bình thường. Hai lá thấp, khác chất thì nên bỏ.</li>
      <li>Đôi từ 10 trở lên, hoặc A với K, Q thì đáng để tố.</li>
      <li>Bật "Chỉ cách chơi" để thấy tỉ lệ thắng và gợi ý ở mỗi lượt.</li>
    </ul>`;
  $('guideClose').onclick = () => $('guide').close();
  if (!$('guide').open) $('guide').showModal();
  $('guide').scrollTop = 0;
}
