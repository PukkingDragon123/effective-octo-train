# เล่นสองคน: two-player co-op (option in the main menu)

Owner: "make co op is an option and have new story and dialogue etc too". Solo stays exactly as it is.

## The idea
Two players in one taxi, online, joined with a short room code. **The host drives (ต้น). The friend sits in the front-left
seat (นัท, เด็กรถ, a new character).** Each one is handed half of Ah Kong's paper and can see what the other cannot, so they have to talk.
- Driver: road, mirrors, pedals, headlights. Must not turn round.
- เด็กรถ: may turn round, but must not look at the mirrors. Torch, wiping the fogged glass, wipers, radio, windows, door locks,
  checking the notes, handing over coffee, shaking the driver awake, praying.
- Big scares need both: each holds a key at the same time.
- Customers always sit in the back. No solo saves, loops or money are touched by co-op.

## The chapter: กะคู่ (new story, about 40 minutes, 5 rides)
Ah Kong hired two people for one night, and he looks uneasy when they arrive together. The last line on each half of the paper is
**private**: *"คนที่นั่งข้างลื้อ ตายไปแล้ว อย่าให้รู้ตัว"*. Both players get the same line about each other.
- One of them, both or neither is dead. The game picks at random each run and every clue follows from it (breath on the glass, weight on
  the springs, the reflection, who customers greet, how many people they count, who Ah Kong pours tea for).
- The five customers are new, with their own lines that react to the two in front. Each one knows a piece of what happened to a
  taxi with two people in it on this road.
- Last fork: LEFT for the dead, RIGHT for the living, and both must choose. Endings: right together, wrong together, one lets go of
  the other, neither would say it.
- Thai lines short, natural, spoken; same voice system as solo. A joke or two between friends early on, quiet and sad at the end.

## Technical
- Peer to peer (WebRTC data channel) with a free, open-source (MIT) library and public signalling, no server of ours and no account. Players see one
  plain sentence before connecting: joining connects the two computers directly. No names, no chat log, nothing stored.
- The host's game is the truth. It sends the taxi, the controls, the ride phase, lines and scares; the friend's game shows them
  from the other seat and sends back only its look direction and actions. Same build version or no join.
- Friend drops out: the game pauses, the code stays open for them to come back; the host may carry on alone from the next checkpoint.
- New code in `src/coop/`; small hooks elsewhere, each one inactive in solo. A local transport (two tabs, no network) for testing.
- Desktop first. Same performance budget for each player as solo.

## Steps (stop for review after each)
1. Join, both seated, driving and controls in step, seeing each other's head and hands move; ride 1 of กะคู่ from pickup to drop-off.
2. The other four rides, private lines and clues, shared scares, last fork and endings.
