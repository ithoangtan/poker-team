import * as G from '../engine/game.js';
import { chooseBotAction } from '../engine/coach.js';

const BOT_NAMES = ['Máy Tí', 'Máy Sửu', 'Máy Dần', 'Máy Mão', 'Máy Thìn', 'Máy Tỵ', 'Máy Ngọ'];
const EMOTES = ['😂', '🔥', '😭', '👏', '🤔', '😎'];
const OFFLINE_TURN_MS = 12000;
const AWAY_TURN_MS = 1500;
const OWNER_GRACE_MS = 20000;
export const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Khách';

const within = (value, low, high, fallback) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : fallback;
};

export function cleanSettings(raw = {}) {
  const bigBlind = within(raw.bigBlind, 2, 100000, 20);
  return {
    bigBlind: bigBlind - (bigBlind % 2),
    startChips: within(raw.startChips, 100, 1000000, 1000),
    growEvery: within(raw.growEvery, 0, 100, 8),
    turnSeconds: within(raw.turnSeconds, 10, 600, 45),
    pauseSeconds: 7,
  };
}

export class Table {
  constructor({ ownerId, settings, saved, isOnline = () => true, now = Date.now, random = Math.random }) {
    Object.assign(this, { isOnline, now, random });
    this.state = saved ?? {
      ownerId,
      settings: cleanSettings(settings),
      game: G.createGame(cleanSettings(settings)),
      running: false, timeouts: {}, knownTurn: -1, turnStart: 0, deadline: 0, botAt: 0, nextHandAt: 0, ownerGoneAt: 0,
    };
    if (saved) this.state.knownTurn = -1;
    if (saved) this.state.nextHandAt = 0;
    this.emotes = new Map();
  }

  get game() { return this.state.game; }

  online(p) { return p.bot || this.isOnline(p.id); }

  humansOnline() { return this.game.seats.filter((p) => p && !p.bot && !p.leaving && this.isOnline(p.id)); }

  join(id, { name, avatar }) {
    const seat = G.addPlayer(this.game, { id, name: cleanName(name), avatar: within(avatar, 0, 14, 0) });
    if (seat < 0) return false;
    this.game.seats[seat].name = cleanName(name);
    this.game.seats[seat].away = false;
    delete this.state.timeouts[id];
    return true;
  }

  handle(id, m) {
    const g = this.game;
    const seat = G.seatOf(g, id);
    if (seat < 0) return false;
    switch (m.t) {
      case 'act':
        if (m.turn !== g.turnNo || !G.act(g, id, m.action ?? {})) return false;
        this.welcomeBack(id);
        return true;
      case 'rebuy': return G.rebuy(g, id);
      case 'show': return G.showCards(g, id);
      case 'muck': return G.muckCards(g, id);
      case 'ready': return G.getReady(g, id);
      case 'back':
        this.welcomeBack(id);
        return true;
      case 'leave':
        G.removePlayer(g, id);
        this.passOwnership();
        return true;
      case 'emote':
        if (!EMOTES.includes(m.e)) return false;
        this.emotes.set(id, { e: m.e, until: this.now() + 3500 });
        return true;
      default:
        return id === this.state.ownerId && this.handleOwner(id, m);
    }
  }

  handleOwner(id, m) {
    switch (m.t) {
      case 'start':
        this.state.running = true;
        this.state.nextHandAt = 0;
        return true;
      case 'restart':
        if (!this.game.champion || !G.restartMatch(this.game)) return false;
        this.state.running = true;
        this.state.nextHandAt = 0;
        return true;
      case 'deal':
        if (this.game.street !== 'showdown') return false;
        this.state.dealNow = true;
        return true;
      case 'bot': return this.addBot();
      case 'kick':
        if (m.id === id || G.seatOf(this.game, m.id) < 0) return false;
        G.removePlayer(this.game, m.id);
        return true;
      default: return false;
    }
  }

  skipTime(ms) {
    for (const key of ['turnStart', 'deadline', 'botAt', 'nextHandAt', 'ownerGoneAt']) if (this.state[key]) this.state[key] += ms;
  }

  welcomeBack(id) {
    const p = this.game.seats[G.seatOf(this.game, id)];
    if (p) p.away = false;
    delete this.state.timeouts[id];
  }

  passOwnership() {
    const heir = this.humansOnline().find((p) => p.id !== this.state.ownerId);
    if (heir) {
      this.state.ownerId = heir.id;
      this.state.ownerGoneAt = 0;
    }
    return Boolean(heir);
  }

  addBot() {
    const used = new Set(this.game.seats.map((p) => p?.name));
    const name = BOT_NAMES.find((n) => !used.has(n));
    if (!name) return false;
    const id = `bot-${Math.floor(this.random() * 1e12).toString(36)}`;
    return G.addPlayer(this.game, { id, name, bot: true, avatar: BOT_NAMES.indexOf(name) + 8 }) >= 0;
  }

