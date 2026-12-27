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

## Chapter outline: กะคู่ (one page)

**What happened, never told in one piece.** Two people once shared one taxi on this road, driver and เด็กรถ. One night the car went off at
the bend before the shrine. One died at once; the other kept driving and talking to the empty seat until morning. Nobody in the
story ever says which of the two seats it was. Each customer holds one piece, and it fits either seat until the roll decides.

| # | Customer | Kind, fork | What they know | New rule on each half (driver / friend) |
|---|---|---|---|---|
| 1 | **ป้าละเมียด**, 60, sold coffee at the old market until it burned | dead, no reflection, left | The two bought two bags every night. On the last night one of them never said a word; in the morning one bag was empty and one unopened. | เด็กรถห้ามมองกระจก · คนเป็นส่งทางขวา / คนขับห้ามหันหลัง · คนตายส่งทางซ้าย |
| 2 | **ลุงโชค**, 52, recovery-truck driver | living, right | He pulled the car up from the ditch. Two pairs of shoes in it, but he carried out only one person. | ถ้าไฟหน้าดับ ห้ามจอด / ถ้าไฟหน้าดับ ให้ส่องไฟฉายไปข้างหน้า |
| 3 | **พยาบาลรัตน์**, 38, coming off a night shift | living, right | She wrote down one name that night. A second person sat in the corridor until morning, and no one had seen him walk in. | อย่าบอกชื่อคนข้าง ๆ / ถ้าเขาถามชื่อ ให้เปิดวิทยุ |
| 4 | **น้องข้าว**, 8, waiting for her father | dead, wet footprints, left | She saw the taxi go by after the crash. She waved, and only one of the two waved back. | ถ้าเด็กนับเลข ห้ามเบรก / นับตามเด็กเบา ๆ อย่าให้ขาด |
| 5 | **คนขับคนนั้น**, no name, same shirt as the player who is asked first | neither, does not say where to go | He asks each of them, one at a time, "คนข้าง ๆ ยังอยู่ไหม". He is the one who kept driving. | ห้ามตอบแทนกัน / ห้ามตอบแทนกัน |

**Shared scares (step 2), each needs both keys held:** ride 2 lights out (one steers, one holds the torch ahead) · ride 3 the doors unlock by
themselves (driver holds the lock, friend holds the window up) · ride 4 the driver nods off (friend shakes him, he keeps the wheel) ·
ride 5 both keep a hand on the amulet until the radio stops.

**The roll.** At the start the driver's game rolls *driver dead / friend dead / both / neither* (equal chance) and sends each player only
what that player could see. No clue is ever about yourself; you only see the other one's. At least one clue per ride, never explained:

| Clue | The one beside you is alive | The one beside you is dead |
|---|---|---|
| Side window next to them | mists over by itself | stays clear until you breathe on it |
| Car springs on their side | sits a little low | sits level |
| Reflection in the dark glass (the friend sees the driver's, the driver the friend's) | moves with them | half a second late, once per ride |
| Who a customer greets | dead customers skip them, the living say hello | dead customers say hello, the living look past them |
| How many a customer counts | "มากันสองคนเหรอ" | "มาคนเดียวเหรอ" |
| Ah Kong's tea at the garage, between rides | a cup is poured for them | the cup is set down empty |

Customers 1 and 4 (dead) and 2 and 3 (living) contradict each other on purpose, so the pair must compare. The private line is the same
for both, whatever was rolled: telling the other one is allowed, and it is what the chapter is about.

**Last fork.** No customer in the back. LEFT for the dead, RIGHT for the living. Each player picks for the *other*, unseen, in 20 seconds;
then both picks show at once and the driver turns.
- **Right together**: both picks match the roll. Dawn at the garage, or two cups at the shrine; a short, quiet goodbye.
- **Wrong together**: the road folds and Ah Kong is waiting with a new sheet: "คืนพรุ่งนี้ มาใหม่นะ".
- **One lets go of the other** (one dead, one alive, both picks right): the dead one's door opens at the shrine and the other drives on with an
  empty seat and one coffee left.
- **Neither would say it** (a pick left empty): nobody turns, the car goes straight on into the fog, still talking.

## Step 2 (approved by the owner, 27 December: "build and polish co-op")

Two owners. `src/coop/chapter/` = **story**; everything else in `src/coop/` = **core**. Neither edits the other's files; missing something → message the other.

### What core gives the chapter (methods of the driver's session `host`; all resolve, never hang, end when a player leaves)
| call | does |
|---|---|
| `host.say(block)` / `host.later(block)` | a block of `BLOCKS` for both (exists) |
| `host.whisper(to, block)` | `to: 'driver' \| 'friend'`: only that player hears and sees it |
| `host.tell(scene)` | a scene of the ride on both sides (exists); works for whatever `host.ride` is |
| `host.nextRide(i)` | sets `RIDES[i]` and the paper `PAPERS[i]` on both sides, a new customer |
| `host.both({ id, driver: { th, action }, friend: { th, action }, hold: secs, time: secs })` → `{ ok, driver, friend }` | each holds his own key at the same time; each sees his own key, his own ring and the other's ring |
| `host.pick({ id, th, options: [{ key, th }], secs })` → `{ driver, friend }` | both choose at once, unseen; null = nothing chosen; afterwards both see both picks |
| `host.ev(name, v = 0, to = 'both')` | runs `EVENTS[name](session, v)` on the named side(s). `EVENTS` is story's table (`chapter/events.js`); only its names and whole numbers 0..99 go over the link |
| `session.guest` (bool), `session.partner` (the other's body: `humanoid`, `at`), `session.pax`, `session.onFrame`, `session.after` | on both sides, for events |
| friend's work the chapter can ask about: `host.friend.{ torch, torchAim, torchAhead, wiping, praying, wakeShake, coffee }`, `host.driver.{ energy, eyes }` | live values (`coffee`: none, held, given) |
| `host.tire(x)` | the driver's energy down by x (0..1); negative: he feels better |
| `host.sleep({ secs })` → `{ woken }` | he falls asleep at the wheel until the friend has shaken him for a second, or the time is up; never fatal |
| `BOTHS[..].driver.do / friend.do`: `lock · window · amulet · shake` | both bodies do it, on both screens, while the key is held |
| `host.alone` | the friend is gone and the driver went on: นัท looks about, holds out coffee, shakes him awake, and answers `both` / `pick` himself |

**The friend's keys**: L torch · T window · K door lock · 3 4 5 wipers, radio, station · 1 2 H point, nod, shake the head · G palms together · look at the
coffee or the crisps and press F to hold them out (the driver takes them with F, looking or not) · look at the driver when his eyes close and hold F.
**The friend's car** (`follow.js`) is shown a little late (0.1 to 0.3 s behind on a good line, up to 0.7 s on a bad one or a slow computer), always between two known places; test a bad line with `?coop=local&lag=120,60` (ms, jitter).
**Looks**: `?sandbox=coop`, `window.__coop` (both seats without the game around them).

### What the chapter gives core
`chapter/index.js`: `CAST, PAPERS[], RIDES[], BLOCKS, LINES`; `chapter/director.js`: `runChapter(host)`, `watchPapers(host, dt)`; `chapter/events.js`: `EVENTS`.
