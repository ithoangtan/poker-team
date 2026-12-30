# Poker Team

Bàn poker Texas Hold'em tiếng Việt cho nhóm bạn, 2 tới 8 người, chơi bằng chip ảo trên trình duyệt, không cần cài hay đăng nhập.

## Có gì

- Tạo bàn, gửi link, mọi người vào chơi chung trên điện thoại hoặc máy tính.
- Tập chơi một mình với 3 máy; bàn thiếu người thì thêm máy.
- "Chỉ cách chơi": tên tay bài, tỉ lệ thắng ước tính, gợi ý và lý do ở từng lượt.
- Luật đủ: tiền mù tăng dần, tố, tất tay, hũ phụ, chia đôi khi hoà, vô địch trận.

## Dùng

Một người bấm "Tạo bàn mời team" rồi gửi link. Máy người đó làm nhiệm vụ chia bài nên phải giữ trang mở suốt trận. Tải lại trang thì ván tiếp tục.

## Chơi không cần internet

Cả nhóm chung một Wi-Fi hoặc hotspot, mỗi máy đã mở trang ít nhất một lần khi còn mạng. Chủ bàn chọn "Chơi không cần internet", "Mở bàn"; người khác chọn "Vào bàn của bạn tôi". Hai bên quét mã QR của nhau, sau đó các máy nối thẳng (WebRTC), không qua trạm nào. Mất kết nối thì quét lại, chỗ ngồi vẫn giữ.

## Cách hoạt động

- Trang tĩnh, không có máy chủ riêng. Các máy nói chuyện qua hai trạm MQTT công cộng (EMQX, HiveMQ), nội dung được mã hoá.
- Bài riêng của mỗi người khoá bằng khoá riêng của người đó; người cùng bàn không đọc được. Máy chủ bàn giữ cả bộ bài, nên chủ bàn rành kỹ thuật có thể xem được.
- `js/engine` luật và gợi ý, `js/net` đường truyền, `js/ui` giao diện.

## Chạy và test

```bash
npm run serve
npm test
npm run test:solo
npm run test:team
node tests/near.e2e.mjs 4
```

Ba lệnh cuối cần Playwright cài toàn cục và Google Chrome. Sửa tệp trong `css`, `js`, `img`, `vendor` hoặc `index.html` thì chạy `npm run stamp` trước khi đưa lên, để máy người chơi nhận bản mới. Phiên bản nằm trong `package.json`.
