import * as G from '../engine/game.js';
import { chooseBotAction } from '../engine/coach.js';
import { digest, idFromPub, open, seal, sharedKey } from './crypto.js';

const BOT_NAMES = ['Máy Tí', 'Máy Sửu', 'Máy Dần', 'Máy Mão', 'Máy Thìn', 'Máy Tỵ', 'Máy Ngọ'];
const EMOTES = ['😂', '🔥', '😭', '👏', '🤔', '😎'];
export const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Khách';

export class Host {
  constructor({ identity, secrets, relay = null, settings = {}, saved = null, onView, onSave = () => {}, now = Date.now, random = Math.random, publishGap = 220 }) {
    Object.assign(this, { identity, secrets, relay, onView, onSave, now, random, publishGap });
    this.settings = { turnSeconds: 45, pauseSeconds: 7, ...settings, ...saved?.settings };
    this.game = saved?.game ?? G.createGame(this.settings);
    this.pubs = new Map(saved?.pubs ?? []);
    this.keys = new Map();
    this.lastSeen = new Map();
    this.timeouts = new Map();
    this.emotes = new Map();
    this.seq = 0;
    this.deadline = 0;
    this.botAt = 0;
    this.nextHandAt = 0;
    this.lastSent = 0;
    this.running = saved?.running ?? false;
    this.knownTurn = -1;
    relay?.subscribe(`${secrets.base}/h`, (text) => this.receive(text));
  }

  sitDown(name, avatar) {
    G.addPlayer(this.game, { id: this.identity.id, name: cleanName(name), avatar });
    this.changed();
  }

  async keyFor(id) {
    if (!this.keys.has(id) && this.pubs.has(id)) this.keys.set(id, await sharedKey(this.identity, this.pubs.get(id)));
    return this.keys.get(id);
  }

  async receive(text) {
    const outer = await open(this.secrets.key, text);
    if (!outer) return;
    if (outer.k === 'knock' && typeof outer.pub === 'string') {
      const id = await idFromPub(outer.pub).catch(() => null);
      if (!id) return;
      if (this.pubs.size > 60 && !this.pubs.has(id)) return;
      this.pubs.set(id, outer.pub);
      this.toPlayer(id, await seal(this.secrets.key, { k: 'hello', pub: this.identity.pub }));
      return;
    }
    if (outer.k !== 'c') return;
    const key = await this.keyFor(outer.id);
    const message = key && await open(key, outer.d);
    if (!message) {
      this.toPlayer(outer.id, await seal(this.secrets.key, { k: 'who' }));
      return;
    }
    this.lastSeen.set(outer.id, this.now());
    this.handle(outer.id, message);
  }

  toPlayer(id, text) { this.relay?.publish(`${this.secrets.base}/p/${id}`, text); }

  handle(id, m) {
    const g = this.game;
    if (m.t === 'join') {
      const alreadySeated = G.seatOf(g, id) >= 0;
      const seat = G.addPlayer(g, { id, name: cleanName(m.name), avatar: Number(m.avatar) || 0 });
      if (seat < 0) {
        this.sendFull(id);
        return;
      }
      g.seats[seat].name = cleanName(m.name);
      g.seats[seat].away = false;
      if (!alreadySeated) this.changed(); else this.broadcast();
      return;
    }
    if (m.t === 'ping') return;
    const seat = G.seatOf(g, id);
    if (seat < 0) return;
    if (m.t === 'act') {
      if (m.turn !== g.turnNo) return;
      if (!G.act(g, id, m.action ?? {})) return;
      this.timeouts.delete(id);
      g.seats[seat].away = false;
    } else if (m.t === 'rebuy') {
      if (!G.rebuy(g, id)) return;
    } else if (m.t === 'back') {
      g.seats[seat].away = false;
      this.timeouts.delete(id);
    } else if (m.t === 'leave') {
      G.removePlayer(g, id);
    } else if (m.t === 'emote') {
      if (!EMOTES.includes(m.e)) return;
      this.emotes.set(id, { e: m.e, until: this.now() + 3500 });
    } else {
      return;
    }
    this.changed();
  }

  local(message) { this.handle(this.identity.id, { ...message, turn: message.turn ?? this.game.turnNo }); }

  addBot() {
    const used = new Set(this.game.seats.map((p) => p?.name));
    const name = BOT_NAMES.find((n) => !used.has(n));
    if (!name) return;
    const suffix = Math.floor(this.random() * 1e9).toString(36);
    G.addPlayer(this.game, { id: `bot-${suffix}`, name, bot: true, avatar: BOT_NAMES.indexOf(name) + 8 });
    this.changed();
  }

  kick(id) {
    if (id === this.identity.id) return;
    G.removePlayer(this.game, id);
    this.changed();
  }

  start() {
    this.running = true;
    this.nextHandAt = 0;
    this.changed();
  }

  restart() {
    if (!G.restartMatch(this.game)) return;
    this.start();
  }

