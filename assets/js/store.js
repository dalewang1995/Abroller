export const STORAGE_KEY = "abroller-v1";
export const SENSITIVITY_LEVELS = [1, 2, 3, 4, 5];

export function loadStore(defaultLang = "zh") {
  const defaults = {
    voice: true,
    sound: true,
    sensitivity: 3,
    voiceCorrect: false,
    language: defaultLang === "en" ? "en" : "zh",
  };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!raw || !Array.isArray(raw.sessions)) {
      return { sessions: [], settings: { ...defaults } };
    }
    const sens = Number(raw.settings?.sensitivity);
    const rawLang = raw.settings?.language;
    return {
      sessions: raw.sessions,
      settings: {
        voice: raw.settings?.voice !== false,
        sound: raw.settings?.sound !== false,
        sensitivity: Number.isInteger(sens) && sens >= 1 && sens <= 5 ? sens : 3,
        voiceCorrect: raw.settings?.voiceCorrect === true,
        language: rawLang === "zh" || rawLang === "en" ? rawLang : defaults.language,
      },
    };
  } catch {
    return { sessions: [], settings: { ...defaults } };
  }
}

export function saveStore(store) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

export function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function savedRepsToday(store) {
  const key = dayKey(Date.now());
  return store.sessions
    .filter((s) => dayKey(s.endedAt) === key)
    .reduce((sum, s) => sum + s.reps, 0);
}

export function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
