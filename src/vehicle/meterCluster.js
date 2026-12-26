// The instrument cluster shows what the machine (meterMachine.js) really does:
//   updateGauges(c, dt)    four needles: a cable speedometer (works without power, trembles when crawling),
//                          electric revs, fuel (the float swings with the car) and temperature
//   updateLamps(c)         taxi.parts.lamps[id]: the modelled tell-tales between the dials (TaxiGLB.js)
// c = TaxiControls.
import { clamp, damp } from '../core/math.js';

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

export function updateLamps(c) {
  const t = c.taxi, M = t.machine;
  if (!M) return;
  const L = M.lamps();
  if (!t.lights?.blinkOn) L.indL = L.indR = 0;
  c.lampState = L;
  const P = t.parts.lamps;
  if (!P) return;
  for (const id in L) {
    const m = P[id]?.material;
    if (m) m.emissiveIntensity = L[id] * LIT;
  }
}
