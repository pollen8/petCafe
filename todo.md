# PetCafe — Engine & Authoring Backlog

Working roadmap derived from comparing PetCafe with open-source and commercial 2D tools/engines. These are reference implementations and patterns to borrow, not tools to adopt.

**References worth studying:** Godot, Tiled, LDtk, Ink, Yarn Spinner, Libresprite/Piskel (open source); RPG Maker, GameMaker, Construct, Unity, Aseprite, Spine, FMOD/Wwise, articy:draft (commercial/source-available).

**Impact:** Critical / High / Medium  
**Complexity:** S ≈ days · M ≈ 1–2 weeks · L ≈ multi-week · XL ≈ month+ (solo dev estimate)

## Guiding principles

- Keep content definitions, runtime instances, and saved state separate.
- Use stable IDs for references; display names are labels only.
- Validate content in one place and reuse it across editor, dev server, build, and runtime.
- Prefer data-driven conditions/actions before adding another hardcoded object type.
- Keep the custom editor suite integrated; borrow engine services selectively instead of chasing general-engine parity.
- Mark items done only when their acceptance criteria are met and verification passes.

---

## Milestone 0 — Safe to build

- [x] 1. Content schema, stable IDs, referential validation
**Impact:** Critical · **Complexity:** M

- Separate stable IDs from display names for maps, items, quests, NPCs, dialogue nodes, animations, and audio.
- Create one validation module shared by dev-server write endpoints, editor Problems panels, build/lint, and runtime loading.
- Validate duplicate IDs, broken portals/spawns, missing art/audio, bad quest giver/objective/item references, and out-of-range dimensions.
- Add `schemaVersion` to content types and a migration/compatibility path.
- **Touches:** `src/levels/types.ts`, `mapEditorPlugin.ts`, `designerPlugin.ts`, `questsPlugin.ts`, `Editor.tsx`, `QuestStudio.tsx`
- **First slice:** map + quest validators used by existing server endpoints and editors.
- **Done when:** creating duplicate IDs, broken references, or invalid dimensions produces a clear error in the authoring UI and fails validation.

- [x] 2. Serializable `GameState` + save system
**Impact:** Critical · **Complexity:** M

- Define a plain, versioned `GameState`: current map, hero position/facing, inventory keyed by item ID, quest states, world flags/variables, removed/placed/opened world object IDs, and settings.
- Build runtime levels from `content + state`; never serialize the live object graph.
- Add save slots, autosave on map change/quest milestone, migrations, corrupt-save fallback, and export/import.
- Make placed objects (e.g., cooking pot), opened containers, and collected pickups persistent through world state IDs.
- **Touches:** `Level.ts`, `Main.ts`, `Inventory.ts`, `QuestManager.ts`, `Pickup.ts`
- **First slice:** state object covering map + hero + inventory + quests + collected pickups, autosaved and restored on reload.
- **Done when:** quitting/reloading and changing maps preserves all player progress and world changes.

- [x] 3. Asset manifest, loading/error UX, import metadata
**Impact:** High · **Complexity:** M

- Generate a central typed manifest for images, audio, and tilesets with dimensions, frame grid, pivot, tags, and events.
- Preload assets with a loading screen; show a visible fallback for missing assets.
- Make unresolved references fail the production build/content lint; support dev hot reload for changed assets.
- **Touches:** `src/Resources.ts`, `designerPlugin.ts`, `mapEditorPlugin.ts`, `public/art/`, `public/tiles/`
- **First slice:** generated image/tileset manifest + preload + missing-asset fallback.
- **Delivery subtasks:**
  - [x] 3.1 Define central manifest schema and authored metadata format; implement deterministic generator and dev watching.
  - [x] 3.2 Integrate manifest into the shared validator and make production builds fail on unresolved references.
  - [x] 3.3 Implement runtime asset resolver, active-game preloading, loading-screen progress, and missing-asset fallbacks.
  - [x] 3.4 Migrate existing image/audio/tileset consumers (`Resources`, art objects, NPCs/items, tilesets, audio) to the resolver.
  - [x] 3.5 Add frame-grid/pivot/tags/events support and migrate animations and audio playback to use it.
- **Done when:** the game never starts silently with missing assets, and new Designer art appears in the manifest automatically.

- [x] 4. Headless tests + content lint
**Impact:** High · **Complexity:** M

