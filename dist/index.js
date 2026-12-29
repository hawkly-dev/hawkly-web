var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/aggregator.ts
var MAX_COMBOS_PER_NAME = 20;
var OTHER_PROPS = { _other: true };
var RESERVE_BYTES = 200;
var COUNT_MAX = 4294967295;
var DEDUPE_MAX_KEYS = 4096;
var propsKey = (props) => props && Object.keys(props).length > 0 ? JSON.stringify(props, Object.keys(props).sort()) : "";
var Aggregator = class {
  constructor() {
    __publicField(this, "open", /* @__PURE__ */ new Map());
    __publicField(this, "combos", /* @__PURE__ */ new Map());
    __publicField(this, "lastSeen", /* @__PURE__ */ new Map());
  }
  isRepeat(event, now, windowMs) {
    const value = "value" in event ? JSON.stringify(event.value) : "";
    const identity = `${event.type}
${event.name}
${propsKey(event.props)}
${value}`;
    const last = this.lastSeen.get(identity);
    if (last === void 0 && this.lastSeen.size >= DEDUPE_MAX_KEYS) this.lastSeen.clear();
    this.lastSeen.set(identity, now);
    return last !== void 0 && now - last < windowMs;
  }
  target(reason, event) {
    const group = `${reason}
${event.type}
${event.name}`;
    let props = event.props ?? {};
    let key = `${group}
${propsKey(props)}`;
    if (!this.open.has(key) && (this.combos.get(group) ?? 0) >= MAX_COMBOS_PER_NAME) {
      props = OTHER_PROPS;
      key = `${group}
${propsKey(props)}`;
    }
    return { key, group, props };
  }
  openAgg(key) {
    return this.open.get(key);
  }
  register(where, agg) {
    if (!this.open.has(where.key) && where.props !== OTHER_PROPS) {
      this.combos.set(where.group, (this.combos.get(where.group) ?? 0) + 1);
    }
    this.open.set(where.key, agg);
  }
  closeBatch() {
    this.open.clear();
    this.combos.clear();
  }
  reset() {
    this.closeBatch();
    this.lastSeen.clear();
  }
  static create(event, reason, props) {
    const agg = {
      type: "agg",
      seq: event.seq,
      t: event.t,
      scene: event.scene,
      name: event.name,
      reason,
      count: 1,
      t_first: event.t,
      t_last: event.t
    };
    if (Object.keys(props).length > 0) agg.props = { ...props };
    if ("w" in event) agg.w = event.w;
    if (event.type === "metric") {
      agg.sum = event.value;
      agg.min = event.value;
      agg.max = event.value;
    }
    return agg;
  }
  static merge(agg, event) {
    if (agg.count >= COUNT_MAX) return false;
    if ("sum" in agg) {
      const value = event.value;
      const total = agg.sum + value;
      if (!Number.isFinite(total)) return false;
      agg.sum = total;
      agg.min = Math.min(agg.min, value);
      agg.max = Math.max(agg.max, value);
    }
    agg.count = agg.count + 1;
    agg.t_last = Math.max(agg.t_last, event.t);
    return true;
  }
};
var RateLimit = class {
  constructor() {
    __publicField(this, "windowStart", -Infinity);
    __publicField(this, "count", 0);
  }
  allow(now, maxPerSecond) {
    if (now - this.windowStart >= 1e3 || now < this.windowStart) {
      this.windowStart = now;
      this.count = 0;
    }
    if (this.count >= maxPerSecond) return false;
    this.count += 1;
    return true;
  }
};

// src/clock.ts
var SessionClock = class {
  constructor() {
    __publicField(this, "started", 0);
    __publicField(this, "focused", true);
    __publicField(this, "activeMs", 0);
    __publicField(this, "lastTick", 0);
    __publicField(this, "lastInput", 0);
    __publicField(this, "focusLostAt", 0);
    __publicField(this, "activeAtInput", 0);
    __publicField(this, "activeAtFocusLost", 0);
  }
  open(now) {
    this.started = this.lastTick = this.lastInput = this.focusLostAt = now;
    this.activeMs = this.activeAtInput = this.activeAtFocusLost = 0;
  }
  accumulate(now, idleMs) {
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    if (elapsed <= 0 || !this.focused) return;
    const activeUntil = this.lastInput + idleMs;
    this.activeMs += Math.min(Math.max(Math.min(now, activeUntil) - (now - elapsed), 0), elapsed);
  }
  input(now, idleMs) {
    this.accumulate(now, idleMs);
    this.lastInput = now;
    this.activeAtInput = this.activeMs;
  }
  setFocus(value, now, idleMs) {
    this.accumulate(now, idleMs);
    if (value) {
      this.lastInput = now;
      this.activeAtInput = this.activeMs;
    } else if (this.focused) {
      this.focusLostAt = now;
      this.activeAtFocusLost = this.activeMs;
    }
    this.focused = value;
  }
  playing(now, idleMs) {
    return this.focused && now - this.lastInput < idleMs;
  }
  expired(now, timeoutMs) {
    if (!this.focused) {
      if (now - this.focusLostAt >= timeoutMs) {
        return { reason: "background", at: this.focusLostAt, active_ms: this.activeAtFocusLost };
      }
    } else if (now - this.lastInput >= timeoutMs) {
      return { reason: "idle", at: this.lastInput, active_ms: this.activeAtInput };
    }
    return null;
  }
};

// src/defaults.ts
var DEFAULTS = {
  ttl_s: 600,
  flush: { interval_s: 90, interval_debug_s: 5, max_events: 50, max_bytes: 65536 },
  limits: {
    max_eps_player: 20,
    max_event_bytes: 2048,
    max_props: 20,
    dedupe_window_ms: 1e3,
    max_queue_bytes: 5242880,
    max_queue_age_h: 48
  },
  session: { timeout_min: 30, idle_min: 5, state_save_s: 30 },
  perf: { interval_min: 5 }
};

// src/util.ts
var LOCAL_HOSTS = ["127.0.0.1", "localhost"];
function isAllowedUrl(url) {
  if (typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === "https:" || parsed.protocol === "http:" && LOCAL_HOSTS.includes(parsed.hostname);
  } catch {
    return false;
  }
}
var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isInteger = (value) => Number.isInteger(value);
function parseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
var clamp = (value, min, max) => Math.min(Math.max(value, min), max);
var encoder = new TextEncoder();
var utf8Length = (text) => encoder.encode(text).length;
var jsonBytes = (value) => utf8Length(JSON.stringify(value));
var codePoints = (text) => [...text].length;
var cut = (text, max) => text.length <= max ? text : [...text].slice(0, max).join("");

// src/rules.ts
var ESSENTIAL_TYPES = ["session_start", "session_end", "scene", "error", "perf"];
var MARKER_NAMES = ["_new_player"];
var ACTIONS = ["aggregate", "cap_session", "off"];
var CACHE_MAX_NAMES = 1024;
function isValidRule(rule) {
  if (!isObject(rule) || typeof rule.match !== "string" || typeof rule.action !== "string") return false;
  if (!/^[a-z0-9_.:-]{1,64}\*?$/.test(rule.match)) return false;
  if (rule.action === "cap_session") return isInteger(rule.max) && rule.max >= 1;
  return true;
}
var Rules = class {
  constructor() {
    __publicField(this, "rules", []);
    __publicField(this, "byName", /* @__PURE__ */ new Map());
    __publicField(this, "capCounts", /* @__PURE__ */ new Map());
  }
  /** Cap counters stay: a new config in the middle of a session does not reset them. */
  load(rules) {
    this.rules = [];
    this.byName.clear();
    if (!Array.isArray(rules)) return;
    for (const rule of rules) {
      if (!isValidRule(rule) || !ACTIONS.includes(rule.action)) continue;
      const prefix = rule.match.endsWith("*");
      const match = prefix ? rule.match.slice(0, -1) : rule.match;
      this.rules.push({ match, prefix, action: rule.action, max: rule.max ?? 0 });
    }
  }
  /** The first rule matching `name`. */
  find(name) {
    if (this.rules.length === 0) return void 0;
    if (this.byName.has(name)) return this.byName.get(name);
    const found = this.rules.find((r) => name === r.match || r.prefix && name.startsWith(r.match));
    if (this.byName.size >= CACHE_MAX_NAMES) this.byName.clear();
    this.byName.set(name, found);
    return found;
  }
  capReached(name, rule) {
    return rule?.action === "cap_session" && (this.capCounts.get(name) ?? 0) >= rule.max;
  }
  accepted(name, rule) {
    if (rule?.action === "cap_session") this.capCounts.set(name, (this.capCounts.get(name) ?? 0) + 1);
  }
  resetSession() {
    this.capCounts.clear();
  }
};

// src/config.ts
var CONTRACT_VERSION = 1;
var SALT_MAX_LENGTH = 128;
var SECTIONS = ["flush", "limits", "session", "perf"];
var requestUrl = (configUrl, sdkVersion, sdkName) => `${configUrl.replace(/\/+$/, "")}/v1/config?v=${CONTRACT_VERSION}&sdk=${encodeURIComponent(sdkVersion)}&sdk_name=${encodeURIComponent(sdkName)}`;
function validateConfig(c) {
  if (!isObject(c)) return "not an object";
  const positive = (v) => isInteger(v) && v >= 1;
  if (c.v !== CONTRACT_VERSION) return "unsupported v";
  if (typeof c.rev !== "string" || !c.rev) return "missing rev";
  if (!positive(c.ttl_s)) return "invalid ttl_s";
  if (typeof c.enabled !== "boolean") return "invalid enabled";
  if (!isAllowedUrl(c.ingest_url)) return "invalid ingest_url (https only; http only for localhost)";
  for (const section of SECTIONS) {
    const given = c[section];
    if (!isObject(given)) return `missing ${section}`;
    for (const key of Object.keys(DEFAULTS[section])) {
      const value = given[key];
      const ok = key === "dedupe_window_ms" ? isInteger(value) && value >= 0 : positive(value);
      if (!ok) return `invalid ${section}.${key}`;
    }
  }
  if ("builds_disabled" in c && !Array.isArray(c.builds_disabled)) return "invalid builds_disabled";
  if ("sampling" in c) {
    const s = c.sampling;
    if (!isObject(s)) return "invalid sampling";
    const rate = s.player_rate;
    if (typeof rate !== "number" || !(rate >= 0 && rate <= 1)) return "invalid sampling.player_rate";
    if (typeof s.salt !== "string" || !s.salt || s.salt.length > SALT_MAX_LENGTH)
      return "invalid sampling.salt";
  }
  if ("rules" in c) {
    if (!Array.isArray(c.rules)) return "invalid rules";
    if (!c.rules.every(isValidRule)) return "invalid rule";
  }
  return "";
}
function effectiveSettings(config) {
  const out = structuredClone(DEFAULTS);
  if (typeof config.ttl_s === "number") out.ttl_s = config.ttl_s;
  for (const section of SECTIONS) {
    const given = isObject(config[section]) ? config[section] : {};
    for (const key of Object.keys(out[section])) {
      if (typeof given[key] === "number") out[section][key] = given[key];
    }
  }
  return out;
}
function collectingAllowed(config, buildVersion) {
  if (Object.keys(config).length === 0) return true;
  if (config.enabled === false) return false;
  return !(Array.isArray(config.builds_disabled) && config.builds_disabled.includes(buildVersion));
}

// src/errors.ts
var MESSAGE_MAX_LENGTH = 512;
var STACK_MAX_LENGTH = 1024;
var MAX_SAME_PER_SESSION = 3;
var MAX_PER_SESSION = 50;
var MAX_FRAMES = 16;
var OWN_PREFIX = "Hawkly";
function frames(stack, origin) {
  if (typeof stack !== "string") return "";
  const lines = stack.split("\n");
  const first = lines.findIndex((line) => /^\s*at\s|@.*:\d+/.test(line));
  if (first < 0) return "";
  return lines.slice(first, first + MAX_FRAMES).map((line) => origin ? line.trim().replaceAll(origin, "") : line.trim()).join("\n");
}
var Errors = class {
  constructor() {
    __publicField(this, "pending", []);
    __publicField(this, "counts", /* @__PURE__ */ new Map());
    __publicField(this, "accepted", 0);
  }
  capture(kind, message, stack = "") {
    const text = message.trim();
    if (!text || text.startsWith(OWN_PREFIX)) return;
    const event = { kind, message: cut(text, MESSAGE_MAX_LENGTH) };
    const trace = cut(stack.trim(), STACK_MAX_LENGTH);
    if (trace) event.stack = trace;
    const key = `${kind}
${event.message}`;
    const same = this.counts.get(key) ?? 0;
    if (same >= MAX_SAME_PER_SESSION || this.accepted >= MAX_PER_SESSION) return;
    this.counts.set(key, same + 1);
    this.accepted += 1;
    this.pending.push(event);
  }
  take() {
    return this.pending.splice(0);
  }
  reset() {
    this.pending = [];
    this.counts.clear();
    this.accepted = 0;
  }
};

