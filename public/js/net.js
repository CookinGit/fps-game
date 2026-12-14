// Thin WebSocket wrapper for the LAN server.
export class Net {
  constructor() {
    this.ws = null;
    this.id = null;
    this.handlers = new Map();
    this.queue = [];
    this.roomId = null;
    this.connected = false;
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
    return this;
  }

  emit(type, msg) {
    const list = this.handlers.get(type);
    if (list) for (const fn of list) fn(msg);
    const any = this.handlers.get('*');
    if (any) for (const fn of any) fn(msg);
  }

  connect() {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}`);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('Server did not answer')), 6000);
      ws.onopen = () => {
        this.connected = true;
      };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.type === 'welcome') {
          this.id = msg.id;
          clearTimeout(timer);
          resolve(msg);
          for (const q of this.queue) ws.send(JSON.stringify(q));
          this.queue = [];
          return;
        }
        if (msg.type === 'joined') this.roomId = msg.roomId;
        if (msg.type === 'error') this.emit('gameerror', msg);
        this.emit(msg.type, msg);
      };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('Connection failed')); };
      ws.onclose = () => {
        this.connected = false;
        this.emit('disconnect', {});
      };
    });
  }

  send(obj) {
    if (!this.ws) return;
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
    else if (this.ws.readyState === 0) this.queue.push(obj);
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch { /* ignore */ }
    }
    this.ws = null;
    this.connected = false;
  }
}
