# Tiled to Level

from `src/levels` (game map files now live in `games/<game-id>/levels/` and are
served through the active game virtual module).
run `node --experimental-strip-types converter.ts -file test/beach.tmj`

- needs a resource (src/Resources.ts) with the same name as the tileset.source e.g.
  the string refers to a file in `/public/`

        grass: "/tiles/grass.png",
