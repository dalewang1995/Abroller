export class AudioEngine {
  constructor({ getSettings, getLang, onSpeakStart, onSpeakEnd }) {
    this.getSettings = getSettings;
    this.getLang = getLang;
    this.onSpeakStart = onSpeakStart || (() => {});
    this.onSpeakEnd = onSpeakEnd || (() => {});
    this.audioCtx = null;
    this.zhVoice = null;
    this.enVoice = null;
    this.ttsSeq = 0;
    this.ttsTimer = null;
    this.speaking = false;

    if ("speechSynthesis" in window) {
      this.pickVoices();
      if (typeof window.speechSynthesis.addEventListener === "function") {
        window.speechSynthesis.addEventListener("voiceschanged", () => this.pickVoices());
      }
    }
  }

  getAudioCtx() {
    if (!this.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { this.audioCtx = new AC(); } catch { return null; }
    }
    if (this.audioCtx.state === "suspended") this.audioCtx.resume().catch(() => {});
    return this.audioCtx;
  }

  unlock() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = "playback";
    } catch {}
    const ctx = this.getAudioCtx();
    if (ctx) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = ctx.createBuffer(1, 1, 22050);
        src.connect(ctx.destination);
        src.start(0);
      } catch {}
    }
    try {
      if (!this.speaking && "speechSynthesis" in window) {
        const u = new SpeechSynthesisUtterance(" ");
        u.volume = 0;
        window.speechSynthesis.speak(u);
      }
    } catch {}
  }

  playTone(freq, duration, type = "sine", delay = 0, volume = 0.22) {
    if (!this.getSettings().sound) return;
    const ctx = this.getAudioCtx();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.03);
    } catch {}
  }

  playStartSound() {
    this.playTone(659, 0.12);
    this.playTone(880, 0.16, "sine", 0.13);
  }

  playCountSound() {
    this.playTone(880, 0.12, "sine", 0, 0.25);
    this.playTone(1318, 0.16, "sine", 0.11, 0.22);
  }

  playInvalidSound() {
    this.playTone(196, 0.22, "triangle", 0, 0.18);
  }

  playEndSound() {
    this.playTone(880, 0.12);
    this.playTone(659, 0.12, "sine", 0.12);
    this.playTone(440, 0.22, "sine", 0.24);
  }

  playCorrectSound() {
    this.playTone(784, 0.1, "sine", 0, 0.22);
    this.playTone(523, 0.14, "sine", 0.11, 0.2);
  }

  playTestSound() {
    this.unlock();
    this.playTone(660, 0.12);
    this.playTone(880, 0.14, "sine", 0.13);
  }

  pickVoices() {
    if (!("speechSynthesis" in window)) return;
    const voices = window.speechSynthesis.getVoices();
    this.zhVoice = voices.find((v) => /^zh[-_]CN/i.test(v.lang)) || voices.find((v) => /^zh/i.test(v.lang)) || null;
    this.enVoice = voices.find((v) => /^en[-_]US/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;
  }

  cancelSpeech() {
    this.ttsSeq += 1;
    clearTimeout(this.ttsTimer);
    this.ttsTimer = null;
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch {}
    if (this.speaking) {
      this.speaking = false;
      this.onSpeakEnd();
    }
  }

  speak(text) {
    if (!this.getSettings().voice || !("speechSynthesis" in window)) return;
    try {
      const seq = ++this.ttsSeq;
      window.speechSynthesis.cancel();
      clearTimeout(this.ttsTimer);
      const lang = this.getLang();
      const numMatch = String(text).match(/\d+/);
      const echoValue = numMatch ? parseInt(numMatch[0], 10) : null;
      this.speaking = true;
      this.onSpeakStart(echoValue);

      const msg = new SpeechSynthesisUtterance(text);
      msg.lang = lang === "zh" ? "zh-CN" : "en-US";
      msg.rate = 1.15;
      const voice = lang === "zh" ? this.zhVoice : this.enVoice;
      if (voice) msg.voice = voice;

      const done = () => {
        if (seq !== this.ttsSeq || !this.speaking) return;
        this.speaking = false;
        clearTimeout(this.ttsTimer);
        this.ttsTimer = null;
        this.onSpeakEnd();
      };
      msg.onend = done;
      msg.onerror = done;
      window.speechSynthesis.speak(msg);
      const perChar = lang === "zh" ? 350 : 220;
      this.ttsTimer = setTimeout(done, Math.max(1200, 500 + String(text).length * perChar));
    } catch {
      if (this.speaking) {
        this.speaking = false;
        this.onSpeakEnd();
      }
    }
  }
}