// src/events.ts
var SEQ_SESSION_START = 0;
var SEQ_SESSION_END = 4294967295;
var SEQ_MAX_REGULAR = 4294967294;
var UINT32_MAX = 4294967295;
var SCENE_MAX_LENGTH = 128;
var DROPPED_NAME_MAX_LENGTH = 128;
var TEXT_MAX_LENGTH = 64;
function envelope(context, events, dropped, sessionProps = {}) {
  const batch = {
    v: CONTRACT_VERSION,
    sent_at: 0,
    ...context,
    config_rev: "",
    events,
    health: { queue_bytes: 0, queue_batches: 0, oldest_age_s: 0, retries: 0, dropped }
  };
  if (Object.keys(sessionProps).length > 0) batch.session_props = { ...sessionProps };
  return batch;
}

// src/hash.ts
var K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
var rotr = (x2, n) => x2 >>> n | x2 << 32 - n;
function sha256(text) {
  const data = new TextEncoder().encode(text);
  const length = (data.length + 8 >> 6) * 64 + 64;
  const bytes = new Uint8Array(length);
  bytes.set(data);
  bytes[data.length] = 128;
  const view = new DataView(bytes.buffer);
  view.setUint32(length - 8, Math.floor(data.length / 536870912));
  view.setUint32(length - 4, data.length << 3);
  const h = new Uint32Array([
    1779033703,
    3144134277,
    1013904242,
    2773480762,
    1359893119,
    2600822924,
    528734635,
    1541459225
  ]);
  const w = new Uint32Array(64);
  for (let block = 0; block < length; block += 64) {
    for (let i2 = 0; i2 < 16; i2++) w[i2] = view.getUint32(block + i2 * 4);
    for (let i2 = 16; i2 < 64; i2++) {
      const a2 = w[i2 - 15];
      const b2 = w[i2 - 2];
      const s0 = rotr(a2, 7) ^ rotr(a2, 18) ^ a2 >>> 3;
      const s1 = rotr(b2, 17) ^ rotr(b2, 19) ^ b2 >>> 10;
      w[i2] = w[i2 - 16] + s0 + w[i2 - 7] + s1;
    }
    let [a, b, c, d, e, f, g, j] = h;
    for (let i2 = 0; i2 < 64; i2++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const t1 = j + s1 + (e & f ^ ~e & g) + K[i2] + w[i2] | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const t2 = s0 + (a & b ^ a & c ^ b & c) | 0;
      j = g;
      g = f;
      f = e;
      e = d + t1 | 0;
      d = c;
      c = b;
      b = a;
      a = t1 + t2 | 0;
    }
    [a, b, c, d, e, f, g, j].forEach((value, i2) => h[i2] = h[i2] + value);
  }
  return Array.from(h, (value) => value.toString(16).padStart(8, "0")).join("");
}