- Keep quests, inventory, save migrations, and conditions/actions as pure modules.
- Add scripted playthrough tests: accept quest → collect items → turn in → save/load.
- Run tests and content lint in the pre-commit hook (no CI; main is pushed locally).
- **Touches:** `src/quests/`, `src/objects/Inventory/`, new test setup
- **First slice:** unit tests for quest turn-in/inventory + a content lint script.
- **Done when:** the pre-commit hook runs tests, typecheck, and content lint, and regressions in quest or save logic fail the hook/build.

- [x] 5. Editor workflow parity
**Impact:** High · **Complexity:** M

- Add undo/redo to Quest Studio.
- Add autosave + recovery snapshots/backups to Map Editor, Designer, and Quest Studio.
- Add dirty/`beforeunload` guards to Map Editor and Designer (Quest Studio already has one).
- Use atomic writes and revision/conflict confirmation; never silently overwrite maps.
- Add a Problems panel and cross-jump links (quest ↔ NPC ↔ map ↔ item).
- Add **Play From Here** that launches the game with unsaved map/quest state and selectable start state presets.
- **Touches:** `src/editor/Editor.tsx`, `src/designer/Designer.tsx`, `src/quests/QuestStudio.tsx`, dev plugins
- **First slice:** autosave/backups + conflict-safe writes + Quest Studio undo + Problems panel.
- **Done when:** closing the tab or editing a stale file cannot silently lose or overwrite work, and a map/quest can be playtested without manual navigation.

---

## Milestone 1 — Core player experience

- [ ] 6. Audio system
**Impact:** High · **Complexity:** M

- Build `AudioManager` with master/music/sfx/ambience/ui buses.
- Unlock audio on first user gesture; preload assets; persist volume settings.
- Support one-shots with pitch/volume variation and concurrency caps.
- Support looping music/ambience, crossfades, fade-out, pause/duck on blur.
- Add map metadata for music/ambience and sound triggers from objects/actions.
- **Touches:** new audio module, `Resources.ts`, `Level.ts`, `Main.ts`, UI settings
- **Pattern:** Godot audio buses, FMOD/Wwise, Howler.js
- **First slice:** 3 buses + music + pickup/interact SFX + volume settings.
- **Done when:** music and SFX play reliably after page load and volumes persist across saves/sessions.

- [ ] 7. Animation runtime
**Impact:** High · **Complexity:** M

- Define data-driven `AnimationClip` data: sprite-sheet frames, durations, loop/tags, events, per-frame offsets/hitboxes.
- Build an `Animator` with play/queue/stop/speed and completion events.
- Convert hero, NPCs, pickups, props, and animated tiles to clips.
- Add a tween/easing helper for transforms, UI, and camera.
- **Touches:** `src/Animations.ts`, `FrameIndexPattern.ts`, `Sprite.ts`, `heroAnimations.ts`, `NPC.ts`, `Pickup.ts`
- **Pattern:** Godot SpriteFrames/AnimationPlayer, Aseprite frame tags
- **First slice:** port hero + custom NPCs while keeping existing gameplay APIs stable.
- **Done when:** new animation clips can be added as data without changing player/NPC code.

- [ ] 8. Animation authoring
**Impact:** High · **Complexity:** L

- Add a Designer timeline: sprite-sheet slicing, frame durations, play/pause, onion skin, tags, loop, event markers, preview.
- Save clip metadata into the asset manifest.
- Start with a simple frame-list editor before a full timeline.
- **Touches:** `src/designer/Designer.tsx`, `designerPlugin.ts`, asset manifest
- **Pattern:** Aseprite/Libresprite timeline and tags
- **First slice:** create/save one looping clip from a sheet and preview it in the game.
- **Done when:** hero/NPC idle and walk animations can be authored and previewed from Designer.

- [ ] 9. World flags + conditions/actions/triggers
**Impact:** High · **Complexity:** L

- Add flags/values to `GameState`.
- Add a condition DSL: `hasItem`, `questStatus`, `flag`, `all/any/not`, etc.
- Add actions: `say`, `giveItem`, `removeItem`, `setFlag`, `startQuest`, `playSound`, `playAnim`, `changeMap`, `spawn/remove`, `camera`, `wait`, `openShop`.
- Add triggers: interact, enter, exit, pickup, quest-complete.
- Support object pages selected by conditions (RPG Maker style).
- Keep actions declarative data first; no full scripting language yet.
- **Touches:** `Main.ts`, `Level.ts`, `QuestManager.ts`, `Editor.tsx`, map/quest types
- **Pattern:** RPG Maker event pages/commands, GameMaker events, Construct event sheets, Godot signals
- **First slice:** interaction/enter triggers with conditions + give/set-flag/say actions.
- **Done when:** chests, doors, conditional NPC dialogue, and one-time pickups can be built in the editor without code changes.

