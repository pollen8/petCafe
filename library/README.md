# Common Library

Shared resources live outside any individual game and are imported selectively
into a game from the **Games & Shared Library** page (`/games` in dev).

```
library/
  library.json       # shared library metadata
  data/
    items.json
    npcs.json
    dialogues.json
    animations.json
    audio.json
```

Selecting an entry imports its definition into the active game's
`games/<game-id>/data/*.json` files. Dependencies are pulled in automatically:
importing an NPC brings its dialogue nodes and animation, and importing a
dialogue node brings its speaker NPC. Existing IDs in the destination game are
never overwritten; they are reported as skipped. Shared art and audio assets
continue to live in `public/art/` and `public/audio/` so both the library and
every game can reference them by stable ID/path.
