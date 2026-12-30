import { parseCards, HAND_NAMES } from '../engine/cards.js';
import { $, cardHtml } from './parts.js';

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
  ['Hũ phụ', 'Người tất tay với ít chip chỉ thắng được phần chip tương ứng. Phần dư thành hũ phụ cho những người còn lại.'],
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
    <h3>Một ván diễn ra thế nào</h3>
    <ol class="steps">
      <li><b>Chia bài.</b> Mỗi người nhận 2 lá riêng. Hai người đặt tiền mù.</li>
      <li><b>Cược vòng 1.</b> Nhìn 2 lá của mình rồi quyết định chơi tiếp hay bỏ.</li>
      <li><b>Mở 3 lá chung (Flop),</b> cược vòng 2.</li>
      <li><b>Mở lá thứ 4 (Turn),</b> cược vòng 3.</li>
      <li><b>Mở lá thứ 5 (River),</b> cược vòng cuối.</li>
      <li><b>Lật bài.</b> Mỗi người ghép 5 lá mạnh nhất từ 2 lá riêng và 5 lá chung. Máy tự ghép và so giúp bạn.</li>
    </ol>
    <h3>Các nút khi tới lượt</h3>
    <dl class="terms">
      <dt>Bỏ bài</dt><dd>Nghỉ ván này. Mất số chip đã đặt trước đó.</dd>
      <dt>Xem</dt><dd>Không đặt thêm, nhường lượt. Chỉ được khi chưa ai cược hơn bạn.</dd>
      <dt>Theo</dt><dd>Đặt bằng người cược cao nhất để chơi tiếp.</dd>
      <dt>Cược, Tố</dt><dd>Đặt cao hơn. Người khác phải theo, tố lại hoặc bỏ.</dd>
      <dt>Tất tay</dt><dd>Đặt hết chip. Bạn chờ lật bài, không phải quyết định gì nữa.</dd>
    </dl>
    <h3>Tay bài mạnh tới yếu</h3>
    <ul class="ranks">${handRowsHtml(currentCategory)}</ul>
    <p class="hint">Trùng loại thì so số lớn hơn, rồi so lá lẻ. Chất ♠ ♥ ♦ ♣ ngang nhau. A lớn nhất, cũng dùng được trong sảnh A 2 3 4 5.</p>
    <h3>Từ hay gặp</h3>
    <dl class="terms">${TERMS.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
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