// src/ids.ts
var PLAYER_PREFIX = "p_";
var SESSION_PREFIX = "s_";
function uuid7(unixMs = Date.now()) {
  const b = crypto.getRandomValues(new Uint8Array(16));
  let ms = unixMs;
  for (let i2 = 5; i2 >= 0; i2--) {
    b[i2] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  b[6] = 112 | b[6] & 15;
  b[8] = 128 | b[8] & 63;
  const h = Array.from(b, (x2) => x2.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
var newPlayerId = () => PLAYER_PREFIX + uuid7();
var newSessionId = () => SESSION_PREFIX + uuid7();
function isValidId(id, prefix) {
  return typeof id === "string" && id.startsWith(prefix) && /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id.slice(prefix.length));
}

// src/perf.ts
var BAND_EDGES_MS = [4, 8, 12, 16.7, 20, 25, 33.4, 40, 50, 66.7, 100, 150, 250, 500, 1e3];
var FPS_SLICE_MS = 1e3;
var MAX_FRAME_MS = 1e4;
var MIN_WINDOW_MS = 1e3;
var round1 = (value) => Math.round(value * 10) / 10;
var Perf = class {
  constructor() {
    __publicField(this, "started", 0);
    __publicField(this, "frames", 0);
    __publicField(this, "frameMsSum", 0);
    __publicField(this, "maxFrameMs", 0);
    __publicField(this, "bands", []);
    __publicField(this, "sliceFrames", 0);
    __publicField(this, "sliceMs", 0);
    __publicField(this, "fpsMin", -1);
    __publicField(this, "skip", false);
    __publicField(this, "pausedAt", -1);
    this.reset(0);
  }
  reset(now) {
    this.started = now;
    this.pausedAt = -1;
    this.frames = this.frameMsSum = this.maxFrameMs = this.sliceFrames = this.sliceMs = 0;
    this.bands = new Array(BAND_EDGES_MS.length + 1).fill(0);
    this.fpsMin = -1;
  }
  pause(now) {
    if (this.pausedAt < 0) this.pausedAt = now;
  }
  resume(now) {
    if (this.pausedAt < 0) return;
    this.started += now - this.pausedAt;
    this.pausedAt = -1;
  }
  skipNextFrame() {
    this.skip = true;
  }
  addFrame(frameMs) {
    if (this.skip) {
      this.skip = false;
      return;
    }
    if (!(frameMs > 0) || frameMs > MAX_FRAME_MS) return;
    this.frames += 1;
    this.frameMsSum += frameMs;
    this.maxFrameMs = Math.max(this.maxFrameMs, frameMs);
    let band = 0;
    while (band < BAND_EDGES_MS.length && frameMs > BAND_EDGES_MS[band]) band++;
    this.bands[band] += 1;
    this.sliceFrames += 1;
    this.sliceMs += frameMs;
    if (this.sliceMs >= FPS_SLICE_MS) {
      const fps = this.sliceFrames * 1e3 / this.sliceMs;
      this.fpsMin = this.fpsMin < 0 ? fps : Math.min(this.fpsMin, fps);
      this.sliceFrames = this.sliceMs = 0;
    }
  }
  /** The perf event's fields, or null when the window is too short to report. */
  report(trigger, now, memMb) {
    const dur = (this.pausedAt >= 0 ? this.pausedAt : now) - this.started;
    if (this.frames === 0 || this.frameMsSum <= 0 || dur < MIN_WINDOW_MS) return null;
    const out = {
      type: "perf",
      trigger,
      dur_ms: Math.min(Math.round(dur), 4294967295),
      fps_avg: round1(this.frames * 1e3 / this.frameMsSum)
    };
    if (this.fpsMin >= 0) out.fps_min = round1(this.fpsMin);
    out.frame_ms_p95 = round1(this.p95());
    if (memMb >= 0) out.mem_mb = round1(memMb);
    return out;
  }
  p95() {
    const target = Math.ceil(this.frames * 0.95);
    let seen = 0;
    for (let band = 0; band < this.bands.length; band++) {
      seen += this.bands[band];
      if (seen >= target) {
        return band < BAND_EDGES_MS.length ? Math.min(BAND_EDGES_MS[band], this.maxFrameMs) : this.maxFrameMs;
      }
    }
    return this.maxFrameMs;
  }
};

// src/privacy.ts
var CONSENT_FILE = "consent.json";
var FORGET_FILE = "forget.json";
var STEAM_ID_MAX_LENGTH = 32;
var MAX_FORGET_REQUESTS = 16;
var QUEUE_FILE_PREFIX = "queue-v1-";
var isValidSteamId = (value) => typeof value === "string" && value.length > 0 && value.length <= STEAM_ID_MAX_LENGTH;
function loadConsent(store) {
  const saved = parseJson(store.read(CONSENT_FILE));
  return !(isObject(saved) && saved.granted === false);
}
function saveConsent(store, granted) {
  if (granted) store.remove(CONSENT_FILE);
  else store.write(CONSENT_FILE, JSON.stringify({ granted: false }));
}
function loadForgets(store) {
  const saved = parseJson(store.read(FORGET_FILE));
  if (!isObject(saved) || !Array.isArray(saved.requests)) return [];
  return saved.requests.filter(
    (r) => isObject(r) && isValidId(r.player_id, PLAYER_PREFIX) && (r.steam_id === null || isValidSteamId(r.steam_id))
  ).slice(-MAX_FORGET_REQUESTS);
}
function saveForgets(store, requests) {
  if (requests.length === 0) {
    store.remove(FORGET_FILE);
    return true;
  }
  return store.write(FORGET_FILE, JSON.stringify({ requests }));
}
function forgetUrl(ingestUrl) {
  if (!ingestUrl) return "";
  if (ingestUrl.endsWith("/v1/batch")) return ingestUrl.slice(0, -"/v1/batch".length) + "/v1/forget";
  return `${new URL(ingestUrl).origin}/v1/forget`;
}
var forgetBody = (request, sentAt) => JSON.stringify({
  v: CONTRACT_VERSION,
  player_id: request.player_id,
  steam_id: request.steam_id,
  sent_at: sentAt
});
function removeOtherQueues(store, currentPrefix) {
  for (const name of store.list()) {
    if (name.startsWith(QUEUE_FILE_PREFIX) && !name.startsWith(currentPrefix)) store.remove(name);
  }
}

// src/queue-store.ts
var encode = (entry) => JSON.stringify({ created: entry.created, expires: entry.expires, batch: entry.batch });
var QueueStore = class {
  // name -> contents
  constructor(store, prefix, warn) {
    __publicField(this, "store", store);
    __publicField(this, "prefix", prefix);
    __publicField(this, "warn", warn);
    __publicField(this, "written", /* @__PURE__ */ new Map());
  }
  /** The saved batches of this scope; `liveSessions` belong to other open tabs, which send their own. */
  load(loadSaved, now, liveSessions) {
    const entries = [];
    for (const name of this.store.list()) {
      if (!name.startsWith(QUEUE_FILE_PREFIX) || !name.endsWith(".jsonl")) continue;
      const parts = name.slice(0, -".jsonl".length).split(".");
      const [, session = "", slot = ""] = parts;
      if (parts.length !== 3 || !isValidId(session, SESSION_PREFIX) || !/^\d+$/.test(slot)) continue;
      if (!name.startsWith(this.prefix + ".")) {
        this.removeIfExpired(name, now);
        continue;
      }
      if (liveSessions.has(session)) continue;
      const text = this.store.read(name);
      if (text === null) continue;
      this.written.set(name, text);
      if (loadSaved) entries.push(...this.parse(text, session, Number(slot)));
    }
    return entries.sort(
      (a, b) => a.created - b.created || a.batch.session_id.localeCompare(b.batch.session_id) || a.batch.events[0].seq - b.batch.events[0].seq
    );
  }
  parse(text, session, slot) {
    const out = [];
    for (const line of text.split("\n")) {
      const saved = parseJson(line);
      if (!isObject(saved) || !isInteger(saved.created) || !isInteger(saved.expires)) continue;
      const batch = saved.batch;
      if (!isObject(batch) || batch.session_id !== session) continue;
      const events = batch.events;
      if (!Array.isArray(events) || events.length === 0) continue;
      if (!events.every((e) => isObject(e) && isInteger(e.seq))) continue;
      if (!isObject(batch.health) || !Array.isArray(batch.health.dropped)) continue;
      const entry = {
        id: 0,
        batch,
        created: saved.created,
        expires: saved.expires,
        bytes: 0,
        slot
      };
      entry.bytes = utf8Length(encode(entry)) + 1;
      out.push(entry);
    }
    return out;
  }
  removeIfExpired(name, now) {
    const first = parseJson(this.store.read(name)?.split("\n", 1)[0] ?? null);
    if (isObject(first) && isInteger(first.expires) && first.expires < now) this.store.remove(name);
  }
  save(entries) {
    const files = /* @__PURE__ */ new Map();
    for (const entry of entries) {
      const name = `${this.prefix}.${entry.batch.session_id}.${entry.slot}.jsonl`;
      files.set(name, (files.get(name) ?? "") + encode(entry) + "\n");
    }
    for (const name of this.written.keys()) {
      if (files.has(name)) continue;
      this.store.remove(name);
      this.written.delete(name);
    }
    for (const [name, text] of files) {
      if (this.written.get(name) === text) continue;
      if (this.store.write(name, text)) this.written.set(name, text);
      else this.warn();
    }
  }
};

// src/sampling.ts
var playerValue = (salt, playerId) => parseInt(sha256(salt + playerId).slice(0, 8), 16) / 4294967296;
function weight(config, playerId, debug) {
  const sampling = config.sampling;
  if (debug || !playerId || !isObject(sampling)) return 1;
  const rate = typeof sampling.player_rate === "number" ? sampling.player_rate : 1;
  if (rate >= 1) return 1;
  return playerValue(String(sampling.salt ?? ""), playerId) < rate ? 1 / rate : 0;
}

// src/validator.ts
var NAME = /^[a-z0-9.:-][a-z0-9_.:-]{0,63}$/;
var KEY = /^[a-z0-9][a-z0-9_]{0,39}$/;
var PROP_STRING_MAX_LENGTH = 256;
var PROGRESS_STATUSES = ["start", "complete", "fail"];
function checkName(raw) {
  const name = String(raw).toLowerCase();
  if (name.startsWith("_")) return { name, error: "names starting with '_' are reserved" };
  return { name, error: NAME.test(name) ? "" : "name must match ^[a-z0-9_.:-]{1,64}$" };
}
function checkPropKey(raw) {
  const key = String(raw).toLowerCase();
  if (key.startsWith("_")) return { key, error: `key '${key}': keys starting with '_' are reserved` };
  return { key, error: KEY.test(key) ? "" : `key '${key}' must match ^[a-z0-9_]{1,40}$` };
}
function checkPropValue(value) {
  if (typeof value === "string") {
    return codePoints(value) > PROP_STRING_MAX_LENGTH ? `strings are limited to ${PROP_STRING_MAX_LENGTH} characters` : "";
  }
  if (typeof value === "boolean") return "";
  if (typeof value === "number") return Number.isFinite(value) ? "" : "numbers must be finite";
  return `values must be string, number or boolean (got ${value === null ? "null" : typeof value})`;
}
function checkProps(props, maxProps) {
  const fail = (error) => ({ props: {}, error });
  if (props === void 0 || props === null) return { props: {}, error: "" };
  if (!isObject(props)) return fail("props must be an object");
  const entries = Object.entries(props);
  if (entries.length > maxProps) return fail(`props: at most ${maxProps} keys`);
  const out = {};
  for (const [raw, value] of entries) {
    const { key, error } = checkPropKey(raw);
    if (error) return fail(`props ${error}`);
    if (Object.hasOwn(out, key)) return fail(`props key '${key}' appears twice after lowercasing`);
    const problem = checkPropValue(value);
    if (problem) return fail(`props '${key}': ${problem}`);
    out[key] = value;
  }
  return { props: out, error: "" };
}

// src/client.ts
var PLAYER_FILE = "player.json";
var CONFIG_FILE = "config.json";
var NEW_PLAYER_FILE = "new_player.json";
var NEW_PLAYER_EVENT = "_new_player";
var CRASH_TICKET_PREFIX = "session-crash.";
var TICKET_FILE = /^session(\.\d+)?\.json$/;
var ticketFileName = (slot) => slot === 0 ? "session.json" : `session.${slot}.json`;
var ENVELOPE_RESERVE_BYTES = 2048;
var BACKOFF_MIN_MS = 1e3;
var BACKOFF_MAX_MS = 3e5;
var BACKOFF_JITTER = 0.2;
var RETRY_AFTER_MAX_S = 300;
var FAILURES_BEFORE_CONFIG_REFETCH = 3;
var MAX_INVALID_WARNINGS = 20;
var WEB_MAX_QUEUE_BYTES = 1048576;
function backoffMs(attempt) {
  const base = Math.min(BACKOFF_MIN_MS * 2 ** Math.max(attempt - 1, 0), BACKOFF_MAX_MS);
  return Math.round(base * (1 - BACKOFF_JITTER + Math.random() * 2 * BACKOFF_JITTER));
}
var Client = class {
  constructor(options) {
    __publicField(this, "playerId", "");
    __publicField(this, "sessionId", "");
    __publicField(this, "sessionIndex", 0);
    __publicField(this, "errors", new Errors());
    __publicField(this, "configUrl");
    __publicField(this, "publicKey");
    __publicField(this, "context");
    __publicField(this, "debug");
    __publicField(this, "store");
    __publicField(this, "transport");
    __publicField(this, "ticketFile");
    __publicField(this, "liveTickets");
    __publicField(this, "ticks");
    __publicField(this, "now");
    __publicField(this, "memoryMb");
    __publicField(this, "warn");
    __publicField(this, "log");
    // Config (C2)
    __publicField(this, "config", {});
    __publicField(this, "settings", effectiveSettings({}));
    __publicField(this, "etag", "");
    __publicField(this, "fetchedAt", 0);
    __publicField(this, "configDue", 0);
    __publicField(this, "configInFlight", 0);
    __publicField(this, "initialConfigChecked", false);
    __publicField(this, "configFailures", 0);
    __publicField(this, "refetchRequestedFor", "");
    // Session (C1 §1)
    __publicField(this, "sessionOpen", false);
    __publicField(this, "clock", new SessionClock());
    __publicField(this, "resumable", false);
    __publicField(this, "endedTickets", []);
    __publicField(this, "perf", new Perf());
    __publicField(this, "scene", "");
    __publicField(this, "nextSeq", 1);
    __publicField(this, "startEvent", null);
    __publicField(this, "startQueued", false);
    __publicField(this, "startedMs", 0);
    __publicField(this, "ticketSession", "");
    __publicField(this, "ticketSaved", 0);
    __publicField(this, "sessionProps", {});
    __publicField(this, "sessionPropsBytes", 0);
    // Queue
    __publicField(this, "buffer", []);
    __publicField(this, "bufferBytes", 0);
    __publicField(this, "bufferSince", 0);
    __publicField(this, "pending", []);
    __publicField(this, "pendingBytes", 0);
    __publicField(this, "queue");
    __publicField(this, "queueDirty", false);
    __publicField(this, "dropped", /* @__PURE__ */ new Map());
    __publicField(this, "inFlight", 0);
    __publicField(this, "nextSend", 0);
    __publicField(this, "sendBackoff", 0);
    __publicField(this, "sendFailures", 0);
    __publicField(this, "lastSendId", 0);
    __publicField(this, "sendAttempts", 0);
    __publicField(this, "nextJobId", 0);
    // Stop states
    __publicField(this, "collecting", true);
    __publicField(this, "disabledByIngest", false);
    __publicField(this, "stopped", false);
    __publicField(this, "closed", false);
    __publicField(this, "unloaded", false);
    __publicField(this, "warned", /* @__PURE__ */ new Set());
    // Volume (C2 §4, §5) and privacy (C1 §7, §10)
    __publicField(this, "rules", new Rules());
    __publicField(this, "aggregator", new Aggregator());
    __publicField(this, "eps", new RateLimit());
    __publicField(this, "weight", 1);
    __publicField(this, "consent", true);
    __publicField(this, "forgets", []);
    __publicField(this, "forgetInFlight", 0);
    __publicField(this, "forgetSending", "");
    __publicField(this, "nextForget", 0);
    __publicField(this, "forgetBackoff", 0);
    this.configUrl = options.configUrl.replace(/\/+$/, "");
    this.publicKey = options.publicKey;
    this.context = structuredClone(options.context);
    this.debug = options.debug;
    this.store = options.store;
    this.transport = options.transport;
    this.ticketFile = options.ticketFile ?? "session.json";
    this.liveTickets = options.liveTickets ?? /* @__PURE__ */ new Set();
    this.ticks = options.ticks ?? (() => Math.round(performance.now()));
    this.now = options.now ?? (() => Date.now());
    this.memoryMb = options.memoryMb ?? (() => -1);
    this.warn = options.warn ?? (() => {
    });
    this.log = options.log ?? (() => {
    });
  }
  // --- Lifecycle ---
  /** Loads ids and the saved config and opens the session. False when this build must not collect at all. */
  start() {
    const now = this.ticks();
    this.consent = loadConsent(this.store);
    this.forgets = loadForgets(this.store);
    this.loadConfig();
    if (!this.stopped) {
      if (this.consent) this.loadOrCreatePlayer();
      else this.removePlayer();
      this.refreshWeight();
      this.collecting = this.allowed();
    }
    let warnedIo = false;
    this.queue = new QueueStore(this.store, this.queuePrefix(), () => {
      if (!warnedIo) this.warn("Hawkly: unable to save the offline queue.");
      warnedIo = true;
    });
    const restored = this.queue.load(!this.stopped && this.collecting, this.now(), this.liveSessions());
    if (this.stopped || !this.collecting) this.clearQueue();
    if (this.stopped) {
      this.queue.save([]);
      return false;
    }
    if (!this.consent) removeOtherQueues(this.store, this.queuePrefix());
    if (this.collecting) this.restoreQueue(restored);
    this.recoverCrashedSessions();
    if (this.collecting) {
      this.openSession(now);
      this.resendPendingNewPlayer();
    }
    this.configDue = now;
    return true;
  }
  openSession(now, reason = "launch") {
    const saved = parseJson(this.store.read(PLAYER_FILE));
    if (isObject(saved) && saved.player_id === this.playerId && isInteger(saved.session_index)) {
      this.sessionIndex = Math.max(this.sessionIndex, saved.session_index);
    }
    this.sessionIndex += 1;
    this.sessionId = newSessionId();
    this.savePlayer();
    Object.assign(this.context, {
      player_id: this.playerId,
      session_id: this.sessionId,
      session_index: this.sessionIndex
    });
    this.sessionOpen = true;
    this.resumable = false;
    this.clock.open(now);
    this.perf.reset(now);
    this.errors.reset();
    this.nextSeq = 1;
    if (reason !== "resume") {
      this.sessionProps = {};
      this.sessionPropsBytes = 0;
    }
    this.rules.resetSession();
    this.startQueued = false;
    this.startedMs = this.now();
    this.startEvent = {
      type: "session_start",
      seq: SEQ_SESSION_START,
      t: this.startedMs,
      scene: this.scene,
      reason
    };
    this.queueStartEvent();
    this.saveTicket(true);
    if (this.debug) this.log(`HAWKLY_SESSION ${this.sessionId}`);
  }
  /** Active time, session timeout, automatic events, flush timer, config refresh, sends and responses. */
  tick() {
    if (this.unloaded || this.closed) return;
    const now = this.ticks();
    this.accumulateActive(now);
    for (const result of this.transport.poll()) this.onResult(result, now);
    if (this.stopped) {
      this.expireQueue();
      this.saveQueue();
      return;
    }
    this.maybeFetchConfig(now);
    this.maybeSendForget(now);
    this.checkSessionTimeout(now);
    this.takeErrors();
    this.maybeQueuePerfInterval(now);
    if (this.sessionOpen && now - this.ticketSaved >= this.settings.session.state_save_s * 1e3) {
      this.saveTicket(true);
    }
    const interval = this.settings.flush[this.debug ? "interval_debug_s" : "interval_s"];
    if (this.buffer.length > 0 && now - this.bufferSince >= interval * 1e3) this.flush();
    this.expireQueue();
    this.saveQueue();
    this.maybeSend(now);
  }
  /** Ends the session and hands what fits to keepalive requests; safe to call twice. */
  close() {
    if (this.closed) return;
    if (!this.unloaded) this.unload("quit");
    this.closed = true;
  }
  /** The tab was hidden: the browser may close or kill it, so the buffer is saved and the oldest batch goes now. */
  onPageHidden() {
    if (this.closed || this.unloaded) return;
    this.flush();
    this.expireQueue();
    this.queueDirty = true;
    this.saveQueue();
    this.maybeSend(this.ticks());
  }
  /** A result arrived while no frame runs (hidden tab): handle it and send the next batch. */
  pump() {
    if (this.closed || this.unloaded) return;
    const now = this.ticks();
    for (const result of this.transport.poll()) this.onResult(result, now);
    this.saveQueue();
    this.maybeSend(now);
  }
  /** The page is going away (closed, reload, navigation). It may come back from the back/forward cache. */
  onPageUnload() {
    if (this.closed || this.unloaded) return;
    this.unload("quit");
  }
  /** The page may get another ticket file: another tab can have taken its slot while it was cached. */
  onPageRestored(ticketFile = this.ticketFile) {
    if (this.closed || !this.unloaded) return;
    this.ticketFile = ticketFile;
    this.unloaded = false;
    this.resumable = this.collecting && !this.stopped;
    this.maybeResume();
  }
  unload(reason) {
    this.unloaded = true;
    const now = this.ticks();
    for (const result of this.transport.poll()) this.onResult(result, now);
    this.checkSessionTimeout(now);
    this.endSession(reason);
    this.flush();
    this.expireQueue();
    this.sendOnUnload();
    this.queue.save(this.pending);
    for (const name of this.endedTickets) this.store.remove(name);
    this.endedTickets = [];
    if (this.ticketSession) this.saveTicket(false);
  }
  /** A batch handed to the browser while online leaves the queue: sending it again next visit would count twice. */
  sendOnUnload() {
    if (this.pending.length === 0 || !this.canSend() || !this.initialConfigChecked) return;
    const online = this.transport.online();
    const hasEnd = (entry) => entry.batch.events.some((e) => e.type === "session_end");
    const ordered = [...this.pending.filter(hasEnd), ...this.pending.filter((e) => !hasEnd(e))];
    for (const entry of ordered) {
      const batch = this.stamped(entry, entry.id === this.lastSendId ? this.sendAttempts : 0);
      const accepted = this.transport.sendNow(this.ingestUrl(), this.batchHeaders(), JSON.stringify(batch));
      if (!accepted || !online) continue;
      const index = this.pending.indexOf(entry);
      if (index >= 0) this.removeEntry(index);
      if (this.inFlight === entry.id) this.inFlight = 0;
    }
  }
  /** Player input. Ends a session that already timed out and opens one with reason resume. */
  onInput() {
    const now = this.ticks();
    this.checkSessionTimeout(now);
    this.maybeResume();
    this.clock.input(now, this.idleMs());
  }
  onFocus(focused) {
    const now = this.ticks();
    this.checkSessionTimeout(now);
    if (focused) {
      this.maybeResume();
      this.perf.resume(now);
      this.perf.skipNextFrame();
    } else {
      this.perf.pause(now);
    }
    this.clock.setFocus(focused, now, this.idleMs());
    if (!focused && this.sessionOpen && this.ticketSession) this.saveTicket(true);
  }
  onFrame(frameMs) {
    if (this.sessionOpen && this.clock.focused) this.perf.addFrame(frameMs);
  }
  /** The first known scene only fills in the session_start still queued; later changes send perf and scene. */
  setScene(name) {
    const scene = cut(name, SCENE_MAX_LENGTH);
    const previous = this.scene;
    if (scene === previous) return;
    this.scene = scene;
    if (!scene) return;
    const start2 = this.startEvent;
    if (start2 && start2.scene === "" && this.buffer.includes(start2)) {
      this.bufferBytes -= jsonBytes(start2);
      start2.scene = scene;
      this.bufferBytes += jsonBytes(start2);
      return;
    }
    if (!this.sessionOpen) return;
    const now = this.ticks();
    this.queuePerf("scene_exit", now, previous);
    this.perf.reset(now);
    this.queueAuto({ type: "scene", name: scene, ...previous ? { from: previous } : {} }, scene);
  }
  // --- Public API (C1 §5) ---
  trackEvent(name, props) {
    if (!this.accepting()) return;
    const checked = checkName(name);
    if (checked.error) return this.reject(checked.name, checked.error);
    const checkedProps = checkProps(props, this.settings.limits.max_props);
    if (checkedProps.error) return this.reject(checked.name, checkedProps.error);
    this.queueRegular({ type: "event", name: checked.name }, checkedProps.props);
  }
  trackMetric(name, value, props) {
    if (!this.accepting()) return;
    const checked = checkName(name);
    if (checked.error) return this.reject(checked.name, checked.error);
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return this.reject(checked.name, "value must be a finite number");
    }
    const checkedProps = checkProps(props, this.settings.limits.max_props);
    if (checkedProps.error) return this.reject(checked.name, checkedProps.error);
    this.queueRegular({ type: "metric", name: checked.name, value }, checkedProps.props);
  }
  trackProgress(step, status) {
    if (!this.accepting()) return;
    if (!PROGRESS_STATUSES.includes(status)) {
      return this.reject("_progress", `status must be start, complete or fail (got '${String(status)}')`);
    }
    const problem = checkPropValue(step);
    if (problem) return this.reject("_progress", `step: ${problem}`);
    this.queueRegular({ type: "event", name: "_progress" }, { step, status });
  }
  trackEconomy(currency, amount, flow) {
    if (!this.accepting()) return;
    if (typeof amount !== "number" || !Number.isFinite(amount)) {
      return this.reject("_economy", "amount must be a finite number");
    }
    const problem = checkPropValue(currency);
    if (problem) return this.reject("_economy", `currency: ${problem}`);
    this.queueRegular({ type: "metric", name: "_economy", value: amount }, { currency, flow });
  }
  /** Once per device; kept as pending until the ingest accepts the batch that carries it (C1 §5). */
  trackNewPlayer() {
    if (!this.accepting() || this.newPlayerState() !== "") return;
    if (this.queueNewPlayer()) this.store.write(NEW_PLAYER_FILE, JSON.stringify({ sent: false }));
  }
  newPlayerState() {
    const saved = parseJson(this.store.read(NEW_PLAYER_FILE));
    if (!isObject(saved) || !("sent" in saved)) return "";
    return saved.sent === true ? "sent" : "pending";
  }
  queueNewPlayer() {
    const before = this.nextSeq;
    this.queueRegular({ type: "event", name: NEW_PLAYER_EVENT }, {});
    if (this.nextSeq === before) return false;
    this.flush();
    this.saveQueue();
    return true;
  }
  resendPendingNewPlayer() {
    if (this.sessionOpen && this.collecting && this.newPlayerState() === "pending") this.queueNewPlayer();
  }
  confirmNewPlayer(entry) {
    if (entry.batch.events.some((e) => e.type === "event" && e.name === NEW_PLAYER_EVENT)) {
      this.store.write(NEW_PLAYER_FILE, JSON.stringify({ sent: true }));
    }
  }
  // --- Queueing ---
  /** A call after a timeout opens a new session (reason resume). */
  accepting() {
    this.checkSessionTimeout(this.ticks());
    this.maybeResume();
    return this.sessionOpen && this.collecting && !this.stopped;
  }
  /** Dev events: rule off/cap_session, size, then rule aggregate or the dedupe window, then the rate limit. */
  queueRegular(event, props) {
    const { name, type } = event;
    if (this.nextSeq > SEQ_MAX_REGULAR) return this.countDrop(name, "invalid");
    const essential = ESSENTIAL_TYPES.includes(type) || MARKER_NAMES.includes(name);
    const rule = essential ? void 0 : this.rules.find(name);
    if (rule?.action === "off") return this.countDrop(name, "rule_off");
    if (this.rules.capReached(name, rule)) return this.countDrop(name, "rule_cap");
    const full = { seq: this.nextSeq, t: this.now(), scene: this.scene, ...event };
    if (Object.keys(props).length > 0) full.props = props;
    if (this.weight > 1) full.w = this.weight;
    const bytes = jsonBytes(full);
    const max = this.settings.limits.max_event_bytes;
    if (bytes > max) return this.reject(name, `event is ${bytes} bytes in JSON (max ${max})`);
    const outcome = essential ? "event" : this.admit(full, bytes, rule);
    if (!outcome) return;
    this.rules.accepted(name, rule);
    if (outcome === "agg") return;
    this.nextSeq += 1;
    this.push(full, bytes);
  }
  /** "event" (queue it alone), "agg" (merged into or opened as an agg) or "" (dropped and counted). */
  admit(full, bytes, rule) {
    const now = this.ticks();
    const fitsAgg = bytes + RESERVE_BYTES <= this.settings.limits.max_event_bytes;
    if (rule?.action === "aggregate") {
      if (!fitsAgg) {
        this.reject(full.name, "event too large to aggregate (rule aggregate)");
        return "";
      }
      return this.aggregate(full, "rule", bytes, now) ? "agg" : "";
    }
    const window2 = this.settings.limits.dedupe_window_ms;
    if (window2 > 0 && this.aggregator.isRepeat(full, now, window2) && fitsAgg) {
      return this.aggregate(full, "dedupe", bytes, now) ? "agg" : "";
    }
    if (!this.eps.allow(now, this.settings.limits.max_eps_player)) {
      this.countDrop(full.name, "eps_limit");
      return "";
    }
    return "event";
  }
  aggregate(full, reason, bytes, now) {
    const where = this.aggregator.target(reason, full);
    const open = this.aggregator.openAgg(where.key);
    if (open && Aggregator.merge(open, full)) return true;
    if (!this.eps.allow(now, this.settings.limits.max_eps_player)) {
      this.countDrop(full.name, "eps_limit");
      return false;
    }
    const agg = Aggregator.create(full, reason, where.props);
    this.nextSeq += 1;
    this.push(agg, bytes + RESERVE_BYTES);
    if (this.buffer.at(-1) === agg) this.aggregator.register(where, agg);
    return true;
  }
  queueStartEvent() {
    if (this.startQueued || !this.sessionOpen || !this.collecting || this.stopped || !this.startEvent) return;
    this.startQueued = true;
    this.push(this.startEvent, jsonBytes(this.startEvent));
  }
  /** `stop` comes from a timeout: the end is dated when the session stopped, not now. */
  endSession(reason, stop = null) {
    if (!this.sessionOpen) return;
    const now = this.ticks();
    this.accumulateActive(now);
    if (!stop) this.queuePerf("scene_exit", now, this.scene);
    this.perf.reset(now);
    this.sessionOpen = false;
    if (!this.collecting || this.stopped) return;
    const at = clamp(stop?.at ?? now, this.clock.started, now);
    const dur = clamp(at - this.clock.started, 0, UINT32_MAX);
    const end = {
      type: "session_end",
      seq: SEQ_SESSION_END,
      t: this.now() - (now - at),
      scene: this.scene,
      reason,
      dur_ms: dur,
      active_ms: clamp(stop?.active_ms ?? this.clock.activeMs, 0, dur)
    };
    this.push(end, jsonBytes(end));
    this.flush();
    if (stop) this.keepEndedTicket(end);
  }
  checkSessionTimeout(now) {
    if (!this.sessionOpen || this.closed) return;
    this.accumulateActive(now);
    const stop = this.clock.expired(now, this.settings.session.timeout_min * 6e4);
    if (!stop) return;
    this.endSession(stop.reason, stop);
    this.resumable = this.collecting && !this.stopped;
  }
  maybeResume() {
    if (this.sessionOpen || !this.resumable || this.closed || this.stopped || !this.collecting) return;
    this.openSession(this.ticks(), "resume");
  }
  /** Automatic events are essential: no dev rules. Only an error message can be too large. */
  queueAuto(fields, scene) {
    if (!this.sessionOpen || !this.collecting || this.stopped) return;
    const name = fields.name ?? fields.type;
    if (this.nextSeq > SEQ_MAX_REGULAR) return this.countDrop(name, "invalid");
    const full = { seq: this.nextSeq, t: this.now(), scene, ...fields };
    let bytes = jsonBytes(full);
    const max = this.settings.limits.max_event_bytes;
    if (bytes > max && "stack" in full) {
      delete full.stack;
      bytes = jsonBytes(full);
    }
    while (bytes > max && String(full.message ?? "").length > 1) {
      const message = String(full.message);
      full.message = cut(message, message.length >> 1);
      bytes = jsonBytes(full);
    }
    if (bytes > max) return this.countDrop(name, "invalid");
    this.nextSeq += 1;
    this.push(full, bytes);
  }
  queuePerf(trigger, now, scene) {
    const fields = this.perf.report(trigger, now, this.memoryMb());
    if (fields) this.queueAuto(fields, scene);
  }
  maybeQueuePerfInterval(now) {
    if (!this.sessionOpen || !this.clock.playing(now, this.idleMs())) return;
    if (now - this.perf.started >= this.settings.perf.interval_min * 6e4) {
      this.queuePerf("interval", now, this.scene);
      this.perf.reset(now);
    }
  }
  takeErrors() {
    const captured = this.errors.take();
    if (!this.sessionOpen) return;
    for (const error of captured) this.queueAuto({ type: "error", ...error }, this.scene);
  }
  push(event, bytes) {
    if (this.weight > 1 && !("w" in event)) {
      event.w = this.weight;
      bytes += `,"w":${JSON.stringify(this.weight)}`.length;
    }
    const max = this.settings.flush.max_bytes;
    if (this.buffer.length > 0 && this.bufferBytes + bytes + ENVELOPE_RESERVE_BYTES + this.sessionPropsBytes > max) {
      this.flush();
    }
    if (this.buffer.length === 0) this.bufferSince = this.ticks();
    this.buffer.push(event);
    this.bufferBytes += bytes + 1;
    if (this.buffer.length >= this.settings.flush.max_events) this.flush();
  }
  /** Moves the buffered events into a batch waiting to be sent. */
  flush() {
    this.aggregator.closeBatch();
    if (this.buffer.length === 0) return;
    const batch = envelope(this.context, [], this.takeDropped(), this.sessionProps);
    const entry = this.makeEntry(
      batch,
      this.buffer,
      this.bufferBytes,
      this.buffer[0].t,
      this.buffer[0].seq
    );
    this.pending.push(entry);
    this.pendingBytes += entry.bytes;
    this.queueDirty = true;
    this.buffer = [];
    this.bufferBytes = 0;
    this.enforceQueueLimit();
  }
  makeEntry(batch, events, eventBytes, created, slot) {
    const expires = created + this.settings.limits.max_queue_age_h * 36e5;
    const bytes = jsonBytes({ created, expires, batch }) + eventBytes;
    batch.events = events;
    return { id: ++this.nextJobId, batch, created, expires, bytes, slot };
  }
  enforceQueueLimit() {
    const max = Math.min(this.settings.limits.max_queue_bytes, WEB_MAX_QUEUE_BYTES);
    while (this.pendingBytes > max && this.pending.length > 0) {
      const index = this.pending.length > 1 && this.pending[0].id === this.inFlight ? 1 : 0;
      this.dropEntry(index, "queue_full");
    }
  }
  removeEntry(index) {
    const [entry] = this.pending.splice(index, 1);
    this.pendingBytes -= entry.bytes;
    this.queueDirty = true;
    if (entry.ticket) this.store.remove(entry.ticket);
    return entry;
  }
  dropEntry(index, reason) {
    for (const event of this.removeEntry(index).batch.events)
      this.countDrop(event.name ?? event.type, reason);
  }
  clearQueue() {
    this.sessionOpen = false;
    this.resumable = false;
    this.buffer = [];
    this.bufferBytes = 0;
    this.aggregator.reset();
    this.pending = [];
    this.pendingBytes = 0;
    this.dropped.clear();
    this.queueDirty = true;
    this.removeTickets();
  }
  restoreQueue(restored) {
    for (const entry of restored) {
      entry.id = ++this.nextJobId;
      this.pendingBytes += entry.bytes;
    }
    this.pending = [...restored, ...this.pending];
    this.removeDisabledBuilds();
    this.expireQueue();
    this.updateQueueExpiration();
    this.enforceQueueLimit();
  }
  expireQueue() {
    const cutoff = this.now() - this.settings.limits.max_queue_age_h * 36e5;
    while (this.pending.length > 0 && this.pending[0].created < cutoff) this.dropEntry(0, "queue_expired");
  }
  removeDisabledBuilds() {
    const disabled = this.config.builds_disabled;
    if (!Array.isArray(disabled) || disabled.length === 0) return;
    for (let i2 = this.pending.length - 1; i2 >= 0; i2--) {
      if (disabled.includes(this.pending[i2].batch.build?.version)) this.removeEntry(i2);
    }
  }
  updateQueueExpiration() {
    const lifetime = this.settings.limits.max_queue_age_h * 36e5;
    this.pending = this.pending.map((entry) => {
      const expires = entry.created + lifetime;
      if (entry.expires === expires) return entry;
      const change = String(expires).length - String(entry.expires).length;
      this.pendingBytes += change;
      this.queueDirty = true;
      return { ...entry, expires, bytes: entry.bytes + change };
    });
  }
  saveQueue() {
    if (!this.queueDirty) return;
    this.queue.save(this.pending);
    this.queueDirty = false;
  }
  // --- health.dropped ---
  reject(name, reason) {
    this.countDrop(name, "invalid");
    if (this.debug && !this.warned.has(name) && this.warned.size < MAX_INVALID_WARNINGS) {
      this.warned.add(name);
      this.warn(`Hawkly: event '${name}' dropped as invalid: ${reason}.`);
    }
  }
  countDrop(name, reason) {
    const short = cut(name, DROPPED_NAME_MAX_LENGTH);
    const key = `${reason}
${short}`;
    const entry = this.dropped.get(key);
    if (entry) entry.count += 1;
    else this.dropped.set(key, { name: short, reason, count: 1 });
  }
  takeDropped() {
    const out = [...this.dropped.values()];
    this.dropped.clear();
    return out;
  }
  // --- Sending (C1 §8) ---
  canSend() {
    return !this.stopped && this.collecting && this.ingestUrl() !== "";
  }
  ingestUrl() {
    return typeof this.config.ingest_url === "string" ? this.config.ingest_url : "";
  }
  maybeSend(now) {
    if (!this.initialConfigChecked || this.inFlight || this.pending.length === 0) return;
    if (!this.canSend() || now < this.nextSend) return;
    const entry = this.pending[0];
    this.inFlight = entry.id;
    if (this.lastSendId !== this.inFlight) {
      this.lastSendId = this.inFlight;
      this.sendAttempts = 0;
    }
    const batch = this.stamped(entry, this.sendAttempts);
    this.sendAttempts += 1;
    this.transport.submit({
      id: entry.id,
      kind: "batch",
      method: "POST",
      url: this.ingestUrl(),
      headers: this.batchHeaders(),
      body: JSON.stringify(batch),
      gzip: true
    });
  }
  /** The batch as sent now: sent_at, config_rev and the queue state in health. */
  stamped(entry, retries) {
    const sentAt = this.now();
    return {
      ...entry.batch,
      sent_at: sentAt,
      config_rev: String(this.config.rev ?? ""),
      health: {
        ...entry.batch.health,
        queue_bytes: this.pendingBytes,
        queue_batches: this.pending.length,
        oldest_age_s: clamp(Math.floor((sentAt - entry.created) / 1e3), 0, UINT32_MAX),
        retries
      }
    };
  }
  batchHeaders() {
    return {
      Authorization: `Bearer ${this.publicKey}`,
      "Content-Type": "application/json",
      "Content-Encoding": "gzip"
    };
  }
  onResult(result, now) {
    if (result.kind === "config") this.onConfigResult(result, now);
    else if (result.kind === "forget") this.onForgetResult(result, now);
    else this.onBatchResult(result, now);
  }
  onBatchResult(result, now) {
    if (result.id !== this.inFlight) return;
    this.inFlight = 0;
    const index = this.pending.findIndex((e) => e.id === result.id);
    const parsed = parseJson(result.body);
    const body = isObject(parsed) ? parsed : {};
    const status = result.status;
    if (status === 202) {
      this.sendBackoff = this.sendFailures = 0;
      if (index >= 0) this.confirmNewPlayer(this.removeEntry(index));
      const rev2 = String(body.config_rev ?? "");
      if (rev2 && rev2 !== this.config.rev && rev2 !== this.refetchRequestedFor) {
        this.refetchRequestedFor = rev2;
        this.configDue = now;
      }
    } else if (status === 400) {
      if (index >= 0) this.removeEntry(index);
      if (this.debug) this.warn(`Hawkly: batch rejected (400 ${String(body.detail ?? "")}). It was dropped.`);
    } else if (status === 401) {
      this.stop("the public key is invalid (401); nothing more is sent in this session", false);
    } else if (status === 403) {
      if (body.error === "key_revoked") this.stop("the public key was revoked (403 key_revoked)", true);
      else this.disableByIngest();
    } else if (status === 413) {
      if (index >= 0) this.splitOrDrop(index);
    } else if (status === 429) {
      this.nextSend = now + this.retryAfterS(result, body) * 1e3;
    } else {
      this.sendBackoff += 1;
      this.nextSend = now + backoffMs(this.sendBackoff);
      this.sendFailures += 1;
      if (this.sendFailures >= FAILURES_BEFORE_CONFIG_REFETCH) {
        this.sendFailures = 0;
        this.configDue = now;
      }
    }
  }
  /** 413: halves go back to the front of the queue; a lone event is dropped as too_large. */
  splitOrDrop(index) {
    const entry = this.pending[index];
    const events = entry.batch.events;
    if (events.length <= 1) return this.dropEntry(index, "too_large");
    this.removeEntry(index);
    const half = events.length >> 1;
    const halves = [events.slice(0, half), events.slice(half)].map((part, i2) => {
      const health = { ...entry.batch.health, dropped: i2 === 0 ? entry.batch.health.dropped : [] };
      const batch = { ...entry.batch, events: [], health };
      const bytes = part.reduce((sum, event) => sum + jsonBytes(event) + 1, 0);
      return this.makeEntry(batch, part, bytes, entry.created, entry.slot);
    });
    this.pending.splice(index, 0, ...halves);
    this.pendingBytes += halves[0].bytes + halves[1].bytes;
    this.enforceQueueLimit();
  }
  retryAfterS(result, body) {
    const header = result.headers["retry-after"];
    let seconds = -1;
    if (typeof body.retry_after_s === "number") seconds = body.retry_after_s;
    else if (header && Number.isFinite(Number(header))) seconds = Number(header);
    if (seconds < 0) return Math.ceil(backoffMs(Math.max(this.sendBackoff, 1)) / 1e3);
    return clamp(Math.ceil(seconds), 1, RETRY_AFTER_MAX_S);
  }
  // --- Config (C2) ---
  maybeFetchConfig(now) {
    if (this.configInFlight || now < this.configDue) return;
    const headers = { Authorization: `Bearer ${this.publicKey}` };
    if (this.etag) headers["If-None-Match"] = this.etag;
    this.configInFlight = ++this.nextJobId;
    const { name, version } = this.context.sdk;
    const url = requestUrl(this.configUrl, version, name);
    this.transport.submit({ id: this.configInFlight, kind: "config", method: "GET", url, headers });
  }
  onConfigResult(result, now) {
    if (result.id !== this.configInFlight) return;
    this.configInFlight = 0;
    this.initialConfigChecked = true;
    const status = result.status;
    if (status === 200) {
      const body = parseJson(result.body);
      const problem = validateConfig(body);
      if (!problem) {
        const config = body;
        return this.applyConfig(config, result.headers.etag || `"${String(config.rev)}"`, now);
      }
      if (this.debug) this.warn(`Hawkly: ignoring an invalid config (${problem}).`);
    } else if (status === 304 && Object.keys(this.config).length > 0) {
      this.fetchedAt = this.now();
      this.configFailures = 0;
      this.configDue = now + this.settings.ttl_s * 1e3;
      this.updateCollecting();
      return this.saveConfig();
    } else if (status === 401) {
      return this.stop("the public key is invalid (401); nothing is sent in this session", false);
    } else if (status === 403 && parseJson(result.body)?.error === "key_revoked") {
      return this.stop("the public key was revoked (403 key_revoked)", true);
    }
    this.configFailures += 1;
    this.configDue = now + backoffMs(this.configFailures);
  }
  applyConfig(body, etag, now) {
    const oldAge = this.settings.limits.max_queue_age_h;
    this.config = body;
    this.settings = effectiveSettings(body);
    this.rules.load(body.rules);
    this.refreshWeight();
    this.etag = etag;
    this.fetchedAt = this.now();
    this.configFailures = 0;
    this.configDue = now + this.settings.ttl_s * 1e3;
    this.updateCollecting();
    this.removeDisabledBuilds();
    if (oldAge !== this.settings.limits.max_queue_age_h) {
      this.expireQueue();
      this.updateQueueExpiration();
    }
    this.enforceQueueLimit();
    this.saveConfig();
  }
  /** C2 §6, consent (C1 §7) and the player sample (C2 §4) gate collection. */
  updateCollecting() {
    if (!this.allowed()) {
      this.disabledByIngest = false;
      if (this.collecting) {
        this.collecting = false;
        this.clearQueue();
      }
      return;
    }
    if (!this.collecting) {
      this.disabledByIngest = false;
      this.collecting = true;
      if (!this.closed) this.openSession(this.ticks());
    } else if (this.disabledByIngest) {
      this.disabledByIngest = false;
    }
  }
  disableByIngest() {
    this.collecting = false;
    this.disabledByIngest = true;
    this.clearQueue();
  }
  stop(message, revoked) {
    this.stopped = true;
    if (revoked) {
      this.clearQueue();
      this.saveConfig(true);
    } else {
      this.flush();
    }
    if (this.debug) this.warn(`Hawkly: ${message}.`);
  }
  loadConfig() {
    const state = parseJson(this.store.read(CONFIG_FILE));
    if (!isObject(state)) return;
    if (this.publicKey && state.revoked_key === this.publicKey) {
      this.stopped = true;
      return;
    }
    if (state.config_url !== this.configUrl || state.public_key !== this.publicKey) return;
    if (validateConfig(state.config)) return;
    this.config = state.config;
    this.settings = effectiveSettings(this.config);
    this.rules.load(this.config.rules);
    this.etag = String(state.etag ?? "");
    this.fetchedAt = Number(state.fetched_at ?? 0);
  }
  saveConfig(revoked = false) {
    this.store.write(
      CONFIG_FILE,
      JSON.stringify({
        config_url: this.configUrl,
        public_key: this.publicKey,
        config: this.config,
        etag: this.etag,
        fetched_at: this.fetchedAt,
        ...revoked ? { revoked_key: this.publicKey } : {}
      })
    );
  }
  // --- Session ticket (C1 §1) ---
  queueScope() {
    return sha256(`${this.configUrl}
${this.publicKey}`);
  }
  queuePrefix() {
    return QUEUE_FILE_PREFIX + this.queueScope();
  }
  ticket() {
    return {
      session_id: this.sessionId,
      started_at: this.startedMs,
      player_id: this.playerId,
      session_index: this.sessionIndex,
      build: this.context.build,
      scope: this.queueScope()
    };
  }
  saveTicket(open) {
    this.ticketSaved = this.ticks();
    this.ticketSession = this.sessionId;
    const ticket = {
      ...this.ticket(),
      last_seen: Math.max(this.now(), this.startedMs),
      active_ms: clamp(this.clock.activeMs, 0, UINT32_MAX),
      open
    };
    if (!this.store.write(this.ticketFile, JSON.stringify(ticket)) && this.debug && open) {
      this.warn("Hawkly: unable to save the session ticket.");
    }
  }
  /** A timed-out session's end is only in memory: its ticket keeps that exact end until the batch leaves. */
  keepEndedTicket(end) {
    const name = `${CRASH_TICKET_PREFIX}${this.sessionId}.json`;
    const ticket = { ...this.ticket(), last_seen: end.t, active_ms: end.active_ms, open: true, end };
    if (this.store.write(name, JSON.stringify(ticket))) {
      this.endedTickets.push(name);
      const last = this.pending.at(-1);
      if (last?.batch.events.includes(end)) last.ticket = name;
    }
    this.ticketSession = "";
    this.store.remove(this.ticketFile);
  }
  removeTickets() {
    this.ticketSession = "";
    this.endedTickets = [];
    this.store.remove(this.ticketFile);
    for (const name of this.crashTickets()) this.store.remove(name);
  }
  crashTickets() {
    return this.store.list().filter((n) => n.startsWith(CRASH_TICKET_PREFIX) && n.endsWith(".json"));
  }
  liveSessions() {
    const out = /* @__PURE__ */ new Set();
    for (const name of this.liveTickets) {
      const ticket = parseJson(this.store.read(name));
      if (isObject(ticket) && typeof ticket.session_id === "string") out.add(ticket.session_id);
    }
    return out;
  }
  /**
   * A ticket still open whose tab is gone means that run ended without closing its session: its session_end (crash,
   * t = last_seen) goes in a batch of its own, before the new session.
   */
  recoverCrashedSessions() {
    for (const name of this.store.list()) {
      if (!TICKET_FILE.test(name) || this.liveTickets.has(name)) continue;
      const saved = parseJson(this.store.read(name));
      this.store.remove(name);
      if (!this.rebuildable(saved)) continue;
      const kept = `${CRASH_TICKET_PREFIX}${String(saved.session_id)}.json`;
      if (!this.store.write(kept, JSON.stringify(saved))) this.queueCrashEnd(saved, "");
    }
    for (const name of this.crashTickets()) {
      const ticket = parseJson(this.store.read(name));
      if (this.rebuildable(ticket)) this.queueCrashEnd(ticket, name);
      else this.store.remove(name);
    }
  }
  rebuildable(ticket) {
    return isObject(ticket) && ticket.open === true && ticket.scope === this.queueScope() && isValidId(ticket.session_id, SESSION_PREFIX) && isInteger(ticket.started_at) && isInteger(ticket.last_seen);
  }
  queueCrashEnd(ticket, ticketName) {
    const startedAt = ticket.started_at;
    const lastSeen = Math.max(ticket.last_seen, startedAt);
    const context = {
      ...this.context,
      session_id: ticket.session_id,
      player_id: isValidId(ticket.player_id, PLAYER_PREFIX) ? ticket.player_id : this.playerId,
      session_index: isInteger(ticket.session_index) ? clamp(ticket.session_index, 1, UINT32_MAX) : Math.max(this.sessionIndex, 1)
    };
    if (isBuild(ticket.build)) context.build = ticket.build;
    const dur = clamp(lastSeen - startedAt, 0, UINT32_MAX);
    let end = {
      type: "session_end",
      seq: SEQ_SESSION_END,
      t: lastSeen,
      scene: "",
      reason: "crash",
      dur_ms: dur,
      active_ms: isInteger(ticket.active_ms) ? clamp(ticket.active_ms, 0, dur) : 0
    };
    const kept = ticket.end;
    if (isKeptEnd(kept)) {
      end = {
        type: "session_end",
        seq: SEQ_SESSION_END,
        t: kept.t,
        scene: kept.scene,
        reason: kept.reason,
        dur_ms: kept.dur_ms,
        active_ms: kept.active_ms
      };
    }
    if (this.weight > 1) end.w = this.weight;
    const batch = envelope(context, [], []);
    const entry = this.makeEntry(batch, [end], jsonBytes(end) + 1, lastSeen, SEQ_SESSION_END);
    if (ticketName) entry.ticket = ticketName;
    this.pending.push(entry);
    this.pendingBytes += entry.bytes;
    this.queueDirty = true;
    this.enforceQueueLimit();
  }
  // --- Privacy (C1 §7, §10), Steam ID (C1 §3), session properties and sampling (C2 §4) ---
  /** false: nothing more is sent and the queue, tickets and player ID are deleted. true after: a new player. */
  setConsent(granted) {
    if (granted === this.consent) return;
    this.consent = granted;
    saveConsent(this.store, granted);
    if (!granted) {
      this.collecting = false;
      this.clearQueue();
      this.saveQueue();
      removeOtherQueues(this.store, this.queuePrefix());
      this.removePlayer();
      return;
    }
    if (this.stopped || this.closed) return;
    this.newPlayer();
    this.refreshWeight();
    if (!this.disabledByIngest) this.updateCollecting();
  }
  /** Another tab changed the stored choice. Only a revocation is applied here: it is the one that cannot wait. */
  syncConsent() {
    if (this.consent && !loadConsent(this.store)) this.setConsent(false);
  }
  forgetMe() {
    if (this.playerId) {
      const request = { player_id: this.playerId, steam_id: this.context.steam_id ?? null };
      this.dropForget(this.playerId);
      this.forgets.push(request);
      this.forgets.splice(0, this.forgets.length - MAX_FORGET_REQUESTS);
      if (!saveForgets(this.store, this.forgets) && this.debug) {
        this.warn("Hawkly: unable to save the deletion request; it is kept in memory for this run.");
      }
      this.nextForget = Math.min(this.nextForget, this.ticks());
    }
    this.setConsent(false);
  }
  setSteamId(steamId) {
    const value = typeof steamId === "string" ? steamId.trim() : "";
    if (!value) delete this.context.steam_id;
    else if (isValidSteamId(value)) this.context.steam_id = value;
    else if (this.debug)
      this.warn(`Hawkly: steam_id ignored (1 to ${STEAM_ID_MAX_LENGTH} characters).`);
  }
  /** null or undefined removes the key. */
  setSessionProperty(rawKey, value) {
    this.checkSessionTimeout(this.ticks());
    this.maybeResume();
    const { key, error } = checkPropKey(rawKey);
    if (error) return this.warnSessionProperty(key, error);
    if (value === null || value === void 0) {
      delete this.sessionProps[key];
    } else {
      const problem = checkPropValue(value);
      if (problem) return this.warnSessionProperty(key, problem);
      const max = this.settings.limits.max_props;
      if (!Object.hasOwn(this.sessionProps, key) && Object.keys(this.sessionProps).length >= max) {
        return this.warnSessionProperty(key, `at most ${max} session properties`);
      }
      this.sessionProps[key] = value;
    }
    this.sessionPropsBytes = jsonBytes(this.sessionProps);
  }
  warnSessionProperty(key, reason) {
    const warned = `session_props
${key}`;
    if (this.debug && !this.warned.has(warned) && this.warned.size < MAX_INVALID_WARNINGS) {
      this.warned.add(warned);
      this.warn(`Hawkly: session property '${key}' ignored: ${reason}.`);
    }
  }
  allowed() {
    return this.consent && this.weight > 0 && collectingAllowed(this.config, this.context.build.version);
  }
  refreshWeight() {
    this.weight = weight(this.config, this.playerId, this.debug);
  }
  removePlayer() {
    this.playerId = "";
    this.sessionIndex = 0;
    this.context.player_id = "";
    this.rules.resetSession();
    this.store.remove(PLAYER_FILE);
    this.refreshWeight();
  }
  maybeSendForget(now) {
    if (this.forgets.length === 0 || this.forgetInFlight || now < this.nextForget) return;
    const url = forgetUrl(this.ingestUrl());
    if (!url) return;
    const request = this.forgets[0];
    this.forgetInFlight = ++this.nextJobId;
    this.forgetSending = request.player_id;
    this.transport.submit({
      id: this.forgetInFlight,
      kind: "forget",
      method: "POST",
      url,
      headers: { Authorization: `Bearer ${this.publicKey}`, "Content-Type": "application/json" },
      body: forgetBody(request, this.now())
    });
  }
  /** 202 done; other 4xx (except 429) drop the request; 429, 5xx and network retry with backoff. */
  onForgetResult(result, now) {
    if (result.id !== this.forgetInFlight) return;
    this.forgetInFlight = 0;
    const status = result.status;
    if (status === 202 || status >= 400 && status < 500 && status !== 429) {
      this.forgetBackoff = 0;
      this.dropForget(this.forgetSending);
      saveForgets(this.store, this.forgets);
      if (status !== 202 && this.debug) this.warn(`Hawkly: deletion request rejected (${status}).`);
      return;
    }
    this.forgetBackoff += 1;
    const body = parseJson(result.body);
    this.nextForget = now + (status === 429 ? this.retryAfterS(result, isObject(body) ? body : {}) * 1e3 : backoffMs(this.forgetBackoff));
  }
  dropForget(playerId) {
    this.forgets = this.forgets.filter((f) => f.player_id !== playerId);
  }
  // --- Ids and time ---
  loadOrCreatePlayer() {
    const saved = parseJson(this.store.read(PLAYER_FILE));
    if (isObject(saved) && isValidId(saved.player_id, PLAYER_PREFIX)) {
      this.playerId = saved.player_id;
      this.sessionIndex = isInteger(saved.session_index) ? clamp(saved.session_index, 0, UINT32_MAX - 1) : 0;
    } else {
      this.newPlayer();
    }
  }
  newPlayer() {
    this.playerId = newPlayerId();
    this.sessionIndex = 0;
    this.savePlayer();
  }
  savePlayer() {
    this.store.write(
      PLAYER_FILE,
      JSON.stringify({ player_id: this.playerId, session_index: this.sessionIndex })
    );
  }
  accumulateActive(now) {
    if (this.sessionOpen) this.clock.accumulate(now, this.idleMs());
  }
  idleMs() {
    return this.settings.session.idle_min * 6e4;
  }
};
function isKeptEnd(value) {
  if (!isObject(value)) return false;
  const { type, reason, scene, t, dur_ms: dur, active_ms: active } = value;
  return type === "session_end" && (reason === "idle" || reason === "background") && typeof scene === "string" && scene.length <= SCENE_MAX_LENGTH && isInteger(t) && t > 0 && isInteger(dur) && dur >= 0 && dur <= UINT32_MAX && isInteger(active) && active >= 0 && active <= dur;
}
function isBuild(value) {
  if (!isObject(value)) return false;
  const text = (v) => typeof v === "string" && v.length > 0 && v.length <= TEXT_MAX_LENGTH;
  return text(value.version) && text(value.engine) && typeof value.debug === "boolean";
}

// src/device.ts
function platform(userAgent) {
  if (/android/i.test(userAgent)) return "Android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "iOS";
  if (/windows/i.test(userAgent)) return "Windows";
  if (/mac os x|macintosh/i.test(userAgent)) return "macOS";
  if (/linux|cros/i.test(userAgent)) return "Linux";
  return "";
}
function gpu() {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return name.trim();
  } catch {
    return "";
  }
}
function deviceInfo() {
  const device = { os: "Web", model: "" };
  const system = platform(navigator.userAgent);
  if (system) device.os_version = system;
  if (navigator.language) device.locale = cut(navigator.language.replaceAll("-", "_"), 32);
  const ratio = window.devicePixelRatio || 1;
  if (screen.width > 0 && screen.height > 0) {
    device.screen = `${Math.round(screen.width * ratio)}x${Math.round(screen.height * ratio)}`;
  }
  const renderer = gpu();
  if (renderer) device.gpu = cut(renderer, 64);
  if (navigator.hardwareConcurrency > 0) device.cpu_cores = Math.min(navigator.hardwareConcurrency, 65535);
  return device;
}

