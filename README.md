# G-FORCE X

A futuristic racing game that runs in your browser: 30 ships on the track at once, with loops, tubes and long jumps. Race alone, with a friend on a split screen, or against someone on another computer or phone.

### [▶ Play it now](https://farst8.github.io/G-FORCE-X/)

Nothing to install. On a computer, play with a keyboard or a controller. On a phone, hold it sideways and play with your thumbs.

To play without a connection, [download the latest release](https://github.com/farst8/G-FORCE-X/releases/latest), unzip it and open `G-FORCE X.html` with a double click.

![The Cardinal at the foot of the Neon Eight loop, at 947 km/h, with rivals on both sides](docs/img/loop.jpg)

| | |
| --- | --- |
| ![A red ship slides through a bend in a purple night city, next to a green rival](docs/img/pack.jpg) | ![A green ship in the air above the landing strip of a spaceport, next to a rocket](docs/img/jump.jpg) |
| **Neon Eight.** Thirty ships, and all of them can hit you | **Catapult Bay.** The ramp throws you 360 metres up |
| ![Ships race under an arch of lights, with a giant loop on one side, at a midnight fair](docs/img/circus.jpg) | ![A yellow ship dives into a red canyon, with the track climbing out on the far side](docs/img/canyon.jpg) |
| **Circus Maximus.** Somersaults without a net at a midnight fair | **Scarlet Canyon.** A roller coaster at sunset |
| ![Ships race inside a giant hollow root, lit from within](docs/img/root.jpg) | ![Ships light up on their boosts in front of a giant dam with water pouring from its face](docs/img/flume.jpg) |
| **Worldroot.** Up around a colossal tree, down inside its root | **Monsoon Flume.** Over a giant dam, down its spillway and along its face |
| ![A ship climbs the wall of a green tunnel of leaves, among fireflies](docs/img/hollow.jpg) | ![A ship about to go through a curtain of water, with two rivals already inside](docs/img/falls.jpg) |
| **Firefly Hollow.** The jungle closes over the track. Follow the fireflies | **Thunder Falls.** Down the face of a waterfall, back up on a geyser |
| ![A ship jumps out through the open jaws of a giant skull, towards a solar eclipse](docs/img/bones.jpg) | ![A red ship races through a city that curves up overhead, inside a giant space station](docs/img/starwheel.jpg) |
| **Leviathan Bones.** Along the spine, out through the jaws and back between the ribs | **Starwheel.** Around the inside of a space station, until the city hangs overhead |
| ![A ship on a boost pad at the start of a steep drop between skyscrapers](docs/img/skyfall.jpg) | ![Ships race inside a tube with a floor of bright blue ice](docs/img/vortex.jpg) |
| **Skyfall Abyss.** Straight down through the clouds, then along the wall | **Vortex Spire.** Over a loop, through a frozen tube and out onto its back |
| ![A ship turns a corner in a red night city, watched by a giant jade dragon](docs/img/dragon.jpg) | ![Ships light up on their boosts on a twisting road between skyscrapers](docs/img/metro.jpg) |
| **Dragon Gate.** Twenty-eight square corners, and leap bands to skip some of them | **Midnight Metro.** Through the city at night, with a tube and jumps |

## What you can do

| | |
| --- | --- |
| ![The menu: nine neon signs, one for each mode, with GP Race lit up](docs/img/menu.jpg) | ![The Ace Cup, with its blue shield, its six courses and the level of the rivals](docs/img/cup.jpg) |
| **Nine signs, one for each way to play** | **The cups, with their six courses in sight** |

- **GP Race:** four championships of six courses each, the Titan, Spade, Jade and Ace cups, and another one drawn at random every time, with points, spare ships and a podium, for one or two players. A small red marker points out your rival, the one with the most points, while it is ahead of you.
- **Single races:** any of the 24 courses, against 29 rivals at four levels, from Novice to Master. They cut corners through the air too, and they keep up with the pace of each course.
- **Time Attack:** the course all to yourself, against the ghost of your best race.
- **Death Race:** you against 29 rivals inside the Kill Box. It ends when nobody else is left.
- **Practice:** laps without end, with the boost open from the start.
- **VS Battle:** two players on a split screen, with 28 rivals.
- **Online Race:** make a room, send its six-letter code to a friend and race, with computer rivals or just the two of you. You can race on the courses you make, and your friend can keep them. The two devices talk to each other directly, with no game server; if your networks refuse that, a small bridge (the `bridge/` folder, a free Cloudflare Worker) passes the race along. A *big room* takes up to 30 players, all in the same race: everything goes through the bridge, and nobody waits for anybody with a bad connection.
- **Course Generator and Course Editor:** a new course every time, shared with a short code, or one built by you, piece by piece: loops, tubes, jumps over the void, twists and corners banked as far as you like. Ask for leap bands to cut corners through the air, for more or fewer boosts, easy or hard to chain, and for as many energy zones as you like.
- **Ship Builder:** your own ship, part by part, to race in any mode.
- **Favourite courses:** mark the ones you like with a star, and keep them in a list of their own.
- **Grip warning:** a whistle, or a buzz in the controller, tells you how close you are to sliding.

| | |
| --- | --- |
| ![Two players side by side at a midnight fair: one in ninth place, the other on a boost, in third](docs/img/split-screen.jpg) | ![A red arena with the track climbing the wall ahead, and 29 rivals left](docs/img/death-race.jpg) |
| **VS Battle** | **Death Race** |
| ![The Course Generator, with a new course and its code](docs/img/generator.jpg) | ![The Course Editor, with a course seen from above](docs/img/editor.jpg) |
| **Course Generator** | **Course Editor** |

There are 30 ships to choose from, and the ones you build line up after them. Each has its own body, boost, grip and weight, and you set the engine before every race.

| | |
| --- | --- |
| ![The ship picker: the Marlin, a blue wedge with two tall fins, and the other 29](docs/img/ships.jpg) | ![The Hammerhead up close, blue with white ribs and an arrow-shaped plate on each corner](docs/img/look.jpg) |
| **Choose your ship** | **Or look at it up close** |

You can also build your own in the Ship Builder: eleven fronts, eleven rears, and cockpits, wings, tails, engines and extras that fit any of them, with patterns, emblems and colours to make it yours. Start from one of ten racers or from a random one. The weight comes from the parts, and there are only so many points for body, boost and grip, so nothing gets an A in everything. A short code is all it takes to share one. From there you can also look at every ship in the game up close, turn it around and light its engines.

![The Ship Builder: a red and yellow racer with a spoiler, and the eleven rears it could have](docs/img/builder.jpg)

## Controls

| | Keyboard | Controller |
| --- | --- | --- |
| Accelerate | <kbd>↑</kbd> or <kbd>Space</kbd> | <kbd>A</kbd> |
| Steer | <kbd>←</kbd> <kbd>→</kbd> | Left stick |
| Brake | <kbd>↓</kbd> | <kbd>X</kbd> |
| Boost, from lap 2 (it costs energy) | <kbd>Shift</kbd> | <kbd>B</kbd> |
| Side slide | <kbd>Q</kbd> and <kbd>E</kbd> | <kbd>LB</kbd> and <kbd>RB</kbd> |
| Side attack | <kbd>Q</kbd> or <kbd>E</kbd> twice | <kbd>LB</kbd> or <kbd>RB</kbd> twice |
| Spin attack | <kbd>G</kbd> | <kbd>Y</kbd> |
| Nose down, nose up | <kbd>W</kbd>, <kbd>S</kbd> | Stick up, down |
| Camera | <kbd>V</kbd> | Right stick press |
| Pause | <kbd>P</kbd> | <kbd>Start</kbd> |

If it stutters on your computer, open *Options*, or the pause menu, and set *Graphics* to Medium or Low. Pressing <kbd>T</kbd> during a race shows a frame meter, and <kbd>L</kbd> copies its log.

### On a phone

![A race at sunset on a phone, with the thumb stick on the left and the buttons on the right](docs/img/phone.jpg)

The stick on the left steers and stays in its place: it points to wherever your thumb is. Push it well up to keep the nose down, or well down to glide. The buttons under your right thumb are the boost, the brake, the two side slides (tap one twice for a side attack) and the spin attack.

*Touch controls*, in *Options* and in the pause menu, has two choices of yours:

- **Accelerate:** the ship does it on its own, or you hold down a Gas button.
- **Tap the phone to boost:** from lap 2, knock on the phone with a finger, on its back or its side, and you get a boost. You choose how hard, and try it right there. It needs the phone's motion sensor: Brave blocks it, and an iPhone asks for your permission.

The picture adjusts itself to keep 60 frames per second, or you can fix it in *Options*, *Graphics*. For a full screen on an iPhone, tap Share and then Add to Home Screen. A controller connected to the phone works too.

### On the track

The pink strips refill your energy and the yellow pads give you a free boost. If you run out of energy, the ship blows up; if you go over an edge with no wall, it falls.

## Build it yourself

You need [Node.js](https://nodejs.org) 20.19 or later.

```sh
npm install
npm run dev     # development server
npm test        # physics, courses, whole races, sound and online play
npm run build   # writes "G-FORCE X.html": the whole game in one file, opens with a double click
```

It is written in TypeScript with [three.js](https://threejs.org) and [Vite](https://vite.dev). Physics, track, input, camera, rendering and on-screen display live in separate folders under `src`. The code comments and the [full manual](docs/MANUAL.md) are in Spanish.

To play online, everybody needs the same version: it is the six-character number at the bottom left of the menu.

## Your own music and pictures

The game comes with its sound effects, but without music, voices or menu pictures. If you have a pack of your own with them, there are two ways to use it: with the game on your disk, unzip it into a folder called `pack` next to `G-FORCE X.html`, and it loads by itself; anywhere, go to *Options*, *Load pack*, and choose the zip, or the folder. *Remove pack* takes you back to the basic game, and keeps your records, ships and courses. They stay in your browser and are never uploaded.

### With your own cartridge

If you have a copy of your own Nintendo 64 cartridge of F-Zero X (a `.z64`, `.n64` or `.v64` file), that file alone is enough. Go to *Options*, *Load pack*, *Choose the cartridge* (*Choose the files* on a phone), and pick it once. The game then adds:

- the original **music** and the announcer's **voices**
- the 24 original **courses** and their four cups: Jack, Queen, King and Joker
- the **staff ghosts**, to race against in Time Attack on those courses
- the original **sound effects**, if you want them: *Options*, *Sound effects*, *Original*
- the original **physics**, also in *Options*

None of it comes with the game: until you choose the file, there is no music and none of this shows up. The file is read in your browser and never uploaded. It has been tested with the American version. If you chose it with an earlier version of the game, choose it again once to get the sound and the ghosts.

## Taking your data with you

Each browser keeps its own courses, ships, records and settings. In *Options*, *Save my data* puts them all in one file, and *Load my data* adds that file to what another browser has: nothing is deleted, and the best times stay.

## Licence and credits

Copyright (C) 2026 farst8. Free software under the [GNU Affero General Public License, version 3](LICENSE): you can use it, change it and share it, and if you publish a changed version, also on a web page, you have to offer its source code under the same licence.

Some parts come from other people and keep their own licences, all of them compatible:

| What | Licence |
| --- | --- |
| [three.js](https://threejs.org) | MIT |
| [Trystero](https://github.com/dmotz/trystero) and [noble-secp256k1](https://github.com/paulmillr/noble-secp256k1), for the room codes | MIT, [text](src/net/LICENCIAS.txt) |
| New Rocker typeface, by Pablo Impallari, Brenda Gallo and Rodrigo Fuenzalida | SIL OFL 1.1, [text](src/hud/letras/LICENCIA-New-Rocker.txt) |
| Sound recordings, from Endless Sky, SFX Kit and Sonic Pi | Public domain and CC0, [full list](src/audio/grabaciones/CREDITOS.md) |
| Waterfall sound, by straget (freesound 489073), modified | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

This is a fan tribute to F-Zero X, made from scratch: its ships, courses, drawings and code are its own. The handling was tuned using the [fzerox decompilation](https://github.com/inspectredc/fzerox) (CC0) as a technical reference. It is not affiliated with or endorsed by Nintendo, and F-Zero is their trademark.
