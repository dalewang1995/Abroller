const MIN_DURATION = 600;
const MAX_DURATION = 12000;
export const CALIBRATE_MS = 1400;
export const SENS_FACTORS = [null, 1.5, 1.25, 1.0, 0.75, 0.5];

export function thresholdsFor(sensitivity) {
  const k = SENS_FACTORS[sensitivity] || 1;
  return {
    start: Math.max(4, 8 * k),
    peak: Math.max(8, 15 * k),
    ret: Math.max(2.5, 3.5 * k),
    drop: Math.max(1.8, 3 * k),
  };
}

function normalizeVec(v) {
  const m = Math.hypot(v.x, v.y, v.z);
  if (!m) return null;
  return { x: v.x / m, y: v.y / m, z: v.z / m };
}

function blendVec(a, b, t) {
  return normalizeVec({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  });
}

function angleBetween(a, b) {
  const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
  return Math.acos(dot) * 180 / Math.PI;
}

export class MotionTracker {
  constructor({ getThresholds, onEvent }) {
    this.getThresholds = getThresholds;
    this.onEvent = onEvent;
    this.running = false;
    this.isCalibrating = false;
    this.currentState = "IDLE";
    this.baseVec = null;
    this.gravityVec = null;
    this.maxTilt = 0;
    this.currentTilt = 0;
    this.actionStartTime = 0;
    this.calibrateSamples = [];
    this.calibrateUntil = 0;
    this.calibrateSource = null;
    this.activeSource = null;
    this.lastMotionAt = 0;
    this.gotSensor = false;
    this._handleMotion = this.handleMotion.bind(this);
    this._handleOrientation = this.handleOrientation.bind(this);
  }

  emit(type, data = {}) {
    this.onEvent(type, data);
  }

  hasSensor() {
    return this.gotSensor;
  }

  start() {
    this.running = true;
    this.gotSensor = false;
    this.lastMotionAt = 0;
    this.activeSource = null;
    window.addEventListener("devicemotion", this._handleMotion);
    window.addEventListener("deviceorientation", this._handleOrientation);
    this.beginCalibration();
  }

  stop() {
    this.running = false;
    this.isCalibrating = false;
    window.removeEventListener("devicemotion", this._handleMotion);
    window.removeEventListener("deviceorientation", this._handleOrientation);
  }

  resetState() {
    this.currentState = "IDLE";
    this.maxTilt = 0;
  }

  beginCalibration() {
    this.isCalibrating = true;
    this.calibrateSamples = [];
    this.calibrateSource = null;
    this.calibrateUntil = Date.now() + CALIBRATE_MS;
    this.baseVec = null;
    this.gravityVec = null;
    this.currentState = "IDLE";
    this.maxTilt = 0;
    this.currentTilt = 0;
    this.emit("calibrationStart");
  }

  finishCalibration() {
    if (this.calibrateSamples.length) {
      let sx = 0, sy = 0, sz = 0;
      for (const v of this.calibrateSamples) {
        sx += v.x; sy += v.y; sz += v.z;
      }
      this.baseVec = normalizeVec({ x: sx, y: sy, z: sz });
      this.gravityVec = this.baseVec;
    }
    this.isCalibrating = false;
    this.currentState = "IDLE";
    this.maxTilt = 0;
    this.emit("calibrated");
  }

