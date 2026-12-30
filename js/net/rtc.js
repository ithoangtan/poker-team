const HEX = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0'));
const toText = (bytes) => btoa(String.fromCharCode(...bytes));
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const field = (sdp, name) => sdp.match(new RegExp(`^a=${name}:(.+)$`, 'm'))?.[1].trim();

const reach = (ip) => (/^192\.168\./.test(ip) ? 0 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 1 : /^10\./.test(ip) ? 2 : /^169\.254\./.test(ip) ? 6 : /^[\d.]+$/.test(ip) ? 3 : /\.local$/.test(ip) ? 4 : 5);

export function addressesIn(sdp) {
  const found = [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)].map(([, ip, port]) => [ip, Number(port)]);
  const unique = [...new Map(found.map((c) => [c.join(' '), c])).values()].filter(([ip]) => ip !== '127.0.0.1' && ip !== '::1' && !/^fe80/i.test(ip));
  return unique.sort((a, b) => reach(a[0]) - reach(b[0])).filter(([ip], i, all) => !ip.includes(':') || reach(all[0][0]) > 2).slice(0, 4);
}

export function packSignal(kind, sdp, ref = '') {
  const print = toText(field(sdp, 'fingerprint').split(' ')[1].split(':').map((h) => parseInt(h, 16)));
  const places = addressesIn(sdp).map(([ip, port]) => `${ip}~${port}`).join(',');
  return ['PK1', kind, field(sdp, 'ice-ufrag'), field(sdp, 'ice-pwd'), print, places, ref].join('|');
}

export const hasAddress = (code) => Boolean(code?.split('|')[5]);

export function readSignal(text) {
  const [mark, kind, ufrag, pwd, print, places, ref] = String(text).trim().split('|');
  if (mark !== 'PK1' || !['o', 'a'].includes(kind) || !ufrag || !pwd || !places) return null;
  if (![ufrag, pwd].every((v) => /^[\w+/=-]{4,256}$/.test(v))) return null;
  const addresses = places.split(',').map((p) => p.split('~')).filter(([ip, port]) => /^[\w.:-]{3,64}$/.test(ip) && port > 0 && port < 65536);
  let fingerprint;
  try { fingerprint = HEX(toBytes(print)).join(':').toUpperCase(); } catch { return null; }
  if (fingerprint.length !== 95 || !addresses.length) return null;
  return { kind, ufrag, pwd, fingerprint, addresses, ref };
}

export function describe(signal) {
  const lines = ['v=0', `o=- ${Date.now()} 2 IN IP4 127.0.0.1`, 's=-', 't=0 0', 'a=group:BUNDLE 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
    ...signal.addresses.map(([ip, port], i) => `a=candidate:${i + 1} 1 udp ${2122260223 - i * 256} ${ip} ${port} typ host generation 0`),
    'a=end-of-candidates', `a=ice-ufrag:${signal.ufrag}`, `a=ice-pwd:${signal.pwd}`, `a=fingerprint:sha-256 ${signal.fingerprint}`,
    `a=setup:${signal.kind === 'o' ? 'actpass' : 'active'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', ''];
  return { type: signal.kind === 'o' ? 'offer' : 'answer', sdp: lines.join('\r\n') };
}

const gathered = (peer) => new Promise((resolve) => {
  if (peer.iceGatheringState === 'complete') return resolve();
  const timer = setTimeout(resolve, 2500);
  peer.onicegatheringstatechange = () => {
    if (peer.iceGatheringState !== 'complete') return;
    clearTimeout(timer);
    resolve();
  };
});

export async function makeOffer() {
  const peer = new RTCPeerConnection({ iceServers: [] });
  const channel = peer.createDataChannel('ban', { ordered: true });
  await peer.setLocalDescription(await peer.createOffer());
  await gathered(peer);
  const { sdp } = peer.localDescription;
  return {
    peer, channel, code: packSignal('o', sdp), ref: field(sdp, 'ice-ufrag'),
    accept: (signal) => peer.setRemoteDescription(describe(signal)),
  };
}

export async function makeAnswer(offer) {
  const peer = new RTCPeerConnection({ iceServers: [] });
  const channel = new Promise((resolve) => { peer.ondatachannel = (event) => resolve(event.channel); });
  await peer.setRemoteDescription(describe(offer));
  await peer.setLocalDescription(await peer.createAnswer());
  await gathered(peer);
  return { peer, channel, code: packSignal('a', peer.localDescription.sdp, offer.ufrag) };
}
