import { getSoundDef } from "./gameData";

const warned = new Set<string>();

/** Play a registered sound by its stable audio ID. */
export function playSoundById(id: string): void {
  const def = getSoundDef(id);
  if (!def) {
    if (!warned.has(id)) {
      warned.add(id);
      console.warn(`Audio ID "${id}" was not found in game data`);
    }
    return;
  }
  if (typeof Audio === "undefined") return;
  try {
    const audio = new Audio(def.src);
    audio.volume = 0.25;
    void audio.play().catch(() => {
      // Browsers may block playback until a user gesture; ignore silently.
    });
  } catch {
    // Audio is optional and must never break gameplay.
  }
}
