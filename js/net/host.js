import * as G from '../engine/game.js';
import { digest, idFromPub, open, seal, sharedKey } from './crypto.js';
import { makeOffer, readSignal } from './rtc.js';
import { Table } from './table.js';

const HEARD_MS = 16000;
const ASLEEP_MS = 5000;

export class Host {
  constructor({ myId, saved, settings, onView, onSave = () => {}, now = Date.now, random = Math.random }) {
    Object.assign(this, { myId, onView, onSave, now, random });
    this.lastSeen = new Map();
    this.openedAt = now();
    this.lastSent = 0;
    this.table = new Table({ ownerId: myId, settings, saved, now, random, isOnline: (id) => this.isOnline(id) });
  }

  isOnline(id) { return id === this.myId || this.now() - (this.lastSeen.get(id) ?? this.openedAt) < HEARD_MS; }

  sitDown(profile) {
    this.table.join(this.myId, profile);
    this.changed();
  }

  local(message) {
    if (this.table.handle(this.myId, message)) this.changed();
    else this.onView(this.table.viewOf(this.myId));
  }

  hear(id, message) {
    this.lastSeen.set(id, this.now());
    if (message.t === 'history') {
      this.sendHistory(id);
    } else if (message.t === 'join') {
      if (this.table.join(id, message)) this.changed();
      else this.sendFull(id);
    } else if (message.t !== 'ping' && this.table.handle(id, message)) {
      this.changed();
    }
  }

  tick() {
    const now = this.now();
    const slept = now - (this.lastTick ?? now);
    this.lastTick = now;
    if (slept > ASLEEP_MS) this.forgive(slept);
    if (this.table.tick()) this.changed();
    else if (now - this.lastSent > 4000 || (this.echoAt && now >= this.echoAt)) {
      this.echoAt = 0;
      this.broadcast();
    }
  }

  forgive(slept) {
    this.table.skipTime(slept);
    for (const [id, at] of this.lastSeen) if (at) this.lastSeen.set(id, at + slept);
    this.openedAt += slept;
    this.lastSent = 0;
  }

  changed() {
    this.echoAt = this.now() + 1100;
    this.table.armTurn();
    this.onSave(this.saved());
    this.broadcast();
  }

  saved() { return { table: this.table.state }; }

  broadcast() {
    this.lastSent = this.now();
    this.onView(this.table.viewOf(this.myId));
    this.publish();
  }

  publish() {}

  sendFull() {}

  historyOf(id = this.myId) { return G.historyFor(this.table.game, id); }

  sendHistory() {}

  close() {}
}

export class RelayHost extends Host {
  constructor({ identity, secrets, relay, pubs = [], publishGap = 220, ...options }) {
    super({ ...options, myId: identity.id });
    Object.assign(this, { identity, secrets, relay, publishGap });
    this.pubs = new Map(pubs);
    this.keys = new Map();
    this.seq = 0;
    relay.subscribe(`${secrets.base}/h`, (text) => this.receive(text));
  }

  saved() {
    return { table: this.table.state, pubs: [...this.pubs].filter(([id]) => G.seatOf(this.table.game, id) >= 0) };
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
    this.hear(outer.id, message);
  }

  toPlayer(id, text) { this.relay.publish(`${this.secrets.base}/p/${id}`, text); }

  async sendFull(id) {
    const key = await this.keyFor(id);
    if (key) this.toPlayer(id, await seal(this.secrets.key, { k: 'full', d: await seal(key, { full: true }) }));
  }

  async sendHistory(id) {
    const key = await this.keyFor(id);
    if (key) this.toPlayer(id, await seal(this.secrets.key, { k: 'history', d: await seal(key, this.historyOf(id)) }));
  }

  nextSeq() {
    this.seq = Math.max(this.seq + 1, Date.now());
    return this.seq;
  }

  publish() {
    if (this.publishTimer) return;
    const wait = Math.max(0, (this.lastPublish ?? 0) + this.publishGap - Date.now());
    this.publishTimer = setTimeout(() => {
      this.publishTimer = null;
      this.lastPublish = Date.now();
      this.publishViews();
    }, wait);
  }

  close() { setTimeout(() => this.relay.close(), 700); }

  async publishViews() {
    const g = this.table.game;
    const audience = [...this.pubs.keys()].filter((id) => G.seatOf(g, id) >= 0 || this.now() - (this.lastSeen.get(id) ?? 0) < 16000);
    if (!audience.length) return;
    const cards = new Map(audience.map((id) => [id, g.seats[G.seatOf(g, id)]?.cards ?? null]));
    const view = this.table.viewOf(null);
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

export class NearHost extends Host {
  constructor(options) {
    super(options);
    this.channels = new Map();
    this.peers = new Set();
  }

  async invite() {
    this.waiting?.peer.close();
    const offer = await makeOffer();
    this.waiting = offer;
    return offer.code;
  }

  async accept(text) {
    const signal = readSignal(text);
    const offer = this.waiting;
    if (signal?.kind !== 'a' || !offer) return 'wrong';
    if (signal.ref !== offer.ref) return 'old';
    this.waiting = null;
    this.peers.add(offer.peer);
    const joined = this.welcome(offer);
    await offer.accept(signal);
    return joined;
  }

  welcome({ peer, channel }) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        peer.close();
        this.peers.delete(peer);
        resolve('timeout');
      }, 14000);
      let id = null;
      channel.onmessage = async ({ data }) => {
        const message = JSON.parse(data);
        if (message.t === 'join') {
          if (typeof message.token !== 'string' || message.token.length < 32) return;
          id = await idFromPub(message.token);
          this.channels.get(id)?.close();
          this.channels.set(id, channel);
          clearTimeout(timer);
          this.hear(id, message);
          resolve(`ok:${message.name}`);
        } else if (id) {
          this.hear(id, message);
        }
      };
      channel.onclose = () => {
        this.peers.delete(peer);
        if (!id || this.channels.get(id) !== channel) return;
        this.channels.delete(id);
        this.lastSeen.set(id, 0);
        this.broadcast();
      };
    });
  }

  publish() {
    for (const [id, channel] of this.channels) this.sendOn(channel, { view: this.table.viewOf(id) });
  }

  sendFull(id) { this.sendOn(this.channels.get(id), { full: true }); }

  sendHistory(id) { this.sendOn(this.channels.get(id), { history: this.historyOf(id) }); }

  sendOn(channel, message) {
    if (channel?.readyState === 'open') channel.send(JSON.stringify(message));
  }

  close() {
    this.waiting?.peer.close();
    for (const peer of this.peers) peer.close();
  }
}
