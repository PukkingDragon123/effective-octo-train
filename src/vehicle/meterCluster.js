// The instrument cluster shows what the machine (meterMachine.js) really does:
//   updateGauges(c, dt)    four needles: a cable speedometer (works without power, trembles when crawling),
//                          electric revs, fuel (the float swings with the car) and temperature
//   updateLamps(c)         taxi.parts.lamps[id] (one lens mesh each); without them the warning strip lights words
// c = TaxiControls.
import { clamp, damp } from '../core/math.js';
import { FONTS } from '../ui/fonts.js';

const LIT = 2.6;

export function updateGauges(c, dt) {
  const t = c.taxi, s = t.state, ph = t.physicsSim, A = c.anim, M = t.machine;
  const power = c.hasPower();
  const kmh = Math.abs(ph.v) * 3.6;
  // the drive cable: a needle that lags a little and shivers at low speed
  const shiver = kmh > 3 && kmh < 45 ? Math.sin(t.time * 23) * 0.5 * (1 - kmh / 45) : 0;
  A.speedN = damp(A.speedN, kmh + shiver, 7, dt);
  A.tachoN = damp(A.tachoN, s.engineOn ? ph.rpm / 1000 : 0, 12, dt);
  // damped (thermal) movements: slow up after the key, slow down after it
  const slosh = clamp((ph.accLong || 0) * 0.006 + (ph.accLat || 0) * 0.004, -0.045, 0.045);
  A.fuel = damp(A.fuel, power && M ? clamp(M.fuelDial() + slosh, 0, 1) : 0, power ? 0.9 : 1.6, dt);
  A.temp = damp(A.temp, power && M ? M.tempDial() : 0, 1.1, dt);
  c.setNeedle('speed', A.speedN / 180);
  c.setNeedle('tacho', A.tachoN / 8);
  c.setNeedle('fuel', A.fuel);
  c.setNeedle('temp', A.temp);
}

const WORDS = [
  // id, word, colour: what a Thai driver reads on an old strip
  ['indL', '◄', '#4dff7a'], ['handbrake', 'เบรก', '#ff3b2a'], ['battery', 'ไฟชาร์จ', '#ff3b2a'], ['oil', 'น้ำมันเครื่อง', '#ff3b2a'],
  ['temp', 'ความร้อน', '#ff3b2a'], ['fuel', 'น้ำมัน', '#ff9a2a'], ['doors', 'ประตู', '#ff3b2a'], ['highbeam', 'ไฟสูง', '#5a90ff'], ['indR', '►', '#4dff7a'],
];

export function updateLamps(c) {
  const t = c.taxi, M = t.machine;
  if (!M) return;
  const L = M.lamps();
  if (!t.lights?.blinkOn) L.indL = L.indR = 0;
  c.lampState = L;
  const P = t.parts.lamps;
  if (P) {
    for (const id in L) {
      const m = P[id]?.material;
      if (m) m.emissiveIntensity = L[id] * LIT;
    }
    return;
  }
  const im = t.parts.im;
  im.warnCanvas.draw(WORDS.map(([id]) => (L[id] ? 1 : 0)).join(''), (x, W, H) => {
    x.fillStyle = '#000';
    x.fillRect(0, 0, W, H);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const cell = W / WORDS.length;
    WORDS.forEach(([id, word, col], i) => {
      if (!L[id]) return;
      x.fillStyle = col;
      let h = H * 0.5;
      x.font = `700 ${h}px ${FONTS.lcd}`;
      const w = x.measureText(word).width;
      if (w > cell - 3) x.font = `700 ${(h *= (cell - 3) / w)}px ${FONTS.lcd}`;
      x.fillText(word, (i + 0.5) * cell, H / 2);
    });
  });
}
