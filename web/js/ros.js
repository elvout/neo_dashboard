// Minimal rosbridge v2 protocol client over a raw WebSocket.
// Shared singleton: components import `ros` and call subscribe/callService.
// Subscriptions survive reconnects and host changes. Subscriptions with
// compression "cbor" arrive as binary frames and are decoded with cbor.js;
// byte-string fields (e.g. CompressedImage.data) become Uint8Array.

import { decodeCbor } from "./cbor.js";

class Ros {
  constructor() {
    this.socket = null;
    this.url = null;
    this.subs = new Map(); // id -> {topic, cb, opts}
    this.pending = new Map(); // id -> {resolve, reject, timer}
    this.nextId = 1;
    this.reconnectTimer = null;
    this.listeners = new Set();
    this.clockOffsetMs = null; // ROS wall clock minus browser wall clock; null until measured
    this.clockTimer = null;
  }

  connect(host, port = 9090) {
    this.url = `ws://${host}:${port}`;
    clearTimeout(this.reconnectTimer);
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.close();
    }
    this.open();
  }

  open() {
    const socket = new WebSocket(this.url);
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    this.emit("connecting");
    socket.onopen = () => {
      for (const [id, sub] of this.subs) this.send(this.subscribeMsg(id, sub));
      this.emit("open");
      this.syncClock();
      clearInterval(this.clockTimer);
      this.clockTimer = setInterval(() => this.syncClock(), 60000);
    };
    socket.onmessage = (event) =>
      event.data instanceof ArrayBuffer
        ? this.onMessage(decodeCbor(event.data), event.data.byteLength)
        : this.onMessage(JSON.parse(event.data), event.data.length);
    socket.onclose = () => {
      this.emit("close");
      for (const { reject, timer } of this.pending.values()) {
        clearTimeout(timer);
        reject(new Error("disconnected"));
      }
      this.pending.clear();
      this.reconnectTimer = setTimeout(() => this.open(), 1000);
    };
    socket.onerror = () => socket.close();
  }

  get connected() {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  send(msg) {
    if (this.connected) this.socket.send(JSON.stringify(msg));
  }

  // wireBytes: raw frame length, for bandwidth stats. Subscribers also get the
  // arrival time (performance.now()) for latency stats.
  onMessage(msg, wireBytes = 0) {
    if (msg.op === "publish") {
      const receivedMs = performance.now();
      for (const sub of this.subs.values()) {
        if (sub.topic === msg.topic) sub.cb(msg.msg, wireBytes, receivedMs);
      }
    } else if (msg.op === "service_response") {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.result) p.resolve(msg.values);
      else p.reject(new Error(msg.values?.message ?? "service call failed"));
    }
  }

  subscribeMsg(id, { topic, opts }) {
    return { op: "subscribe", id, topic, queue_length: 1, ...opts };
  }

  // opts: {type, throttle_rate (ms), queue_length, compression ("cbor")}. Returns an unsubscribe function.
  subscribe(topic, cb, opts = {}) {
    const id = `sub:${this.nextId++}`;
    const sub = { topic, cb, opts };
    this.subs.set(id, sub);
    this.send(this.subscribeMsg(id, sub));
    return () => {
      this.subs.delete(id);
      this.send({ op: "unsubscribe", id, topic });
    };
  }

  callService(service, args = {}, { type, timeoutMs = 10000 } = {}) {
    const id = `srv:${this.nextId++}`;
    return new Promise((resolve, reject) => {
      if (!this.connected) return reject(new Error("not connected"));
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${service} timed out after ${timeoutMs} ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ op: "call_service", id, service, type, args });
    });
  }

  // NTP-style offset via /rosapi/get_time (needs rosapi_node running next to
  // rosbridge): five round trips, keep the one with the smallest RTT.
  async syncClock() {
    let best = null;
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      let res;
      try {
        res = await this.callService("/rosapi/get_time", {}, { type: "rosapi_msgs/srv/GetTime", timeoutMs: 2000 });
      } catch {
        this.clockOffsetMs = null;
        return;
      }
      const t1 = Date.now();
      const server = res.time.sec * 1000 + res.time.nanosec / 1e6;
      if (!best || t1 - t0 < best.rtt) best = { rtt: t1 - t0, offset: server - (t0 + t1) / 2 };
    }
    this.clockOffsetMs = best.offset;
    this.emit("clock");
  }

  // Milliseconds from a message's header stamp to its arrival (performance.now()
  // value passed to subscribers). null until the clock offset is known.
  latencyMs(stamp, receivedMs) {
    if (this.clockOffsetMs === null) return null;
    const arrivedWall = performance.timeOrigin + receivedMs;
    return arrivedWall + this.clockOffsetMs - (stamp.sec * 1000 + stamp.nanosec / 1e6);
  }

  on(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  emit(event) {
    for (const cb of this.listeners) cb(event);
  }
}

export const ros = new Ros();
