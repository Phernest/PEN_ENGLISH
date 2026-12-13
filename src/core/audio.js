import { appState, uiState } from "./store.js";
import { icon, showToast } from "./dom.js";

let audioCtx = null;
let masterBus = null;
let noiseBufferCache = null;
let activeAudioEl = null;
let pendingAutoSpeakTimer = null;

function ensureMasterBus(ctx) {
  if (masterBus && masterBus.context === ctx) return masterBus;
  // Clean persistent studio limiter bus prevents clipping/buzzing on headphones & Bluetooth headsets
  const input = ctx.createGain();
  input.gain.setValueAtTime(1.0, ctx.currentTime);

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.setValueAtTime(-10, ctx.currentTime);
  comp.knee.setValueAtTime(14, ctx.currentTime);
  comp.ratio.setValueAtTime(5, ctx.currentTime);
  comp.attack.setValueAtTime(0.003, ctx.currentTime);
  comp.release.setValueAtTime(0.08, ctx.currentTime);

  const out = ctx.createGain();
  out.gain.setValueAtTime(0.88, ctx.currentTime);

  input.connect(comp);
  comp.connect(out);
  out.connect(ctx.destination);
  masterBus = input;
  return masterBus;
}

function getAudioCtx() {
  if (!appState.soundEnabled) return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx({ latencyHint: "interactive" });
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch (e) { return null; }
}

function getAudioCtxForce() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC({ latencyHint: "interactive" });
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
}

function getSoftNoiseBuffer(ctx) {
  if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) return noiseBufferCache;
  const len = Math.floor(ctx.sampleRate * 0.08);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, maxAbs = 0.001;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.950 * b2 + white * 0.048;
    const sample = b0 + b1 + b2 + white * 0.22;
    data[i] = sample;
    if (Math.abs(sample) > maxAbs) maxAbs = Math.abs(sample);
  }
  const norm = 0.95 / maxAbs;
  for (let i = 0; i < len; i++) data[i] *= norm;
  noiseBufferCache = buf;
  return buf;
}

export function getTypingGainScale() {
  const v = Math.min(120, typeof appState.typingVolume === "number" ? appState.typingVolume : 100);
  return Math.max(0, Math.min(1.2, v / 100));
}

export function getSfxGainScale() {
  const v = Math.min(120, typeof appState.sfxVolume === "number" ? appState.sfxVolume : 100);
  return Math.max(0, Math.min(1.2, v / 100));
}

export function getSfxPack() {
  const valid = ["sparkle", "chime", "retro", "lofi"];
  return valid.includes(appState.sfxPack) ? appState.sfxPack : "sparkle";
}

export function playKeyClick(keyName = "", forcePreview = false) {
  if (!forcePreview && !appState.soundEnabled) return;
  const volScale = getTypingGainScale();
  if (volScale <= 0.001) return;
  const ctx = forcePreview ? getAudioCtxForce() : getAudioCtx();
  if (!ctx) return;
  try {
    // 4ms scheduling lookahead eliminates headphone / Bluetooth audio-buffer underrun crackles
    const now = ctx.currentTime + 0.004;
    const isHeavyKey = keyName === " " || keyName === "Enter" || keyName === "Backspace";
    const pitchJitter = 0.95 + Math.random() * 0.10;
    const baseMult = (isHeavyKey ? 0.82 : 1.0) * pitchJitter;

    const bus = ensureMasterBus(ctx);
    const keyOut = ctx.createGain();
    keyOut.gain.setValueAtTime(volScale * 0.85, now);
    keyOut.connect(bus);

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.setValueAtTime(isHeavyKey ? 2400 : 3200, now);
    masterFilter.Q.setValueAtTime(0.65, now);
    masterFilter.connect(keyOut);

    // Layer 1: Warm creamy bottom-out thock (clean sine sweep, zero clipping)
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = "sine";
    bodyOsc.frequency.setValueAtTime(285 * baseMult, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(102 * baseMult, now + 0.044);
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(isHeavyKey ? 0.44 : 0.35, now + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.056);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(masterFilter);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.062);

    // Layer 2: Soft tactile marble switch pop (gentle triangle transient)
    const popOsc = ctx.createOscillator();
    const popGain = ctx.createGain();
    popOsc.type = "triangle";
    popOsc.frequency.setValueAtTime(860 * baseMult, now);
    popOsc.frequency.exponentialRampToValueAtTime(320 * baseMult, now + 0.018);
    popGain.gain.setValueAtTime(0.0001, now);
    popGain.gain.linearRampToValueAtTime(isHeavyKey ? 0.26 : 0.22, now + 0.002);
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
    popOsc.connect(popGain);
    popGain.connect(masterFilter);
    popOsc.start(now);
    popOsc.stop(now + 0.032);

    // Layer 3: Filtered PBT keycap air click (warm bandpass noise)
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = getSoftNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime((isHeavyKey ? 1020 : 1380) * pitchJitter, now);
    bp.Q.setValueAtTime(1.2, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(isHeavyKey ? 0.34 : 0.28, now + 0.002);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);
    noiseSrc.connect(bp);
    bp.connect(nGain);
    nGain.connect(masterFilter);
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.030);

    // Cleanly disconnect temporary graph nodes when finished to prevent audio graph buildup
    bodyOsc.onended = () => {
      try {
        bodyOsc.disconnect();
        bodyGain.disconnect();
        popOsc.disconnect();
        popGain.disconnect();
        noiseSrc.disconnect();
        bp.disconnect();
        nGain.disconnect();
        masterFilter.disconnect();
        keyOut.disconnect();
      } catch (e) {}
    };
  } catch (e) {}
}

