import { digest, open, seal, sharedKey } from './crypto.js';

export class Client {
  constructor({ identity, secrets, relay, name, avatar, onView, onFull = () => {}, now = Date.now }) {
    Object.assign(this, { identity, secrets, relay, name, avatar, onView, onFull, now });
    this.key = null;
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
    if (this.pending && this.pending.message.turn !== view.turnNo) this.pending = null;
    this.onView(view);
  }

  async knock() {
    this.relay.publish(`${this.secrets.base}/h`, await seal(this.secrets.key, { k: 'knock', pub: this.identity.pub }));
  }

  async send(message) {
    if (message.t === 'act') this.pending = { message, at: this.now(), tries: 0 };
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
    if (this.pending && now - this.pending.at > 1300) {
      const { message, tries } = this.pending;
      if (tries >= 6) this.pending = null;
      else {
        this.send(message);
        this.pending = { message, at: now, tries: tries + 1 };
      }
    }
    const interval = this.seated ? 4000 : 1500;
    if (now - this.lastBeat < interval) return;
    this.lastBeat = now;
    if (!this.key) this.knock();
    else if (this.wantsSeat && !this.seated) this.join();
    else this.send({ t: 'ping' });
  }

  silentFor() { return this.now() - this.lastViewAt; }
}