// src/storage.ts
function localStore(backend, prefix) {
  return {
    read(name) {
      try {
        return backend.getItem(prefix + name);
      } catch {
        return null;
      }
    },
    write(name, text) {
      try {
        backend.setItem(prefix + name, text);
        return true;
      } catch {
        return false;
      }
    },
    remove(name) {
      try {
        backend.removeItem(prefix + name);
      } catch {
      }
    },
    list() {
      const out = [];
      try {
        for (let i2 = 0; i2 < backend.length; i2++) {
          const key = backend.key(i2);
          if (key?.startsWith(prefix)) out.push(key.slice(prefix.length));
        }
      } catch {
      }
      return out;
    }
  };
}
function memoryStore(items = /* @__PURE__ */ new Map()) {
  return {
    read: (name) => items.get(name) ?? null,
    write: (name, text) => (items.set(name, text), true),
    remove: (name) => void items.delete(name),
    list: () => [...items.keys()]
  };
}

// src/tabs.ts
function hold(locks, name) {
  return new Promise((resolve, reject) => {
    void locks.request(name, { ifAvailable: true }, (lock) => {
      if (!lock) return resolve(null);
      return new Promise((release) => resolve(release));
    }).catch(reject);
  });
}
async function acquireSlot(prefix) {
  const none = { slot: 0, others: [], release: () => {
  } };
  const locks = typeof navigator !== "undefined" ? navigator.locks : void 0;
  if (!locks) return none;
  try {
    const name = `${prefix}tab:`;
    for (let slot = 0; ; slot++) {
      const release = await hold(locks, name + slot);
      if (!release) continue;
      const held = (await locks.query()).held ?? [];
      const others = held.filter((lock) => lock.name?.startsWith(name)).map((lock) => Number(lock.name.slice(name.length))).filter((other) => other !== slot);
      return { slot, others, release };
    }
  } catch {
  }
  return none;
}

