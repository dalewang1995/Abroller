import { t, setLang, getLang, detectDefaultLang, applyI18n } from "./i18n.js";
import { loadStore, saveStore, dayKey, savedRepsToday, formatTime } from "./store.js";
import { AudioEngine } from "./audio.js";
import { VoiceCorrector, speechRecognitionSupported } from "./voice.js";
import { MotionTracker, thresholdsFor } from "./motion.js";

const SENSOR_WAIT_MS = 4000;
const MAX_HISTORY = 20;

const els = {
  langBtn: document.getElementById("langBtn"),
  tabTrain: document.getElementById("tab-train"),
  tabStats: document.getElementById("tab-stats"),
  panelTrain: document.getElementById("panel-train"),
  panelStats: document.getElementById("panel-stats"),
  statusDot: document.getElementById("statusDot"),
  statusText: document.getElementById("statusText"),
  banner: document.getElementById("banner"),
  count: document.getElementById("count"),
  phaseText: document.getElementById("phaseText"),
  strokeFill: document.getElementById("strokeFill"),
  strokeProg: document.getElementById("strokeProg"),
  sessionTime: document.getElementById("sessionTime"),
  todayLive: document.getElementById("todayLive"),
  axisLabel: document.getElementById("axisLabel"),
  startBtn: document.getElementById("startBtn"),
  endBtn: document.getElementById("endBtn"),
  pipBtn: document.getElementById("pipBtn"),
  resetBtn: document.getElementById("resetBtn"),
  voiceBtn: document.getElementById("voiceBtn"),
  micBtn: document.getElementById("micBtn"),
  micChip: document.getElementById("micChip"),
  sensRange: document.getElementById("sensRange"),
  sensValue: document.getElementById("sensValue"),
  soundBtn: document.getElementById("soundBtn"),
  testSoundBtn: document.getElementById("testSoundBtn"),
  statToday: document.getElementById("statToday"),
  statWeek: document.getElementById("statWeek"),
  statSessions: document.getElementById("statSessions"),
  weekChart: document.getElementById("weekChart"),
  historyWrap: document.getElementById("historyWrap"),
  dialog: document.getElementById("confirmDialog"),
  confirmTitle: document.getElementById("confirmTitle"),
  confirmBody: document.getElementById("confirmBody"),
  confirmOk: document.getElementById("confirmOk"),
  confirmCancel: document.getElementById("confirmCancel"),
};

const store = loadStore(detectDefaultLang());
setLang(store.settings.language);
applyI18n();

let isRunning = false;
let startMode = "start";
let count = 0;
let currentTilt = 0;
let elapsedMs = 0;
let tickStartedAt = 0;
let clockTimer = null;
let wakeLock = null;
let sensorTimer = null;
let confirmAction = null;
let phaseHoldUntil = 0;

let statusState = { key: "status.placePhone", mode: "", params: {} };
let phaseState = { key: "phase.initial", params: {} };
let axisState = "idle";
let bannerState = null;

const canvas = document.createElement("canvas");
canvas.width = 320;
canvas.height = 180;
const ctx = canvas.getContext("2d");
const pipVideo = document.createElement("video");
pipVideo.muted = true;
pipVideo.playsInline = true;
pipVideo.srcObject = canvas.captureStream(10);
pipVideo.setAttribute("aria-hidden", "true");
pipVideo.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;";
document.body.appendChild(pipVideo);

const voice = new VoiceCorrector({
  getSettings: () => store.settings,
  isTrainingActive: () => isRunning,
  getLang: () => store.settings.language,
  onCorrect: applyVoiceCorrection,
  onFatal: disableVoiceCorrect,
  onNotice: (key) => showBannerKey(key, {}, false),
});

const audio = new AudioEngine({
  getSettings: () => store.settings,
  getLang: () => store.settings.language,
  onSpeakStart: (value) => voice.onTtsStart(value),
  onSpeakEnd: () => voice.onTtsEnd(),
});