export function playCorrectSound(forcePreview = false) {
  if (!forcePreview && !appState.soundEnabled) return;
  const volScale = getSfxGainScale();
  if (volScale <= 0.001) return;
  const ctx = forcePreview ? getAudioCtxForce() : getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + 0.004;
    const pack = getSfxPack();
    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(volScale, now);
    outGain.connect(ensureMasterBus(ctx));

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(pack === "retro" ? 4200 : pack === "chime" ? 5200 : 4600, now);
    filter.connect(outGain);

    if (pack === "sparkle") {
      const notes = [
        { freq: 783.99, start: 0.0, dur: 0.22, vol: 0.14 },
        { freq: 987.77, start: 0.055, dur: 0.24, vol: 0.15 },
        { freq: 1174.66, start: 0.11, dur: 0.30, vol: 0.16 },
        { freq: 1567.98, start: 0.165, dur: 0.44, vol: 0.14 }
      ];
      notes.forEach(n => {
        const t = now + n.start;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const g = ctx.createGain();
        const og = ctx.createGain();
        osc.type = "sine"; overtone.type = "triangle";
        osc.frequency.setValueAtTime(n.freq, t);
        overtone.frequency.setValueAtTime(n.freq * 2, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(n.vol, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0006, t + n.dur);
        og.gain.setValueAtTime(0.001, t);
        og.gain.linearRampToValueAtTime(n.vol * 0.24, t + 0.005);
        og.gain.exponentialRampToValueAtTime(0.0004, t + n.dur * 0.48);
        osc.connect(g); g.connect(filter);
        overtone.connect(og); og.connect(filter);
        osc.start(t); osc.stop(t + n.dur + 0.02);
        overtone.start(t); overtone.stop(t + n.dur * 0.55);
      });
    } else if (pack === "chime") {
      const notes = [
        { freq: 659.25, start: 0.0, dur: 0.36, vol: 0.13 },
        { freq: 830.61, start: 0.075, dur: 0.40, vol: 0.14 },
        { freq: 987.77, start: 0.15, dur: 0.48, vol: 0.15 }
      ];
      notes.forEach(n => {
        const t = now + n.start;
        const osc = ctx.createOscillator();
        const bell = ctx.createOscillator();
        const g = ctx.createGain();
        const bg = ctx.createGain();
        osc.type = "sine"; bell.type = "sine";
        osc.frequency.setValueAtTime(n.freq, t);
        bell.frequency.setValueAtTime(n.freq * 2.756, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(n.vol, t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0006, t + n.dur);
        bg.gain.setValueAtTime(0.001, t);
        bg.gain.linearRampToValueAtTime(n.vol * 0.16, t + 0.008);
        bg.gain.exponentialRampToValueAtTime(0.0004, t + n.dur * 0.35);
        osc.connect(g); g.connect(filter);
        bell.connect(bg); bg.connect(filter);
        osc.start(t); osc.stop(t + n.dur + 0.03);
        bell.start(t); bell.stop(t + n.dur * 0.4);
      });
    } else if (pack === "retro") {
      const notes = [
        { freq: 987.77, start: 0.0, dur: 0.09, vol: 0.13 },
        { freq: 1318.51, start: 0.085, dur: 0.30, vol: 0.15 }
      ];
      notes.forEach(n => {
        const t = now + n.start;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(n.freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(n.vol, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0008, t + n.dur);
        osc.connect(g); g.connect(filter);
        osc.start(t); osc.stop(t + n.dur + 0.02);
      });
    } else {
      const notes = [
        { freq: 698.46, start: 0.0, dur: 0.24, vol: 0.13 },
        { freq: 880.00, start: 0.068, dur: 0.28, vol: 0.15 },
        { freq: 1046.5, start: 0.135, dur: 0.42, vol: 0.16 }
      ];
      notes.forEach(n => {
        const t = now + n.start;
        const osc1 = ctx.createOscillator();
        const g1 = ctx.createGain();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(n.freq, t);
        g1.gain.setValueAtTime(0.001, t);
        g1.gain.linearRampToValueAtTime(n.vol, t + 0.01);
        g1.gain.exponentialRampToValueAtTime(0.0008, t + n.dur);
        osc1.connect(g1); g1.connect(filter);
        osc1.start(t); osc1.stop(t + n.dur + 0.02);
      });
    }
  } catch (e) {}
}

export function playWrongSound(forcePreview = false) {
  if (!forcePreview && !appState.soundEnabled) return;
  const volScale = getSfxGainScale();
  if (volScale <= 0.001) return;
  const ctx = forcePreview ? getAudioCtxForce() : getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + 0.004;
    const pack = getSfxPack();
    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(volScale, now);
    outGain.connect(ensureMasterBus(ctx));

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(pack === "retro" ? 1300 : 920, now);
    lp.connect(outGain);

    if (pack === "sparkle") {
      const notes = [
        { freq: 293.66, endFreq: 261.63, start: 0.0, dur: 0.12, vol: 0.15 },
        { freq: 220.00, endFreq: 196.00, start: 0.105, dur: 0.21, vol: 0.16 }
      ];
      notes.forEach(n => {
        const t = now + n.start;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(n.freq, t);
        osc.frequency.exponentialRampToValueAtTime(n.endFreq, t + n.dur);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(n.vol, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t + n.dur);
        osc.connect(g); g.connect(lp);
        osc.start(t); osc.stop(t + n.dur + 0.02);
      });
    } else if (pack === "chime") {
      const notes = [
        { freq: 261.63, endFreq: 246.94, start: 0.0, dur: 0.15, vol: 0.14 },
        { freq: 196.00, endFreq: 185.00, start: 0.13, dur: 0.24, vol: 0.15 }
      ];
      notes.forEach(n => {
        const t = now + n.start;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(n.freq, t);
        osc.frequency.exponentialRampToValueAtTime(n.endFreq, t + n.dur);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(n.vol, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0008, t + n.dur);
        osc.connect(g); g.connect(lp);
        osc.start(t); osc.stop(t + n.dur + 0.02);
      });
    } else if (pack === "retro") {
      const notes = [
        { freq: 329.63, start: 0.0, dur: 0.085, vol: 0.14 },
        { freq: 261.63, start: 0.08, dur: 0.085, vol: 0.14 },
        { freq: 233.08, start: 0.16, dur: 0.18, vol: 0.15 }
      ];
      notes.forEach(n => {
        const t = now + n.start;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(n.freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(n.vol, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0008, t + n.dur);
        osc.connect(g); g.connect(lp);
        osc.start(t); osc.stop(t + n.dur + 0.02);
      });
    } else {
      const notes = [
        { freq: 311.13, endFreq: 277.18, start: 0.0, dur: 0.14, vol: 0.15 },
        { freq: 246.94, endFreq: 207.65, start: 0.125, dur: 0.22, vol: 0.16 }
      ];
      notes.forEach(n => {
        const t = now + n.start;
        const osc = ctx.createOscillator();
        const sub = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle"; sub.type = "sine";
        osc.frequency.setValueAtTime(n.freq, t);
        osc.frequency.exponentialRampToValueAtTime(n.endFreq, t + n.dur);
        sub.frequency.setValueAtTime(n.freq * 0.5, t);
        sub.frequency.exponentialRampToValueAtTime(n.endFreq * 0.5, t + n.dur);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(n.vol, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + n.dur);
        osc.connect(gain); sub.connect(gain); gain.connect(lp);
        osc.start(t); sub.start(t);
        osc.stop(t + n.dur + 0.02); sub.stop(t + n.dur + 0.02);
      });
    }
  } catch (e) {}
}

export function playStageCompleteSound() {
  const volScale = getSfxGainScale();
  if (volScale <= 0.001) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + 0.004;
    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(volScale, now);
    outGain.connect(ensureMasterBus(ctx));
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(4200, now);
    lp.connect(outGain);
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
    notes.forEach((freq, i) => {
      const t = now + i * 0.068;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i >= 4 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.38);
      osc.connect(gain);
      gain.connect(lp);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch (e) {}
}

export function playFlipSound() {
  const volScale = getSfxGainScale();
  if (volScale <= 0.001) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + 0.004;
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = getSoftNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.05);
    bp.Q.setValueAtTime(1.6, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.045 * volScale, now + 0.012);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    noiseSrc.connect(bp);
    bp.connect(nGain);
    nGain.connect(ensureMasterBus(ctx));
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.07);
  } catch (e) {}
}