- [ ] 10. Dialogue graph
**Impact:** High · **Complexity:** L

- Replace single-string NPC dialogue with dialogue nodes/pages: speaker, portrait, text, choices, conditions/actions, jumps.
- Add typewriter, pagination, advance, history, skip, and localization keys.
- Add authoring with validation and preview using state presets.
- **Touches:** `Main.ts` dialogue rendering, `QuestStudio.tsx`, `NPC.ts`, map types
- **Pattern:** Ink, Yarn Spinner, articy:draft, RPG Maker messages
- **First slice:** runtime for multi-page text + choices + conditions/actions.
- **Done when:** a branching conversation with a conditional choice can be authored and played end-to-end.

- [ ] 11. Item database + Inventory v2
**Impact:** High · **Complexity:** M

- Define `ItemDef`: ID, name, description, icon, category, stack limit, usable/use actions, value, quest-item flag.
- Key inventory stacks by item ID; pickups reference `itemId`; quests count item IDs.
- Enable chests, shops, currency, crafting, item use/drop.
- **Touches:** `Pickup.ts`, `Inventory.ts`, `QuestManager.ts`, `QuestStudio.tsx`, Editor object inspector
- **Pattern:** RPG Maker database, Godot custom Resources, Unity ScriptableObjects
- **First slice:** item registry + inventory keyed by ID + existing quests migrated.
- **Done when:** renaming an item/pickup never breaks stacking or quest matching.

- [ ] 12. UI framework + pause/settings/save menus
**Impact:** High · **Complexity:** M

- Build retained UI primitives: panel, label (wrap/ellipsis), stack/row, scroll, tabs, modal, focus/gamepad navigation.
- Move dialogue, quest log, and inventory onto it; fix clipping/overlap/overflow.
- Add pause menu, settings (volumes, text speed, fullscreen, reduced flashing), and save/load slots.
- **Touches:** `Main.ts`, `QuestHud.ts`, `Inventory.ts`, new UI layer
- **Pattern:** Godot Control containers, Unity UI Toolkit, RPG Maker window system
- **First slice:** shared UI layer used by dialogue + quest log + inventory, plus pause and volume settings.
- **Done when:** long quest logs/dialogue/inventory lists scroll or paginate instead of clipping.

---

## Milestone 2 — World depth, scale, and polish

- [ ] 13. Collision shapes/layers + unified interaction
**Impact:** High · **Complexity:** M

- Add AABB/rect colliders independent of draw size, layers/masks, and trigger volumes.
- Add spatial queries, facing + overlap interaction candidates, and enter/exit events.
- Add collider shapes to map editor and object templates.
- **Touches:** `Level.ts`, `Hero.ts`, `NPC.ts`, `Editor.tsx`, map types
- **Pattern:** Godot Area2D/physics layers, Unity colliders, Tiled object shapes
- **First slice:** rect colliders + trigger volumes + unified interactable lookup.
- **Done when:** signs/doors/chests/regions can be placed with collider shapes rather than exact-cell checks.

- [ ] 14. Object templates + behavior registry
**Impact:** High · **Complexity:** L

- Replace the `item.type` chain and hardcoded handlers with registered object definitions that compose behaviors: `Sprite`, `Animated`, `Solid`, `Interactable`, `Trigger`, `Pickup`, `Portal`, `Container`, `Dialogue`, `QuestGiver`, `Pages`.
- Let the editor create objects from templates; custom objects become data.
- Keep it a lightweight capability registry; no full ECS required.
- **Touches:** `Level.ts`, `Main.ts`, `Editor.tsx`, custom object modules
- **Pattern:** Godot scenes/nodes, Unity prefabs/components, GameMaker object assets, RPG Maker event objects
- **First slice:** one template (e.g., chest = sprite + solid + interactable + container + flag) created without new code.
- **Done when:** adding a new object kind generally requires a template/data change, not edits to `Level.ts` and `Main.ts`.

- [ ] 15. Camera, transitions, VFX
**Impact:** Medium-High · **Complexity:** S–M

- Add camera deadzone, smoothing, bounds, pixel snap, and zoom.
- Add portal fade-out/fade-in with preload of the next map; screen flash/shake; parallax.
- Add pooled CPU particles for fire, sparkles, splashes, dust.
- **Touches:** `Camera.ts`, `Game.tsx`, `Level.ts` portal transition, new VFX module
- **Pattern:** Godot Camera2D/CPUParticles2D, Cinemachine, RPG Maker transitions
- **First slice:** camera deadzone + fade transitions on portals.
- **Done when:** portal transitions are smooth and do not reveal unloaded maps.