const tracker = new MotionTracker({
  getThresholds: () => thresholdsFor(store.settings.sensitivity),
  onEvent: handleMotionEvent,
});

function speak(text) {
  audio.speak(text);
}

function sameParams(a, b) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => a[k] === b[k]);
}

function renderBanner() {
  if (!bannerState) {
    els.banner.classList.remove("show", "error");
    els.banner.textContent = "";
    return;
  }
  els.banner.textContent = bannerState.key ? t(bannerState.key, bannerState.params) : bannerState.text;
  els.banner.classList.toggle("error", Boolean(bannerState.error));
  els.banner.classList.add("show");
}

function showBannerKey(key, params = {}, error = false) {
  bannerState = { key, params, error };
  renderBanner();
}

function showBannerText(text, error = false) {
  bannerState = { text, params: {}, error };
  renderBanner();
}

function hideBanner() {
  bannerState = null;
  renderBanner();
}

function renderStatus() {
  els.statusText.textContent = t(statusState.key, statusState.params);
  els.statusDot.className = "dot" + (statusState.mode ? " " + statusState.mode : "");
}

function setStatus(key, mode = "", params = {}) {
  statusState = { key, mode, params };
  renderStatus();
}

function renderPhase() {
  els.phaseText.textContent = t(phaseState.key, phaseState.params);
}

function setPhase(key, params = {}) {
  if (phaseState.key === key && sameParams(phaseState.params, params)) return;
  phaseState = { key, params };
  renderPhase();
}

function holdPhase(key, params = {}, ms = 900) {
  phaseHoldUntil = Date.now() + ms;
  if (phaseState.key === key && sameParams(phaseState.params, params)) return;
  phaseState = { key, params };
  renderPhase();
}

function renderAxis() {
  if (axisState === "tilt") {
    els.axisLabel.textContent = currentTilt.toFixed(1) + "°";
    return;
  }
  els.axisLabel.textContent = t("axis." + axisState);
}

function setAxis(state) {
  axisState = state;
  renderAxis();
}

function setStroke(ratio) {
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  els.strokeFill.style.width = pct + "%";
  els.strokeProg.value = pct;
}

function pulseCount() {
  els.count.textContent = String(count);
  els.count.classList.remove("pop");
  void els.count.offsetWidth;
  els.count.classList.add("pop");
  setTimeout(() => els.count.classList.remove("pop"), 180);
}

function updatePipCanvas() {
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "20px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(t("pip.title"), canvas.width / 2, 36);
  ctx.fillStyle = "#f97316";
  ctx.font = "bold 96px sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(String(count), canvas.width / 2, 112);
}

function formatWhen(ts) {
  const d = new Date(ts);
  const now = new Date();
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (dayKey(d) === dayKey(now)) return t("history.today", { time });
  return `${d.getMonth() + 1}/${d.getDate()} ${time}`;
}

function repsLabel(reps) {
  if (getLang() === "en") return `${reps} rep${reps === 1 ? "" : "s"}`;
  return t("history.reps", { n: reps });
}

function pluralKey(base, n) {
  return getLang() === "en" && n === 1 ? base + "One" : base;
}

function last7Days() {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = dayKey(d);
    let reps = store.sessions
      .filter((s) => dayKey(s.endedAt) === key)
      .reduce((sum, s) => sum + s.reps, 0);
    if (i === 0) reps += count;
    days.push({ key, label: t(`weekday.${d.getDay()}`), reps, date: d });
  }
  return days;
}