export function updateSoundToggleUi() {
  const btn = document.getElementById("toggleSoundBtn");
  if (btn) {
    const on = !!appState.soundEnabled;
    btn.title = on ? "Âm thanh phím cơ & hiệu ứng Quiz (bấm để tùy chỉnh)" : "Hiệu ứng âm thanh đang tắt (bấm để mở cài đặt)";
    btn.className = `inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-full shadow-nyan-pill border transition ${
      on ? "bg-white hover:bg-honey-50 border-cream-border text-honey-600" : "bg-cream-sand/80 hover:bg-cream-sand border-cream-border text-ink-400"
    }`;
    btn.innerHTML = `${icon(on ? "volume-2" : "volume-x", "w-4 h-4")}<span class="hidden sm:inline text-xs font-extrabold text-ink-800">${on ? "Âm thanh" : "Tắt âm"}</span>`;
  }
  const popMaster = document.getElementById("sndMasterToggle");
  if (popMaster) popMaster.checked = !!appState.soundEnabled;
  const tv = typeof appState.typingVolume === "number" ? appState.typingVolume : 100;
  const sv = typeof appState.sfxVolume === "number" ? appState.sfxVolume : 100;
  const pk = getSfxPack();
  const typSlider = document.getElementById("sndTypingVolSlider");
  const typVal = document.getElementById("sndTypingVolVal");
  if (typSlider) typSlider.value = String(tv);
  if (typVal) typVal.textContent = `${tv}%`;
  const sfxSlider = document.getElementById("sndSfxVolSlider");
  const sfxVal = document.getElementById("sndSfxVolVal");
  if (sfxSlider) sfxSlider.value = String(sv);
  if (sfxVal) sfxVal.textContent = `${sv}%`;
  document.querySelectorAll(".snd-pack-btn").forEach(b => {
    const active = b.dataset.pack === pk;
    b.className = `snd-pack-btn px-2.5 py-2 rounded-xl text-xs font-extrabold border transition text-center ${
      active ? "bg-honey-500 text-white border-honey-500 shadow-sm" : "bg-cream-bg text-ink-700 border-cream-border hover:bg-honey-50"
    }`;
  });
}

