# Castle Siege

A co-op medieval castle-defense shooter built with [Three.js](https://threejs.org/). You and three AI companions hold the walls of Ravenmoor with black-powder guns while hundreds of medieval soldiers storm the castle over 10 waves.

## Play

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

Add `?q=low` to the URL (or choose **Graphics: Low**) to disable shadows/antialiasing on slower machines.

## Controls

| Key | Action |
| --- | --- |
| WASD | Move along the battlements |
| Mouse | Aim |
| Left click | Fire |
| Right click | Aim down sights / scope |
| 1-3, wheel, Q | Switch weapon |
| R | Reload |
| G | Throw a powder bomb |
| Shift / Space | Sprint / jump |
| Esc | Pause |

## The squad

| Defender | Weapon | Role |
| --- | --- | --- |
| You | Arquebus rifle, blunderbuss, long rifle | Commander |
| Sir Aldric | Arquebus rifle | Holds the left wall, mows down infantry |
| Brother Tuck | Blunderbuss | Guards the gate, clears climbers |
| Lady Mara | Long rifle | Right tower marksman, hunts knights, rams and warlords |

Bots pick targets by threat (climbers on the wall first, then rams and heavy units), lead moving targets, reload, throw bombs into dense packs, move along the wall to fight climbers, call out threats and respawn after being downed.

## Enemies

Footmen, spearmen, archers (shoot arrows at the defenders), armored knights, cavalry, battering rams that pound the gate, and the giant Warlord boss (waves 5 and 10). Infantry can raise ladders and climb onto the walls. Up to 320 soldiers are on the field at once, rendered with instanced meshes.

## Between waves

Spend gold on wall repairs, fortifications, better powder, armor, bombs, squad drills and auto-firing tower cannons.

## Code layout

- `src/game` – game loop, state, waves, shop
- `src/entities` – player, bots, instanced enemy army
- `src/combat` – weapons, hitscan, arrows, bombs and cannonballs
- `src/world` – procedural terrain, sky and castle
- `src/fx` – particles, tracers, explosions, procedural textures
- `src/audio` – procedural Web Audio sound effects
- `src/ui` – HUD and minimap