function renderStats() {
  const days = last7Days();
  const week = days.reduce((sum, d) => sum + d.reps, 0);
  els.statToday.textContent = String(days[6].reps);
  els.statWeek.textContent = String(week);
  els.statSessions.textContent = String(store.sessions.length);
  const max = Math.max(1, ...days.map((d) => d.reps));

  const separator = getLang() === "zh" ? "，" : ", ";
  const summary = days.map((d) => t("chart.item", { label: d.label, reps: d.reps })).join(separator);
  els.weekChart.setAttribute("aria-label", t("chart.aria", { items: summary }));
  els.weekChart.innerHTML = `<div class="bars">${days.map((d) => {
    const h = d.reps ? Math.max(8, Math.round((d.reps / max) * 100)) : 4;
    return `<div class="bar-col">
      <span class="bar-val">${d.reps || ""}</span>
      <div class="bar${d.reps ? " has" : ""}" style="height:${h}%"></div>
      <span class="bar-lab">${d.label}</span>
    </div>`;
  }).join("")}</div>`;

  if (!store.sessions.length) {
    els.historyWrap.innerHTML = `<div class="empty">
      <p>${t("stats.empty")}</p>
      <button type="button" class="btn-primary" id="goTrain">${t("stats.goTrain")}</button>
    </div>`;
    document.getElementById("goTrain")?.addEventListener("click", () => switchTab("train"));
    return;
  }

  const recent = [...store.sessions].reverse().slice(0, MAX_HISTORY);
  els.historyWrap.innerHTML = `<ul class="history">${recent.map((s) => `
    <li>
      <div>
        <div class="when">${formatWhen(s.endedAt)}</div>
        <div class="meta">${t("history.meta", { time: formatTime(s.durationMs) })}</div>
      </div>
      <div class="reps">${repsLabel(s.reps)}</div>
    </li>`).join("")}</ul>`;
}

function switchTab(name) {
  const train = name === "train";
  els.tabTrain.setAttribute("aria-selected", train ? "true" : "false");
  els.tabStats.setAttribute("aria-selected", train ? "false" : "true");
  els.panelTrain.classList.toggle("active", train);
  els.panelStats.classList.toggle("active", !train);
  els.panelTrain.hidden = !train;
  els.panelStats.hidden = train;
  if (!train) renderStats();
}

function currentElapsed() {
  if (tickStartedAt) return elapsedMs + (Date.now() - tickStartedAt);
  return elapsedMs;
}

function startClock() {
  tickStartedAt = Date.now();
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(() => {
    els.sessionTime.textContent = formatTime(currentElapsed());
  }, 250);
}

function pauseClock() {
  elapsedMs = currentElapsed();
  tickStartedAt = 0;
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
}

async function requestWakeLock() {
  try {
    if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
  } catch (_) { /* ignore */ }
}

function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

function renderVoiceBtn() {
  const on = store.settings.voice;
  els.voiceBtn.setAttribute("aria-pressed", on ? "true" : "false");
  els.voiceBtn.setAttribute("aria-label", t(on ? "aria.voiceOn" : "aria.voiceOff"));
}

function renderMic() {
  const on = store.settings.voiceCorrect;
  els.micBtn.setAttribute("aria-pressed", on ? "true" : "false");
  els.micBtn.setAttribute("aria-label", t(on ? "aria.micOn" : "aria.micOff"));
  els.micChip.setAttribute("aria-pressed", on ? "true" : "false");
  els.micChip.textContent = t(on ? "settings.on" : "settings.off");
}

function renderLangBtn() {
  const nextIsEn = store.settings.language !== "en";
  els.langBtn.textContent = nextIsEn ? "EN" : "中";
  const key = nextIsEn ? "aria.langToEn" : "aria.langToZh";
  els.langBtn.setAttribute("aria-label", t(key));
  els.langBtn.setAttribute("title", t(key));
}

function renderSettings() {
  const sens = store.settings.sensitivity;
  els.sensRange.value = String(sens);
  els.sensValue.textContent = t(`settings.sens${sens}`);
  els.soundBtn.setAttribute("aria-pressed", store.settings.sound ? "true" : "false");
  els.soundBtn.textContent = t(store.settings.sound ? "settings.on" : "settings.off");
  renderMic();
}