export function toggleSoundPopover(forceState = null) {
  const pop = document.getElementById("soundMixerPopover");
  if (!pop) return;
  const willOpen = forceState !== null ? forceState : pop.classList.contains("hidden");
  pop.classList.toggle("hidden", !willOpen);
  if (willOpen) updateSoundToggleUi();
}

let speakSeq = 0;

function stopActiveAudio() {
  if (!activeAudioEl) return;
  const prev = activeAudioEl;
  activeAudioEl = null;
  if (typeof prev.__abort === "function") {
    prev.__abort();
  } else {
    try { prev.pause(); prev.removeAttribute("src"); prev.load(); } catch (e) {}
  }
}

export function buildGoogleTranslateTtsUrl(text, lang = "en-US", variant = "gtx") {
  const isUk = String(lang || "").toLowerCase().includes("gb");
  const tl = isUk ? "en-GB" : "en-US";
  const qEnc = encodeURIComponent(text);
  if (variant === "tw-ob") {
    return `https://translate.google.com/translate_tts?ie=UTF-8&tl=${tl}&client=tw-ob&q=${qEnc}`;
  }
  return `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=${tl}&q=${qEnc}`;
}

function sanitizeTtsText(raw) {
  return String(raw || "")
    .replace(/\s*\/\s*/g, ", ")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitTtsChunks(text, maxLen = 180) {
  if (text.length <= maxLen) return [text];
  const chunks = [];
  const sentences = text.split(/(?<=[.!?])\s+/);
  let cur = "";
  for (const seg of sentences) {
    if (!seg) continue;
    if ((cur ? `${cur} ${seg}` : seg).length <= maxLen) {
      cur = cur ? `${cur} ${seg}` : seg;
      continue;
    }
    if (cur) {
      chunks.push(cur);
      cur = "";
    }
    if (seg.length <= maxLen) {
      cur = seg;
    } else {
      const words = seg.split(/\s+/);
      let part = "";
      for (const w of words) {
        if ((part ? `${part} ${w}` : w).length <= maxLen) {
          part = part ? `${part} ${w}` : w;
        } else {
          if (part) chunks.push(part);
          part = w.slice(0, maxLen);
        }
      }
      if (part) cur = part;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.length ? chunks : [text.slice(0, maxLen)];
}

function playAudioUrl(url, rate = 1.0, seq = speakSeq, waitForEnd = false) {
  return new Promise((resolve, reject) => {
    if (seq !== speakSeq) {
      reject(new Error("aborted"));
      return;
    }
    try {
      stopActiveAudio();
      const audio = new Audio();
      activeAudioEl = audio;
      audio.preload = "auto";
      audio.preservesPitch = true;
      audio.playbackRate = Math.max(0.5, Math.min(1.5, rate));

      let settled = false;
      let started = false;
      const cleanup = () => {
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
        clearTimeout(timer);
      };
      const finish = (ok, errReason = "audio_failed") => {
        if (settled) return;
        settled = true;
        cleanup();
        if (ok) resolve();
        else reject(new Error(errReason));
      };

      audio.__abort = () => {
        try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch (e) {}
        finish(false, "aborted");
      };

      const timeoutMs = waitForEnd ? 20000 : 6000;
      const timer = setTimeout(() => {
        if (activeAudioEl === audio) activeAudioEl = null;
        try { audio.pause(); } catch (e) {}
        finish(started && waitForEnd, "timeout");
      }, timeoutMs);

      audio.onplaying = () => {
        started = true;
        try {
          audio.preservesPitch = true;
          audio.playbackRate = Math.max(0.5, Math.min(1.5, rate));
        } catch (e) {}
        if (!waitForEnd) finish(true);
      };
      audio.onended = () => {
        if (activeAudioEl === audio) activeAudioEl = null;
        if (waitForEnd) finish(true);
      };
      audio.onerror = () => {
        if (activeAudioEl === audio) activeAudioEl = null;
        finish(false, "audio_failed");
      };

      audio.src = url;
      const p = audio.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          started = true;
          try {
            audio.preservesPitch = true;
            audio.playbackRate = Math.max(0.5, Math.min(1.5, rate));
          } catch (e) {}
          if (!waitForEnd) finish(true);
        }).catch((err) => {
          if (activeAudioEl === audio) activeAudioEl = null;
          const name = err?.name || "";
          if (name === "AbortError") finish(false, "aborted");
          else if (name === "NotAllowedError") finish(false, "autoplay_blocked");
          else finish(false, "audio_failed");
        });
      }
    } catch (e) {
      reject(e);
    }
  });
}

