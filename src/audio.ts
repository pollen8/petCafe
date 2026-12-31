import {
  getAudioAsset,
  playAudioAsset,
  recordAssetFailure,
} from "./assets/runtime";
import { getSoundDef } from "./gameData";

const warned = new Set<string>();

/** Play a registered sound by its stable audio ID. */
export function playSoundById(id: string): void {
  const def = getSoundDef(id);
  if (!def) {
    if (!warned.has(id)) {
      warned.add(id);
      recordAssetFailure({
        key: `audio-def:${id}`,
        label: `audio-def:${id}`,
        error: "audio ID was not found in game data",
      });
    }
    return;
  }
  const asset = getAudioAsset(def.id) ?? getAudioAsset(def.src);
  if (!asset) {
    if (!warned.has(id)) {
      warned.add(id);
      recordAssetFailure({
        key: `audio:${id}`,
        label: `audio:${id}`,
        error: `audio file "${def.src}" was not found in the asset manifest`,
      });
    }
    return;
  }
  playAudioAsset(asset, 0.25);
}
