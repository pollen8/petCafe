import { events } from "./Events";

type InputDirection = "up" | "down" | "left" | "right";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

export class Input {
  private heldKeys: InputDirection[] = [];
  private enabled = true;

  constructor() {
    document.addEventListener("keydown", this.handleKeyDown);
    document.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
  }

  private getDirection(code: string): InputDirection | undefined {
    switch (code) {
      case "ArrowUp":
      case "KeyW":
        return "up";
      case "ArrowDown":
      case "KeyS":
        return "down";
      case "ArrowLeft":
      case "KeyA":
        return "left";
      case "ArrowRight":
      case "KeyD":
        return "right";
      default:
        return undefined;
    }
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) this.heldKeys = [];
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (!this.enabled || isTypingTarget(e.target)) return;
    if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) events.emit("INTERACT");
      return;
    }
    if (e.code === "KeyQ") {
      e.preventDefault();
      if (!e.repeat) events.emit("TOGGLE_QUEST_LOG");
      return;
    }
    const direction = this.getDirection(e.code);
    if (!direction) return;
    e.preventDefault();
    this.onArrowPressed(direction);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    if (!this.enabled) return;
    const direction = this.getDirection(e.code);
    if (!direction) return;
    if (!isTypingTarget(e.target)) e.preventDefault();
    this.onArrowReleased(direction);
  };

  // Clear held keys when focus leaves the page so the hero doesn't keep
  // walking after a missed keyup event.
  private handleBlur = () => {
    this.heldKeys = [];
  };

  private handleVisibilityChange = () => {
    if (document.hidden) {
      this.heldKeys = [];
    }
  };

  public get direction() {
    return this.heldKeys[0];
  }

  onArrowPressed(direction: InputDirection) {
    if (this.heldKeys.includes(direction)) {
      return;
    }
    this.heldKeys = [direction, ...this.heldKeys];
  }

  onArrowReleased(direction: InputDirection) {
    this.heldKeys = this.heldKeys.filter((k) => k !== direction);
  }
}