function renderStartButton() {
  const key = startMode === "pause" ? "btn.pause" : startMode === "resume" ? "btn.resume" : "btn.start";
  els.startBtn.textContent = t(key);
  const ghost = startMode === "pause";
  els.startBtn.classList.toggle("btn-ghost", ghost);
  els.startBtn.classList.toggle("btn-primary", !ghost);
}

function renderWorkout() {
  els.count.textContent = String(count);
  els.todayLive.textContent = String(savedRepsToday(store) + count);
  els.sessionTime.textContent = formatTime(currentElapsed());
  els.endBtn.disabled = count === 0 && elapsedMs === 0 && !isRunning;
  updatePipCanvas();
}

function renderAllDynamic() {
  renderLangBtn();
  renderVoiceBtn();
  renderSettings();
  renderStartButton();
  renderWorkout();
  renderStats();
  renderStatus();
  renderPhase();
  renderAxis();
  renderBanner();
}

function toggleLanguage() {
  const next = store.settings.language === "en" ? "zh" : "en";
  store.settings.language = next;
  saveStore(store);
  setLang(next);
  applyI18n();
  voice.onLanguageChange();
  renderAllDynamic();
}

function disableVoiceCorrect(key) {
  store.settings.voiceCorrect = false;
  saveStore(store);
  renderMic();
  showBannerKey(key, {}, true);
}

function setVoiceCorrect(on) {
  if (on && !speechRecognitionSupported()) {
    showBannerKey("banner.sttUnsupported", {}, true);
    return;
  }
  store.settings.voiceCorrect = on;
  if (on) voice.reset();
  else voice.stop();
  saveStore(store);
  renderMic();
  if (on) {
    audio.unlock();
    if (isRunning) {
      voice.startListening();
      speak(t("voice.voiceFixOn"));
    } else {
      showBannerKey("banner.voiceFixOnHint", {}, false);
    }
  }
}

function applyVoiceCorrection(value) {
  if (value === count) {
    holdPhase("phase.alreadyCount", { count }, 900);
    return;
  }
  const prev = count;
  count = value;
  tracker.resetState();
  setStroke(0);
  pulseCount();
  renderWorkout();
  audio.playCorrectSound();
  speak(t("voice.corrected", { n: value }));
  holdPhase("phase.voiceCorrected", { prev, value }, 1400);
  if (navigator.vibrate) navigator.vibrate([20, 30, 20]);
}

function handleMotionEvent(type, data) {
  switch (type) {
    case "sensor":
      hideBanner();
      if (sensorTimer) {
        clearTimeout(sensorTimer);
        sensorTimer = null;
      }
      break;
    case "calibrationStart":
      setStroke(0);
      setPhase("phase.calibrating");
      setStatus("status.calibrating", "warn");
      setAxis("calibrating");
      break;
    case "calibrationProgress":
      setStroke(data.ratio);
      break;
    case "calibrated":
      setStroke(0);
      holdPhase("phase.calibrated", {}, 900);
      setStatus("status.counting", "live");
      currentTilt = 0;
      setAxis("tilt");
      audio.playStartSound();
      speak(t("voice.start"));
      break;
    case "sample":
      currentTilt = data.angle;
      if (axisState === "tilt") renderAxis();
      setStroke(data.ratio);
      break;
    case "idle":
      if (Date.now() >= phaseHoldUntil) setPhase("phase.ready");
      break;
    case "extending":
      setPhase(data.reachedPeak ? "phase.peakReached" : "phase.extending");
      break;
    case "returning":
      setPhase("phase.returning");
      break;
    case "peakAgain":
      setPhase("phase.peakReached");
      break;
    case "rep":
      count += 1;
      pulseCount();
      renderWorkout();
      audio.playCountSound();
      speak(String(count));
      if (navigator.vibrate) navigator.vibrate(25);
      holdPhase("phase.repDone", {}, 1000);
      break;
    case "invalid":
      if (data.reason === "timeout") {
        holdPhase("phase.timeout", {}, 900);
        audio.playInvalidSound();
      } else if (data.reason === "short") {
        holdPhase("phase.short", {}, 900);
      } else if (data.reason === "pace") {
        holdPhase("phase.pace", {}, 900);
        audio.playInvalidSound();
      } else if (data.reason === "returnTimeout") {
        holdPhase("phase.returnTimeout", {}, 900);
        audio.playInvalidSound();
      }
      break;
  }
}