- [ ] 16. Input remapping + gamepad + accessibility
**Impact:** Medium · **Complexity:** M

- Build action mapping with multiple bindings and a context stack (`gameplay`, `dialogue`, `menu`).
- Add gamepad/touch support, remapping UI, and settings for text speed/reduced motion/font scale.
- **Touches:** `Input.ts`, UI settings, dialogue/quest UIs
- **Pattern:** Godot InputMap, Unity Input System
- **First slice:** action map + context stack + remappable keyboard controls.
- **Done when:** gameplay/menu/dialogue input cannot leak across contexts and bindings persist.

- [ ] 17. Rendering/performance
**Impact:** Medium-High · **Complexity:** M–L

- Render static tile layers in offscreen chunks (e.g., 32×32 cells) instead of one `GameObject` per tile.
- Add spatial indexing/culling for dynamic objects, sprite atlases, cached text metrics, and map preloading.
- Render only the viewport in the editor or cap large canvas sizes.
- **Touches:** `LevelLayer.ts`, `Tile.tsx`, `draw.ts`, `Editor.tsx`, `Game.tsx`
- **Pattern:** Godot TileMap chunking, PixiJS/Phaser, Tiled/LDtk renderers
- **First slice:** chunked static background/decoration/foreground rendering.
- **Done when:** large maps (e.g., 200×150) hold frame rate and memory use stays bounded.

- [ ] 18. NPC AI, pathfinding, schedules
**Impact:** Medium · **Complexity:** M–L

- Add grid A* over the collision map; patrol/wander/follow behaviors.
- Add schedules driven by flags/time, facing, conversation interrupts, and persisted NPC state.
- **Touches:** `NPC.ts`, collision layer, `GameState`
- **Pattern:** Godot AStarGrid2/Navigation, RPG Maker move routes
- **First slice:** one NPC that wanders and stops to interact.
- **Done when:** NPCs navigate around obstacles and resume their behavior after dialogue/map reload.

- [ ] 19. Cutscene/sequence system
**Impact:** Medium · **Complexity:** M–L

- Reuse the action executor + tweens + dialogue for camera pans, walking, waits, emotes, SFX, spawning/despawning, and map transitions.
- Add an optional timeline editor later.
- **Touches:** event/action system, animation/tween layer, dialogue, camera
- **Pattern:** Godot AnimationPlayer/Timeline, RPG Maker move routes, Unity Timeline
- **First slice:** scripted sequence in data that plays dialogue + camera move + SFX.
- **Done when:** a short cutscene can be authored without code and can be skipped/failed safely.

- [ ] 20. Localization/accessibility
**Impact:** Medium · **Complexity:** M

- Move dialogue/quest/UI text to string IDs with locale tables and fallback.
- Check font glyph coverage and text expansion.
- **Touches:** dialogue, quests, UI, fonts
- **Pattern:** Godot translations, Unity Localization
- **First slice:** string table for dialogue + UI labels with one alternate locale/pseudo-locale check.
- **Done when:** content text can be exported/reviewed and longer translations do not break layouts.

- [ ] 21. Packaging/offline/touch
**Impact:** Low-Medium · **Complexity:** S–M

- Exclude dev APIs/routes from production.
- Add build-time asset checks, loading/error screen, PWA/offline cache, fullscreen, touch controls if targeting mobile, and desktop wrapper if needed.
- **Touches:** `vite.config.ts`, `main.tsx`, build pipeline
- **Pattern:** Godot export templates, Construct export/PWA
- **First slice:** production build with no dev endpoints + asset validation + loading screen.
- **Done when:** a clean production build runs offline without referencing untracked/dev files.

---

## Recommended sequence

1. **Safe-to-build milestone:** 1 → 2 → 3 → 4 → 5
2. **Feels-like-a-game milestone:** 6 → 7 → 11 → 12 → 15
3. **World-reacts milestone:** 9 → 10 → 13 → 14
4. **Scale-and-polish milestone:** 8 → 17 → 16 → 18 → 19 → 20 → 21

## Deliberately not building yet

- General engine parity with Godot/Unity (3D, shaders, full physics engines, multiplayer, asset stores, general scripting).
- A full visual scripting language before data-driven conditions/actions exist.
- A full ECS before a lightweight component/behavior registry.
- Skeletal animation (Spine/DragonBones-style) for pixel art.
- Audio middleware-level features like adaptive music stems and DSP graphs.
- Chunked/infinite worlds until map size or frame time requires it.