  handleSensorVector(raw, source, now) {
    if (!this.running) return;
    const vec = normalizeVec(raw);
    if (!vec) return;

    if (!this.gotSensor) {
      this.gotSensor = true;
      this.emit("sensor");
    }

    if (this.isCalibrating) {
      if (this.calibrateSource && this.calibrateSource !== source) {
        this.calibrateSamples = [];
        this.calibrateUntil = now + CALIBRATE_MS;
      }
      this.calibrateSource = source;
      this.activeSource = source;
      this.calibrateSamples.push(vec);
      const left = Math.max(0, this.calibrateUntil - now);
      this.emit("calibrationProgress", { ratio: 1 - left / CALIBRATE_MS });
      if (now >= this.calibrateUntil && this.calibrateSamples.length >= 3) this.finishCalibration();
      return;
    }

    if (this.baseVec && this.activeSource && this.activeSource !== source) {
      this.beginCalibration();
      this.calibrateSource = source;
      this.calibrateSamples.push(vec);
      return;
    }
    if (!this.baseVec) return;

    this.gravityVec = this.gravityVec ? blendVec(this.gravityVec, vec, 0.25) : vec;
    const angle = angleBetween(this.baseVec, this.gravityVec);
    this.currentTilt = angle;

    const th = this.getThresholds();
    const active = this.currentState === "EXTENDING" || this.currentState === "RETURNING";
    const peakRatio = Math.min(1, (active ? Math.max(this.maxTilt, angle) : angle) / th.peak);
    this.emit("sample", { angle, ratio: peakRatio });

    switch (this.currentState) {
      case "IDLE":
        if (angle < th.start * 0.5) {
          this.baseVec = blendVec(this.baseVec, this.gravityVec, 0.015);
          this.emit("idle");
        } else if (angle > th.start) {
          this.currentState = "EXTENDING";
          this.actionStartTime = now;
          this.maxTilt = angle;
          this.emit("extending", { reachedPeak: this.maxTilt >= th.peak });
        }
        break;
      case "EXTENDING":
        if (angle > this.maxTilt) this.maxTilt = angle;
        this.emit("extending", { reachedPeak: this.maxTilt >= th.peak });
        if (now - this.actionStartTime > MAX_DURATION) {
          this.currentState = "IDLE";
          this.maxTilt = 0;
          this.emit("invalid", { reason: "timeout" });
        } else if (this.maxTilt < th.peak && angle < th.start * 0.5) {
          this.currentState = "IDLE";
          this.maxTilt = 0;
          this.emit("invalid", { reason: "short" });
        } else if (this.maxTilt >= th.peak && angle < this.maxTilt - th.drop) {
          this.currentState = "RETURNING";
          this.emit("returning");
        }
        break;
      case "RETURNING":
        this.emit("returning");
        if (angle > this.maxTilt) {
          this.maxTilt = angle;
          this.emit("peakAgain");
        } else if (angle <= th.ret) {
          const duration = now - this.actionStartTime;
          this.currentState = "IDLE";
          this.maxTilt = 0;
          if (duration >= MIN_DURATION && duration <= MAX_DURATION) {
            this.emit("rep", { duration });
          } else {
            this.emit("invalid", { reason: "pace" });
          }
        } else if (now - this.actionStartTime > MAX_DURATION) {
          this.currentState = "IDLE";
          this.maxTilt = 0;
          this.emit("invalid", { reason: "returnTimeout" });
        }
        break;
    }
  }

  handleMotion(event) {
    if (!this.running) return;
    const a = event.accelerationIncludingGravity;
    if (!a || typeof a.x !== "number" || a.x === null) return;
    const mag = Math.hypot(a.x, a.y, a.z);
    if (!(mag > 1 && mag < 40)) return;
    const now = Date.now();
    this.lastMotionAt = now;
    this.handleSensorVector({ x: a.x, y: a.y, z: a.z }, "motion", now);
  }

  handleOrientation(event) {
    if (!this.running || event.beta === null || event.gamma === null || event.beta === undefined || event.gamma === undefined) return;
    const now = Date.now();
    if (now - this.lastMotionAt < 600) return;
    const beta = event.beta * Math.PI / 180;
    const gamma = event.gamma * Math.PI / 180;
    const cb = Math.cos(beta);
    this.handleSensorVector({
      x: -cb * Math.sin(gamma),
      y: Math.sin(beta),
      z: cb * Math.cos(gamma),
    }, "orientation", now);
  }
}