function speakViaWebSpeech(cleanText, targetLang, targetRate) {
  try {
    if (!("speechSynthesis" in window)) return false;
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(cleanText);
    utter.lang = targetLang;
    utter.rate = targetRate;
    if (voices && voices.length > 0) {
      const exact = voices.find(v => v.lang && v.lang.toLowerCase() === targetLang.toLowerCase());
      const prefix = voices.find(v => v.lang && v.lang.toLowerCase().startsWith("en"));
      if (exact || prefix) utter.voice = exact || prefix;
    }
    window.speechSynthesis.speak(utter);
    return true;
  } catch (e) {
    return false;
  }
}

function findCachedCustomAudioUrl(cleanText, isUk) {
  const norm = cleanText.toLowerCase();
  const list = Array.isArray(appState.customVocab) ? appState.customVocab : [];
  const card = list.find(c => String(c.en || "").trim().toLowerCase() === norm);
  if (!card) return "";
  return isUk ? (card.audio_url_uk || card.audio_url_us || "") : (card.audio_url_us || card.audio_url_uk || "");
}

export async function speakEnglish(text, lang, rate, preferredAudioUrl = "") {
  const cleanText = sanitizeTtsText(text);
  if (!cleanText) return;
  const seq = ++speakSeq;
  const targetLang = lang || appState.accent || "en-US";
  const isUk = targetLang.toLowerCase().includes("gb");
  const targetRate = typeof rate === "number" ? rate : (appState.speechRate || 0.96);

  const isBrowserOffline = typeof navigator !== "undefined" && navigator.onLine === false;

  // Tier 1: Direct cached external MP3 URL (from Supabase vocab_audio_cache / custom_vocab -> 0 KB Supabase bandwidth!)
  const directUrl = (preferredAudioUrl || findCachedCustomAudioUrl(cleanText, isUk) || "").trim();
  if (directUrl && directUrl.startsWith("https://") && !isBrowserOffline) {
    try {
      await playAudioUrl(directUrl, targetRate, seq, false);
      return;
    } catch (err) {
      if (err?.message === "aborted" || err?.message === "autoplay_blocked" || seq !== speakSeq) return;
    }
  }

  // True offline-first behavior: fall back directly to local browser speechSynthesis when offline
  if (isBrowserOffline) {
    if (seq === speakSeq) speakViaWebSpeech(cleanText, targetLang, targetRate);
    return;
  }

  // Tier 2: Google Translate TTS (works reliably for ALL words, multi-word phrases like "go sightseeing", "terrifying", & full sentences in US/UK)
  const chunks = splitTtsChunks(cleanText, 180);
  const isMultiChunk = chunks.length > 1;
  let allChunksPlayed = true;

  for (let i = 0; i < chunks.length; i++) {
    if (seq !== speakSeq) return;
    const chunk = chunks[i];
    const wordCount = chunk.split(" ").length;
    const qEnc = encodeURIComponent(chunk);

    const urls = [
      buildGoogleTranslateTtsUrl(chunk, targetLang, "gtx"),
      buildGoogleTranslateTtsUrl(chunk, targetLang, "tw-ob")
    ];
    if (wordCount <= 3) {
      urls.push(`https://dict.youdao.com/dictvoice?audio=${qEnc}&type=${isUk ? 1 : 2}`);
    }

    let chunkOk = false;
    for (const url of urls) {
      if (seq !== speakSeq) return;
      try {
        await playAudioUrl(url, targetRate, seq, isMultiChunk && i < chunks.length - 1);
        chunkOk = true;
        break;
      } catch (err) {
        if (err?.message === "aborted" || err?.message === "autoplay_blocked" || seq !== speakSeq) return;
      }
    }
    if (!chunkOk) {
      allChunksPlayed = false;
      break;
    }
  }

  if (allChunksPlayed || seq !== speakSeq) return;

  // Tier 3: Per-call fallback to local browser speechSynthesis (never locks out future online TTS calls)
  speakViaWebSpeech(cleanText, targetLang, targetRate);
}

export function autoSpeakCardIfEnabled(card, customText = null, rate = null) {
  const fc = uiState.fcState;
  if (!card || !appState.autoSpeak) return;
  if (uiState.currentTab !== "flashcards") return;
  if (fc.subView !== "study" && fc.subView !== "srs_review") return;
  if (fc.subView === "study" && fc.batchDone) return;
  if (fc.subView === "srs_review" && fc.srsSession?.done) return;

  let textToRead = customText;
  if (!textToRead) {
    if (fc.subView === "study") {
      const st = (fc.wordStages && fc.wordStages[card.id]) || 1;
      textToRead = st === 4 ? String(card.ex || "").split("|")[0].trim() : card.en;
    } else {
      textToRead = card.en;
    }
  }
  if (!textToRead) return;
  if (pendingAutoSpeakTimer) clearTimeout(pendingAutoSpeakTimer);
  pendingAutoSpeakTimer = setTimeout(() => {
    pendingAutoSpeakTimer = null;
    speakEnglish(textToRead, appState.accent, typeof rate === "number" ? rate : undefined);
  }, 110);
}
