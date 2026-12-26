// The taximeter: flag-fall, distance and waiting time in baht, and the red display.
//   resetFare(c)            a new fare starts (the meter is switched on)
//   countFare(c, dt)        c = TaxiControls. c.trueFare is what the ride really costs; c.fare is what the
//                           display shows (the 444 and backward encounters roll it as they like)
//   drawMeterDisplay(c)     the canvas behind the display quad
// No clock on it: a vacant taxi shows "ว่าง", an occupied one the fare, the kilometres and the waiting minutes.
import { drawSegments, segWidth } from './VehicleTextures.js';
import { FONTS } from '../ui/fonts.js';

export const TARIFF = Object.freeze({ flag: 35, firstKm: 1, stepKm: 0.4, stepBaht: 2, waitKmh: 6, waitBahtPerMin: 2 });

export function resetFare(c) {
  c.fare = c.trueFare = TARIFF.flag;
  c.fareDist = 0; // km
  c.fareTime = 0; // s
  c.fareWait = 0; // min spent crawling
}

/** Baht for a distance (km) and waiting time (min). */
export const fareFor = (km, waitMin = 0) => TARIFF.flag + Math.max(0, Math.floor((km - TARIFF.firstKm) / TARIFF.stepKm + 1e-9)) * TARIFF.stepBaht + Math.floor(waitMin * TARIFF.waitBahtPerMin);

export function countFare(c, dt) {
  const s = c.taxi.state;
  if (!s.meterOn || !(dt > 0)) return;
  const v = Math.abs(c.taxi.physicsSim.v);
  c.fareDist += (v * dt) / 1000;
  c.fareTime += dt;
  c.waiting = v * 3.6 < TARIFF.waitKmh;
  if (c.waiting) c.fareWait = (c.fareWait || 0) + dt / 60;
  c.trueFare = Math.max(c.trueFare || TARIFF.flag, fareFor(c.fareDist, c.fareWait));
  const g = c.meterGlitch;
  if (g?.mode === 'backward') c.fare = Math.max(0, c.fare - dt * 0.8);
  else if (g?.mode !== 'hold444') c.fare = Math.max(c.fare, c.trueFare);
}

const RED = '#ff3a1c', DARK = 'rgba(255,60,30,0.07)';

export function drawMeterDisplay(c) {
  const t = c.taxi, s = t.state, im = t.parts.im, g = c.meterGlitch;
  const power = c.hasPower();
  const tick = g && g.mode !== 'backward' && g.mode !== 'hold444' ? Math.floor(t.time * 12) : 0;
  const blink = s.meterOn && c.waiting ? Math.floor(t.time * 1.5) % 2 : 0;
  const km = (c.fareDist || 0).toFixed(1), wait = Math.floor(c.fareWait || 0);
  const key = `${power}|${s.meterOn}|${c.fare.toFixed(0)}|${km}|${wait}|${blink}|${g ? g.mode + tick : ''}`;
  im.meterCanvas.draw(key, (x, W, H) => {
    x.fillStyle = '#0a0202';
    x.fillRect(0, 0, W, H);
    if (!power) return;
    x.fillStyle = x.strokeStyle = RED;
    x.lineJoin = 'round';
    x.textBaseline = 'middle';
    x.shadowColor = 'rgba(255,40,10,0.5)';
    x.shadowBlur = 5;
    const seg = (txt, right, y, h) => drawSegments(x, txt, right, y, h, { color: RED, ghost: DARK, align: 'right' });
    const word = (txt, px, y, h, align = 'left') => {
      x.font = `700 ${h}px ${FONTS.lcd}`;
      x.textAlign = align;
      x.lineWidth = h * 0.05; // lit glyphs bloom: hairlines would vanish at this size
      x.strokeText(txt, px, y);
      x.fillText(txt, px, y);
    };
    if (g?.mode === 'glitch' || g?.mode === 'date') {
      const date = g.mode === 'date';
      const txt = date ? (g.date || '12-08-2539').replace(/[^0-9-]/g, '-') : String(Math.floor(Math.random() * 1e6)).padStart(6, '8');
      const h = date ? H * 0.46 : H * 0.6;
      const width = drawSegmentsWidth(txt, h);
      seg(txt, W / 2 + width / 2 + (Math.random() - 0.5) * 4, (H - h) / 2, h);
    } else if (g?.mode === 'text') word(g.text || 'ว่าง', W / 2 + (Math.random() - 0.5) * 4, H * 0.55, H * 0.56, 'center');
    else if (s.meterOn) {
      seg(c.fare.toFixed(2).padStart(6, ' '), W - 10, H * 0.08, H * 0.54);
      word('บาท', 8, H * 0.36, H * 0.25);
      x.shadowBlur = 0;
      word(`กม. ${km}`, 8, H * 0.83, H * 0.2);
      if (!blink) word(`รอ ${wait} นาที`, W - 10, H * 0.83, H * 0.2, 'right');
    } else word('ว่าง', W / 2, H * 0.54, H * 0.66, 'center');
    x.shadowBlur = 0;
  });
}

/** Width of a segment text: digits one cell, '.' and ':' a third (as drawSegments lays them out). */
const drawSegmentsWidth = (text, h) => [...text].reduce((a, ch) => a + segWidth(h) * (ch === '.' || ch === ':' ? 0.32 : 1), 0);