async function requestSensorPermission() {
  const jobs = [];
  if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
    jobs.push(DeviceMotionEvent.requestPermission().catch(() => "denied"));
  }
  if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
    jobs.push(DeviceOrientationEvent.requestPermission().catch(() => "denied"));
  }
  if (!jobs.length) return;
  const results = await Promise.all(jobs);
  if (!results.some((r) => r === "granted")) {
    throw new Error(t("banner.motionPermission"));
  }
}

async function startTracking() {
  hideBanner();
  if (!("DeviceMotionEvent" in window) && !("DeviceOrientationEvent" in window)) {
    voice.stop();
    showBannerKey("banner.sensorUnsupported", {}, true);
    setStatus("status.sensorUnsupported", "err");
    return;
  }
  try {
    await requestSensorPermission();
  } catch (err) {
    voice.stop();
    showBannerText(err && err.message ? err.message : t("banner.sensorPermissionFailed"), true);
    setStatus("status.permissionDenied", "err");
    return;
  }

  isRunning = true;
  startMode = "pause";
  renderStartButton();
  tracker.start();
  startClock();
  requestWakeLock();
  if (store.settings.voiceCorrect) voice.kick();
  if (sensorTimer) clearTimeout(sensorTimer);
  sensorTimer = setTimeout(() => {
    if (!tracker.hasSensor()) {
      showBannerKey("banner.noSensorData", {}, true);
      setStatus("status.noSensor", "err");
    }
  }, SENSOR_WAIT_MS);
  renderWorkout();
}

function pauseTracking() {
  pauseClock();
  isRunning = false;
  voice.stop();
  tracker.stop();
  releaseWakeLock();
  hideBanner();
  startMode = "resume";
  renderStartButton();
  setStatus("status.paused", "warn");
  setPhase("phase.paused");
  setAxis("paused");
  if (sensorTimer) {
    clearTimeout(sensorTimer);
    sensorTimer = null;
  }
}

function resetSessionSoft() {
  count = 0;
  phaseHoldUntil = 0;
  setStroke(0);
  els.count.classList.remove("pop");
  if (isRunning) {
    tracker.beginCalibration();
  } else {
    setPhase("phase.resetSoft");
    setAxis("idle");
  }
  renderWorkout();
}

function saveSession() {
  const durationMs = currentElapsed();
  if (count <= 0) return false;
  store.sessions.push({
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    startedAt: Date.now() - durationMs,
    endedAt: Date.now(),
    reps: count,
    durationMs,
  });
  saveStore(store);
  return true;
}

function endSession() {
  if (isRunning) pauseTracking();
  const saved = saveSession();
  const reps = count;
  count = 0;
  elapsedMs = 0;
  tickStartedAt = 0;
  phaseHoldUntil = 0;
  setStroke(0);
  if (saved) setPhase(pluralKey("phase.saved", reps), { reps });
  else setPhase("phase.notSaved");
  setStatus("status.placePhone", "");
  startMode = "start";
  renderStartButton();
  setAxis("idle");
  renderWorkout();
  renderStats();
  if (saved) {
    audio.playEndSound();
    speak(t("voice.end"));
    switchTab("stats");
  }
}

