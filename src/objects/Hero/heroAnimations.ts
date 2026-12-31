import { getAnimationDef } from "../../gameData";

export type AnimationConfig = {
  duration: number;
  frames: { time: number; frame: number }[];
};

function animationById(id: string): AnimationConfig {
  const def = getAnimationDef(id);
  if (!def) throw new Error(`Animation "${id}" is missing from game data`);
  return {
    duration: def.duration,
    frames: def.frames.map((frame) => ({ ...frame })),
  };
}

export const WALK_DOWN = animationById("anim.hero.walk.down");
export const WALK_RIGHT = animationById("anim.hero.walk.right");
export const WALK_UP = animationById("anim.hero.walk.up");
export const WALK_LEFT = animationById("anim.hero.walk.left");

export const STAND_DOWN = animationById("anim.hero.stand.down");
export const STAND_RIGHT = animationById("anim.hero.stand.right");
export const STAND_UP = animationById("anim.hero.stand.up");
export const STAND_LEFT = animationById("anim.hero.stand.left");
export const PICK_UP_DOWN = animationById("anim.hero.pickup.down");
