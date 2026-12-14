function parseZhNumber(str) {
  const digits = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const units = { 十: 10, 百: 100, 千: 1000 };
  let total = 0;
  let current = 0;
  let any = false;
  for (const ch of str) {
    if (ch in digits) {
      current = digits[ch];
      any = true;
    } else if (ch in units) {
      if (current === 0) current = 1;
      total += current * units[ch];
      current = 0;
      any = true;
    }
  }
  return any ? total + current : null;
}

function parseSpokenZhCount(rawText) {
  const text = String(rawText)
    .replace(/[\uFF10-\uFF19]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/两/g, "二")
    .replace(/〇/g, "零");
  const intent = /(纠正|改成|改为|改到|设为|设置|调整|调到|调成|调为|记错|错了|不是|应该是|一共|总共|共|现在|还有|剩下|只有|做了|完成了|计数器|计数)/.test(text);
  const cleaned = text
    .replace(/[，。！？、,.!?；;：:\s]/g, " ")
    .replace(/一下|一直|一起|一点|一些|一样|一定|一边|一会儿|十分|万一|千万/g, " ");
  const numRe = /\d{1,4}|[零一二三四五六七八九十百千]{1,6}/g;
  let last = null;
  let m;
  while ((m = numRe.exec(cleaned)) !== null) {
    const token = m[0];
    const value = /^\d+$/.test(token) ? parseInt(token, 10) : parseZhNumber(token);
    if (value !== null && value >= 0 && value <= 999) last = value;
  }
  if (last === null) return null;
  if (intent) return last;
  const rest = cleaned
    .replace(/\d{1,4}|[零一二三四五六七八九十百千]{1,6}/g, "")
    .replace(/[次下了个吧啊呢嗯呀哦的 是到]/g, "")
    .trim();
  return rest === "" ? last : null;
}

const EN_ONES = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const EN_TENS = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const EN_INTENT = /\b(change|set|correct|make|fix|update|should|actually|not|total|wrong|count|reset|redo)\b/;
const EN_FILLERS = new Set([
  "a", "an", "and", "at", "be", "is", "it", "its", "s", "the", "to", "was",
  "rep", "reps", "time", "times", "please", "now", "right", "so", "uh", "um",
]);
const EN_NUM_WORDS = new Set([...Object.keys(EN_ONES), ...Object.keys(EN_TENS), "hundred", "thousand"]);

function parseEnNumberGroup(tokens, start, consumed) {
  let total = 0;
  let current = 0;
  let lastKind = "none";
  let consumedAny = false;
  let i = start;

  while (i < tokens.length) {
    const w = tokens[i];
    if (w === "and") {
      if (i + 1 < tokens.length && EN_NUM_WORDS.has(tokens[i + 1])) {
        consumed[i] = true;
        i += 1;
        continue;
      }
      break;
    }
    if (w in EN_ONES) {
      const val = EN_ONES[w];
      if (lastKind === "ones") break;
      if (lastKind === "tens" && !(val >= 1 && val <= 9)) break;
      current += val;
      lastKind = "ones";
      consumed[i] = true;
      consumedAny = true;
      i += 1;
      continue;
    }
    if (w in EN_TENS) {
      if (lastKind === "ones" || lastKind === "tens") break;
      current += EN_TENS[w];
      lastKind = "tens";
      consumed[i] = true;
      consumedAny = true;
      i += 1;
      continue;
    }
    if (w === "hundred") {
      if (lastKind === "hundred" || lastKind === "thousand") break;
      current = (current || 1) * 100;
      lastKind = "hundred";
      consumed[i] = true;
      consumedAny = true;
      i += 1;
      continue;
    }
    if (w === "thousand") {
      if (lastKind === "thousand" || current === 0) break;
      total += current * 1000;
      current = 0;
      lastKind = "thousand";
      consumed[i] = true;
      consumedAny = true;
      i += 1;
      continue;
    }
    break;
  }

  return { value: consumedAny ? total + current : null, endIndex: i };
}