  isOnline(p) {
    return p.bot || p.id === this.identity.id || this.now() - (this.lastSeen.get(p.id) ?? this.openedAt ?? 0) < 16000;
  }

  tick() {
    const g = this.game;
    const now = this.now();
    this.openedAt ??= now;
    let changed = false;
    if (G.isPlaying(g)) {
      const p = g.seats[g.toAct];
      if (this.knownTurn !== g.turnNo) this.armTurn();
      if (p.leaving) {
        G.act(g, p.id, { type: 'fold' });
        changed = true;
      } else if (p.bot) {
        if (now >= this.botAt) {
          const legal = G.legalActions(g, g.toAct);
          const action = chooseBotAction(g, g.toAct, legal, G.potTotal(g), this.random);
          if (!G.act(g, p.id, action)) G.act(g, p.id, { type: legal.canCheck ? 'check' : 'fold' });
          changed = true;
        }
      } else if (now >= (p.away || !this.isOnline(p) ? Math.min(this.deadline, this.turnStart + 12000) : this.deadline)) {
        const legal = G.legalActions(g, g.toAct);
        G.act(g, p.id, { type: legal.canCheck ? 'check' : 'fold' });
        const missed = (this.timeouts.get(p.id) ?? 0) + 1;
        this.timeouts.set(p.id, missed);
        if (missed >= 2) p.away = true;
        changed = true;
      }
    } else if (this.running && !g.champion && G.readyPlayers(g).length >= 2) {
      if (!this.nextHandAt) {
        const wait = g.street === 'waiting' ? 600 : (this.settings.pauseSeconds + (g.result?.shown ? 2.5 : -2.5)) * 1000;
        this.nextHandAt = now + wait;
        changed = true;
      } else if (now >= this.nextHandAt) {
        this.nextHandAt = 0;
        G.startHand(g);
        changed = true;
      }
    } else {
      this.nextHandAt = 0;
    }
    if (changed) this.changed();
    else if (now - this.lastSent > 4000 || (this.echoAt && now >= this.echoAt)) {
      this.echoAt = 0;
      this.broadcast();
    }
  }

  armTurn() {
    const now = this.now();
    this.knownTurn = this.game.turnNo;
    this.turnStart = now;
    this.deadline = now + this.settings.turnSeconds * 1000;
    this.botAt = now + 900 + this.random() * 1300;
  }

  changed() {
    this.echoAt = this.now() + 1100;
    if (G.isPlaying(this.game) && this.knownTurn !== this.game.turnNo) this.armTurn();
    this.onSave({
      game: this.game, settings: this.settings, running: this.running,
      pubs: [...this.pubs].filter(([id]) => G.seatOf(this.game, id) >= 0),
    });
    this.broadcast();
  }

  viewOf(id) {
    const now = this.now();
    const view = G.viewFor(this.game, id);
    const playing = G.isPlaying(this.game);
    for (const p of view.seats) {
      if (!p) continue;
      p.online = this.isOnline(p);
      const emote = this.emotes.get(p.id);
      if (emote && emote.until > now) p.emote = emote.e;
    }
    return {
      ...view,
      running: this.running,
      hostId: this.identity.id,
      turnSeconds: this.settings.turnSeconds,
      timeLeft: playing ? Math.max(0, this.deadline - now) : 0,
      nextHandIn: this.nextHandAt ? Math.max(0, this.nextHandAt - now) : 0,
    };
  }

  async sendFull(id) {
    const key = await this.keyFor(id);
    if (key) this.toPlayer(id, await seal(this.secrets.key, { k: 'full', d: await seal(key, { full: true }) }));
  }

  nextSeq() {
    this.seq = Math.max(this.seq + 1, Date.now());
    return this.seq;
  }

  broadcast() {
    this.lastSent = this.now();
    this.onView(this.viewOf(this.identity.id));
    if (!this.relay || this.publishTimer) return;
    const wait = Math.max(0, (this.lastPublish ?? 0) + this.publishGap - Date.now());
    this.publishTimer = setTimeout(() => {
      this.publishTimer = null;
      this.lastPublish = Date.now();
      this.publishViews();
    }, wait);
  }

  async publishViews() {
    const g = this.game;
    const audience = [...this.pubs.keys()].filter((id) => G.seatOf(g, id) >= 0 || this.now() - (this.lastSeen.get(id) ?? 0) < 16000);
    if (!audience.length) return;
    const cards = new Map(audience.map((id) => [id, g.seats[G.seatOf(g, id)]?.cards ?? null]));
    const view = this.viewOf(null);
    view.legal = g.toAct >= 0 ? G.legalActions(g, g.toAct) : null;
    const body = JSON.stringify({ seq: this.nextSeq(), view });
    const proof = await digest(body);
    const secret = {};
    await Promise.all(audience.map(async (id) => {
      const key = await this.keyFor(id);
      if (key) secret[id] = await seal(key, { proof, cards: cards.get(id) });
    }));
    this.relay.publish(`${this.secrets.base}/all`, await seal(this.secrets.key, { body, secret }));
  }
}