// ../../node_modules/.pnpm/fflate@0.8.3/node_modules/fflate/esm/browser.js
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start2) {
  var b = new u16(31);
  for (var i2 = 0; i2 < 31; ++i2) {
    b[i2] = start2 += 1 << eb[i2 - 1];
  }
  var r = new i32(b[30]);
  for (var i2 = 1; i2 < 30; ++i2) {
    for (var j = b[i2]; j < b[i2 + 1]; ++j) {
      r[j] = j - b[i2] << 5 | i2;
    }
  }
  return { b, r };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r) {
  var s = cd.length;
  var i2 = 0;
  var l = new u16(mb);
  for (; i2 < s; ++i2) {
    if (cd[i2])
      ++l[cd[i2] - 1];
  }
  var le = new u16(mb);
  for (i2 = 1; i2 < mb; ++i2) {
    le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        var sv = i2 << 4 | cd[i2];
        var r_1 = mb - cd[i2];
        var v = le[cd[i2] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flm = /* @__PURE__ */ hMap(flt, 9, 0);
var fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var wbits = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
};
var wbits16 = function(d, p, v) {
  v <<= p & 7;
  var o = p / 8 | 0;
  d[o] |= v;
  d[o + 1] |= v >> 8;
  d[o + 2] |= v >> 16;
};
var hTree = function(d, mb) {
  var t = [];
  for (var i2 = 0; i2 < d.length; ++i2) {
    if (d[i2])
      t.push({ s: i2, f: d[i2] });
  }
  var s = t.length;
  var t2 = t.slice();
  if (!s)
    return { t: et, l: 0 };
  if (s == 1) {
    var v = new u8(t[0].s + 1);
    v[t[0].s] = 1;
    return { t: v, l: 1 };
  }
  t.sort(function(a, b) {
    return a.f - b.f;
  });
  t.push({ s: -1, f: 25001 });
  var l = t[0], r = t[1], i0 = 0, i1 = 1, i22 = 2;
  t[0] = { s: -1, f: l.f + r.f, l, r };
  while (i1 != s - 1) {
    l = t[t[i0].f < t[i22].f ? i0++ : i22++];
    r = t[i0 != i1 && t[i0].f < t[i22].f ? i0++ : i22++];
    t[i1++] = { s: -1, f: l.f + r.f, l, r };
  }
  var maxSym = t2[0].s;
  for (var i2 = 1; i2 < s; ++i2) {
    if (t2[i2].s > maxSym)
      maxSym = t2[i2].s;
  }
  var tr = new u16(maxSym + 1);
  var mbt = ln(t[i1 - 1], tr, 0);
  if (mbt > mb) {
    var i2 = 0, dt = 0;
    var lft = mbt - mb, cst = 1 << lft;
    t2.sort(function(a, b) {
      return tr[b.s] - tr[a.s] || a.f - b.f;
    });
    for (; i2 < s; ++i2) {
      var i2_1 = t2[i2].s;
      if (tr[i2_1] > mb) {
        dt += cst - (1 << mbt - tr[i2_1]);
        tr[i2_1] = mb;
      } else
        break;
    }
    dt >>= lft;
    while (dt > 0) {
      var i2_2 = t2[i2].s;
      if (tr[i2_2] < mb)
        dt -= 1 << mb - tr[i2_2]++ - 1;
      else
        ++i2;
    }
    for (; i2 >= 0 && dt; --i2) {
      var i2_3 = t2[i2].s;
      if (tr[i2_3] == mb) {
        --tr[i2_3];
        ++dt;
      }
    }
    mbt = mb;
  }
  return { t: new u8(tr), l: mbt };
};
var ln = function(n, l, d) {
  return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
};
var lc = function(c) {
  var s = c.length;
  while (s && !c[--s])
    ;
  var cl = new u16(++s);
  var cli = 0, cln = c[0], cls = 1;
  var w = function(v) {
    cl[cli++] = v;
  };
  for (var i2 = 1; i2 <= s; ++i2) {
    if (c[i2] == cln && i2 != s)
      ++cls;
    else {
      if (!cln && cls > 2) {
        for (; cls > 138; cls -= 138)
          w(32754);
        if (cls > 2) {
          w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
          cls = 0;
        }
      } else if (cls > 3) {
        w(cln), --cls;
        for (; cls > 6; cls -= 6)
          w(8304);
        if (cls > 2)
          w(cls - 3 << 5 | 8208), cls = 0;
      }
      while (cls--)
        w(cln);
      cls = 1;
      cln = c[i2];
    }
  }
  return { c: cl.subarray(0, cli), n: s };
};
var clen = function(cf, cl) {
  var l = 0;
  for (var i2 = 0; i2 < cl.length; ++i2)
    l += cf[i2] * cl[i2];
  return l;
};
var wfblk = function(out, pos, dat) {
  var s = dat.length;
  var o = shft(pos + 2);
  out[o] = s & 255;
  out[o + 1] = s >> 8;
  out[o + 2] = out[o] ^ 255;
  out[o + 3] = out[o + 1] ^ 255;
  for (var i2 = 0; i2 < s; ++i2)
    out[o + i2 + 4] = dat[i2];
  return (o + 4 + s) * 8;
};
var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
  wbits(out, p++, final);
  ++lf[256];
  var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
  var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
  var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
  var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
  var lcfreq = new u16(19);
  for (var i2 = 0; i2 < lclt.length; ++i2)
    ++lcfreq[lclt[i2] & 31];
  for (var i2 = 0; i2 < lcdt.length; ++i2)
    ++lcfreq[lcdt[i2] & 31];
  var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
  var nlcc = 19;
  for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
    ;
  var flen = bl + 5 << 3;
  var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
  var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
  if (bs >= 0 && flen <= ftlen && flen <= dtlen)
    return wfblk(out, p, dat.subarray(bs, bs + bl));
  var lm, ll, dm, dl;
  wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
  if (dtlen < ftlen) {
    lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
    var llm = hMap(lct, mlcb, 0);
    wbits(out, p, nlc - 257);
    wbits(out, p + 5, ndc - 1);
    wbits(out, p + 10, nlcc - 4);
    p += 14;
    for (var i2 = 0; i2 < nlcc; ++i2)
      wbits(out, p + 3 * i2, lct[clim[i2]]);
    p += 3 * nlcc;
    var lcts = [lclt, lcdt];
    for (var it = 0; it < 2; ++it) {
      var clct = lcts[it];
      for (var i2 = 0; i2 < clct.length; ++i2) {
        var len = clct[i2] & 31;
        wbits(out, p, llm[len]), p += lct[len];
        if (len > 15)
          wbits(out, p, clct[i2] >> 5 & 127), p += clct[i2] >> 12;
      }
    }
  } else {
    lm = flm, ll = flt, dm = fdm, dl = fdt;
  }
  for (var i2 = 0; i2 < li; ++i2) {
    var sym = syms[i2];
    if (sym > 255) {
      var len = sym >> 18 & 31;
      wbits16(out, p, lm[len + 257]), p += ll[len + 257];
      if (len > 7)
        wbits(out, p, sym >> 23 & 31), p += fleb[len];
      var dst = sym & 31;
      wbits16(out, p, dm[dst]), p += dl[dst];
      if (dst > 3)
        wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
    } else {
      wbits16(out, p, lm[sym]), p += ll[sym];
    }
  }
  wbits16(out, p, lm[256]);
  return p + ll[256];
};
var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
var et = /* @__PURE__ */ new u8(0);
var dflt = function(dat, lvl, plvl, pre, post, st) {
  var s = st.z || dat.length;
  var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
  var w = o.subarray(pre, o.length - post);
  var lst = st.l;
  var pos = (st.r || 0) & 7;
  if (lvl) {
    if (pos)
      w[0] = st.r >> 3;
    var opt = deo[lvl - 1];
    var n = opt >> 13, c = opt & 8191;
    var msk_1 = (1 << plvl) - 1;
    var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
    var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
    var hsh = function(i3) {
      return (dat[i3] ^ dat[i3 + 1] << bs1_1 ^ dat[i3 + 2] << bs2_1) & msk_1;
    };
    var syms = new i32(25e3);
    var lf = new u16(288), df = new u16(32);
    var lc_1 = 0, eb = 0, i2 = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
    for (; i2 + 2 < s; ++i2) {
      var hv = hsh(i2);
      var imod = i2 & 32767, pimod = head[hv];
      prev[imod] = pimod;
      head[hv] = imod;
      if (wi <= i2) {
        var rem = s - i2;
        if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
          pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i2 - bs, pos);
          li = lc_1 = eb = 0, bs = i2;
          for (var j = 0; j < 286; ++j)
            lf[j] = 0;
          for (var j = 0; j < 30; ++j)
            df[j] = 0;
        }
        var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
        if (rem > 2 && hv == hsh(i2 - dif)) {
          var maxn = Math.min(n, rem) - 1;
          var maxd = Math.min(32767, i2);
          var ml = Math.min(258, rem);
          while (dif <= maxd && --ch_1 && imod != pimod) {
            if (dat[i2 + l] == dat[i2 + l - dif]) {
              var nl = 0;
              for (; nl < ml && dat[i2 + nl] == dat[i2 + nl - dif]; ++nl)
                ;
              if (nl > l) {
                l = nl, d = dif;
                if (nl > maxn)
                  break;
                var mmd = Math.min(dif, nl - 2);
                var md = 0;
                for (var j = 0; j < mmd; ++j) {
                  var ti = i2 - dif + j & 32767;
                  var pti = prev[ti];
                  var cd = ti - pti & 32767;
                  if (cd > md)
                    md = cd, pimod = ti;
                }
              }
            }
            imod = pimod, pimod = prev[imod];
            dif += imod - pimod & 32767;
          }
        }
        if (d) {
          syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
          var lin = revfl[l] & 31, din = revfd[d] & 31;
          eb += fleb[lin] + fdeb[din];
          ++lf[257 + lin];
          ++df[din];
          wi = i2 + l;
          ++lc_1;
        } else {
          syms[li++] = dat[i2];
          ++lf[dat[i2]];
        }
      }
    }
    for (i2 = Math.max(i2, wi); i2 < s; ++i2) {
      syms[li++] = dat[i2];
      ++lf[dat[i2]];
    }
    pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i2 - bs, pos);
    if (!lst) {
      st.r = pos & 7 | w[pos / 8 | 0] << 3;
      pos -= 7;
      st.h = head, st.p = prev, st.i = i2, st.w = wi;
    }
  } else {
    for (var i2 = st.w || 0; i2 < s + lst; i2 += 65535) {
      var e = i2 + 65535;
      if (e >= s) {
        w[pos / 8 | 0] = lst;
        e = s;
      }
      pos = wfblk(w, pos + 1, dat.subarray(i2, e));
    }
    st.i = s;
  }
  return slc(o, 0, pre + shft(pos) + post);
};
var crct = /* @__PURE__ */ (function() {
  var t = new Int32Array(256);
  for (var i2 = 0; i2 < 256; ++i2) {
    var c = i2, k = 9;
    while (--k)
      c = (c & 1 && -306674912) ^ c >>> 1;
    t[i2] = c;
  }
  return t;
})();
var crc = function() {
  var c = -1;
  return {
    p: function(d) {
      var cr = c;
      for (var i2 = 0; i2 < d.length; ++i2)
        cr = crct[cr & 255 ^ d[i2]] ^ cr >>> 8;
      c = cr;
    },
    d: function() {
      return ~c;
    }
  };
};
var dopt = function(dat, opt, pre, post, st) {
  if (!st) {
    st = { l: 1 };
    if (opt.dictionary) {
      var dict = opt.dictionary.subarray(-32768);
      var newDat = new u8(dict.length + dat.length);
      newDat.set(dict);
      newDat.set(dat, dict.length);
      dat = newDat;
      st.w = dict.length;
    }
  }
  return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
};
var wbytes = function(d, b, v) {
  for (; v; ++b)
    d[b] = v, v >>>= 8;
};
var gzh = function(c, o) {
  var fn = o.filename;
  c[0] = 31, c[1] = 139, c[2] = 8, c[8] = o.level < 2 ? 4 : o.level == 9 ? 2 : 0, c[9] = 3;
  if (o.mtime != 0)
    wbytes(c, 4, Math.floor(new Date(o.mtime || Date.now()) / 1e3));
  if (fn) {
    c[3] = 8;
    for (var i2 = 0; i2 <= fn.length; ++i2)
      c[i2 + 10] = fn.charCodeAt(i2);
  }
};
var gzhl = function(o) {
  return 10 + (o.filename ? o.filename.length + 1 : 0);
};
function gzipSync(data, opts) {
  if (!opts)
    opts = {};
  var c = crc(), l = data.length;
  c.p(data);
  var d = dopt(data, opts, gzhl(opts), 8), s = d.length;
  return gzh(d, opts), wbytes(d, s - 8, c.d()), wbytes(d, s - 4, l), d;
}
var te = typeof TextEncoder != "undefined" && /* @__PURE__ */ new TextEncoder();
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
function strToU8(str, latin1) {
  if (latin1) {
    var ar_1 = new u8(str.length);
    for (var i2 = 0; i2 < str.length; ++i2)
      ar_1[i2] = str.charCodeAt(i2);
    return ar_1;
  }
  if (te)
    return te.encode(str);
  var l = str.length;
  var ar = new u8(str.length + (str.length >> 1));
  var ai = 0;
  var w = function(v) {
    ar[ai++] = v;
  };
  for (var i2 = 0; i2 < l; ++i2) {
    if (ai + 5 > ar.length) {
      var n = new u8(ai + 8 + (l - i2 << 1));
      n.set(ar);
      ar = n;
    }
    var c = str.charCodeAt(i2);
    if (c < 128 || latin1)
      w(c);
    else if (c < 2048)
      w(192 | c >> 6), w(128 | c & 63);
    else if (c > 55295 && c < 57344)
      c = 65536 + (c & 1023 << 10) | str.charCodeAt(++i2) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
    else
      w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
  }
  return slc(ar, 0, ai);
}