function parseSpokenEnCount(rawText) {
  const text = String(rawText)
    .replace(/[\uFF10-\uFF19]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .toLowerCase()
    .replace(/['’]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!text) return null;
  const tokens = text.split(/\s+/).filter(Boolean);
  const consumed = new Array(tokens.length).fill(false);
  let last = null;

  for (let i = 0; i < tokens.length; i++) {
    if (/^\d+$/.test(tokens[i])) {
      consumed[i] = true;
      const value = parseInt(tokens[i], 10);
      if (value >= 0 && value <= 999) last = value;
      continue;
    }
    if (!EN_NUM_WORDS.has(tokens[i])) continue;
    const group = parseEnNumberGroup(tokens, i, consumed);
    if (group.value !== null && group.value >= 0 && group.value <= 999) last = group.value;
    i = group.endIndex - 1;
  }
  if (last === null) return null;
  if (EN_INTENT.test(text)) return last;
  const rest = tokens.filter((tok, idx) => !consumed[idx] && !EN_FILLERS.has(tok));
  return rest.length === 0 ? last : null;
}

export function parseSpokenCount(rawText, lang = "zh") {
  if (!rawText) return null;
  if (lang === "en") {
    const en = parseSpokenEnCount(rawText);
    if (en !== null) return en;
    return /[\u4e00-\u9fff]/.test(rawText) ? parseSpokenZhCount(rawText) : null;
  }
  const zh = parseSpokenZhCount(rawText);
  if (zh !== null) return zh;
  return /[a-z]/i.test(rawText) ? parseSpokenEnCount(rawText) : null;
}

export function speechRecognitionSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export class VoiceCorrector {
  constructor({ getSettings, isTrainingActive, getLang, onCorrect, onFatal, onNotice }) {
    this.getSettings = getSettings;
    this.isTrainingActive = isTrainingActive;
    this.getLang = getLang;
    this.onCorrect = onCorrect;
    this.onFatal = onFatal;
    this.onNotice = onNotice;
    this.recognition = null;
    this.recRunning = false;
    this.recRestartTimer = null;
    this.recBlocked = false;
    this.ttsSpeaking = false;
    this.ttsEchoUntil = 0;
    this.lastSpokenEcho = null;
    this.lastVoiceErrorAt = 0;
    this.abortRequested = false;
    this.recErrorTimes = [];
    this.networkBannerShown = false;
  }

  recLang() {
    return this.getLang() === "zh" ? "zh-CN" : "en-US";
  }

  shouldListenNow() {
    return this.getSettings().voiceCorrect && this.isTrainingActive() && !this.ttsSpeaking && !this.recBlocked;
  }

  reset() {
    this.recBlocked = false;
    this.abortRequested = false;
    this.recErrorTimes = [];
    this.lastVoiceErrorAt = 0;
    this.networkBannerShown = false;
  }

  onTtsStart(echoValue) {
    this.ttsSpeaking = true;
    if (echoValue !== null && echoValue !== undefined) {
      this.lastSpokenEcho = { value: echoValue, until: Date.now() + 3000 };
    }
  }

  onTtsEnd() {
    this.ttsSpeaking = false;
    this.ttsEchoUntil = Date.now() + 900;
    if (this.shouldListenNow()) this.scheduleRestart(350);
  }

  scheduleRestart(ms = 300) {
    if (this.recRestartTimer) clearTimeout(this.recRestartTimer);
    this.recRestartTimer = setTimeout(() => {
      this.recRestartTimer = null;
      if (this.shouldListenNow() && !this.recRunning) this.startListening();
    }, ms);
  }

  kick() {
    if (this.shouldListenNow() && !this.recRunning) this.scheduleRestart(50);
  }

  startListening(force = false) {
    if (!this.getSettings().voiceCorrect || this.recBlocked || this.ttsSpeaking) return;
    if (!this.isTrainingActive() && !force) return;
    const rec = this.getRecognition();
    if (!rec || this.recRunning) return;
    if (this.recRestartTimer) {
      clearTimeout(this.recRestartTimer);
      this.recRestartTimer = null;
    }
    rec.lang = this.recLang();
    try {
      rec.start();
      this.recRunning = true;
    } catch (err) {
      if (err && err.name === "InvalidStateError") {
        this.recRunning = true;
        return;
      }
      this.recRunning = false;
      this.scheduleRestart(600);
    }
  }

  stop() {
    if (this.recRestartTimer) {
      clearTimeout(this.recRestartTimer);
      this.recRestartTimer = null;
    }
    if (this.recognition && this.recRunning) {
      this.abortRequested = true;
      try { this.recognition.abort(); } catch {}
    }
    this.recRunning = false;
  }

  onLanguageChange() {
    if (this.recognition) this.recognition.lang = this.recLang();
    if (this.recRunning) {
      this.stop();
      if (this.shouldListenNow()) this.scheduleRestart(150);
    }
  }

  getRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    if (!this.recognition) {
      this.recognition = new SR();
      this.recognition.lang = this.recLang();
      this.recognition.continuous = true;
      this.recognition.interimResults = false;
      this.recognition.maxAlternatives = 3;
      this.recognition.onstart = () => {
        this.recRunning = true;
        this.abortRequested = false;
      };
      this.recognition.onend = () => {
        this.recRunning = false;
        if (!this.shouldListenNow()) return;
        const delay = Date.now() - this.lastVoiceErrorAt < 2000 ? 2000 : 350;
        this.scheduleRestart(delay);
      };
      this.recognition.onerror = (event) => {
        this.recRunning = false;
        const err = event && event.error;
        if (err === "aborted") {
          if (this.abortRequested) {
            this.abortRequested = false;
            return;
          }
          this.disable("banner.micInterrupted");
          return;
        }
        if (err === "not-allowed" || err === "service-not-allowed") {
          this.disable("banner.micDenied");
          return;
        }
        if (err === "audio-capture") {
          this.disable("banner.micMissing");
          return;
        }
        if (err === "network") {
          this.lastVoiceErrorAt = Date.now();
          const fails = this.noteRecError();
          if (fails >= 4) {
            this.disable("banner.voiceNetworkFail");
            return;
          }
          if (!this.networkBannerShown) {
            this.networkBannerShown = true;
            this.onNotice("banner.voiceNetworkRetry");
          }
        }
      };
      this.recognition.onresult = (event) => this.handleResult(event);
    }
    return this.recognition;
  }

  noteRecError() {
    const now = Date.now();
    this.recErrorTimes = this.recErrorTimes.filter((ts) => now - ts < 10000);
    this.recErrorTimes.push(now);
    return this.recErrorTimes.length;
  }

  disable(key) {
    this.abortRequested = false;
    this.recBlocked = true;
    if (this.recRestartTimer) {
      clearTimeout(this.recRestartTimer);
      this.recRestartTimer = null;
    }
    this.onFatal(key);
  }

  handleResult(event) {
    if (!this.isTrainingActive() || !this.getSettings().voiceCorrect) return;
    if (this.ttsSpeaking || Date.now() < this.ttsEchoUntil) return;
    const lang = this.getLang();
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (!result.isFinal) continue;
      for (let j = 0; j < result.length; j++) {
        const value = parseSpokenCount(result[j].transcript, lang);
        if (value === null) continue;
        if (this.lastSpokenEcho && value === this.lastSpokenEcho.value && Date.now() < this.lastSpokenEcho.until) continue;
        this.recErrorTimes = [];
        this.networkBannerShown = false;
        this.onCorrect(value);
        return;
      }
    }
  }
}