  turnLimit(p) {
    const { deadline, turnStart } = this.state;
    if (p.away) return Math.min(deadline, turnStart + AWAY_TURN_MS);
    return !this.online(p) ? Math.min(deadline, turnStart + OFFLINE_TURN_MS) : deadline;
  }

  armTurn() {
    const s = this.state;
    if (!G.isPlaying(s.game) || s.knownTurn === s.game.turnNo) return;
    s.knownTurn = s.game.turnNo;
    s.turnStart = this.now();
    s.deadline = s.turnStart + s.settings.turnSeconds * 1000;
    s.botAt = s.turnStart + 900 + this.random() * 1300;
  }

  watchOwner() {
    const s = this.state;
    if (this.isOnline(s.ownerId) && G.seatOf(s.game, s.ownerId) >= 0) {
      s.ownerGoneAt = 0;
      return false;
    }
    s.ownerGoneAt ||= this.now();
    return this.now() - s.ownerGoneAt >= OWNER_GRACE_MS && this.passOwnership();
  }

  tick() {
    const s = this.state;
    const g = s.game;
    const now = this.now();
    let changed = this.watchOwner();
    if (!this.humansOnline().length) return changed;
    if (G.isPlaying(g)) {
      this.armTurn();
      const p = g.seats[g.toAct];
      if (p.leaving) {
        G.act(g, p.id, { type: 'fold' });
        changed = true;
      } else if (p.bot) {
        if (now >= s.botAt) {
          this.playBot(p);
          changed = true;
        }
      } else if (now >= this.turnLimit(p)) {
        this.playForAbsent(p);
        changed = true;
      }
    } else if (s.running && !g.champion && G.readyPlayers(g).length >= 2) {
      if (this.waitingFor().length) {
        s.nextHandAt = 0;
      } else if (!s.nextHandAt) {
        s.nextHandAt = now + this.pauseBeforeDeal();
        changed = true;
      } else if (now >= s.nextHandAt) {
        s.nextHandAt = 0;
        s.dealNow = false;
        G.startHand(g);
        changed = true;
      }
    } else {
      s.nextHandAt = 0;
    }
    this.armTurn();
    return changed;
  }

  waitingFor() {
    const g = this.game;
    if (g.street !== 'showdown' || g.champion || this.state.dealNow) return [];
    return this.humansOnline().filter((p) => !p.away && !p.ready && p.chips > 0).map((p) => p.id);
  }

  pauseBeforeDeal() {
    const g = this.game;
    if (g.street === 'waiting' || this.state.dealNow) return 600;
    if (g.seats.some((p) => p?.ready)) return 700;
    return (G.mustDealAbsent(g) ? 8 : this.state.settings.pauseSeconds) * 1000;
  }

  playBot(p) {
    const g = this.game;
    const legal = G.legalActions(g, g.toAct);
    const action = chooseBotAction(g, g.toAct, legal, G.potTotal(g), this.random);
    if (!G.act(g, p.id, action)) G.act(g, p.id, { type: legal.canCheck ? 'check' : 'fold' });
  }

  playForAbsent(p) {
    const g = this.game;
    G.act(g, p.id, { type: G.legalActions(g, g.toAct).canCheck ? 'check' : 'fold' });
    const missed = (this.state.timeouts[p.id] ?? 0) + 1;
    this.state.timeouts[p.id] = missed;
    if (missed >= 2) p.away = true;
  }

  nextWake() {
    const s = this.state;
    const g = s.game;
    if (!this.humansOnline().length) return null;
    const times = [];
    if (s.ownerGoneAt && this.humansOnline().some((p) => p.id !== s.ownerId)) times.push(s.ownerGoneAt + OWNER_GRACE_MS);
    if (G.isPlaying(g)) {
      const p = g.seats[g.toAct];
      times.push(p.leaving ? this.now() : p.bot ? s.botAt : this.turnLimit(p));
    } else if (s.running && !g.champion && G.readyPlayers(g).length >= 2) {
      if (!this.waitingFor().length) times.push(s.nextHandAt || this.now());
    }
    return times.length ? Math.min(...times) : null;
  }

  viewOf(id) {
    const s = this.state;
    const now = this.now();
    const view = G.viewFor(s.game, id);
    for (const p of view.seats) {
      if (!p) continue;
      p.online = this.online(p);
      const emote = this.emotes.get(p.id);
      if (emote && emote.until > now) p.emote = emote.e;
    }
    return {
      ...view,
      running: s.running,
      ownerId: s.ownerId,
      waitingFor: this.waitingFor(),
      turnSeconds: s.settings.turnSeconds,
      timeLeft: G.isPlaying(s.game) ? Math.max(0, s.deadline - now) : 0,
      nextHandIn: s.nextHandAt ? Math.max(0, s.nextHandAt - now) : 0,
    };
  }
}