// src/transport.ts
var KEEPALIVE_MAX_BYTES = 6e4;
var REQUEST_TIMEOUT_MS = 15e3;
async function gzip(text) {
  if (typeof CompressionStream !== "function") return gzipSync(strToU8(text));
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
var FetchTransport = class {
  constructor() {
    /** Set while the tab is hidden: the browser may close or kill it. */
    __publicField(this, "keepalive", false);
    __publicField(this, "onResult");
    __publicField(this, "done", []);
    __publicField(this, "keepaliveBytes", 0);
  }
  submit(job) {
    void this.run(job);
  }
  async run(job) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
    let counted = 0;
    let result = { id: job.id, kind: job.kind, status: 0, headers: {}, body: "" };
    try {
      let body = job.body;
      let size = job.body?.length ?? 0;
      if (job.gzip && job.body !== void 0) {
        const bytes = await gzip(job.body);
        body = bytes;
        size = bytes.byteLength;
      }
      const keepalive = this.keepalive && this.keepaliveBytes + size <= KEEPALIVE_MAX_BYTES;
      if (keepalive) this.keepaliveBytes += counted = size;
      const response = await fetch(job.url, {
        method: job.method,
        body,
        headers: job.headers,
        keepalive,
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        signal: abort.signal
      });
      const headers = {};
      response.headers.forEach((value, key) => headers[key.toLowerCase()] = value);
      result = { ...result, status: response.status, headers, body: await response.text() };
    } catch {
    } finally {
      clearTimeout(timer);
      this.keepaliveBytes -= counted;
    }
    this.done.push(result);
    this.onResult?.();
  }
  poll() {
    return this.done.splice(0);
  }
  sendNow(url, headers, body) {
    try {
      const bytes = gzipSync(strToU8(body));
      const size = bytes.byteLength;
      if (this.keepaliveBytes + size > KEEPALIVE_MAX_BYTES) return false;
      this.keepaliveBytes += size;
      void fetch(url, {
        method: "POST",
        body: bytes,
        headers,
        keepalive: true,
        mode: "cors",
        credentials: "omit"
      }).catch(() => {
      }).finally(() => this.keepaliveBytes -= size);
      return true;
    } catch {
      return false;
    }
  }
  online() {
    return navigator.onLine !== false;
  }
};

