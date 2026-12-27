// Two-player mode (docs/COOP.md). Loaded only when "เล่นสองคน" is chosen in the menu.
//   openCoop({ onBack })   the room screen; once two players are joined the game goes to the state 'coop'
// Files: lobby.js (room screen) · net.js (the link) · protocol.js (what may be said) · session.js (shared) · host.js (driver) ·
// guest.js (friend) · follow.js (the driver's car, smooth on a bad line) · together.js (both keys, unseen choices, whispers) ·
// cab.js (partner's body, torch) · hands.js (all handwork in the front seats) · pass.js, coffee.js (coffee and crisps for the
// driver) · tired.js (the driver's sleepiness) · chapter/ (people, papers, lines, the night).
// g.coop while it runs: { guest, held, paper, onPause }.
import { g } from '../game/context.js';
import { newSaveData } from '../core/Save.js';
import { Lobby } from './lobby.js';
import { Host } from './host.js';
import { Guest } from './guest.js';

const CoopState = {
  name: 'coop',
  enter({ link, host, id }) {
    const s = (this.session = host ? new Host(link) : new Guest(link));
    try {
      s.start(id);
    } catch (e) {
      console.error('[coop] start', e);
      return g.fsm.go('menu');
    }
    return undefined;
  },
  exit() {
    this.session?.dispose();
    this.session = null;
  },
};

export function registerCoop() {
  g.save ||= newSaveData(); // (the tiredness and the crisps in the cab install themselves only with a save there)
  if (!g.fsm.states.has('coop')) g.fsm.register(CoopState);
}

export function openCoop({ onBack }) {
  registerCoop();
  return new Lobby({
    onBack,
    onStart: (joined) => g.fsm.go('coop', joined),
  });
}
