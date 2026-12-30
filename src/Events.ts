import type { GameObject } from "./GameObject";

export type EventName =
  | "RESIZE_WINDOW"
  | "MOUSE_CLICKED"
  | "MOUSE_MOVED"
  | "HERO_POSITION"
  | "HERO_PICKS_UP_ITEM"
  | "HERO_EXITS"
  | "HERO_PORTAL"
  | "CHANGE_LEVEL"
  | "CAMERA_VIEWPORT"
  | "INTERACT"
  | "TOGGLE_QUEST_LOG"
  | "QUEST_ACCEPTED"
  | "QUEST_PROGRESS"
  | "QUEST_READY"
  | "QUEST_COMPLETED";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CallBackFunction = (argg?: any) => void;
type CallBackItem = {
  id: number;
  eventName: EventName;
  caller: GameObject;
  callback: CallBackFunction;
};
class Events {
  private callbacks: CallBackItem[] = [];
  private activeIds = new Set<number>();
  private nextId = 0;

  emit(eventName: EventName, values?: unknown) {
    this.callbacks
      .filter((c) => c.eventName === eventName)
      .forEach((c) => {
        // Skip callbacks unsubscribed by an earlier callback in this same emit
        // (e.g. objects destroyed during a level change).
        if (this.activeIds.has(c.id)) {
          c.callback(values);
        }
      });
  }
  on(eventName: EventName, caller: GameObject, callback: CallBackFunction) {
    this.nextId += 1;
    this.callbacks.push({
      id: this.nextId,
      eventName,
      caller,
      callback,
    });
    this.activeIds.add(this.nextId);
    return this.nextId;
  }

  off(id: number) {
    this.callbacks = this.callbacks.filter((cb) => cb.id !== id);
    this.activeIds.delete(id);
  }

  unsubscribe(caller: GameObject) {
    const removed = this.callbacks.filter((cb) => cb.caller === caller);
    removed.forEach((cb) => this.activeIds.delete(cb.id));
    this.callbacks = this.callbacks.filter((cb) => cb.caller !== caller);
  }
}

export const events = new Events();
