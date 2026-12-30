import { makeAnswer, readSignal } from './rtc.js';
import { digest, open, seal, sharedKey } from './crypto.js';

const ARRIVED = {
  act: (view, me, message) => message.turn !== view.turnNo,
  ready: (view, me) => view.street !== 'showdown' || !me || me.ready,
  show: (view, me) => view.street !== 'showdown' || !me || me.shown,
  muck: (view, me) => view.street !== 'showdown' || !me || me.mucked || me.shown,
  rebuy: (view, me) => !me || me.chips > 0,
};

export class RelayGuest {
  constructor({ identity, secrets, relay, name, avatar, onView, onFull = () => {}, now = Date.now }) {
    Object.assign(this, { identity, secrets, relay, name, avatar, onView, onFull, now });
    this.key = null;
    this.pending = new Map();
    this.lastSeq = 0;
    this.lastViewAt = 0;
    this.lastBeat = 0;
    this.wantsSeat = true;
    this.seated = false;
    relay.subscribe(`${secrets.base}/all`, (text) => this.receiveView(text));
    relay.subscribe(`${secrets.base}/p/${identity.id}`, (text) => this.receive(text));
  }

  async receive(text) {
    const outer = await open(this.secrets.key, text);
    if (!outer) return;
    if (outer.k === 'hello') {
      if (this.hostPub !== outer.pub) {
        this.key = await sharedKey(this.identity, outer.pub);
        this.hostPub = outer.pub;
      }
      if (this.wantsSeat && !this.seated) this.join();
    } else if (outer.k === 'who') {
      this.knock();
    } else if (outer.k === 'history' && this.key) {
      const list = await open(this.key, outer.d);
      if (Array.isArray(list)) this.onHistory?.(list);
    } else if (outer.k === 'full' && this.key && (await open(this.key, outer.d))?.full && !this.seated) {
      this.wantsSeat = false;
      this.onFull();
    }
  }

  async receiveView(text) {
    if (!this.key) return;
    const outer = await open(this.secrets.key, text);
    const sealed = outer?.secret?.[this.identity.id];
    const secret = sealed && await open(this.key, sealed);
    if (!secret || secret.proof !== await digest(outer.body)) return;
    const { seq, view } = JSON.parse(outer.body);
    if (seq <= this.lastSeq) return;
    this.lastSeq = seq;
    this.lastViewAt = this.now();
    view.mySeat = view.seats.findIndex((p) => p?.id === this.identity.id);
    if (view.mySeat >= 0) view.seats[view.mySeat].cards = secret.cards;
    if (view.toAct !== view.mySeat || view.mySeat < 0) view.legal = null;
    this.seated = view.mySeat >= 0;
    if (this.seated) this.wantsSeat = false;
    for (const [type, { message }] of this.pending) if (ARRIVED[type](view, view.seats[view.mySeat], message)) this.pending.delete(type);
    this.onView(view);
  }

  async knock() {
    this.relay.publish(`${this.secrets.base}/h`, await seal(this.secrets.key, { k: 'knock', pub: this.identity.pub }));
  }

  async send(message) {
    if (ARRIVED[message.t]) this.pending.set(message.t, { message, at: this.now(), tries: 0 });
    if (!this.key) return;
    const d = await seal(this.key, message);
    this.relay.publish(`${this.secrets.base}/h`, await seal(this.secrets.key, { k: 'c', id: this.identity.id, d }));
  }

  join() {
    this.wantsSeat = true;
    this.send({ t: 'join', name: this.name, avatar: this.avatar });
  }

  tick() {
    const now = this.now();
    for (const [type, waiting] of this.pending) {
      if (now - waiting.at <= 1300) continue;
      if (waiting.tries >= 6) {
        this.pending.delete(type);
        continue;
      }
      this.send(waiting.message);
      this.pending.set(type, { message: waiting.message, at: now, tries: waiting.tries + 1 });
    }
    const interval = this.seated ? 4000 : 1500;
    if (now - this.lastBeat < interval) return;
    this.lastBeat = now;
    if (!this.key) this.knock();
    else if (this.wantsSeat && !this.seated) this.join();
    else this.send({ t: 'ping' });
  }

  silentFor() { return this.now() - this.lastViewAt; }

  get lost() { return this.lastViewAt > 0 && this.silentFor() > 12000; }

  leave() {
    this.send({ t: 'leave' });
    setTimeout(() => this.relay.close(), 700);
  }
}

export class NearGuest {
  constructor({ token, name, avatar, onView, onFull }) {
    Object.assign(this, { token, name, avatar, onView, onFull });
    this.lastBeat = 0;
    this.heardAt = 0;
  }

  async answer(text) {
    const offer = readSignal(text);
    if (offer?.kind !== 'o') return null;
    this.peer?.close();
    const { peer, channel, code } = await makeAnswer(offer);
    this.peer = peer;
    this.joined = channel.then((opened) => this.use(opened));
    return code;
  }

  async use(channel) {
    if (channel.readyState !== 'open') await new Promise((resolve) => { channel.onopen = resolve; });
    this.channel = channel;
    return new Promise((resolve) => {
      channel.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        this.heardAt = Date.now();
        resolve();
        if (message.history) this.onHistory?.(message.history);
        else if (message.full) this.onFull();
        else this.onView(message.view);
      };
      this.send({ t: 'join', token: this.token, name: this.name, avatar: this.avatar });
    });
  }

  send(message) {
    if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(message));
  }

  tick() {
    if (Date.now() - this.lastBeat < 3000) return;
    this.lastBeat = Date.now();
    this.send({ t: 'ping' });
  }

  get lost() { return this.heardAt > 0 && (this.channel?.readyState !== 'open' || Date.now() - this.heardAt > 12000); }

  leave() {
    this.send({ t: 'leave' });
    const { peer } = this;
    setTimeout(() => peer?.close(), 400);
  }
}
