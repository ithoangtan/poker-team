import { qrcode } from '../../vendor/qr/qrcode.mjs';

export function qrSvg(text) {
  const qr = qrcode(0, 'L');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 12, scalable: true });
}

export async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
  } catch {
    return null;
  }
}

export const closeCamera = (stream) => stream?.getTracks().forEach((track) => track.stop());

let decoderReady = null;
function loadDecoder() {
  decoderReady ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'vendor/qr/jsQR.js';
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  return decoderReady;
}

export function scanCodes(video, stream, onText) {
  let stopped = false;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  video.srcObject = stream;
  video.play().catch(() => {});
  const look = () => {
    if (stopped) return;
    const { videoWidth: w, videoHeight: h } = video;
    if (w && h) {
      const scale = Math.min(1, 720 / Math.max(w, h));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const found = globalThis.jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
      if (found?.data) onText(found.data);
    }
    setTimeout(look, 130);
  };
  loadDecoder().then(look);
  return () => {
    stopped = true;
    video.srcObject = null;
  };
}