// src/version.ts
var SDK_NAME = "web-js";
var SDK_VERSION = "0.1.1";

// src/hawkly.ts
var TICK_MS = 250;
var LOCAL_HOSTS2 = ["localhost", "127.0.0.1", "[::1]", ""];
var isLocalHost = (hostname) => LOCAL_HOSTS2.includes(hostname) || hostname.endsWith(".localhost") || hostname.endsWith(".local");
var client = null;
var waiting = null;
var started = null;
var stopPage = null;
function call(action) {
  try {
    if (client) action(client);
    else waiting?.push(action);
  } catch (error) {
    console.warn("Hawkly:", error);
  }
}
function browserStorage(warn) {
  try {
    window.localStorage.setItem("__hawkly_probe", "1");
    window.localStorage.removeItem("__hawkly_probe");
    return window.localStorage;
  } catch {
    warn();
    return null;
  }
}
async function start(options) {
  if (typeof window === "undefined" || options.enabled === false) return false;
  if (navigator.webdriver && !options.allowAutomation) return false;
  const debug = options.debug ?? isLocalHost(window.location.hostname);
  const { publicKey, configUrl, game, version } = options;
  if (!publicKey || !isAllowedUrl(configUrl) || !game || !version) {
    if (debug) console.warn("Hawkly is off: init needs publicKey, configUrl (https), game and version.");
    return false;
  }
  const prefix = `hawkly:${sha256(game).slice(0, 12)}:`;
  const backend = browserStorage(() => {
    if (debug) console.warn("Hawkly: localStorage is blocked here; the offline queue only lasts this visit.");
  });
  const store = backend ? localStore(backend, prefix) : memoryStore();
  let tab = await acquireSlot(prefix);
  const offset = debug ? options.testClockOffsetMs ?? 0 : 0;
  const transport = new FetchTransport();
  const next = new Client({
    configUrl,
    publicKey,
    context: {
      sdk: { name: SDK_NAME, version: SDK_VERSION },
      build: { version: cut(version, 64), engine: cut(options.engine || "web", 64), debug },
      device: deviceInfo(),
      player_id: "",
      session_id: "",
      session_index: 0
    },
    debug,
    store,
    transport,
    ticketFile: ticketFileName(tab.slot),
    liveTickets: new Set(tab.others.map(ticketFileName)),
    now: () => Date.now() + offset,
    memoryMb: () => {
      const memory = performance.memory;
      return debug && memory ? memory.usedJSHeapSize / 1048576 : -1;
    },
    warn: (message) => console.warn(message),
    log: (message) => console.log(message)
  });
  if (!next.start()) return false;
  client = next;
  const listeners = [];
  const listen = (target, type, listener, opts) => {
    const safe = (event) => call(() => listener(event));
    target.addEventListener(type, safe, opts);
    listeners.push([target, type, safe, opts]);
  };
  let visible = document.visibilityState !== "hidden";
  let windowFocused = document.hasFocus();
  let focused = true;
  const updateFocus = () => {
    const value = visible && windowFocused;
    if (value === focused) return;
    focused = value;
    next.onFocus(value);
  };
  updateFocus();
  transport.keepalive = !visible;
  transport.onResult = () => {
    if (!visible) call((c) => c.pump());
  };
  listen(document, "visibilitychange", () => {
    visible = document.visibilityState !== "hidden";
    transport.keepalive = !visible;
    updateFocus();
    if (!visible) next.onPageHidden();
  });
  listen(window, "focus", () => (windowFocused = true, updateFocus()));
  listen(window, "blur", () => (windowFocused = false, updateFocus()));
  listen(window, "pagehide", () => {
    next.onPageUnload();
    tab.release();
  });
  listen(window, "pageshow", (event) => {
    if (!event.persisted) return;
    void acquireSlot(prefix).then((again) => {
      tab = again;
      call((c) => c.onPageRestored(ticketFileName(again.slot)));
      visible = document.visibilityState !== "hidden";
      transport.keepalive = !visible;
      updateFocus();
    });
  });
  listen(window, "storage", (event) => {
    if (event.key === `${prefix}consent.json`) next.syncConsent();
  });
  const input = () => next.onInput();
  for (const type of ["keydown", "pointerdown", "pointermove", "touchstart", "wheel"]) {
    listen(window, type, input, { capture: true, passive: true });
  }
  listen(window, "error", (event) => {
    const { error, message } = event;
    if (!error && message === "Script error.") return;
    const text = error instanceof Error ? `${error.name}: ${error.message}` : String(message ?? "");
    next.errors.capture("script", text, frames(error?.stack, window.location.origin));
  });
  listen(window, "unhandledrejection", (event) => {
    const reason = event.reason;
    const text = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
    next.errors.capture("script", text, frames(reason?.stack, window.location.origin));
  });
  let lastFrame = 0;
  let frame = requestAnimationFrame(function loop(time) {
    if (lastFrame > 0) next.onFrame(time - lastFrame);
    lastFrame = time;
    frame = requestAnimationFrame(loop);
  });
  const timer = setInterval(() => {
    const pads = navigator.getGamepads?.() ?? [];
    if (pads.some((p) => p?.buttons.some((b) => b.pressed) || p?.axes.some((a) => Math.abs(a) > 0.5))) {
      call(input);
    }
    call((c) => c.tick());
  }, TICK_MS);
  stopPage = () => {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    for (const [target, type, listener, opts] of listeners) target.removeEventListener(type, listener, opts);
    tab.release();
  };
  return true;
}
var Hawkly = {
  /** Call once, when the game loads. Resolves to false when the SDK stays off. Calls made meanwhile are kept. */
  init(options) {
    if (started) return started;
    waiting = [];
    started = start(options).catch((error) => {
      console.warn("Hawkly: unable to start.", error);
      return false;
    }).then((ok) => {
      const queued = waiting ?? [];
      waiting = null;
      for (const action of queued) call(action);
      return ok;
    });
    return started;
  },
  event(name, props) {
    call((c) => c.trackEvent(name, props));
  },
  metric(name, value, props) {
    call((c) => c.trackMetric(name, value, props));
  },
  progress(step, status) {
    call((c) => c.trackProgress(step, status));
  },
  earn(currency, amount) {
    call((c) => c.trackEconomy(currency, amount, "earn"));
  },
  spend(currency, amount) {
    call((c) => c.trackEconomy(currency, amount, "spend"));
  },
  newPlayer() {
    call((c) => c.trackNewPlayer());
  },
  setConsent(granted) {
    call((c) => c.setConsent(granted));
  },
  forgetMe() {
    call((c) => c.forgetMe());
  },
  setSteamId(steamId) {
    call((c) => c.setSteamId(steamId));
  },
  /** null removes the property. */
  setSessionProperty(key, value) {
    call((c) => c.setSessionProperty(key, value));
  },
  /** The scene or level the player is in; there is no engine to ask. */
  setScene(name) {
    call((c) => c.setScene(name));
  },
  getPlayerId() {
    return client?.playerId ?? "";
  },
  /** Ends the session and stops the SDK (a game removed from a page that stays open). */
  close() {
    if (!client && started) {
      void started.then((ok) => ok && Hawkly.close());
      return;
    }
    call((c) => c.close());
    stopPage?.();
    stopPage = client = waiting = started = null;
  }
};
export {
  Hawkly,
  SDK_VERSION,
  Hawkly as default
};
