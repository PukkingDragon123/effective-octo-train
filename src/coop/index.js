// Two-player mode (docs/COOP.md). Loaded only when "เล่นสองคน" is chosen in the menu.
//   openCoop({ onBack })   the room screen; once two players are joined the game goes to the state 'coop'
// Files: net.js (the link) · protocol.js (what may be said) · chapter.js (people, papers, lines) · lobby.js (menu
// screen) · session.js (shared) · host.js (driver) · guest.js (friend) · cab.js (partner's body, torch).
// g.coop while it runs: { guest, held, paper, onPause }.
import { g } from '../game/context.js';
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

export function openCoop({ onBack }) {
  if (!g.fsm.states.has('coop')) g.fsm.register(CoopState);
  return new Lobby({
    onBack,
    onStart: (joined) => g.fsm.go('coop', joined),
  });
}