function openConfirm(titleKey, bodyKey, params, action, danger) {
  confirmAction = action;
  els.confirmTitle.textContent = t(titleKey);
  els.confirmBody.textContent = t(bodyKey, params);
  els.confirmOk.classList.toggle("danger", Boolean(danger));
  els.confirmOk.textContent = t(danger ? "dialog.confirmReset" : "dialog.confirmSave");
  if (typeof els.dialog.showModal === "function") els.dialog.showModal();
  else if (window.confirm(t(bodyKey, params))) action();
}

els.langBtn.addEventListener("click", toggleLanguage);
els.tabTrain.addEventListener("click", () => switchTab("train"));
els.tabStats.addEventListener("click", () => switchTab("stats"));

els.startBtn.addEventListener("click", () => {
  audio.unlock();
  if (isRunning) {
    pauseTracking();
    return;
  }
  if (store.settings.voiceCorrect) voice.startListening(true);
  startTracking();
});

els.endBtn.addEventListener("click", () => {
  if (count === 0) {
    endSession();
    return;
  }
  openConfirm("dialog.endTitle", pluralKey("dialog.endBody", count), { reps: count }, endSession, false);
});

els.resetBtn.addEventListener("click", () => {
  if (count === 0 && elapsedMs === 0) return;
  openConfirm("dialog.resetTitle", "dialog.resetBody", {}, () => {
    if (isRunning) {
      elapsedMs = 0;
      tickStartedAt = Date.now();
    } else {
      elapsedMs = 0;
    }
    resetSessionSoft();
    speak(t("voice.reset"));
  }, true);
});

els.pipBtn.addEventListener("click", () => {
  updatePipCanvas();
  if (document.pictureInPictureElement) {
    document.exitPictureInPicture().catch((err) => {
      showBannerKey("banner.pipCloseFail", { msg: err.message || String(err) }, true);
    });
    return;
  }
  if (!document.pictureInPictureEnabled || typeof pipVideo.requestPictureInPicture !== "function") {
    showBannerKey("banner.pipUnsupported", {}, false);
    return;
  }
  if (pipVideo.paused) {
    pipVideo.play().catch(() => {});
  }
  try {
    pipVideo.requestPictureInPicture().catch((err) => {
      showBannerKey("banner.pipOpenFail", { msg: err.message || String(err) }, true);
    });
  } catch (err) {
    showBannerKey("banner.pipOpenFail", { msg: err.message || String(err) }, true);
  }
});

els.voiceBtn.addEventListener("click", () => {
  audio.unlock();
  store.settings.voice = !store.settings.voice;
  saveStore(store);
  renderVoiceBtn();
  if (store.settings.voice) {
    audio.pickVoices();
    speak(t("voice.voiceOn"));
  } else {
    audio.cancelSpeech();
  }
});

els.micBtn.addEventListener("click", () => setVoiceCorrect(!store.settings.voiceCorrect));
els.micChip.addEventListener("click", () => setVoiceCorrect(!store.settings.voiceCorrect));

els.sensRange.addEventListener("input", () => {
  store.settings.sensitivity = Math.max(1, Math.min(5, Number(els.sensRange.value) || 3));
  saveStore(store);
  renderSettings();
});

els.soundBtn.addEventListener("click", () => {
  audio.unlock();
  store.settings.sound = !store.settings.sound;
  saveStore(store);
  renderSettings();
  if (store.settings.sound) audio.playTestSound();
});

els.testSoundBtn.addEventListener("click", () => {
  audio.unlock();
  if (!store.settings.sound) {
    store.settings.sound = true;
    saveStore(store);
    renderSettings();
  }
  audio.playTestSound();
});

els.confirmCancel.addEventListener("click", () => els.dialog.close());
els.confirmOk.addEventListener("click", () => {
  const action = confirmAction;
  els.dialog.close();
  if (action) action();
});
els.dialog.addEventListener("close", () => { confirmAction = null; });

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && isRunning) requestWakeLock();
});

document.addEventListener("pointerdown", () => audio.unlock(), { once: true, passive: true });

renderAllDynamic();
pipVideo.play().catch(() => {});
