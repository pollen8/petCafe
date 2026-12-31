# Games

Each folder under `games/` is a self-contained game project:

```
games/<game-id>/
  game.json          # manifest: id, name, description, entryMapId, schemaVersion
  data/
    items.json       # stable item IDs + art/resource references
    npcs.json        # stable NPC IDs + dialogue/animation references
    dialogues.json   # stable dialogue node IDs
    animations.json
    audio.json
    quests.json
  levels/
    *.ts             # Map modules with stable map/object/spawn IDs
```

`games/active.json` records the currently loaded game. The in-app
**Games & Shared Library** page (`/games` in dev) can create, switch, delete and
open games. Switching games reloads the runtime, Map Editor, Quest Studio and
Designer with that game's own levels and data.

Every dev-server write, editor save, build/lint check and runtime load is
validated by the same shared validator (`src/validation/projectValidator.ts`),
including duplicate IDs, missing refs, portal/spawn targets, art/audio assets and
map dimensions. Run `npm run validate` to validate every game plus the common
library.

New games start with a blank starter map and the engine-required hero animations
imported from the common library. Other shared items, NPCs, dialogue nodes,
animations and audio can be imported from the Games & Shared Library page.
