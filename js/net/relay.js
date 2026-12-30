export const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

export function connectRelay(mqtt, { onStatus = () => {}, brokers = BROKERS } = {}) {
  const handlers = new Map();
  const seen = new Set();
  const receive = (topic, payload) => {
    const text = payload.toString();
    const mark = `${topic}|${text.slice(0, 60)}`;
    if (seen.has(mark)) return;
    seen.add(mark);
    if (seen.size > 4000) seen.delete(seen.values().next().value);
    handlers.get(topic)?.(text);
  };
  const report = () => onStatus(clients.filter((c) => c.connected).length);
  const clients = brokers.map((url) => {
    const client = mqtt.connect(url, {
      clientId: `pk${Math.random().toString(16).slice(2, 14)}`,
      clean: true, keepalive: 30, reconnectPeriod: 2500, connectTimeout: 9000, resubscribe: false,
    });
    client.on('connect', () => {
      for (const topic of handlers.keys()) client.subscribe(topic);
      report();
    });
    client.on('close', report);
    client.on('error', () => {});
    client.on('message', receive);
    return client;
  });
  return {
    publish(topic, text) {
      for (const client of clients) if (client.connected) client.publish(topic, text);
    },
    subscribe(topic, handler) {
      handlers.set(topic, handler);
      for (const client of clients) if (client.connected) client.subscribe(topic);
    },
    connectedCount: () => clients.filter((c) => c.connected).length,
    wake() {
      for (const client of clients) client.end(true, {}, () => client.reconnect());
    },
    close() { for (const client of clients) client.end(true); },
  };
}

export function memoryRelayHub({ delay = () => 0, drop = () => false } = {}) {
  const topics = new Map();
  return () => {
    let open = true;
    return {
      publish(topic, text) {
        for (const handler of topics.get(topic) ?? []) {
          if (!drop()) setTimeout(() => { if (open) handler(text); }, delay());
        }
      },
      subscribe(topic, handler) {
        if (!topics.has(topic)) topics.set(topic, new Set());
        topics.get(topic).add(handler);
      },
      connectedCount: () => 1,
      close() { open = false; },
    };
  };
}
