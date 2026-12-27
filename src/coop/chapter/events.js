// What the chapter stages on both sides: name -> fn(session, v). Only the names and small whole numbers go over the link.
// garage.js (Ah Kong, tea) · scares.js · endings.js · clues.js (what each may notice about the other)
import { g } from '../../game/context.js';
import { startPrograms, warmDraws } from '../../render/programs.js';
import { NIGHTS } from './index.js';
import { startClues, prepareLate, armLate } from './clues.js';
import { GARAGE_EVENTS, prepareTea } from './garage.js';
import { SCARE_EVENTS, prepare } from './scares.js';
import { ENDING_EVENTS } from './endings.js';

export const EVENTS = {
  /** Only ever about the partner: 1 = he is dead. Each side is told of the other one, never of itself. */
  async fate(s, v) {
    s.mate = !!v;
    startClues(s);
    armLate(s);
    const late = prepareLate(s);
    if (late) {
      startPrograms(late);
      await warmDraws([late], { batch: 6, wait: 2, limit: 2 });
      s.clues.double.setVisible(false);
    }
    prepareTea(s);
  },
  /** Hour, rain and mist from ride v on (index.js NIGHTS). The driver's clock leads; the friend's follows it. */
  night(s, v) {
    const W = NIGHTS[v] || NIGHTS[0], secs = v ? 22 : 0.5;
    g.clock.autoWeather = false;
    if (!s.guest) g.clock.advanceTo(W.hour);
    s.weather = { rain: W.rain, fog: W.fog, wind: W.wind };
    g.sky?.setWeather?.(s.weather, secs);
    g.sky?.setGroundMist?.(W.mist, secs);
    g.sky?.setFogBoost?.(W.boost, secs);
    armLate(s);
  },
  /** Build what ride v will show, out of sight. */
  prep: (s, v) => prepare(s, v),
  ...GARAGE_EVENTS,
  ...SCARE_EVENTS,
  ...ENDING_EVENTS,
};
